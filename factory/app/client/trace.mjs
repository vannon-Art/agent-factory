// Reine Helfer fuer Traceability und ehrliche Hinweise: doppelte Thread-Liste
// vermeiden, Fehler-Notices von Erfolgs-Notices trennen und Event-Korrelation
// nur aus echten Event-Feldern lesen. Keine erfundenen IDs oder Zustaende.
const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export function railThreadsVisible(tab) {
  const key = cleanText(tab).toLowerCase()
  return key !== 'chat'
}

const ERROR_NOTICE_PATTERN = /nicht ladbar|nicht angelegt|nicht angewendet|nicht erstellt|nicht geladen|fehlgeschlagen|fehler/i

export function noticeTone(text) {
  const value = cleanText(text)
  return value && ERROR_NOTICE_PATTERN.test(value) ? 'error' : 'info'
}

export function noticeRetryable(text) {
  const value = cleanText(text)
  return Boolean(value) && !/^Workspaces nicht ladbar/i.test(value)
}

const TOKEN_NOTICE_PATTERN = /nicht autorisiert|401|unauthorized|token fehlt/i

export function noticeNeedsToken(text) {
  const value = cleanText(text)
  return Boolean(value) && TOKEN_NOTICE_PATTERN.test(value)
}

export function graphErrorFromNotice(text) {
  const value = cleanText(text)
  return value && /^(Snapshot|Ereignisstrom|Graph) nicht ladbar/i.test(value) ? value : ''
}

export function eventCorrelation(event) {
  if (!isRecord(event)) return { jobId: null, threadId: null }
  const payload = isRecord(event.payload) ? event.payload : {}
  const jobId = cleanText(event.jobId) || cleanText(payload.jobId) || null
  const threadId = cleanText(event.threadId) || cleanText(payload.threadId) || null
  return { jobId, threadId }
}
