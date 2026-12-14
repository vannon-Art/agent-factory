// Ein verwaister Tool-Call ist ein Protokollfehler der Nachrichtenliste, die
// wir selbst gebaut haben — nicht der Auftrag und nicht das Modell. Der
// Provider antwortet dann mit HTTP 400 und:
//   "No function call found for function call output with call_id 'call_...'"
// Also: ein Tool-Ergebnis ohne den zugehoerigen Aufruf in der Historie (typisch
// nach einer Verdichtung, die die Assistant-Nachricht entfernt hat).
//
// Die Reparatur ist genau eine: die verwaisten Tool-Nachrichten entfernen und
// denselben Request erneut senden. Vorher endete dieser 400 als harter
// Job-Fehler (Exit 89, `bad_request`) — der Job starb an einer Nachricht, die
// er selbst nicht mehr braeuchte.
const ORPHAN_PATTERNS = [
  /no function call found for function call output/i,
  /function call output with call_id/i,
  /tool_call_id[^.]{0,40}(not found|unknown|missing)/i,
]

export const ORPHAN_TOOL_CALL = 'orphan_tool_call'

// Nur die Status, in denen der Provider die Nachrichtenliste ablehnt. Ein 401
// mit diesem Text waere eine Ablehnung des Schluessels, kein Protokollfehler.
const BAD_REQUEST_STATUS = new Set([400, 404, 422])

export function isOrphanToolCallError(status, body) {
  if (!BAD_REQUEST_STATUS.has(Number(status))) return false
  const text = String(body || '')
  return ORPHAN_PATTERNS.some((pattern) => pattern.test(text))
}

// Entfernt jede Tool-Nachricht, deren `tool_call_id` in der Historie keinen
// Aufruf hat. Die Reihenfolge bleibt erhalten, die Liste wird an Ort und Stelle
// geaendert (derselbe Array-Verweis, den der Aufrufer weiterliest).
export function repairOrphanToolMessages(messages) {
  const removed = []
  if (!Array.isArray(messages)) return { changed: false, removed }
  const seen = new Set()
  for (let i = 0; i < messages.length; i += 1) {
    const message = messages[i]
    if (!message) continue
    if (message.role === 'assistant') {
      for (const call of message.tool_calls || []) {
        if (call?.id) seen.add(String(call.id))
      }
      continue
    }
    if (message.role !== 'tool') continue
    const id = String(message.tool_call_id || '')
    if (id && seen.has(id)) continue
    removed.push(id || '(ohne id)')
    messages.splice(i, 1)
    i -= 1
  }
  return { changed: removed.length > 0, removed }
}

// Genau eine Bereinigung je Nachrichtenliste: nach der Reparatur darf derselbe
// Fehler nicht in einer Endlosschleife erneut reparieren.
const repairedLists = new WeakSet()

export function repairOrphansOnce(messages) {
  if (!Array.isArray(messages) || repairedLists.has(messages)) return { changed: false, removed: [], before: true }
  repairedLists.add(messages)
  return repairOrphanToolMessages(messages)
}
