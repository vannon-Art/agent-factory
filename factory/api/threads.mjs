// Thread-API: Eingaben pruefen, ehrliche Views bauen, Runtime-Fehler auf
// HTTP-Codes abbilden und die Chat-Routen bedienen. Keine erfundenen Felder,
// keine stillen Defaults; Persistenz und Events liegen in der Runtime.
import { HttpError, readJsonBody, requireMethod, sendJson } from './http.mjs'
import { decodeSegment, runtimeErrorToHttp } from './route-helpers.mjs'
import { parseBodyWorkspace, workspaceParam } from './workspaces.mjs'

export const THREAD_TITLE_MAX = 120
export const MESSAGE_TEXT_MAX = 4000

const THREAD_FIELDS = new Set(['title', 'role', 'workspace'])
const MESSAGE_FIELDS = new Set(['text', 'workspace'])

function requireObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'JSON-Objekt erwartet', 'bad_request')
  }
}

function rejectUnknown(body, allowed) {
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) throw new HttpError(400, `unbekanntes Feld: ${key}`, 'bad_request')
  }
}

export function parseThreadInput(body) {
  requireObject(body)
  rejectUnknown(body, THREAD_FIELDS)
  if (typeof body.role !== 'string' || !body.role.trim()) {
    throw new HttpError(400, 'role fehlt', 'bad_request')
  }
  const input = { role: body.role.trim() }
  if (body.title !== undefined) {
    if (typeof body.title !== 'string') {
      throw new HttpError(422, 'title muss ein Text sein', 'thread_invalid')
    }
    const title = body.title.trim()
    if (!title || title.length > THREAD_TITLE_MAX) {
      throw new HttpError(422, `title ist ungueltig (1-${THREAD_TITLE_MAX} Zeichen)`, 'thread_invalid')
    }
    input.title = title
  }
  if (body.workspace !== undefined) input.workspace = parseBodyWorkspace(body.workspace)
  return input
}

export function parseMessageInput(body) {
  requireObject(body)
  rejectUnknown(body, MESSAGE_FIELDS)
  if (typeof body.text !== 'string') {
    throw new HttpError(422, 'text muss ein Text sein', 'message_invalid')
  }
  const text = body.text.trim()
  if (!text || text.length > MESSAGE_TEXT_MAX) {
    throw new HttpError(422, `text ist ungueltig (1-${MESSAGE_TEXT_MAX} Zeichen)`, 'message_invalid')
  }
  const input = { text }
  if (body.workspace !== undefined) input.workspace = parseBodyWorkspace(body.workspace)
  return input
}

export function messageView(message) {
  if (!message || typeof message !== 'object' || Array.isArray(message)) return null
  return {
    id: message.id,
    threadId: message.threadId,
    author: message.author,
    role: message.role,
    text: message.text,
    jobId: message.jobId ?? null,
    status: message.status,
    createdAt: message.createdAt,
  }
}

export function threadView(thread, messages = []) {
  if (!thread || typeof thread !== 'object' || Array.isArray(thread)) return null
  const list = Array.isArray(messages) ? messages : []
  return {
    id: thread.id,
    title: thread.title,
    role: thread.role,
    archivedAt: thread.archivedAt ?? null,
    createdAt: thread.createdAt,
    updatedAt: thread.updatedAt,
    messages: list.map(messageView).filter(Boolean),
  }
}

export function threadsView(threads, loadMessages) {
  const list = Array.isArray(threads) ? threads : []
  const load = typeof loadMessages === 'function' ? loadMessages : () => []
  return list.map((thread) => threadView(thread, load(thread.id))).filter(Boolean)
}

export function threadErrorToHttp(error) {
  const code = String(error?.code || '')
  if (code === 'thread_missing') return new HttpError(404, String(error?.message || 'Thread nicht gefunden'), code)
  if (code === 'thread_exists') return new HttpError(409, String(error?.message || 'Thread existiert bereits'), code)
  if (code === 'message_exists') return new HttpError(409, String(error?.message || 'Nachricht existiert bereits'), code)
  if (code === 'message_invalid') return new HttpError(422, String(error?.message || 'Nachricht ungueltig'), code)
  if (code === 'thread_invalid') return new HttpError(422, String(error?.message || 'Thread ungueltig'), code)
  if (code === 'thread_archived') return new HttpError(409, String(error?.message || 'Thread ist archiviert'), code)
  return runtimeErrorToHttp(error)
}

