// Gate 0 und Gate 0.5 als Test, nicht als Behauptung:
// - Inventar existiert, jede Zeile zeigt auf eine Datei, Bytes und Zeilen passen.
// - Keine Testkette haengt an den alten Doku-Pfaden.
// - Jede registrierte Suite hat ihr Skript; jedes npm-Node-Ziel existiert.
// - Die Haupt-DB und jeder vorhandene Workspace-Store bestehen
//   `integrity_check` und `foreign_key_check`.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NATIVE_SUITES } from './suites.mjs'
import { EXPERIMENTAL_IDS } from '../shared/gate-policy.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel))
const text = (rel) => read(rel).toString('utf8')

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

// ---------------------------------------------------------------- Gate 0
const csv = text('INVENTAR.csv').trim().split(/\r?\n/)
const rows = csv.slice(1).map((line) => {
  const match = line.match(/^"([^"]*)","([^"]*)","(\d+)","(\d+)","([^"]*)","(.*)"$/)
  return match ? { path: match[1], bytes: Number(match[3]), lines: Number(match[4]) } : null
}).filter(Boolean)

ok('gate0.inventory_rows', rows.length === csv.length - 1 && rows.length >= 700, `${rows.length} Zeilen`)
const missing = rows.filter((row) => !fs.existsSync(path.join(ROOT, row.path)))
ok('gate0.inventory_paths_exist', missing.length === 0, missing.slice(0, 3).map((row) => row.path).join(', '))

const sizeMismatch = []
const lineMismatch = []
for (const row of rows) {
  const full = path.join(ROOT, row.path)
  if (!fs.existsSync(full)) continue
  const raw = read(row.path)
  // Die CSV misst die Blob-Form (LF). Ein Windows-Checkout hat CRLF, ein
  // Linux-Runner LF; beide sollen dasselbe Gate bestehen. Normalisiert wird
  // hier, nicht in der CSV — sonst haengt Gate 0 am Zeilenende der Maschine.
  const buf = raw.includes(0) ? raw : Buffer.from(raw.toString('utf8').replace(/\r\n/g, '\n'), 'utf8')
  if (buf.length !== row.bytes) sizeMismatch.push(`${row.path}: ${buf.length}/${row.bytes}`)
  if (!buf.includes(0)) {
    const lines = buf.toString('utf8').split('\n').length - (buf.length && buf[buf.length - 1] === 10 ? 1 : 0)
    if (lines !== row.lines) lineMismatch.push(`${row.path}: ${lines}/${row.lines}`)
  }
}
ok('gate0.inventory_bytes', sizeMismatch.length === 0, sizeMismatch.slice(0, 3).join(', '))
ok('gate0.inventory_lines', lineMismatch.length === 0, lineMismatch.slice(0, 3).join(', '))

// Zusammengesetzt, damit dieser Test nicht auf sich selbst anschlaegt.
const forbidden = ['docs/' + 'banners/build.mjs', 'artifacts/' + 'dice-mission/journal-auswertung.mjs']
// Der Walk betritt ausgeschlossene Baeume gar nicht. `readdirSync({recursive})`
// las erst alles (im CI nach `npm ci` zehntausende Dateien) und filterte danach:
// 12-17 s fuer einen Test, der 1 s braucht, und im CI ein Timeout.
const SKIP_TREES = ['node_modules', 'factory/data', 'factory/state', 'factory/secrets', 'factory/test/.browser-libs', 'factory/test/.tmp', 'factory/test/.task-runs', '.git']
function* walkSources(dir) {
  let entries = []
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    const rel = path.relative(ROOT, full).split(path.sep).join('/')
    if (SKIP_TREES.some((skip) => rel === skip || rel.startsWith(`${skip}/`))) continue
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory()) yield* walkSources(full)
    else yield { full, rel, name: entry.name }
  }
}
const refs = []
for (const entry of walkSources(ROOT)) {
  if (entry.name === 'baseline-gate.mjs') continue
  if (!/\.(mjs|js|json|md)$/.test(entry.name)) continue
  const body = fs.readFileSync(entry.full, 'utf8')
  if (forbidden.some((needle) => body.includes(needle))) refs.push(entry.rel)
}
ok('gate0.no_old_docs_refs', refs.length === 0, refs.slice(0, 3).join(', '))

const suiteMisses = NATIVE_SUITES
  .map((suite) => `factory/test/${suite.script}`)
  .filter((file) => !fs.existsSync(path.join(ROOT, file)))
ok('gate0.suite_scripts_exist', suiteMisses.length === 0, suiteMisses.slice(0, 3).join(', '))

const packageBody = text('package.json')
const scripts = Object.values(JSON.parse(packageBody).scripts || {})
const nodeTargets = []
for (const script of scripts) {
  for (const match of script.matchAll(/\bnode\s+([^\s&|;]+)/g)) {
    const target = match[1]
    if (target.startsWith('-') || target === '--test') continue
    if (!target.includes('/') && !target.endsWith('.mjs')) continue
    nodeTargets.push(target)
  }
}
const scriptMisses = [...new Set(nodeTargets)].filter((target) => !fs.existsSync(path.join(ROOT, target)))
ok('gate0.npm_node_targets_exist', scriptMisses.length === 0, scriptMisses.slice(0, 3).join(', '))

