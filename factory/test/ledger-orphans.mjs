// Archivierung der Sessions: der Job bleibt stehen, die XP-Zeile behaelt ihren
// Beleg. Der Test legt eine Session mit zwei Ledger-Zeilen an, loescht sie und
// prueft beides — die Aufloesung ueber `ref_id` und die aktive Lesemenge
// `jobs_active`. Die Waisen-Zaehlung des Werkzeugs muss 0 melden; echte Waisen
// (ref_id NULL oder Verweis ins Leere) muss sie weiter finden. Eigene Temp-DB,
// kein Netz, kein Daemon.
import path from 'node:path'
import { mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.ledger-orphans')
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))

let failed = 0
let closeDb = () => {}
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

try {
  const db = await import('../lib/db.mjs')
  const repo = await import('../lib/session-repo.mjs')
  const { formatOrphanLedger, orphanLedgerRows, orphanLedgerSummary } = await import('../tools/ledger-orphans.mjs')
  closeDb = db.closeDb
  const { get, run } = db

  ok('ledger.no_orphans_in_empty_db', orphanLedgerRows().length === 0 && orphanLedgerSummary().rows === 0)

  const session = repo.createSession({ name: 'Waisenprobe', project: 'probe' })
  const at = new Date().toISOString()
  run(
    "INSERT INTO jobs(id, role, task, state, session_id, created_at) VALUES ('job-orphan', 'editor', 'x', 'complete', ?, ?)",
    session.id,
    at,
  )
  // Eine Zeile mit Agent, eine ohne: die Gruppierung muss beide zeigen.
  run(
    "INSERT INTO progression_ledger(source_key, agent_id, role, category, outcome, reason, ref_id, xp_delta, created_at) VALUES ('orphan-1', 'agent-a', 'editor', 'job', 'complete', 'probe', 'job-orphan', 7, ?)",
    at,
  )
  run(
    "INSERT INTO progression_ledger(source_key, role, category, outcome, reason, ref_id, xp_delta, created_at) VALUES ('orphan-2', 'editor', 'job', 'complete', 'probe', 'job-orphan', 3, ?)",
    at,
  )
  ok('ledger.attached_rows_are_not_orphans', orphanLedgerRows().length === 0)

  repo.deleteSession(session.id)

  const archived = get("SELECT archived_at, state FROM jobs WHERE id = 'job-orphan'")
  ok('delete.archives_job',
    Boolean(archived) && Boolean(archived.archived_at) && archived.state === 'complete',
    JSON.stringify(archived || null))
  ok('delete.session_row_gone', !get('SELECT id FROM sessions WHERE id = ?', session.id))
  const refs = db.all("SELECT source_key, ref_id FROM progression_ledger WHERE source_key IN ('orphan-1', 'orphan-2') ORDER BY source_key")
  ok('delete.keeps_ref_id',
    refs.length === 2 && refs.every((row) => row.ref_id === 'job-orphan'),
    JSON.stringify(refs))
  ok('delete.ledger_resolves_over_archive',
    Number(get("SELECT COUNT(*) AS n FROM progression_ledger l JOIN jobs j ON j.id = l.ref_id WHERE l.source_key IN ('orphan-1', 'orphan-2')")?.n) === 2)

  const rows = orphanLedgerRows()
  const summary = orphanLedgerSummary(rows)
  ok('ledger.archive_creates_no_orphans',
    rows.length === 0 && summary.rows === 0 && summary.xp === 0,
    JSON.stringify(rows))
  ok('ledger.ref_points_to_archive',
    Number(get("SELECT COUNT(*) AS n FROM progression_ledger WHERE ref_id = 'job-orphan'")?.n) === 2 &&
    Boolean(get("SELECT id FROM jobs WHERE id = 'job-orphan'")),
    'Job archiviert, ref_id bleibt')

  // Zentrale Grenze: die aktive Lesemenge sieht den archivierten Job nicht, die
  // Historie eines einzelnen Jobs bleibt lesbar.
  ok('active.view_hides_archived',
    !get("SELECT id FROM jobs_active WHERE id = 'job-orphan'"),
    'jobs_active blendet die Archivzeile aus')
  ok('history.read_by_id_works',
    Boolean(get("SELECT task FROM jobs WHERE id = 'job-orphan'")))

  // Altbestand ohne Markierung verhaelt sich wie vorher: sichtbar in `jobs` und
  // in `jobs_active`, also normal nutzbar.
  run(
    "INSERT INTO jobs(id, role, task, state, session_id, created_at) VALUES ('job-legacy', 'editor', 'alt', 'complete', NULL, ?)",
    at,
  )
  ok('active.legacy_job_visible',
    Boolean(get("SELECT id FROM jobs_active WHERE id = 'job-legacy'")) &&
    !get("SELECT archived_at FROM jobs WHERE id = 'job-legacy'").archived_at)

  // Das Werkzeug darf nicht blind sein: eine echte Waise (ref_id NULL) und ein
  // Verweis ins Leere muessen weiter zaehlen.
  run(
    "INSERT INTO progression_ledger(source_key, agent_id, role, category, outcome, reason, ref_id, xp_delta, created_at) VALUES ('orphan-null', 'agent-a', 'editor', 'job', 'complete', 'alt', NULL, 7, ?)",
    at,
  )
  run(
    "INSERT INTO progression_ledger(source_key, role, category, outcome, reason, ref_id, xp_delta, created_at) VALUES ('orphan-gone', 'editor', 'job', 'complete', 'alt', 'job-gone', 3, ?)",
    at,
  )
  const realRows = orphanLedgerRows()
  const realSummary = orphanLedgerSummary(realRows)
  ok('ledger.still_counts_real_orphans',
    realRows.length === 2 && realSummary.rows === 2 && realSummary.xp === 10,
    JSON.stringify(realRows))
  ok('ledger.groups_agent_and_sum',
    realRows.find((row) => row.agentId === 'agent-a')?.xp === 7 &&
    realRows.find((row) => row.agentId === '')?.xp === 3 &&
    formatOrphanLedger(realRows).endsWith('gesamt\t-\t2\t10'),
    `xp=${realSummary.xp}`)
} catch (error) {
  failed += 1
  console.log(`FAIL  unerwartet — ${error.stack || error.message}`)
} finally {
  closeDb()
}

await rm(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
if (failed) process.exit(1)
console.log('Ledger-Waisen gruen')