function messagesOf(ctx, threadId) {
  return ctx.store.listMessages(threadId).map(messageView).filter(Boolean)
}

function threadOrThrow(ctx, threadId) {
  const thread = ctx.store.getThread(threadId)
  if (!thread) throw new HttpError(404, 'Thread nicht gefunden', 'thread_missing')
  return thread
}

export async function handleThreads(req, res, { runtime, url, id, sub, ctxFor, tag, scheduleTick }) {
  const queryWs = workspaceParam(url)
  if (id === undefined) {
    const method = requireMethod(req, ['GET', 'POST'])
    if (method === 'GET') {
      const ctx = ctxFor(queryWs)
      const threads = threadsView(ctx.store.listThreads(), (threadId) => ctx.store.listMessages(threadId))
      sendJson(res, 200, { threads: tag(threads, ctx.id) })
      return
    }
    const input = parseThreadInput(await readJsonBody(req))
    const wsId = input.workspace ?? queryWs
    const target = ctxFor(wsId)
    let thread
    try {
      const payload = { role: input.role }
      if (input.title !== undefined) payload.title = input.title
      if (wsId !== undefined) payload.workspace = target.id
      thread = runtime.createThread(payload)
    } catch (error) {
      throw threadErrorToHttp(error)
    }
    sendJson(res, 201, { thread: tag(threadView(thread, []), target.id) })
    return
  }
  const threadId = decodeSegment(id)
  if (sub === undefined) {
    requireMethod(req, ['GET'])
    const ctx = ctxFor(queryWs)
    const thread = threadOrThrow(ctx, threadId)
    sendJson(res, 200, { thread: tag(threadView(thread, messagesOf(ctx, threadId)), ctx.id) })
    return
  }
  if (sub === 'archive') {
    requireMethod(req, ['POST'])
    const body = await readJsonBody(req)
    requireObject(body)
    rejectUnknown(body, new Set(['archived', 'workspace']))
    if (body.archived !== undefined && typeof body.archived !== 'boolean') {
      throw new HttpError(400, 'archived muss boolesch sein', 'bad_request')
    }
    const wsId = body.workspace !== undefined ? parseBodyWorkspace(body.workspace) : queryWs
    const target = ctxFor(wsId)
    let archivedThread
    try {
      archivedThread = runtime.archiveThread({
        threadId, archived: body.archived !== false,
        ...(wsId !== undefined ? { workspace: target.id } : {}),
      })
    } catch (error) {
      throw threadErrorToHttp(error)
    }
    sendJson(res, 200, { thread: tag(threadView(archivedThread, messagesOf(target, archivedThread.id)), target.id) })
    return
  }
  if (sub !== 'messages') throw new HttpError(404, 'nicht gefunden', 'not_found')
  const method = requireMethod(req, ['GET', 'POST'])
  if (method === 'GET') {
    const ctx = ctxFor(queryWs)
    threadOrThrow(ctx, threadId)
    sendJson(res, 200, { messages: messagesOf(ctx, threadId) })
    return
  }
  const input = parseMessageInput(await readJsonBody(req))
  const wsId = input.workspace ?? queryWs
  const target = ctxFor(wsId)
  let result
  try {
    const payload = { threadId, text: input.text }
    if (wsId !== undefined) payload.workspace = target.id
    result = await runtime.postMessage(payload)
    // Chat-Turns reihen Routine-Laeufe ein; der Tick arbeitet sie im Hintergrund ab.
    if (typeof scheduleTick === 'function') scheduleTick()
  } catch (error) {
    throw threadErrorToHttp(error)
  }
  const thread = result?.thread || threadOrThrow(target, threadId)
  const messages = messagesOf(target, thread.id)
  sendJson(res, 201, {
    thread: tag(threadView(thread, messages), target.id),
    userMessage: messageView(result?.userMessage),
    assistantMessage: messageView(result?.assistantMessage),
    job: tag(result?.job, target.id),
  })
}