// ------------------------------------------------------------ Gate-Politik
// Fail closed ist mechanisch geprueft, nicht nur beschrieben: kein `|| true`
// in der CI, und jede Lockerung ist in `shared/gate-policy.mjs` registriert.
const CI_FILES = ['.github/workflows/ci.yml']
// Kommentare duerfen die Regel erklaeren; nur echte Kommandos zaehlen.
const forced = CI_FILES.filter((file) => text(file).split(/\r?\n/)
  .some((line) => !line.trim().startsWith('#') && /\|\|\s*true/.test(line)))
ok('gate0.ci_fail_closed', forced.length === 0, forced.join(', '))

const workflow = text('.github/workflows/ci.yml')
const loosened = []
workflow.split(/\r?\n/).forEach((line, index) => {
  if (!/continue-on-error:\s*true/.test(line)) return
  const before = workflow.split(/\r?\n/).slice(Math.max(0, index - 30), index).join('\n')
  const mark = before.match(/#\s*experimental:\s*([a-z0-9-]+)/g)?.pop()
  const id = mark ? mark.split(':').pop().trim() : null
  if (!id || !EXPERIMENTAL_IDS.includes(id)) loosened.push(id || 'ohne Etikett')
})
ok('gate0.ci_warning_is_labelled', loosened.length === 0,
  loosened.length ? 'nicht registriert: ' + loosened.join(', ') : 'jede Lockerung traegt ein Etikett')
ok('gate0.ci_full_suite', /npm run test:full/.test(workflow) && /npm run test:separated/.test(workflow),
  'volle Kette und separierter Block im Workflow')

// -------------------------------------------------------------- Gate 0.5
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-baseline-'))
process.env.FACTORY_DB = path.join(work, 'factory.db')
const { closeDb, integrityAll, registerStoreIds, run, withWorkspace } = await import('../lib/db.mjs')
const { storeConnection, storeFileFor } = await import('../lib/db/stores.mjs')
registerStoreIds(['GateA', 'GateB'])
storeConnection('GateA')
storeConnection('GateB')
const stamp = new Date().toISOString()
withWorkspace('GateA', () => {
  run('INSERT INTO sessions(id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
    'gate-a', 'Gate A', stamp, stamp)
  // Der Normalfall: ein Workspace-Job zeigt auf einen globalen run. Weil
  // Workspace-FKs bewusst aus sind, darf foreign_key_check ihn nicht als
  // Korruption melden.
  run('INSERT INTO jobs(id, role, task, state, run_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    'gate-job', 'editor', 'Gate-Job', 'queued', 'missing-global-run', stamp)
})

const states = integrityAll()
const byId = new Map(states.map((entry) => [entry.id, entry]))
ok('gate05.global_integrity', byId.get('')?.ok === true, byId.get('')?.integrity || 'fehlt')
ok('gate05.workspace_integrity',
  byId.get('GateA')?.ok === true && byId.get('GateB')?.ok === true,
  `${byId.get('GateA')?.integrity}/${byId.get('GateB')?.integrity}`)
ok('gate05.workspace_external_fk_not_corrupt', byId.get('GateA')?.ok === true,
  byId.get('GateA')?.foreignKeys || '')

const journal = (id) => storeConnection(id).prepare('PRAGMA journal_mode').get()?.journal_mode
ok('gate05.wal_mode', journal('') === 'wal' && journal('GateA') === 'wal', `${journal('')}/${journal('GateA')}`)
const foreignOn = (id) => Number(storeConnection(id).prepare('PRAGMA foreign_keys').get()?.foreign_keys)
ok('gate05.foreign_keys', foreignOn('') === 1 && foreignOn('GateA') === 0, `${foreignOn('')}/${foreignOn('GateA')}`)

registerStoreIds(['GateMissing'])
const missingState = integrityAll().find((entry) => entry.id === 'GateMissing')
ok('gate05.missing_store_is_not_error', missingState?.ok === true && missingState?.missing === true)

const brokenFile = storeFileFor('GateBroken')
fs.mkdirSync(path.dirname(brokenFile), { recursive: true })
fs.writeFileSync(brokenFile, 'das ist keine sqlite-datei\n')
registerStoreIds(['GateBroken'])
// Ein verwaister Ordner ohne Registry-Eintrag muss trotzdem auffallen.
const orphanFile = storeFileFor('GateOrphan')
fs.mkdirSync(path.dirname(orphanFile), { recursive: true })
fs.writeFileSync(orphanFile, 'auch keine sqlite-datei\n')
const afterBroken = integrityAll()
const brokenState = afterBroken.find((entry) => entry.id === 'GateBroken')
const orphanState = afterBroken.find((entry) => entry.id === 'GateOrphan')
ok('gate05.corrupt_store_is_detected', brokenState?.ok === false && brokenState?.integrity === 'unlesbar',
  brokenState?.error || brokenState?.integrity)
ok('gate05.orphan_store_is_detected', orphanState?.ok === false && orphanState?.integrity === 'unlesbar',
  orphanState?.error || orphanState?.integrity)

closeDb()
fs.rmSync(work, { recursive: true, force: true })

if (failed) {
  console.log(`${failed} Baseline-Pruefung(en) rot`)
  process.exitCode = 1
} else {
  console.log('Gate 0 und Gate 0.5 gruen')
}
