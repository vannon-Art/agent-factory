// Der Status-Payload ist eine reine Lese-Fassade ueber DB, Zustand und
// Konfiguration. Er gehoert nicht in den Worker-Pool, sondern hierher:
// der Orchestrator reicht nur seinen `state` hinein.
import { config } from '../store.mjs'
import { all, get, mapStores, withGlobal, withWorkspace } from '../db.mjs'
import { safeParse } from '../progression/rules.mjs'
import { workspaceOfSession } from '../session/store-resolve.mjs'
import { modelConfig } from '../router.mjs'
import { modelScores } from '../model-router.mjs'
import { activeProvider } from '../providers.mjs'
import { jobFromRow, agentFromRow } from '../records.mjs'
import { agentStatuses } from '../agent-state.mjs'
import { missionSummary } from '../mission.mjs'
import { battleInflightTotal } from '../mission/battle.mjs'
import { releaseSummary } from '../release-service.mjs'
import { runtimeMetrics } from '../runtime-metrics.mjs'

// Feldnamen und Reihenfolge sind HTTP-Vertrag (server.mjs /api/status, UI).
// Nichts hier umsortieren, nichts umbenennen, nichts weglassen.
export function statusFor(state, sessionId = '') {
  const model = modelConfig()
  const host = hostOf(model)
  const jobList = jobListFor(sessionId)
  const missions = missionBlock(sessionId)
  const board = boardBlock(sessionId)
  const agents = all('SELECT * FROM agents ORDER BY created_at ASC, rowid ASC').map(agentFromRow)
  const runningJobs = stateJobs(sessionId, 'running')
  const waitingJobs = stateJobs(sessionId, 'waiting')
  const managerHeartbeatInfo = heartbeatInfo()

  return {
    ok: true,
    heartbeatAt: state.heartbeatAt,
    heartbeatAgeMs: state.heartbeatAt ? Date.now() - new Date(state.heartbeatAt).getTime() : null,
    gestartet: state.startedAt,
    run: state.runId,
    runSource: process.env.FACTORY_RUN_SOURCE || 'host',
    entryMode: config.entryMode || 'orchestrator',
    orchestratorOnly: (config.entryMode || 'orchestrator') === 'orchestrator',
    missions,
    battleInflight: battleInflightTotal(),
    release: releaseSummary(),
    modell: model.id,
    provider: {
      id: activeProvider().id,
      name: activeProvider().name,
      free: activeProvider().free,
      retired: activeProvider().retired,
      auth: activeProvider().auth,
      model: model.id,
      host,
    },
    running: runningJobs[0]?.id || null,
    runningJobs,
    waitingJobs,
    managerHeartbeat: managerHeartbeatInfo,
    queue: sumStores(`SELECT COUNT(*) AS n FROM jobs_active WHERE state = 'queued'`),
    blockedMissions: sumStores(`SELECT COUNT(*) AS n FROM missions WHERE state = 'blocked'`),
    blockedJobs: sumStores(`SELECT COUNT(*) AS n FROM jobs_active WHERE state = 'blocked'`),
    openEscalations: get(`SELECT COUNT(*) AS n FROM escalations WHERE state != 'resolved'`).n,
    jobs: jobList.jobs.map((job) => jobEntry(job, jobList, model)),
    // Kappung ehrlich machen (Gesamtzahl+Flag); erste Evidenz-Arbeit
    // schaltet Fortschritts-Ansichten in der UI frei.
    jobsTotal: jobList.total ?? jobList.jobs.length,
    jobsCapped: (jobList.total ?? jobList.jobs.length) > jobList.jobs.length,
    firstVerifiedAt: jobList.firstVerifiedAt || null,
    board,
    roles: state.roleModes,
    dynamic: Object.keys(state.dynamicRoles),
    models: modelScores().slice(0, 12),
    agents: agents.filter((agent) => agent.state === 'active'),
    statuses: agentStatuses(),
    agentTotal: agents.length,
    // Additiv: Prozess und Event-Loop sind Teil der Laufzeit, nicht der Jobliste.
    // Ein Nutzer soll sehen, ob der Daemon selbst der Engpass ist.
    runtime: runtimeMetrics(),
  }
}

function hostOf(model) {
  try {
    return new URL(model.baseUrl).host
  } catch {
    return model.baseUrl
  }
}

// Eine Session-Sicht muss auch die Jobs dieser Session liefern. Vorher wurde
// global auf 50 geschnitten und erst in der UI gefiltert: bei vielen Sessions
// war das Buero leer, obwohl die gewaehlte Session Arbeit hatte.
function sumStores(sql) {
  return mapStores(() => get(sql)?.n || 0).reduce((sum, hit) => sum + Number(hit.value || 0), 0)
}

