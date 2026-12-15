// Schritte des Manager-Heartbeats: Warte-Timeout, Idle-Refresh, Board-Zustellung
// und der Meta-Eintrag. Getrennt von `heartbeat.mjs`, damit der Takt dort eine
// lesbare Reihenfolge bleibt und nicht in einem 150-Zeilen-Block verschwindet.
// Keine eigene Wahrheit: jede Regel steht hier genau einmal.
import { all, get, mapStores, run, withGlobal, withWorkspace } from '../db.mjs'
import { nowIso } from '../store.mjs'
import { trace } from '../trace.mjs'
import { saveAgentStatus } from '../agent-state.mjs'
import { activeChildren } from './prompt.mjs'
import { transition } from '../domain/transitions.mjs'
import {
  boardWakeText, delegationWaitTimeoutMs, markManagerIdle, wakeParent,
} from './manager.mjs'

// Wartende Manager in der Reihenfolge ihres Enqueue. Das ist dieselbe Liste,
// die der Heartbeat fuer Timeout, Idle-Status und die Zahl im Meta-Eintrag
// liest.
export function waitingManagers() {
  const rows = []
  for (const { storeId, value } of mapStores(() => all(
    `SELECT j.id, j.role, j.agent_id, j.parent_id, w.rounds, w.waiting_at FROM jobs_active j
       JOIN job_waits w ON w.job_id = j.id
      WHERE j.state = 'waiting' ORDER BY j.created_at ASC`,
  ))) {
    for (const row of value) rows.push({ ...row, _store: storeId })
  }
  return rows
}

// Ein Warte-Timeout ist ein Fehlschlag des Baums, kein stiller Skip. Der Write
// laeuft ueber den Guard; zwischen Snapshot und Write kann der Manager geweckt
// worden sein — dann ist der Timeout gegenstandslos.
export async function expireWaitTimeout(job, active, waitAge, waitTimeout) {
  const at = nowIso()
  const reason = `Delegations-Wartezeit von ${Math.round(waitTimeout / 1000)}s ueberschritten; ${active.length} Kind-Job(s) noch aktiv`
  const blockedNow = transition(job.id, 'block', {
    status: 'blocked', exit: 96, error: reason,
    contract_error: reason, finished_at: at,
  }, { expectState: 'waiting' })
  if (!blockedNow.changed) return false
  run('DELETE FROM job_waits WHERE job_id = ?', job.id)
  const agent = job.agent_id ? withGlobal(() => get('SELECT * FROM agents WHERE id = ?', job.agent_id)) : null
  if (agent && agent.state === 'active') {
    saveAgentStatus(agent, {
      state: 'blocked',
      summary: reason,
      openTasks: JSON.stringify(active.map((child) => `${child.role}:${child.id}`)),
      knownIssues: JSON.stringify([reason]),
      checked: '[]',
      handoff: 'Manager wurde nach Warte-Timeout blockiert; Kinder laufen weiter, der Baum bleibt sichtbar.',
    }, job.id)
  }
  await trace('manager.wait_timeout', { jobId: job.id, role: job.role, aktiv: active.map((child) => child.id), waitAgeMs: waitAge })
  await wakeParent(job.parent_id, 'timeout')
  return true
}

// Ein wartender Manager steht idle und mit "Wartet" im Status. Weicht das ab,
// wird der Status neu gesetzt — aber nur, wenn der Job noch wartet.
export function refreshIdleManager(job) {
  const agent = job.agent_id ? withGlobal(() => get('SELECT * FROM agents WHERE id = ?', job.agent_id)) : null
  const status = job.agent_id ? withGlobal(() => get('SELECT state, summary FROM agent_status WHERE agent_id = ?', job.agent_id)) : null
  if (agent && agent.state === 'active' && (status?.state !== 'idle' || !/wartet/i.test(status?.summary || ''))) {
    if (get('SELECT state FROM jobs WHERE id = ?', job.id)?.state === 'waiting') {
      markManagerIdle(agent, job.id, job.rounds)
    }
  }
}

