// Session -> Store: eine Session lebt genau in einem Store (ihrem
// Workspace oder global). Die Aufloesung scannt die Store-Identitaeten per
// Primaerschluessel und merkt sich den Treffer; Loeschen vergisst ihn.
// Ohne Treffer laeuft der Aufruf global, damit die bestehenden Fehler
// (unbekannt, geschlossen, archiviert) unveraendert entstehen.
import { findRowStoreId, withWorkspace } from '../db.mjs'

const cache = new Map()

export function workspaceOfSession(id) {
  const clean = String(id || '').trim()
  if (!clean) return ''
  if (cache.has(clean)) return cache.get(clean)
  const found = findRowStoreId('sessions', 'id', clean)
  if (found !== null) cache.set(clean, found)
  return found
}

export function rememberSessionWorkspace(id, workspaceId) {
  const clean = String(id || '').trim()
  if (clean) cache.set(clean, String(workspaceId || ''))
}

export function forgetSessionWorkspace(id) {
  cache.delete(String(id || '').trim())
}

export function withSessionStore(sessionId, fn) {
  const ws = workspaceOfSession(sessionId)
  return withWorkspace(ws === null ? '' : ws, fn)
}