function jobListFor(sessionId) {
  const load = () => {
    const jobRows = all('SELECT * FROM jobs_active ORDER BY created_at DESC LIMIT 50')
    // Die ehrliche Gesamtzahl neben der gekappten Liste: Die UI muss
    // sagen koennen, dass sie nur die neuesten 50 sieht (Phase 1).
    const total = Number(get('SELECT COUNT(*) AS n FROM jobs_active')?.n || 0)
    // Erste geprueft abgeschlossene Arbeit (Evidenz im Contract): Die
    // Oberflaeche schaltet Fortschritts-Ansichten erst danach frei.
    const firstVerifiedAt = all(
      "SELECT finished_at, contract FROM jobs WHERE state IN ('complete', 'done') AND finished_at IS NOT NULL ORDER BY finished_at ASC LIMIT 200",
    ).find((row) => {
      const parsed = safeParse(row.contract, null)
      return Array.isArray(parsed?.evidence) && parsed.evidence.filter(Boolean).length > 0
    })?.finished_at || null
    const jobs = jobRows.map(jobFromRow)
    const rawJob = new Map(jobRows.map((row) => [row.id, row]))
    // Veraltet ist abgeleitet: Job-Revision < Mission-Revision. Keine Spalte,
    // kein Loeschen — die Akte zeigt den Unterschied nur an.
    const missionRevisions = new Map(
      all('SELECT id, revision FROM missions').map((row) => [row.id, Number(row.revision) || 1]),
    )
    // Kinderzahl je Job: die Akte und der Graph sollen nicht raten muessen.
    const childCounts = new Map(
      all('SELECT parent_id, COUNT(*) AS n FROM jobs_active WHERE parent_id IS NOT NULL GROUP BY parent_id')
        .map((row) => [row.parent_id, row.n]),
    )
    return { jobs, rawJob, missionRevisions, childCounts, total, firstVerifiedAt }
  }
  if (sessionId) {
    // Die Session-Sicht liest ihren eigenen Store; Jobs anderer Workspaces
    // gehoeren nicht in diese Akte.
    const ws = workspaceOfSession(sessionId)
    return withWorkspace(ws === null ? '' : ws, () => {
      const out = load()
      const mine = out.jobs.filter((job) => job.sessionId === sessionId)
      const rawMine = new Map([...out.rawJob].filter(([, row]) => row.session_id === sessionId))
      const total = Number(get('SELECT COUNT(*) AS n FROM jobs_active WHERE session_id = ?', sessionId)?.n || 0)
      return { jobs: mine, rawJob: rawMine, missionRevisions: out.missionRevisions, childCounts: out.childCounts, total, firstVerifiedAt: out.firstVerifiedAt }
    })
  }
  const merged = { jobs: [], rawJob: new Map(), missionRevisions: new Map(), childCounts: new Map(), total: 0, firstVerifiedAt: null }
  for (const { value } of mapStores(load)) {
    merged.jobs.push(...value.jobs)
    merged.total += Number(value.total || 0)
    if (value.firstVerifiedAt && (!merged.firstVerifiedAt || value.firstVerifiedAt < merged.firstVerifiedAt)) {
      merged.firstVerifiedAt = value.firstVerifiedAt
    }
    for (const [k, v] of value.rawJob) merged.rawJob.set(k, v)
    for (const [k, v] of value.missionRevisions) merged.missionRevisions.set(k, v)
    for (const [k, v] of value.childCounts) merged.childCounts.set(k, (merged.childCounts.get(k) || 0) + v)
  }
  merged.jobs.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
  merged.jobs = merged.jobs.slice(0, 50)
  return merged
}

// Ein Block ohne Owner ist eine Anzeige, keine Eskalation. Solange B4 keinen
// Schreiber hat, bleibt das Feld `null` und die UI sagt "nicht erfasst".
function missionBlock(sessionId) {
  const missions = missionSummary(sessionId)
  if (missions?.current?.id) {
    const esc = get(
      `SELECT id, cause, severity, owner, next_action, state FROM escalations
       WHERE mission_id = ? AND state != 'resolved' ORDER BY created_at DESC LIMIT 1`,
      missions.current.id,
    )
    missions.current.escalation = esc
      ? { id: esc.id, cause: esc.cause, severity: esc.severity, owner: esc.owner, nextAction: esc.next_action, state: esc.state }
      : null
  }
  return missions
}

function boardBlock(sessionId = '') {
  return withGlobal(() => boardBlockInStore(sessionId))
}

