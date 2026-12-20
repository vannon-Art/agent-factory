// Thread-Zustand der UI: Snapshot normalisieren, echte Runtime-Events
// (thread.created/thread.message) anwenden und Kopien fuer die Ansicht liefern.
// Nichts wird erfunden: ungueltige Eintraege werden verworfen, fehlende Threads
// erzwingen einen Resync statt einer stillen Geister-Nachricht.

const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')
const integerOrNull = (value) => (Number.isInteger(value) ? value : null)

function normalizeMessage(raw, fallbackThreadId) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const id = cleanText(raw.id)
  const author = cleanText(raw.author)
  const text = cleanText(raw.text)
  if (!id || !text || (author !== 'user' && author !== 'assistant')) return null
  const status = cleanText(raw.status) === 'error' ? 'error' : 'ok'
  return {
    id,
    threadId: cleanText(raw.threadId) || fallbackThreadId,
    author,
    role: cleanText(raw.role) || (author === 'user' ? 'user' : ''),
    text,
    jobId: cleanText(raw.jobId) || null,
    status,
    createdAt: integerOrNull(raw.createdAt),
  }
}

function normalizeMessages(source, threadId) {
  if (!Array.isArray(source)) return []
  const seen = new Set()
  const messages = []
  for (const raw of source) {
    const message = normalizeMessage(raw, threadId)
    if (!message || seen.has(message.id)) continue
    seen.add(message.id)
    messages.push(message)
  }
  return messages
}

export function normalizeThreads(source) {
  if (!Array.isArray(source)) return []
  const seen = new Set()
  const threads = []
  for (const raw of source) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const id = cleanText(raw.id)
    if (!id || seen.has(id)) continue
    seen.add(id)
    const thread = {
      id,
      title: cleanText(raw.title),
      role: cleanText(raw.role),
      createdAt: integerOrNull(raw.createdAt),
      updatedAt: integerOrNull(raw.updatedAt),
      messages: normalizeMessages(raw.messages, id),
    }
    // Archivzeitpunkt nur setzen, wenn er echt ist; aktive Threads bleiben schlank.
    const archivedAt = integerOrNull(raw.archivedAt)
    if (archivedAt && archivedAt > 0) thread.archivedAt = archivedAt
    threads.push(thread)
  }
  return threads
}

function skipped(state) {
  return { ...state, skipped: (state.skipped || 0) + 1 }
}

function applyCreated(state, event, payload) {
  const threadId = cleanText(payload.threadId) || cleanText(event.threadId)
  const title = cleanText(payload.title)
  const role = cleanText(payload.role)
  if (!threadId || !title || !role) return skipped(state)
  const at = integerOrNull(event.at)
  const threads = Array.isArray(state.threads) ? state.threads : []
  const index = threads.findIndex((thread) => thread.id === threadId)
  if (index >= 0) {
    const existing = threads[index]
    const nextThread = { ...existing, title, role, updatedAt: at ?? existing.updatedAt }
    return { ...state, threads: threads.map((thread, i) => (i === index ? nextThread : thread)) }
  }
  const thread = { id: threadId, title, role, createdAt: at, updatedAt: at, messages: [] }
  return { ...state, threads: [...threads, thread] }
}

function applyMessage(state, event, payload) {
  const threadId = cleanText(payload.threadId) || cleanText(event.threadId)
  const messageId = cleanText(payload.messageId)
  const author = cleanText(payload.author)
  const role = cleanText(payload.role)
  const text = cleanText(payload.text)
  const status = cleanText(payload.status)
  if (!threadId || !messageId || !text || !role || (author !== 'user' && author !== 'assistant') || (status !== 'ok' && status !== 'error')) {
    return skipped(state)
  }
  const threads = Array.isArray(state.threads) ? state.threads : []
  const index = threads.findIndex((thread) => thread.id === threadId)
  if (index < 0) return { ...state, needsResync: true }
  const thread = threads[index]
  if (thread.messages.some((message) => message.id === messageId)) return state
  const at = integerOrNull(event.at)
  const message = {
    id: messageId,
    threadId,
    author,
    role,
    text,
    jobId: cleanText(payload.jobId) || null,
    status,
    createdAt: at,
  }
  const nextThread = { ...thread, updatedAt: at ?? thread.updatedAt, messages: [...thread.messages, message] }
  return { ...state, threads: threads.map((entry, i) => (i === index ? nextThread : entry)) }
}

// Gibt null fuer fremde Events zurueck; der Aufrufer zaehlt sie selbst.
export function applyThreadEvent(state, event, payload) {
  const type = cleanText(event?.type)
  if (type === 'thread.created') return applyCreated(state, event, payload || {})
  if (type === 'thread.message') return applyMessage(state, event, payload || {})
  return null
}

export function listThreads(state) {
  const threads = Array.isArray(state?.threads) ? state.threads : []
  return threads.map((thread) => ({
    ...thread,
    messages: Array.isArray(thread.messages) ? thread.messages.map((message) => ({ ...message })) : [],
  }))
}

export function listThreadMessages(state, threadId) {
  const id = cleanText(threadId)
  if (!id) return []
  const threads = Array.isArray(state?.threads) ? state.threads : []
  const thread = threads.find((entry) => entry.id === id)
  if (!thread || !Array.isArray(thread.messages)) return []
  return thread.messages.map((message) => ({ ...message }))
}
