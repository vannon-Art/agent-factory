// Delegations- und Weckpfad: was ein Manager tut, waehrend er keinen Worker
// belegt. Der Modul bekommt Zustand und Ausgaenge als Hooks, damit kein
// Rueckimport in den Orchestrator entsteht.
//
// Fassade: die Koerper liegen in `orchestrator/manager/*`. Die Exportnamen sind
// unveraendert, es gibt kein `export *`; die Kanten laufen nur nach unten
// (hooks → handoff/wake/inbox/children → activity → board-wakes).
export { configureManager } from './manager/hooks.mjs'
export { HANDOFF_VERSION, buildHandoff, renderHandoff, delegationHandoff, resumeNote } from './manager/handoff.mjs'
export { wakeParent, maxDelegationRounds, delegationWaitTimeoutMs, markManagerIdle } from './manager/wake.mjs'
export { inboxRows, consumeInbox, inboxTextFrom, inboxNote } from './manager/inbox.mjs'
export { effectiveFailures, effectiveOpen, childFailureReason, openChildReason } from './manager/children.mjs'
export { boardWakeText, isAgentAuthor, WAKE_TYPES, wakesManager, recentManagerActivity } from './manager/activity.mjs'
export { pendingBoardWakes, pendingBoardWake, setPendingBoardWake, drainBoardWakes } from './manager/board-wakes.mjs'
