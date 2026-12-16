#!/usr/bin/env node
// Lokales Gate vor dem Commit. Es liest die offenen Eskalationen der Runtime
// aus dem globalen Store UND aus jedem Workspace-Store (`stores/<id>/factory.db`)
// und blockiert den Commit, wenn ein Fall nicht normalisierbar oder nicht
// geloest ist. Der Push wartet damit nicht auf die CI; der naechste Commit
// traegt den Befund.
//
//   node devtools/gates/commit-gate.mjs              # pruefen (read-only)
//   node devtools/gates/commit-gate.mjs --normalize  # Metadaten normalisieren, dann pruefen
//   node devtools/gates/commit-gate.mjs --resolve <id> --note "Grund"
//
// Normalisieren heisst: fehlender Owner wird orchestrator, ungueltige Severity
// wird normal, cause wird getrimmt. Fehlende Evidenz oder naechste Aktion wird
// nicht erfunden; dann blockiert das Gate mit dem Feldnamen.
//
// Der Scan liest die Dateien direkt, ohne die Runtime zu importieren: der
// Hook darf keine Migration ausloesen und keine DB anlegen. Schreibpfad ist
// nur `--normalize`/`--resolve`, jeweils auf der Datei, die den Fall haelt.
import { DatabaseSync } from 'node:sqlite'
import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_OWNER, escalationProblem, escalationSeverity } from '../../factory/lib/domain/escalation.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = process.argv.slice(2)
const option = (name, fallback = '') => {
  const index = args.indexOf(name)
  return index > -1 && args[index + 1] ? args[index + 1] : fallback
}
const envDb = String(process.env.FACTORY_DB || '').trim()
const envData = String(process.env.FACTORY_DATA_DIR || '').trim()
const configured = Boolean(envDb || envData)
const DB_FILE = envDb
  ? path.resolve(ROOT, envDb)
  : path.join(envData ? path.resolve(ROOT, envData) : path.join(ROOT, 'factory', 'data'), 'factory.db')
const DATA_DIR = path.dirname(DB_FILE)
const STORES_DIR = path.join(DATA_DIR, 'stores')
const normalize = args.includes('--normalize')
const resolveId = option('--resolve')
const note = option('--note')
const asJson = args.includes('--json')

