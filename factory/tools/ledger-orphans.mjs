// Waisen im Ledger: XP-Zeilen ohne aufloesbaren Job-Beleg.
//
// Seit der Archivierung (12.12.2026) setzt `deleteSession` den Verweis nicht
// mehr auf NULL: der Job bleibt als Archivzeile stehen, `ref_id` loest auf. Eine
// Waise ist deshalb nur noch eine Zeile ohne `ref_id` (Altbestand) oder mit
// einem Verweis auf eine wirklich fehlende Zeile. Dieses Werkzeug zaehlt sie je
// Rolle und Agent; es repariert nichts.
//
// Aufruf: `node factory/tools/ledger-orphans.mjs [--json]`.
import { pathToFileURL } from 'node:url'
import { all } from '../lib/db.mjs'

export function orphanLedgerRows() {
  return all(`
    SELECT l.role, COALESCE(l.agent_id, '') AS agent_id, COUNT(*) AS rows, COALESCE(SUM(l.xp_delta), 0) AS xp
    FROM progression_ledger l
    LEFT JOIN jobs j ON j.id = l.ref_id
    WHERE l.ref_id IS NULL OR j.id IS NULL
    GROUP BY l.role, COALESCE(l.agent_id, '')
    ORDER BY l.role, agent_id
  `).map((row) => ({
    role: String(row.role),
    agentId: String(row.agent_id || ''),
    rows: Number(row.rows),
    xp: Number(row.xp),
  }))
}

export function orphanLedgerSummary(rows = orphanLedgerRows()) {
  return rows.reduce((sum, row) => ({ rows: sum.rows + row.rows, xp: sum.xp + row.xp }), { rows: 0, xp: 0 })
}

export function formatOrphanLedger(rows = orphanLedgerRows()) {
  const lines = ['role\tagent_id\tzeilen\txp_delta']
  for (const row of rows) lines.push(`${row.role}\t${row.agentId || '-'}\t${row.rows}\t${row.xp}`)
  const total = orphanLedgerSummary(rows)
  lines.push(`gesamt\t-\t${total.rows}\t${total.xp}`)
  return lines.join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rows = orphanLedgerRows()
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ rows, total: orphanLedgerSummary(rows) }, null, 2))
  } else {
    console.log(formatOrphanLedger(rows))
  }
}
