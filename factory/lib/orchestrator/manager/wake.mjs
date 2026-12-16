// Weckpfad und Wartezustand des Managers. Der Modul bekommt seinen Pump als
// Hook, damit kein Rueckimport in den Orchestrator entsteht.
import { config, nowIso } from '../../store.mjs'
import { get } from '../../db.mjs'
import { trace } from '../../trace.mjs'
import { saveAgentStatus } from '../../agent-state.mjs'
import { missionContextForJob } from '../../mission.mjs'
import { activeChildren, directChildren, waitRowFor } from '../prompt.mjs'
import { transition } from '../../domain/transitions.mjs'
import { decideLoop } from '../../loop.mjs'
import { managerHooks } from './hooks.mjs'

// Ein wartender Manager belegt keinen Worker. Sobald kein direktes Kind mehr
// aktiv ist, wird er wieder queued und im selben Prozess vom Pump aufgenommen.
export async function wakeParent(parentId, source = 'child_end') {
  if (!parentId) return false
  const parent = get('SELECT id, role, state, agent_id FROM jobs WHERE id = ?', parentId)
  const active = parent?.state === 'waiting' ? activeChildren(parentId) : []
  const step = decideLoop(source, { parentState: parent?.state || null, activeChildren: active.length })
  if (step.action !== 'resume') return false
  if (await deferEmptyHandoff(parent, source)) return false
  // Ein blockierender Review ist kein Ergebnis, das man nur noch einmal liest.
  // Bevor der Manager aufwacht, laeuft die Reparatur an: automatisch nur mit
  // Opt-in oder Schreibrecht im Workspace, sonst als Freigabe-Frage an den
  // Nutzer (Audit: Weg 1 vor Weg 2). Der Parent bleibt `waiting`; sein
  // naechster Resume sieht das Ergebnis. Ohne diesen Schritt war `block`
  // eine Notiz im Prompt.
  try {
    const { queueBlockedRepairs } = await import('../../self-repair.mjs')
    const repair = await queueBlockedRepairs(parentId, { source })
    if (repair) {
      await trace('manager.repair_queued', {
        jobId: parentId,
        role: parent.role,
        repariert: repair.id,
        ersetzt: repair.replacesJobId || null,
        quelle: source,
      })
      setImmediate(managerHooks().pump)
      return false
    }
  } catch (error) {
    // Eine geplatzte Reparatur darf den Resume nicht verhindern; sie ist
    // sichtbar, nicht still.
    await trace('manager.repair_error', { jobId: parentId, fehler: error.message })
  }
  const claimed = transition(parentId, 'resume', { status: null, error: null }, { expectState: 'waiting' })
  if (!claimed.changed) return false
  const agent = parent.agent_id ? get('SELECT * FROM agents WHERE id = ?', parent.agent_id) : null
  if (agent) {
    saveAgentStatus(agent, {
      state: 'working',
      summary: `Manager aus idle geweckt (${source}); Delegationsergebnisse werden geprueft.`,
      openTasks: '[]',
      knownIssues: '[]',
      checked: '[]',
      handoff: 'Kinder sind terminal; Resume laeuft.',
    }, parentId)
  }
  await trace('manager.wake', {
    jobId: parentId,
    role: parent.role,
    agentId: parent.agent_id || null,
    quelle: source,
    kinder: directChildren(parentId).length,
    runde: Number(waitRowFor(parentId)?.rounds) || 0,
  })
  setImmediate(managerHooks().pump)
  return true
}

// Ein Kind, das ohne Contract endet, hat keinen Handoff: kein Ergebnis,
// keine Abnahme, nur einen Fehlversuch. Der schnelle Weckruf wuerde dem
// Manager eine leere Runde geben; sein naechster Turn laeuft ohne Resultat
// in denselben Contract-Fehler (Exit 95), waehrend der Auftrag unerledigt
// bleibt. Der Wartezustand bleibt deshalb stehen; der Heartbeat ist das
// Sicherheitsnetz und weckt ihn mit dem Fehlstand (heartbeat-steps.sweepWaits).
async function deferEmptyHandoff(parent, source) {
  if (!['event.job.end', 'event.manager.wait'].includes(source)) return false
  const undelivered = onlyUndelivered(parent.id)
  if (!undelivered.length) return false
  await trace('manager.wake_deferred', {
    jobId: parent.id,
    role: parent.role,
    quelle: source,
    ohneContract: undelivered.map((child) => `${child.role}:${child.id}`),
  })
  return true
}

// Eine leere Runde ist eine Runde ohne Ergebnis: nur wenn ALLE terminalen
// Kinder ohne Contract endeten, hat der Manager nichts zu lesen. Ein Kind mit
// Contract (auch `blocked`) oder eine bereits laufende Reparatur ist ein
// Handoff und muss den Weckruf nicht verzogern.
function onlyUndelivered(parentId) {
  const terminal = directChildren(parentId).filter((child) =>
    !['queued', 'running', 'waiting'].includes(String(child.state || '')))
  if (!terminal.length) return []
  const undelivered = terminal.filter((child) =>
    ['failed', 'blocked', 'complete_with_errors'].includes(String(child.state || '')) &&
    !child.contract && !child.replaces_job_id)
  return undelivered.length === terminal.length ? undelivered : []
}

export function maxDelegationRounds() {
  return Math.max(0, Math.min(10, Number(config.maxDelegationRounds ?? 3)))
}

export function delegationWaitTimeoutMs() {
  // 0 ist die bewusste Default-Einstellung: "bis erfuellt" heisst nicht
  // "nach 30 Minuten aufgeben". Ein konfigurierter Wert > 0 setzt eine
  // ausdrueckliche Obergrenze fuer haengende Kind-Baeume.
  const value = Number(config.delegationWaitTimeoutMs ?? 0)
  return value > 0 ? Math.max(1000, value) : 0
}

export function markManagerIdle(agent, jobId, round, active = activeChildren(jobId)) {
  if (!agent || agent.state !== 'active') return
  // "Wartet" allein ist keine Auskunft. Der Status nennt jetzt Stufe und die
  // Kinder, auf die tatsaechlich gewartet wird.
  const stageCtx = missionContextForJob(jobId)
  const kinder = active.map((child) => `${child.role}:${child.id}`)
  saveAgentStatus(agent, {
    state: 'idle',
    summary: [
      `Wartet (Runde ${Number(round) || 0})`,
      stageCtx ? `Stufe ${stageCtx.stage}` : null,
      kinder.length ? `aktiv: ${kinder.map((entry) => entry.split(':')[0]).join(', ')}` : 'keine aktiven Kinder',
    ].filter(Boolean).join(' · '),
    openTasks: JSON.stringify(kinder),
    knownIssues: '[]',
    checked: '[]',
    handoff: 'Heartbeat haelt den Manager am Leben; Kind-Ende oder Nutzernachricht weckt ihn.',
  }, jobId)
}