const label = (file) => file === DB_FILE ? 'global' : `stores/${path.basename(path.dirname(file))}`
const files = () => {
  const out = [DB_FILE]
  try {
    for (const entry of readdirSync(STORES_DIR, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const file = path.join(STORES_DIR, entry.name, 'factory.db')
      if (existsSync(file)) out.push(file)
    }
  // Aufraeumen: fehlendes stores/ heisst nur, dass es keine Workspace-DBs gibt.
  } catch {}
  return out
}

function fail(message, code = 1) {
  if (asJson) console.log(JSON.stringify({ ok: false, reason: message }, null, 2))
  else console.error(message)
  process.exit(code)
}

function open(file, write) {
  const db = new DatabaseSync(file, { readOnly: !write })
  if (write) db.exec('PRAGMA busy_timeout = 3000')
  const table = db.prepare("SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'escalations'").get()
  if (!table) {
    db.close()
    throw new Error(`Tabelle escalations fehlt in ${label(file)}`)
  }
  return db
}

function readOpen() {
  const entries = []
  for (const file of files()) {
    if (!existsSync(file)) continue
    const db = open(file, false)
    try {
      const rows = db.prepare(
        `SELECT id, cause, evidence, severity, owner, next_action, created_at
         FROM escalations WHERE state = 'open' ORDER BY created_at`,
      ).all()
      for (const row of rows) {
        entries.push({
          store: label(file),
          id: row.id,
          cause: row.cause,
          evidence: row.evidence,
          severity: row.severity,
          owner: row.owner,
          nextAction: row.next_action,
          problem: String(row.severity || '').trim()
            ? escalationProblem({
              cause: row.cause,
              evidence: row.evidence,
              owner: row.owner,
              nextAction: row.next_action,
              severity: row.severity,
            })
            : 'severity',
        })
      }
    } finally {
      db.close()
    }
  }
  return entries
}

function normalizeAll() {
  for (const file of files()) {
    if (!existsSync(file)) continue
    const db = open(file, true)
    try {
      db.prepare(`UPDATE escalations SET owner = ? WHERE state = 'open' AND (owner IS NULL OR trim(owner) = '')`).run(DEFAULT_OWNER)
      db.prepare(`UPDATE escalations SET severity = 'normal' WHERE state = 'open' AND (severity IS NULL OR trim(severity) = '')`).run()
      const bad = db.prepare(`SELECT id, severity FROM escalations WHERE state = 'open'`).all()
        .filter((row) => escalationSeverity(row.severity) !== row.severity)
      for (const row of bad) db.prepare(`UPDATE escalations SET severity = ? WHERE id = ?`).run(escalationSeverity(row.severity), row.id)
      db.prepare(`UPDATE escalations SET cause = trim(cause) WHERE state = 'open'`).run()
    } finally {
      db.close()
    }
  }
}

function resolveIn(file) {
  const db = open(file, true)
  try {
    const row = db.prepare(`SELECT * FROM escalations WHERE id = ? AND state = 'open'`).get(resolveId)
    if (!row) return false
    const problem = String(row.severity || '').trim()
      ? escalationProblem({
        cause: row.cause,
        evidence: row.evidence,
        owner: row.owner,
        nextAction: row.next_action,
        severity: row.severity,
      })
      : 'severity'
    if (problem) fail(`BLOCK to resolve: ${resolveId} ist nicht normalisierbar (${problem} fehlt). Erst normalisieren.`)
    const changed = db.prepare(`UPDATE escalations SET state = 'resolved', resolved_at = ? WHERE id = ? AND state = 'open'`)
      .run(new Date().toISOString(), resolveId)
    if (Number(changed.changes) !== 1) fail(`Eskalation ${resolveId} wurde nicht geaendert.`)
    console.log(`RESOLVED ${resolveId} (${label(file)}) — ${note}`)
    return true
  } finally {
    db.close()
  }
}

try {
  if (!existsSync(DB_FILE)) {
    // Ein ausdruecklich gesetzter Pfad, der ins Leere zeigt, ist ein Fehler.
    // Ohne Konfiguration darf ein frischer Baum ohne Runtime-DB committen.
    if (configured) fail(`COMMIT GATE: konfigurierte DB fehlt: ${DB_FILE}`, 2)
    if (!asJson) console.log('COMMIT GATE pass — keine Runtime-DB, keine offene Eskalation.')
    else console.log(JSON.stringify({ ok: true, blocked: 0, reason: 'keine DB' }))
    process.exit(0)
  }

  if (normalize) normalizeAll()

  if (resolveId) {
    if (!String(note || '').trim()) fail('Resolve braucht --note mit dem Grund.', 2)
    for (const file of files()) {
      if (!existsSync(file)) continue
      if (resolveIn(file)) process.exit(0)
    }
    fail(`Eskalation ${resolveId} ist nicht offen oder unbekannt.`, 2)
  }

  const entries = readOpen()
  if (!entries.length) {
    if (!asJson) console.log('COMMIT GATE pass — keine offene Eskalation.')
    else console.log(JSON.stringify({ ok: true, blocked: 0 }))
    process.exit(0)
  }
  if (asJson) {
    console.log(JSON.stringify({ ok: false, blocked: entries.length, escalations: entries.map(({ evidence, ...rest }) => rest) }, null, 2))
    process.exit(1)
  }
  console.error(`BLOCK to resolve: ${entries.length} offene Eskalation(en).`)
  for (const entry of entries) {
    const reason = entry.problem ? `nicht normalisierbar: ${entry.problem} fehlt` : `owner=${entry.owner} · next=${entry.nextAction}`
    console.error(`  ${entry.store} · ${entry.id} · ${entry.cause || 'ohne Cause'} · ${reason}`)
  }
  if (entries.some((entry) => entry.problem)) console.error('Erst normalisieren: node devtools/gates/commit-gate.mjs --normalize')
  console.error('Loesen: node devtools/gates/commit-gate.mjs --resolve <id> --note "Grund"')
  process.exit(1)
} catch (error) {
  fail(`COMMIT GATE Fehler: ${error.message}`, 2)
}
