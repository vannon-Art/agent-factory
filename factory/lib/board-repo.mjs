// Board-Persistenz: Threads, Kommentare und Belege. Der Orchestrator bleibt Queue.
import { all, get, run, tx, withGlobal } from './db.mjs'
import { nowIso, newId, config } from './store.mjs'
import { trace } from './trace.mjs'
import { emitEvent } from './events/emit.mjs'
import { threadFromRow } from './records.mjs'
import { parseJson } from './records.mjs'

export async function boardPostIn(input, enqueue) {
  // Das Forum liegt im globalen Store, gehoert aber zur Session: eine neue
  // Session startet mit leerem Forum. Gelesen und geschrieben wird immer
  // global, die Sichtung filtert nach session_id.
  return withGlobal(() => boardPostInStore(input, enqueue))
}

async function boardPostInStore({ author = 'agent', role = null, title, body, mentions = [], sessionId = null }, enqueue) {
  if (!body) throw Object.assign(new Error('body ist Pflicht'), { code: 'bad_request' })
  const wanted = [...new Set(Array.isArray(mentions) ? mentions : [])]
  const cleanSessionId = sessionId ? String(sessionId) : null
  let thread = null
  if (wanted.length && role) {
    // Wiederaufnahme nur im selben Forum: eine Session erbt keine offenen
    // Threads aus einer anderen (sonst waere ihr Forum nicht leer).
    const openThreads = cleanSessionId
      ? all(`SELECT * FROM threads WHERE status = 'open' AND session_id = ?`, cleanSessionId)
      : all(`SELECT * FROM threads WHERE status = 'open' AND session_id IS NULL`)
    thread = openThreads.find((row) =>
      parseJson(row.mentions, []).includes(role),
    )
  }

  let threadId
  const autoReply = []
  tx(() => {
    if (!thread) {
      threadId = newId('thread')
      run(
        'INSERT INTO threads(id, title, author, role, status, mentions, session_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        threadId,
        title || body.slice(0, 60),
        author,
        role,
        'open',
        JSON.stringify(wanted),
        cleanSessionId,
        nowIso(),
      )
      run('INSERT INTO comments(id, thread_id, author, body, created_at) VALUES (?, ?, ?, ?, ?)', newId('c'), threadId, author, body, nowIso())
      emitEvent('board.post', { threadId, author, mentions: wanted, sessionId: cleanSessionId })
    } else {
      threadId = thread.id
      run('INSERT INTO comments(id, thread_id, author, body, created_at) VALUES (?, ?, ?, ?, ?)', newId('c'), threadId, author, body, nowIso())
      emitEvent('board.comment', { threadId, author, body })
    }

    for (const target of wanted) {
      if (target === role) continue
      // Ein Beleg pro Rolle und Thread: erneutes Erwaehnen darf Gelesen/Geantwortet nicht loeschen.
      const info = run(
        `INSERT OR IGNORE INTO receipts(thread_id, role, delivered_at) VALUES (?, ?, ?)`,
        threadId,
        target,
        nowIso(),
      )
      if (info.changes) {
        emitEvent('board.delivered', { threadId, role: target, von: author })
        if (config.boardAutoReply) autoReply.push(target)
      }
    }
  })

  for (const target of autoReply) {
    await enqueue({
      role: target,
      sessionId: cleanSessionId,
      task: `Antworte im Board-Thread "${title || body.slice(0, 60)}" auf den offenen Punkt. Belege mit Pfad:Zeile oder Befund.`,
      context: all('SELECT author, body FROM comments WHERE thread_id = ?', threadId)
        .map((c) => `${c.author}: ${c.body}`)
        .join('\n'),
      threadId,
    })
  }

  return threadFromRow(get('SELECT * FROM threads WHERE id = ?', threadId))
}

export async function commentOnThread(threadId, author, body) {
  return withGlobal(() => commentOnThreadStore(threadId, author, body))
}