// Timeout und Idle-Refresh in einem Durchlauf. `timedOut` zaehlt nur die
// Wechsel, die der Guard wirklich geschrieben hat.
export async function sweepWaits() {
  const waiting = waitingManagers()
  let timedOut = 0
  for (const job of waiting) {
    // Timeout, Wake und Idle-Refresh eines Managers gehoeren in seinen Store.
    timedOut += await withWorkspace(job._store || '', async () => {
      const active = activeChildren(job.id)
      const waitAge = job.waiting_at ? Date.now() - new Date(job.waiting_at).getTime() : 0
      const waitTimeout = delegationWaitTimeoutMs()
      if (active.length && waitTimeout > 0 && waitAge > waitTimeout) {
        return (await expireWaitTimeout(job, active, waitAge, waitTimeout)) ? 1 : 0
      }
      // Kein aktives Kind mehr: der schnelle Weckruf ist hier sicher das
      // Sicherheitsnetz. Er greift auch, wenn `wakeParent` ihn fuer ein Kind
      // ohne Contract absichtlich zurueckgestellt hat (`manager.wake_deferred`).
      // Ein leerer Warteplatz ohne Kind ist ein verpasster Resume, kein Warten.
      if (!active.length) {
        await wakeParent(job.id, 'heartbeat')
        return 0
      }
      refreshIdleManager(job)
      return 0
    })
  }
  return { waiting, timedOut }
}

// Gilden-Outjobs im Heartbeat-Takt (Audit: `runGuildOutjob` war ohne
// Aufrufer). Hoecchstens zwei Kompressionen je Sweep; Fehler stehen im
// Ereignisstrom statt den Takt zu kippen. Die Gilde ist global.
export async function sweepGuildOutjobs() {
  try {
    const { runOverdueGuildOutjobs } = await import('../guild.mjs')
    const ran = await withGlobal(() => runOverdueGuildOutjobs({ limit: 2 }))
    return { ran: ran.length }
  } catch (error) {
    await trace('guild.outjob_sweep_error', { fehler: error.message })
    return { ran: 0 }
  }
}

// Ein *laufender* Manager bekommt die Nachricht ueber den stepHook. Ein
// *wartender* hat keinen Loop: er braucht sie in der Inbox plus Wake.
async function deliverToWaitingManager(item, payload, waitingLead, hooks) {
  try {
    const delivered = await withWorkspace(waitingLead._store || '', () => (hooks.messageJob || (async () => { throw new Error('heartbeat: messageJob fehlt') }))(waitingLead.id, {
      body: boardWakeText({ type: item.type }, payload),
      source: 'board',
    }))
    await trace('manager.activity_delivered', {
      jobId: waitingLead.id,
      quelle: item.type,
      threadId: payload.threadId || null,
      woken: delivered.woken,
      eventSeq: item.seq,
    })
    return { delivered: true, activityWake: { id: waitingLead.id, woken: delivered.woken } }
  } catch (error) {
    await trace('manager.activity_wake_error', { type: item.type, fehler: error.message, eventSeq: item.seq })
    return { delivered: false, activityWake: null }
  }
}