function boardBlockInStore(sessionId = '') {
  // Das Forum gehoert zur Session: mit Session zaehlt nur ihr Bestand,
  // eine neue Session meldet ehrlich null statt das alte Forum.
  const scope = String(sessionId || '')
  const threads = Number(get(
    scope ? 'SELECT COUNT(*) AS n FROM threads WHERE session_id = ?' : 'SELECT COUNT(*) AS n FROM threads',
    ...(scope ? [scope] : []),
  )?.n || 0)
  const open = Number(get(
    scope
      ? `SELECT COUNT(*) AS n FROM threads WHERE status = 'open' AND session_id = ?`
      : `SELECT COUNT(*) AS n FROM threads WHERE status = 'open'`,
    ...(scope ? [scope] : []),
  )?.n || 0)
  const receipts = get(
    `SELECT
       SUM(CASE WHEN r.delivered_at IS NOT NULL THEN 1 ELSE 0 END) AS delivered,
       SUM(CASE WHEN r.fetched_at IS NOT NULL THEN 1 ELSE 0 END) AS fetched,
       SUM(CASE WHEN r.seen_at IS NOT NULL THEN 1 ELSE 0 END) AS seen,
       SUM(CASE WHEN r.answered_at IS NOT NULL THEN 1 ELSE 0 END) AS done,
       SUM(CASE WHEN r.delivered_at IS NOT NULL AND r.fetched_at IS NULL THEN 1 ELSE 0 END) AS pings
     FROM receipts r${scope ? ' JOIN threads t ON t.id = r.thread_id WHERE t.session_id = ?' : ''}`,
    ...(scope ? [scope] : []),
  )
  return {
    threads,
    open,
    pings: receipts.pings || 0,
    delivered: receipts.delivered || 0,
    fetched: receipts.fetched || 0,
    seen: receipts.seen || 0,
    done: receipts.done || 0,
  }
}

// parentId wird fuer den Delegationsgraphen gebraucht: laufende und wartende
// Manager sind sonst als Kante unsichtbar, obwohl der Baum sie kennt.
function stateJobs(sessionId, state) {
  const query = () => all(
    `SELECT id, role, parent_id, started_at FROM jobs_active WHERE state = '${state}'${sessionId ? ' AND session_id = ?' : ''} ORDER BY started_at ASC`,
    ...(sessionId ? [sessionId] : []),
  ).map((row) => ({ id: row.id, role: row.role, parentId: row.parent_id || null, startedAt: row.started_at }))
  if (sessionId) {
    const ws = workspaceOfSession(sessionId)
    return withWorkspace(ws === null ? '' : ws, query)
  }
  const merged = []
  for (const { value } of mapStores(query)) merged.push(...value)
  merged.sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)))
  return merged
}

function heartbeatInfo() {
  try {
    return JSON.parse(get(`SELECT value FROM meta WHERE key = 'manager_heartbeat'`)?.value || 'null')
  } catch {
    return null
  }
}

function jobEntry(j, jobList, model) {
  const raw = jobList.rawJob.get(j.id)
  const taskText = j.task || ''
  return {
    id: j.id,
    role: j.role,
    parentId: j.parentId || null,
    missionId: raw?.mission_id || null,
    revision: raw?.revision ?? null,
    stale: Boolean(raw?.mission_id &&
      Number(raw?.revision ?? 0) < (jobList.missionRevisions.get(raw?.mission_id) || 0)),
    superseded: raw?.superseded_by !== null && raw?.superseded_by !== undefined,
    supersededBy: raw?.superseded_by ?? null,
    acceptance: String(raw?.acceptance || '').slice(0, 200),
    childCount: jobList.childCounts.get(j.id) || 0,
    provider: j.provider || null,
    replacesJobId: j.replacesJobId || null,
    sessionId: j.sessionId || null,
    workspace: j.workspace || null,
    state: j.state,
    // Die Queue sortiert nach priority; ohne das Feld konnte die UI eine
    // gespeicherte Prioritaet nach dem Neuladen nicht anzeigen.
    priority: Number(raw?.priority || 0),
    status: j.status || null,
    exit: j.exit ?? null,
    // Ohne error im Status-Payload kann die UI einen blockierten Job nicht
    // erklaeren; sie zeigte nur "blocked · exit 96" ohne Grund.
    error: j.error || null,
    cancelRequested: Boolean(j.cancelRequested),
    createdAt: j.createdAt,
    finishedAt: j.finishedAt || null,
    threadId: j.threadId || null,
    agentId: j.agentId || null,
    targetAgentKey: j.targetAgentKey || null,
    guildIdentityId: j.guildIdentityId || null,
    key: j.key || null,
    tokens: j.usage?.prompt_tokens || 0,
    completion: j.usage?.completion_tokens || 0,
    promptChars: (j.task || '').length + (j.context || '').length,
    contextBytes: j.contextBytes || 0,
    model: j.model || model.id,
    // Vorschau gekuerzt, aber sichtbar: ohne Ellipse las die UI einen
    // Auftrag als vollstaendig, der mitten im Wort endet. Die Flags
    // sagen der UI ehrlich, dass `task` nur die Vorschau ist — wer den
    // Text editieren will, muss den Volltext per Job-Detail laden,
    // sonst wuerde die Rueckschreibung den Auftrag auf 90 Zeichen
    // kuerzen (Datenverlust, P0 aus der Haertungsanalyse).
    task: taskText.length > 90 ? taskText.slice(0, 90) + '…' : taskText,
    taskTruncated: taskText.length > 90,
    taskLength: taskText.length,
    contextWindow: modelConfig(j.model, j.provider).contextWindow,
    startedAt: j.startedAt || null,
    // Letzte echte Aktivität aus der Zeile (updated_at), sonst null:
    // Die Taxonomie darf "veraltet" nur mit dieser Zeit behaupten.
    lastActivityAt: raw?.updated_at || null,
  }
}
