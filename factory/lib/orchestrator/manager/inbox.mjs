// Nutzerkanal in einen Job: ein wartender Manager hat keinen LLM-Loop.
// Nachrichten werden deshalb persistiert und beim naechsten Resume als eigene
// User-Message zugestellt.
import { all, run, tx } from '../../db.mjs'
import { nowIso } from '../../store.mjs'

export function inboxRows(jobId) {
  return all(
    `SELECT id, source, body, kind, created_at FROM job_inbox
      WHERE job_id = ? AND consumed_at IS NULL ORDER BY created_at ASC, rowid ASC LIMIT 20`,
    jobId,
  )
}

export function consumeInbox(rows) {
  if (!rows.length) return
  const at = nowIso()
  tx(() => {
    for (const row of rows) run('UPDATE job_inbox SET consumed_at = ? WHERE id = ?', at, row.id)
  })
}

export function inboxTextFrom(rows) {
  const text = rows
    .map((row) => `[${row.kind || 'info'} · ${row.source} · ${row.created_at}] ${String(row.body || '').slice(0, 4000)}`)
    .join('\n\n')
  // Nur eine Scope-/Korrektur-Eingabe aendert den Auftrag. Eine Information
  // ist keine stillschweigende Neuplanung; "Entscheidung" gehoert dem Nutzer
  // und wird nicht als Auftrag umgedeutet.
  const scope = rows.some((row) => ['scope', 'correction'].includes(row.kind))
  const hint = scope
    ? 'Behandle die Scope-/Korrektur-Eingabe als verbindliche Aenderung. Wenn der Auftrag dadurch anders ist, delegiere neu statt den alten Auftrag zu wiederholen.'
    : 'Ordne die Nachricht ihrer Klasse zu. Aendere den Auftrag nur, wenn die Klasse scope oder correction ist.'
  return `NACHRICHT VOM NUTZER (waehrend der Delegation eingegangen):\n${text}\n\n${hint}`
}

// Konsumiert sofort: gedacht fuer den Schritt-Hook, wo der Lauf bereits laeuft.
// skipIds sind Nachrichten, die die Prompt-Assembly in dieser Runde schon
// zugestellt hat. Ohne diese Sperre las der erste Schritt-Hook dieselben
// unkonsumierten Zeilen noch einmal und haengte den Text doppelt an.
export function inboxNote(jobId, skipIds = null) {
  const rows = inboxRows(jobId).filter((row) => !skipIds?.has(row.id))
  if (!rows.length) return null
  consumeInbox(rows)
  return inboxTextFrom(rows)
}
