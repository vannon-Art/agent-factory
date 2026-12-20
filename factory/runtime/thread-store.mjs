// Thread- und Nachrichten-Persistenz der Runtime. Eigene Datei, damit
// store.mjs unter dem LOC-Cap bleibt und die Tabellen klar getrennt sind.
import { randomUUID } from 'node:crypto'
import { RuntimeError } from './errors.mjs'

const isText = (value) => typeof value === 'string' && value.trim().length > 0
const AUTHORS = new Set(['user', 'assistant'])
const STATUSES = new Set(['ok', 'error'])

export function toThread(row) {
  if (!row) return null
  return {
    id: row.id,
    title: row.title,
    role: row.role,
    archivedAt: row.archived_at === null || row.archived_at === undefined ? null : Number(row.archived_at),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

export function toMessage(row) {
  if (!row) return null
  return {
    id: row.id,
    threadId: row.thread_id,
    author: row.author,
    role: row.role,
    text: row.text,
    jobId: row.job_id ?? null,
    status: row.status,
    createdAt: Number(row.created_at),
  }
}

export function createThreadStore({ db, clock }) {
  const sql = {
    getThread: db.prepare('SELECT * FROM threads WHERE id = ?'),
    listThreads: db.prepare('SELECT * FROM threads ORDER BY created_at ASC, rowid ASC'),
    insertThread: db.prepare('INSERT INTO threads (id, title, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'),
    touchThread: db.prepare('UPDATE threads SET updated_at = ? WHERE id = ?'),
    archiveThread: db.prepare('UPDATE threads SET archived_at = ?, updated_at = ? WHERE id = ?'),
    deleteThread: db.prepare('DELETE FROM threads WHERE id = ?'),
    deleteMessages: db.prepare('DELETE FROM thread_messages WHERE thread_id = ?'),
    getMessage: db.prepare('SELECT * FROM thread_messages WHERE id = ?'),
    listMessages: db.prepare('SELECT * FROM thread_messages WHERE thread_id = ? ORDER BY created_at ASC, rowid ASC'),
    insertMessage: db.prepare(`INSERT INTO thread_messages
      (id, thread_id, author, role, text, job_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
  }

  function getThread(id) {
    if (!isText(id)) return null
    return toThread(sql.getThread.get(String(id)))
  }

  function listThreads() {
    return sql.listThreads.all().map(toThread)
  }

  function createThread({ id, title, role, now: at } = {}) {
    if (!isText(title) || !isText(role)) {
      throw new RuntimeError('thread_invalid', 'Thread braucht Titel und Rolle')
    }
    const ts = clock(at)
    const threadId = isText(id) ? id.trim() : `thread-${ts.toString(36)}-${randomUUID().slice(0, 6)}`
    if (getThread(threadId)) throw new RuntimeError('thread_exists', `Thread existiert bereits: ${threadId}`)
    sql.insertThread.run(threadId, title.trim(), role.trim(), ts, ts)
    return getThread(threadId)
  }

  // Archivieren setzt archived_at; Wiederherstellen loescht es wieder. Der
  // Thread bleibt lesbar und wird erst nach der Aufbewahrungsfrist geprueft.
  function archiveThread(id, { archived = true, now: at } = {}) {
    const thread = getThread(id)
    if (!thread) throw new RuntimeError('thread_missing', `Thread fehlt: ${id}`)
    const wantArchived = archived !== false
    // Zweimal archivieren aendert nichts: der erste Zeitpunkt bleibt stehen.
    if (Boolean(thread.archivedAt) === wantArchived) return thread
    const ts = clock(at)
    sql.archiveThread.run(wantArchived ? ts : null, ts, String(id))
    return getThread(id)
  }

  // Nur die History-Pipeline loescht einen Chat, nachdem er gelesen wurde.
  function deleteThread(id) {
    const thread = getThread(id)
    if (!thread) throw new RuntimeError('thread_missing', `Thread fehlt: ${id}`)
    sql.deleteMessages.run(String(id))
    sql.deleteThread.run(String(id))
    return { removed: true, id: String(id) }
  }

  function getMessage(id) {
    if (!isText(id)) return null
    return toMessage(sql.getMessage.get(String(id)))
  }

  function listMessages(threadId) {
    if (!isText(threadId) || !getThread(threadId)) {
      throw new RuntimeError('thread_missing', `Thread fehlt: ${threadId}`)
    }
    return sql.listMessages.all(String(threadId)).map(toMessage)
  }

  function createMessage({
    id, threadId, author, role, text, jobId = null, status = 'ok', now: at,
  } = {}) {
    if (!isText(threadId)) throw new RuntimeError('thread_missing', 'Thread-ID fehlt')
    if (!getThread(threadId)) throw new RuntimeError('thread_missing', `Thread fehlt: ${threadId}`)
    if (!AUTHORS.has(author)) throw new RuntimeError('bad_request', `Ungueltiger Autor: ${author}`)
    if (!isText(role) || !isText(text) || !STATUSES.has(status)) {
      throw new RuntimeError('message_invalid', 'Nachricht braucht Rolle, Text und Status ok/error')
    }
    if (jobId !== null && jobId !== undefined && !isText(jobId)) {
      throw new RuntimeError('bad_request', 'jobId muss ein Text oder null sein')
    }
    const ts = clock(at)
    const messageId = isText(id) ? id.trim() : `msg-${ts.toString(36)}-${randomUUID().slice(0, 6)}`
    if (getMessage(messageId)) throw new RuntimeError('message_exists', `Nachricht existiert bereits: ${messageId}`)
    sql.insertMessage.run(
      messageId, String(threadId), author, role.trim(), text.trim(),
      jobId === null || jobId === undefined ? null : jobId.trim(), status, ts,
    )
    sql.touchThread.run(ts, String(threadId))
    return getMessage(messageId)
  }

  return { createThread, getThread, listThreads, archiveThread, deleteThread, createMessage, getMessage, listMessages }
}
