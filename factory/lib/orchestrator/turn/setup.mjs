// Start eines Turns: Workspace, Projektvertrag, Rolle und Agent. Der Block
// war frueher der Anfang von `runJob`; die Reihenfolge der Schritte und die
// Fehlerbehandlung (ein Fehler hier beendet den Job als 97) sind unveraendert.
import path from 'node:path'
import { ROOT, nowIso } from '../../store.mjs'
import { get, run } from '../../db.mjs'
import { trace } from '../../trace.mjs'
import { loadRole } from '../../roles.mjs'
import { getWorkspace } from '../../workspaces.mjs'
import { agentFromRow } from '../../records.mjs'
import { saveAgentStatus } from '../../agent-state.mjs'
import { ensureAgent, legacyAgentByKey } from '../../agent-repo.mjs'
import { classifyWorkDomain } from '../../skills.mjs'
import { bindJobIdentity, selectGuildIdentityForRole } from '../../guild.mjs'
import { contractFailureContext, loadContractCatalog } from '../../domain/project-contract.mjs'
import { transition } from '../../domain/transitions.mjs'
import { JOB_EXIT } from '../../job-exit.mjs'
import { appendSessionReport } from '../../context-compression.mjs'
import { clearWait } from '../prompt.mjs'
import { state } from '../state.mjs'

export async function prepareTurn(turn) {
  await loadTurnWorkspace(turn)
  await loadTurnRole(turn)
  await resolveTurnAgent(turn)
  await bindGuildIdentity(turn)
  await announceTurnStart(turn)
}

// Repo-Direktbindung (jobs.repo_id): derselbe Arbeitsbaum, aber aus der
// Job-Zeile statt aus der Mission. Der Klon im Datenverzeichnis ist kein
// registrierbarer Workspace; die Bindung des Betreibers am Job ist die
// ausdrueckliche Wahl dieses Baums — der Guard begrenzt Schreiben weiter
// auf genau diesen Pfad.
function bindDirectRepo(job) {
  if (job.factoryWorktree || !job.repoId) return null
  const boundRepo = get('SELECT id, local_path FROM github_repos WHERE id = ?', job.repoId)
  if (!boundRepo) return null
  job.workspaceRoot = boundRepo.local_path
  job.workspaceReadOnly = false
  job.factoryWorktree = boundRepo.local_path
  return 'repo_gebunden'
}

async function loadTurnWorkspace(turn) {
  const { job } = turn
  // Die Session-Bindung wurde beim Enqueue validiert; hier wird sie erneut
  // aufgeloest, damit ein entfernter Mount nicht still auf /project faellt.
  turn.workspace = job.workspace ? getWorkspace(job.workspace) : null
  job.workspaceRoot = turn.workspace?.root || ROOT
  job.workspaceReadOnly = turn.workspace?.readOnly === true
  // Schreiben ist nur in einem Fabrik-Arbeitsbaum erlaubt, der zu diesem
  // Auftrag gehoert. Die Bindung steht an der Mission (repo_id), nicht im
  // Prompt und nicht im CWD. Ohne Bindung bleibt der Guard zu.
  job.factoryWorktree = null
  let worktreeGrund = 'kein_fabrik_arbeitsbaum'
  if (job.mission_id) {
    const boundRepoId = get('SELECT repo_id FROM missions WHERE id = ?', job.mission_id)?.repo_id
    const boundRepo = boundRepoId ? get('SELECT id, local_path FROM github_repos WHERE id = ?', boundRepoId) : null
    if (boundRepo) {
      const fold = (value) => (process.platform === 'win32' ? String(value).toLowerCase() : String(value))
      if (fold(path.resolve(boundRepo.local_path)) === fold(path.resolve(job.workspaceRoot))) {
        job.factoryWorktree = boundRepo.local_path
        worktreeGrund = 'gebunden'
      }
    }
  }
  // Repo-Direktbindung aus der Job-Zeile (jobs.repo_id), siehe bindDirectRepo.
  worktreeGrund = bindDirectRepo(job) || worktreeGrund
  await trace('job.worktree', {
    jobId: job.id,
    role: job.role,
    missionId: job.mission_id || null,
    repoId: job.repoId || null,
    worktree: job.factoryWorktree,
    grund: worktreeGrund,
  })
  // Projekt-Contract aus dem tatsaechlichen Workspace, nicht aus dem
  // Factory-Installationsverzeichnis. Ein ungueltiger Projektvertrag wird
  // als Contract-Fehler sichtbar; er darf nicht still auf den Fallback
  // zurueckfallen und den Job mit einer falschen Abnahme beenden.
  try {
    turn.contractContext = loadContractCatalog(job.workspaceRoot)
  } catch (error) {
    // Die Fehlerquelle ist der Projektvertrag, nicht der Factory-Fallback.
    // Der gemeinsame Helper haelt Quelle, angeforderte Schema-Version und
    // Fehlercode auch fuer `contract_resolve` zusammen.
    turn.contractContext = contractFailureContext(error, state.contractSchema)
    await trace('contract.resolve_error', {
      jobId: job.id,
      role: job.role,
      workspace: job.workspace || null,
      source: error.source || null,
      code: error.code || null,
      fehler: error.message,
    })
  }
}

async function loadTurnRole(turn) {
  turn.roleDef = await loadRole(turn.job.role, turn.mode, state.dynamicRoles)
}