async function commentOnThreadStore(threadId, author, body) {
  const thread = threadFromRow(get('SELECT * FROM threads WHERE id = ?', threadId))
  if (!thread) throw Object.assign(new Error('Thread unbekannt'), { code: 'not_found' })
  const hadReceipt = Boolean(thread.receipts[author])
  const at = nowIso()
  tx(() => {
    run('INSERT INTO comments(id, thread_id, author, body, created_at) VALUES (?, ?, ?, ?, ?)', newId('c'), threadId, author, body, at)
    run(
      `INSERT INTO receipts(thread_id, role, delivered_at, fetched_at, seen_at, answered_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(thread_id, role) DO UPDATE SET
         delivered_at = COALESCE(receipts.delivered_at, excluded.delivered_at),
         fetched_at = COALESCE(receipts.fetched_at, excluded.fetched_at),
         seen_at = COALESCE(receipts.seen_at, excluded.seen_at),
         answered_at = excluded.answered_at`,
      threadId,
      author,
      at,
      at,
      at,
      at,
    )
    emitEvent('board.comment', { threadId, author, automatisch: true, body })
    if (hadReceipt) {
      emitEvent('board.answered', { threadId, role: author, body })
    }
  })
  return threadFromRow(get('SELECT * FROM threads WHERE id = ?', threadId))
}

export async function fetchThread(threadId, role) {
  return withGlobal(() => fetchThreadStore(threadId, role))
}

async function fetchThreadStore(threadId, role) {
  const thread = threadFromRow(get('SELECT * FROM threads WHERE id = ?', threadId))
  if (!thread) throw Object.assign(new Error('Thread unbekannt'), { code: 'not_found' })
  const receipt = thread.receipts[role]
  if (!receipt?.deliveredAt) throw Object.assign(new Error(`Keine Zustellung an ${role}`), { code: 'bad_request' })
  run(
    `UPDATE receipts SET fetched_at = COALESCE(fetched_at, ?) WHERE thread_id = ? AND role = ?`,
    nowIso(),
    threadId,
    role,
  )
  await trace('board.fetch', { threadId, role })
  return threadFromRow(get('SELECT * FROM threads WHERE id = ?', threadId))
}

export async function readThread(threadId, role) {
  return withGlobal(() => readThreadStore(threadId, role))
}

async function readThreadStore(threadId, role) {
  const thread = threadFromRow(get('SELECT * FROM threads WHERE id = ?', threadId))
  if (!thread) throw Object.assign(new Error('Thread unbekannt'), { code: 'not_found' })
  const receipt = thread.receipts[role]
  if (!receipt?.deliveredAt) throw Object.assign(new Error(`Keine Zustellung an ${role}`), { code: 'bad_request' })
  const at = nowIso()
  run(
    `UPDATE receipts SET fetched_at = COALESCE(fetched_at, ?), seen_at = COALESCE(seen_at, ?) WHERE thread_id = ? AND role = ?`,
    at,
    at,
    threadId,
    role,
  )
  await trace('board.seen', { threadId, role })
  return threadFromRow(get('SELECT * FROM threads WHERE id = ?', threadId))
}

export async function closeThread(threadId) {
  return withGlobal(() => closeThreadStore(threadId))
}

async function closeThreadStore(threadId) {
  const row = get('SELECT * FROM threads WHERE id = ?', threadId)
  if (!row) throw Object.assign(new Error('Thread unbekannt'), { code: 'not_found' })
  run('UPDATE threads SET status = ?, closed_at = ? WHERE id = ?', 'closed', nowIso(), threadId)
  await trace('board.closed', { threadId })
  return threadFromRow(get('SELECT * FROM threads WHERE id = ?', threadId))
}

export function threads(sessionId = null) {
  return withGlobal(() => threadsStore(sessionId))
}

function threadsStore(sessionId = null) {
  // Mit Session: nur deren Threads (eine neue Session ist leer). Ohne:
  // der globale Bestand wie bisher.
  const scope = sessionId ? String(sessionId) : null
  const rows = scope
    ? all('SELECT * FROM threads WHERE session_id = ? ORDER BY created_at ASC, rowid ASC', scope)
    : all('SELECT * FROM threads ORDER BY created_at ASC, rowid ASC')
  return rows.map(threadFromRow)
}
