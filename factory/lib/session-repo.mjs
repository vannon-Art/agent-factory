// Sessions sind der persistente Rahmen fuer einen Schwarmlauf: Projekt, Name,
// gewichtete Notizen und ein hartes Byte-Budget. Der Prompt bekommt nur den
// Digest innerhalb dieses Budgets; die Notizen selbst bleiben in SQLite.
//
// Fassade seit dem Schnitt vom 12.12.2026: gleiche Exportnamen wie vorher,
// Koerper nach Verantwortung in lib/session/*. Kein Aufrufer musste angefasst
// werden. Die Reihenfolge der Kanten laeuft nur nach unten
// (model → lifecycle/notes → digest).
export {
  ARCHIVE_RETENTION_DAYS,
  archiveDeadline,
} from './session/model.mjs'
export {
  assertSessionActive,
  assertSessionObjectActive,
  archiveSession,
  boundWorkspace,
  closeSession,
  createSession,
  deleteSession,
  getSession,
  listSessions,
  purgeExpiredSessions,
  restoreSession,
} from './session/lifecycle.mjs'
export {
  readSessionNote,
  recordSessionNote,
} from './session/notes.mjs'
export {
  digestTracePayload,
  parseDigestEvents,
  rebudgetSession,
  sessionDigest,
} from './session/digest.mjs'
export {
  appendSessionMessage,
  listSessionMessages,
} from './session/messages.mjs'