async function resolveTurnAgent(turn) {
  const { job, skillOutjob, legacy, resumed } = turn
  // Ein Resume gehoert zu derselben Manager-Instanz. Nicht irgendeinen
  // anderen idle Agenten der Rolle greifen, sonst wechselt der Manager
  // mitten in der Delegationskette und der Heartbeat pflegt die falsche Row.
  const sourceAgentId = skillOutjob && job.sourceJobId
    ? get('SELECT agent_id FROM jobs WHERE id = ?', job.sourceJobId)?.agent_id
    : null
  turn.agent = legacy
    ? legacyTurnAgent(job)
    : previousOrFreshAgent(turn, sourceAgentId, resumed)
  job.agentId = turn.agent.id
  run('UPDATE jobs SET agent_id = ? WHERE id = ?', turn.agent.id, job.id)
}

// Ein Legacy-Systemjob hat ein festes Ziel; Rolle, Team und Zustand werden
// beim Start erneut geprueft, nicht nur der Key.
function legacyTurnAgent(job) {
  const targetKey = String(job.targetAgentKey || '').trim()
  if (!targetKey) {
    throw Object.assign(new Error('Legacy-Systemjob ohne target_agent_key'), { code: 'legacy_target_missing' })
  }
  const target = legacyAgentByKey(targetKey)
  if (!target) {
    throw Object.assign(new Error(`Legacy-Ziel unbekannt: ${targetKey}`), { code: 'legacy_target_unknown' })
  }
  // Die Zeile kann sich seit dem Enqueue geaendert haben. Rolle und Team
  // werden beim Start erneut geprueft, nicht nur der Key.
  if (target.team !== 'legacy' || target.role !== job.role) {
    throw Object.assign(new Error(`Legacy-Ziel passt nicht zur Rolle: ${targetKey} / ${job.role}`), { code: 'legacy_target_mismatch' })
  }
  if (target.state !== 'active') {
    throw Object.assign(new Error(`Legacy-Ziel nicht aktiv: ${targetKey}`), { code: 'legacy_retired' })
  }
  if (!target.model) {
    throw Object.assign(new Error(`Legacy-Ziel ohne Modellroute: ${targetKey}`), { code: 'legacy_no_route' })
  }
  return agentFromRow(target)
}

function previousOrFreshAgent(turn, sourceAgentId, resumed) {
  const { job, skillOutjob } = turn
  const preferredAgentId = resumed && job.agentId ? job.agentId : sourceAgentId
  const previousAgent = preferredAgentId
    ? get(skillOutjob ? 'SELECT * FROM agents WHERE id = ?' : `SELECT * FROM agents WHERE id = ? AND state = 'active'`, preferredAgentId)
    : null
  return previousAgent ? agentFromRow(previousAgent) : ensureAgent(job.role, 'main', true)
}

// Persona-Bindung: die Gilde waehlt aus ihrem Pool die beste Persona fuer
// Rolle und Aufgabendomane. Das Modell-Routing bleibt danach unveraendert
// beim Router; hier wird nur festgehalten, WER den Job verantwortet.
// Ein Resume bleibt bei seiner Persona; sonst wechselt mitten im Auftrag
// die Verantwortung und die Telemetrie landet bei einem anderen Namen.
async function bindGuildIdentity(turn) {
  const { job, skillOutjob, legacy } = turn
  if (skillOutjob || legacy || job.guildIdentityId) return
  const taskDomain = classifyWorkDomain({ task: job.task, context: job.context, role: job.role })
  const identity = selectGuildIdentityForRole(job.role, { taskDomain, jobId: job.id })
  if (!identity) return
  job.guildIdentityId = identity.id
  bindJobIdentity(job.id, identity.id)
  await trace('guild.identity', {
    jobId: job.id, role: job.role, identityId: identity.id,
    name: identity.name, seat: identity.seat, score: identity.score,
  })
}

async function announceTurnStart(turn) {
  const { job, agent, skillOutjob, legacy, resumed } = turn
  if (legacy) {
    await trace('legacy.job', {
      jobId: job.id, agentKey: job.targetAgentKey || null, agentId: agent.id,
      role: job.role, model: job.model || null,
    })
  }
  // Resume und Skill-Outjob sind keine neuen normalen Auftraege fuer den Agent-Zaehler.
  if (!resumed && !skillOutjob) run('UPDATE agents SET jobs = jobs + 1 WHERE id = ?', agent.id)
  if (!skillOutjob) {
    saveAgentStatus(agent, {
      state: 'working',
      summary: `Job ${job.id} gestartet`,
      openTasks: '[]',
      knownIssues: '[]',
      checked: '[]',
      handoff: 'Laufend; vor dem naechsten Zugriff erneut lesen.',
    }, job.id)
  }
  await trace('agent.run', { agentId: agent.id, role: job.role, jobId: job.id, jobKind: job.jobKind || 'work', sourceJobId: job.sourceJobId || null })
}

// Ein Fehler vor dem Modellaufruf ist ein Job-Koerper-Fehler (97). Der Job
// endet sichtbar, die Session bekommt ihren Bericht, der Pump muss nichts
// nachholen.
export async function failTurnStart(turn, error) {
  const { job } = turn
  const finished = nowIso()
  transition(job.id, 'finish', { state: 'failed', exit: JOB_EXIT.jobError, error: error.message, finished_at: finished })
  clearWait(job.id)
  await trace('job.end', { jobId: job.id, role: job.role, status: 'failed', exit: JOB_EXIT.jobError, fehler: error.message })
  if (job.sessionId && job.jobKind !== 'skill_outjob') {
    try {
      await appendSessionReport({
        sessionId: job.sessionId, job,
        status: 'failed', exit: JOB_EXIT.jobError,
        provider: job.provider || null, model: job.model || null,
        error: error.message,
      })
    } catch (reportError) {
      await trace('session.report_error', { jobId: job.id, sessionId: job.sessionId, fehler: reportError.message })
    }
  }
  job.state = 'failed'
  job.exit = JOB_EXIT.jobError
  job.error = error.message
  job.finishedAt = finished
  return job
}
