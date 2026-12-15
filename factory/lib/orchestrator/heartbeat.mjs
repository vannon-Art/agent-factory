// Heartbeat des Managers: Keepalive, Outbox-Zustellung und Warte-Timeout. Er
// ist kein zweiter Wecker; der einzige Kind-End-Wake liegt in der Outbox.
// Die Schritte selbst liegen in `heartbeat-steps.mjs`; hier steht nur die
// Reihenfolge eines Takts.
import { trace } from '../trace.mjs'
import { purgeExpiredSessions } from '../session-repo.mjs'
import { dispatchPending } from '../events/dispatcher.mjs'
// Registriert die Handler (job.end, daemon.recover). Import mit Nebenwirkung,
// weil der Dispatcher keine zweite Registry-Datei braucht.
import '../events/handlers.mjs'
import { drainBoardWakes, pendingBoardWake, recentManagerActivity } from './manager.mjs'
import { activeManagerCount, deliverBoardWake, sweepGuildOutjobs, sweepOpenContinuations, sweepWaits, writeHeartbeatInfo } from './heartbeat-steps.mjs'

// Ein begrenzter Outbox-Lauf fuer Aufrufer, die den Weckruf nicht bis zum
// naechsten Heartbeat liegen lassen wollen (Manager-Wait, Init-Recovery).
export async function dispatchOutbox(ctx = {}) {
  return dispatchPending({ limit: 200, ctx })
}

export async function managerHeartbeat(lead, hooks = {}) {
  // Die Archivfrist ist eine Lebenszyklus-Aufgabe, kein UI-Aufraeumen. Der
  // Heartbeat laeuft auch dann, wenn niemand die Session-Liste oeffnet.
  // Aufraeumen: ein Fehler in der Frist-Bereinigung darf den Tick nicht anhalten.
  try { purgeExpiredSessions() } catch {}
  // Outbox zuerst: ein liegengelassenes job.end oder ein Neustart-Report wird
  // zugestellt, bevor der Tick den Zustand liest. Der Dispatcher ist bounded,
  // damit der Heartbeat nicht selbst zur Warteschlange wird.
  const wakeCounter = { count: 0 }
  await dispatchPending({ limit: 20, ctx: { messageJob: hooks.messageJob, enqueue: hooks.enqueue, lead, wakeCounter } })

  const activity = recentManagerActivity()
  const { waiting, timedOut } = await sweepWaits()
  await sweepGuildOutjobs()
  await sweepOpenContinuations()
  const woken = wakeCounter.count

  // Board-Wakes: ALLE adressierten Pings des Batches, nicht nur der erste.
  // Vorher wurde pro Tick genau eine Zeile verarbeitet und der Cursor danach
  // auf die neueste gelesene seq gesetzt — zwei Pings in einem Tick hiessen:
  // der zweite war dauerhaft weg. Jetzt laeuft die Liste durch, und was nicht
  // zugestellt werden konnte, bleibt als Pending-Liste erhalten.
  let activityWake = null
  const drained = await drainBoardWakes(activity, async (item) => {
    const deliveredNow = await deliverBoardWake(item, lead, hooks)
    if (deliveredNow.activityWake) activityWake = deliveredNow.activityWake
    return deliveredNow.delivered
  })

  const info = {
    at: hooks.heartbeatAt ? hooks.heartbeatAt() : null,
    orchestrator: lead?.id || null,
    orchestratorState: lead?.state || null,
    activity: activity.rows.length,
    lastActivityAt: activity.rows.at(-1)?.at || null,
    waiting: waiting.length,
    woken,
    timedOut,
    activityWake: activityWake?.id || null,
    boardPending: pendingBoardWake()?.seq || null,
    boardDelivered: drained.delivered,
    boardParked: drained.remaining,
    activeManagers: activeManagerCount(),
  }
  writeHeartbeatInfo(info)
  // Den Cursor schreibt drainBoardWakes: es weiss, was zugestellt wurde und
  // was parkt. Ein zweiter Schreiber hier waere eine zweite Wahrheit.
  if (woken || activity.rows.length) {
    await trace('manager.heartbeat', info)
  }
  return info
}