// Keine aktive Manager-Kette: die Board-Aktivitaet wird ein eigener Job.
async function enqueueWakeJob(item, payload, session, lead, hooks) {
  try {
    const wakeJob = await (hooks.enqueue || (async () => { throw new Error('heartbeat: enqueue fehlt') }))({
      role: 'orchestrator',
      sessionId: session.id,
      task: `HEARTBEAT-WAKE: Board-Aktivitaet (${item.type}). Pruefe Thread ${payload.threadId || 'unbekannt'} und den offenen Punkt. Delegiere die Arbeit oder melde blocked mit Grund; kein blosser Statusbericht.`,
      context: 'Heartbeat hat eine an den Orchestrator adressierte Board-Aktivitaet erkannt und keine aktive Manager-Kette gefunden.',
    })
    if (lead) saveAgentStatus(lead, {
      state: 'working',
      summary: `Heartbeat-Wake aus Board-Aktivitaet (${item.type}).`,
      openTasks: JSON.stringify([`board:${payload.threadId || 'unbekannt'}`]),
      knownIssues: '[]',
      checked: '[]',
      handoff: 'Wake-Job wurde aus dem Heartbeat enqueued.',
    }, wakeJob.id)
    await trace('manager.activity_wake', { jobId: wakeJob.id, quelle: item.type, threadId: payload.threadId || null, sessionId: session.id, eventSeq: item.seq })
    return { delivered: true, activityWake: wakeJob }
  } catch (error) {
    await trace('manager.activity_wake_error', { type: item.type, fehler: error.message, eventSeq: item.seq })
    return { delivered: false, activityWake: null }
  }
}

// Eine Board-Zustellung. `delivered` sagt, ob der Ping erledigt ist; alles
// andere bleibt in der Pending-Liste des Aufrufers.
export async function deliverBoardWake(item, lead, hooks) {
  let payload = {}
  // Bestand: eine Event-Zeile ohne JSON faellt auf leere Daten; die Zeile selbst bleibt sichtbar.
  try { payload = JSON.parse(item.data || '{}') } catch {}
  const activeLead = mapStores(() => get(`SELECT id FROM jobs_active WHERE role = 'orchestrator' AND state IN ('queued', 'running') LIMIT 1`)).find((hit) => hit.value)?.value || null
  const waitingHit = mapStores(() => get(`SELECT id FROM jobs_active WHERE role = 'orchestrator' AND state = 'waiting' ORDER BY created_at ASC LIMIT 1`)).find((hit) => hit.value)
  const waitingLead = waitingHit ? { ...waitingHit.value, _store: waitingHit.storeId } : null
  const session = mapStores(() => all(`SELECT id, updated_at FROM sessions WHERE state = 'active' ORDER BY updated_at DESC LIMIT 1`))
    .flatMap((hit) => hit.value).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))[0] || null

  if (!activeLead && waitingLead && session) {
    return deliverToWaitingManager(item, payload, waitingLead, hooks)
  }
  if (!activeLead && session) {
    return enqueueWakeJob(item, payload, session, lead, hooks)
  }
  // Parken: aktive Kette oder keine Session. Nur einmal pro Ping tracen,
  // sonst schreibt jeder Tick dieselbe Zeile erneut.
  if (!item.pending) {
    await trace('manager.activity_pending', {
      type: item.type,
      grund: activeLead ? 'aktive Manager-Kette' : 'keine aktive Session',
      eventSeq: item.seq,
    })
  }
  return { delivered: false, activityWake: null }
}

// Offene 96-Bloecke autonom fortsetzen (Respawn-Kette in self-repair.mjs):
// ein eigenstaendiger blockierter Job spawnt seine Fortsetzung selbst,
// statt als Notiz stehenzubleiben. Fehler stehen im Trace, nie still.
export async function sweepOpenContinuations() {
  try {
    const { sweepOpenContinuations: runSweep } = await import('../self-repair.mjs')
    return await runSweep()
  } catch (error) {
    await trace('continuation.sweep_error', { fehler: error.message })
    return { queued: 0 }
  }
}

export function activeManagerCount() {
  return mapStores(() => get(
    `SELECT COUNT(*) AS n FROM jobs_active WHERE role IN ('orchestrator', 'department-manager', 'team-lead') AND state IN ('queued', 'running')`,
  )?.n || 0).reduce((sum, hit) => sum + Number(hit.value || 0), 0)
}

export function writeHeartbeatInfo(info) {
  withGlobal(() => run(
    `INSERT INTO meta(key, value) VALUES ('manager_heartbeat', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    JSON.stringify(info),
  ))
}
