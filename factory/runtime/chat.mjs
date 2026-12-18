// Chat-Helfer: Eingaben normalisieren, Threads/Nachrichten persistieren und
// erst danach als echte Runtime-Events emittieren. Keine erfundenen Zustaende:
// eine Assistentenantwort ist entweder der Vertragsbericht oder ein benannter
// Fehler aus dem Job-Ergebnis.
import { RuntimeError } from './errors.mjs'

export const THREAD_TITLE_MAX = 120
export const MESSAGE_TEXT_MAX = 4000
export const HISTORY_LIMIT = 20

const isText = (value) => typeof value === 'string' && value.trim().length > 0

export function normalizeThreadTitle(title, role) {
  const fallback = `Thread mit ${String(role ?? '').trim() || 'Rolle'}`
  if (title === undefined || title === null) return fallback
  if (typeof title !== 'string') throw new RuntimeError('thread_invalid', 'Thread-Titel muss ein Text sein')
  const clean = title.trim()
  if (!clean) return fallback
  if (clean.length > THREAD_TITLE_MAX) {
    throw new RuntimeError('thread_invalid', `Thread-Titel ist laenger als ${THREAD_TITLE_MAX} Zeichen`)
  }
  return clean
}

export function normalizeMessageText(text) {
  if (typeof text !== 'string') throw new RuntimeError('message_invalid', 'Nachricht muss ein Text sein')
  const clean = text.trim()
  if (!clean) throw new RuntimeError('message_invalid', 'Nachricht darf nicht leer sein')
  if (clean.length > MESSAGE_TEXT_MAX) {
    throw new RuntimeError('message_invalid', `Nachricht ist laenger als ${MESSAGE_TEXT_MAX} Zeichen`)
  }
  return clean
}

export function createThreadRecord({ store, eventLog, title, role, now, nextId } = {}) {
  const id = typeof nextId === 'function' ? nextId('thread') : undefined
  const thread = store.createThread({ id, title, role, now })
  eventLog.append({
    type: 'thread.created',
    threadId: thread.id,
    payload: { threadId: thread.id, title: thread.title, role: thread.role },
  })
  return thread
}

export function appendThreadMessage({
  store, eventLog, threadId, author, role, text, jobId = null, status = 'ok', now, nextId,
} = {}) {
  const id = typeof nextId === 'function' ? nextId('msg') : undefined
  const message = store.createMessage({ id, threadId, author, role, text, jobId, status, now })
  const payload = {
    threadId: message.threadId,
    messageId: message.id,
    author: message.author,
    role: message.role,
    text: message.text,
    status: message.status,
  }
  if (message.jobId) payload.jobId = message.jobId
  eventLog.append({ type: 'thread.message', threadId: message.threadId, payload })
  return message
}

export function historyForThread(store, threadId, { limit = HISTORY_LIMIT } = {}) {
  const max = Number.isInteger(limit) && limit > 0 ? limit : HISTORY_LIMIT
  return store.listMessages(threadId)
    .slice(-max)
    .map((message) => ({
      role: message.author === 'user' ? 'user' : 'assistant',
      content: message.text,
    }))
}

export function assistantReplyFor(job) {
  const result = job?.result && typeof job.result === 'object' && !Array.isArray(job.result) ? job.result : {}
  const contract = result.contract && typeof result.contract === 'object' && !Array.isArray(result.contract)
    ? result.contract
    : {}
  const summary = isText(contract.summary) ? contract.summary.trim() : ''
  const error = isText(result.error) ? result.error.trim() : ''
  const code = isText(result.code) ? result.code.trim() : ''
  const state = isText(job?.state) ? job.state : 'unbekannt'
  const ok = state === 'complete' || state === 'complete_with_warnings'
  let text = summary
  if (!text && error) text = code ? `Fehler (${code}): ${error}` : `Fehler: ${error}`
  if (!text) text = `Kein Ergebnis (${state})`
  return { text, status: ok ? 'ok' : 'error' }
}
