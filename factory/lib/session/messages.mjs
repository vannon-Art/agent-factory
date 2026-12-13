// Der Direktkanal einer Session: Verlauf, kein Prompt-Digest. Die Nachrichten
// werden vollstaendig und in Reihenfolge geliefert; meta traegt Lane, Modell
// und Usage als JSON.
import { all, get, run } from '../db.mjs'
import { newId, nowIso } from '../store.mjs'
import { withSessionStore } from './store-resolve.mjs'

export function appendSessionMessage(input = {}) {
  return withSessionStore(input?.sessionId, () => appendSessionMessageInStore(input))
}

function appendSessionMessageInStore({ sessionId, role, body, meta = {} } = {}) {
  if (!sessionId || !get('SELECT 1 AS x FROM sessions WHERE id = ?', sessionId)) return null
  const text = String(body || '')
  if (!text) return null
  const id = newId('msg')
  const at = nowIso()
  run(
    'INSERT INTO session_messages(id, session_id, role, body, meta, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    id, sessionId, String(role || 'assistant'), text.slice(0, 60000), JSON.stringify(meta || {}).slice(0, 20000), at,
  )
  return { id, sessionId, role, body: text, meta, createdAt: at }
}

export function listSessionMessages(sessionId, limit = 200) {
  return withSessionStore(sessionId, () => listSessionMessagesInStore(sessionId, limit))
}

function listSessionMessagesInStore(sessionId, limit = 200) {
  return all(
    'SELECT * FROM session_messages WHERE session_id = ? ORDER BY created_at ASC, rowid ASC LIMIT ?',
    sessionId, Math.max(1, Math.min(1000, Number(limit) || 200)),
  ).map((row) => {
    let meta = {}
    // Bestand: eine kaputte meta-Spalte faellt auf {}; die Sitzung bleibt lesbar.
    try { meta = JSON.parse(row.meta || '{}') } catch {}
    return {
      id: row.id,
      sessionId: row.session_id,
      role: row.role,
      body: row.body,
      meta,
      createdAt: row.created_at,
    }
  })
}
