// Schema-Freeze: eine Wahrheit fuer frische und bestehende Datenbanken.
//
// Das DDL in schema.mjs ist der Vertrag. migrate.mjs darf nur additiv
// nachziehen, was einer Bestands-DB fehlt. Dieser Test baut beides und
// vergleicht die Spaltenmengen — inklusive der Spalten, die vorher nur als
// ensureColumn existierten.
import { DatabaseSync } from 'node:sqlite'
import { applySchema } from '../lib/db/schema.mjs'
import { migrate } from '../lib/db/migrate.mjs'

const NEW_COLUMNS = {
  jobs: [
    'mission_id', 'revision', 'trigger', 'acceptance', 'expected_result',
    'priority', 'depends_on', 'batch_id', 'lease_until', 'state_version',
    'dedupe_key', 'parent_id', 'session_id', 'workspace', 'approvals',
    'cancel_requested', 'archived_at',
  ],
  missions: ['scope', 'acceptance', 'revision', 'stall_at', 'replan_pending', 'release_attempts'],
  mission_stages: ['report', 'started_at'],
  events: ['status', 'attempts', 'next_at', 'handler', 'dedupe_key', 'correlation_id'],
  session_notes: ['source', 'trust', 'revision', 'archived_at'],
}

const NEW_TABLES = ['mission_steps', 'mission_revisions', 'escalations', 'batches', 'workspace_locks', 'recoveries']
const NEW_INDEXES = ['jobs_mission_rev', 'jobs_queue', 'jobs_dedupe', 'events_outbox']

const columns = (db, table) =>
  db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name).sort()
const tableNames = (db) =>
  db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all()
    .map((r) => r.name).sort()
const indexNames = (db) =>
  db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%'").all()
    .map((r) => r.name).sort()

const results = []
const check = (name, faults, detail = '') => {
  results.push({ name, ok: faults.length === 0, faults, detail })
}

// --- 1. Frische Datenbank -------------------------------------------------
const fresh = new DatabaseSync(':memory:')
applySchema(fresh)
migrate(fresh, false)
const freshTables = tableNames(fresh)
const freshColumns = Object.fromEntries(freshTables.map((t) => [t, columns(fresh, t)]))
const freshIndexes = indexNames(fresh)

check('fresh.tables', NEW_TABLES.filter((t) => !freshTables.includes(t)).map((t) => `Tabelle fehlt: ${t}`))
check('fresh.columns', Object.entries(NEW_COLUMNS).flatMap(([t, cols]) =>
  cols.filter((c) => !(freshColumns[t] || []).includes(c)).map((c) => `${t}.${c} fehlt`)))
check('fresh.indexes', NEW_INDEXES.filter((i) => !freshIndexes.includes(i)).map((i) => `Index fehlt: ${i}`))

// --- 2. Bestands-Datenbank simulieren ------------------------------------
// Frisch bauen, dann genau die neuen Spalten und Indizes entfernen. Damit
// entspricht der Zustand dem einer Installation vor dem Control-Plane-Schnitt.
const legacy = new DatabaseSync(':memory:')
applySchema(legacy)
for (const index of NEW_INDEXES) legacy.exec(`DROP INDEX IF EXISTS ${index}`)
for (const [table, cols] of Object.entries(NEW_COLUMNS)) {
  for (const column of cols) legacy.exec(`ALTER TABLE ${table} DROP COLUMN ${column}`)
}
migrate(legacy, true)
const legacyTables = tableNames(legacy)
const legacyColumns = Object.fromEntries(legacyTables.map((t) => [t, columns(legacy, t)]))

const missingTables = freshTables.filter((t) => !legacyTables.includes(t))
check('migrate.tables', missingTables.map((t) => `Tabelle fehlt nach Migration: ${t}`))
const columnFaults = []
for (const table of freshTables) {
  const want = freshColumns[table]
  const have = legacyColumns[table] || []
  for (const column of want) {
    if (!have.includes(column)) columnFaults.push(`${table}.${column} fehlt nach Migration`)
  }
  for (const column of have) {
    if (!want.includes(column)) columnFaults.push(`${table}.${column} existiert nur in der Bestands-DB`)
  }
}
check('migrate.columns', columnFaults)
check('migrate.indexes', NEW_INDEXES.filter((i) => !indexNames(legacy).includes(i)).map((i) => `Index fehlt nach Migration: ${i}`))

// --- 3. Idempotenz --------------------------------------------------------
let idempotent = true
try {
  migrate(legacy, true)
  migrate(legacy, true)
} catch (error) {
  idempotent = false
  check('migrate.idempotent', [`zweiter Lauf wirft: ${error.message}`])
}
if (idempotent) check('migrate.idempotent', [])

// --- 4. Dedupe ist eine DB-Garantie, keine App-Hoffnung -------------------
const dedupeFaults = []
const insert = (id, dedupe) => fresh.prepare(
  "INSERT INTO jobs(id, role, task, state, created_at, dedupe_key) VALUES (?, 'editor', 't', 'queued', '2026-12-06T00:00:00Z', ?)",
).run(id, dedupe)
try {
  insert('job-a', 'handoff-1')
  insert('job-b', 'handoff-1')
  dedupeFaults.push('zweiter Job mit gleichem dedupe_key wurde akzeptiert')
} catch (error) {
  if (!/UNIQUE/i.test(String(error.message))) dedupeFaults.push(`falscher Fehler: ${error.message}`)
}
try {
  insert('job-c', null)
  insert('job-d', null)
} catch (error) {
  dedupeFaults.push(`NULL-dedupe_key kollidiert unerwartet: ${error.message}`)
}
check('index.dedupe_unique', dedupeFaults)

// --- Ausgabe --------------------------------------------------------------
let failed = 0
for (const result of results) {
  if (result.ok) {
    console.log(`PASS  ${result.name}${result.detail ? ` — ${result.detail}` : ''}`)
  } else {
    failed += 1
    console.log(`FAIL  ${result.name}`)
    for (const fault of result.faults) console.log(`      ${fault}`)
  }
}
console.log(`\nSchema-Freeze: ${results.length - failed}/${results.length} PASS`)
process.exit(failed === 0 ? 0 : 1)
