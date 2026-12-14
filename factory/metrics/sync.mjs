#!/usr/bin/env node
// Zahlenstand als datierte CSV. Eine Spalte pro Synchronisation, Zeilen sind
// Kennzahlen. Kein Commit-Hash, keine PR-Nummer: die Spalte gilt fuer den
// Zeitpunkt, an dem sie geschrieben wurde, nicht fuer einen Ref.
//
// Quelle ist ein Messstand (`FACTORY_METRICS_SOURCE`, sonst
// `factory/data/metrics/last-run.json`) und `package.json`. Seit 13.12.2026
// stehen hier nur noch gemessene Fakten eines Laufs: Datum, Commit, Dauer,
// PASS, FAIL, fehlende Pflichtfaelle. Modul-, Zeilen-, Registry- und
// Pruefzahlen je Suite sind entfallen — sie wurden gepflegt, ohne eine Aussage
// zu tragen. Welche Faelle eine Suite hat, steht in `factory/test/checks.mjs`,
// nicht als `suite_skills: 49` in einer CSV.
//
// Zwei Betriebsarten:
//   node factory/metrics/sync.mjs            Sync + neue Spalte (manuell)
//   node factory/metrics/sync.mjs --hook     Sync fuer den Pre-Commit; blockt nie
//   node factory/metrics/sync.mjs --resolve  Merge-Konflikt zusammenfuehren und
//                                            eine neue Spalte eintragen
//
// Die Datei ist append-only gedacht: bestehende Spalten werden nie
// umgeschrieben, ausser es ist dieselbe Minute. Damit ist ein Merge mit `main`
// kein Zellenpuzzle, sondern ein Befehl.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const REL = 'factory/data/metrics/factory-metrics.csv'
const FILE = process.env.FACTORY_METRICS_FILE
  ? path.resolve(process.env.FACTORY_METRICS_FILE)
  : path.join(ROOT, REL)

const argv = new Set(process.argv.slice(2))
const HOOK = argv.has('--hook')
const RESOLVE = argv.has('--resolve')
const QUIET = argv.has('--quiet') || HOOK
const NO_STAGE = argv.has('--no-stage')

const abs = (rel) => path.join(ROOT, rel)
const exists = (rel) => fs.existsSync(abs(rel))
const read = (rel) => fs.readFileSync(abs(rel), 'utf8')
const SOURCE = process.env.FACTORY_METRICS_SOURCE
  ? path.resolve(process.env.FACTORY_METRICS_SOURCE)
  : abs('factory/data/metrics/last-run.json')
const say = (message) => { if (!QUIET) console.log(message) }
const warn = (message) => console.error(message)

function collect() {
  const metrics = new Map()
  const set = (key, value) => {
    if (typeof value === 'number' && !Number.isFinite(value)) return
    if (value === null || value === undefined || value === '') return
    metrics.set(key, String(typeof value === 'number' ? Math.round(value) : value))
  }

  // --- Letzter Messstand (Quelle: metrics.json) ---------------------------
  if (fs.existsSync(SOURCE)) {
    try {
      const m = JSON.parse(fs.readFileSync(SOURCE, 'utf8'))
      // Der Messstand ist nicht "jetzt": das Datum steht als eigene Zeile,
      // damit eine Spalte nicht so tut, als waere sie neu gemessen worden.
      set('testrun_measured_at', m.measuredAt)
      set('testrun_commit', m.commit)
      set('testrun_wall_ms', m.wallMs)
      set('testrun_pass', m.pass)
      set('testrun_fail', m.fail)
      set('testrun_missing', m.missing)
      const [rotationPass, rotationTotal] = String(m.rotation || '').split('/').map(Number)
      set('testrun_rotation_pass', rotationPass)
      set('testrun_rotation_total', rotationTotal)
    } catch (error) {
      warn(`metrics: metrics.json unlesbar (${error.message})`)
    }
  }

  // --- Paket --------------------------------------------------------------
  // Nur die Version: sie ist der Anker, an dem der Messstand haengt. Zahlen
  // wie `pkg_scripts` waren eine Zaehlung ohne Aussage.
  const pkg = JSON.parse(read('package.json'))
  set('pkg_version', pkg.version)
  return metrics
}

// --- Fortschreiben, nicht neu schreiben -----------------------------------
// Ein Lauf darf eine Spalte anhaengen oder, in derselben Minute, auffrischen.
// Er darf die Tabelle nicht ersetzen: Spalten- und Zeilenreihenfolge bleiben,
// fremde Kennzahlen bleiben, die Kopfzeile bleibt genau eine.
//
// Der Grund ist gemessen: ein Hook-Lauf mit anderen Zahlen schrieb 181 von 180
// Zeilen neu, weil `render` nach Spaltenname sortierte und jede Zelle neu
// erzeugte. Eine lokal abweichende Zahl wurde damit zur ganzen Datei.
const HEADER = /^metric(,|$)/
const CONFLICT_MARK = /^(<{7}|={7}|>{7}|\|{7})/

function parseTable(source) {
  const rows = []
  const seen = new Map()
  let columns = null
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    // Konfliktmarker sind hier kein Inhalt: sie werden nicht ueberschrieben,
    // sondern die Datei wird als Ganzes abgelehnt (siehe main()).
    if (CONFLICT_MARK.test(line)) throw new Error('Merge-Konflikt in der Datei')
    if (HEADER.test(line)) {
      if (columns) throw new Error('zweite Kopfzeile')
      columns = line.split(',').slice(1).map((cell) => cell.trim())
      continue
    }
    const cells = line.split(',')
    const key = cells[0].trim()
    if (!key) continue
    const values = cells.slice(1).map((cell) => cell.trim())
    if (values.length > (columns?.length ?? 0)) {
      throw new Error(`Zeile ${key} hat ${values.length} Zellen, Kopf ${columns.length}`)
    }
    if (seen.has(key)) {
      // Doppelte Zeile: nur leere Zellen fuellen, nichts ueberschreiben.
      const target = seen.get(key)
      for (let i = 0; i < values.length; i += 1) if (!target.cells[i] && values[i]) target.cells[i] = values[i]
      continue
    }
    const row = { key, cells: values }
    while (row.cells.length < columns.length) row.cells.push('')
    seen.set(key, row)
    rows.push(row)
  }
  if (!columns) throw new Error('Kopfzeile fehlt')
  return { columns, rows }
}

const renderTable = (table) => `${[
  ['metric', ...table.columns].join(','),
  ...table.rows.map((row) => [row.key, ...row.cells].join(',')),
].join('\n')}\n`

// Liefert `null`, wenn sich nichts aendert: dann wird weder geschrieben noch
// gestaged. Genau das fehlte vorher — der Hook staggte auch unveraendert.
function putColumn(table, column, metrics) {
  const index = table.columns.indexOf(column)
  const known = new Set(table.rows.map((row) => row.key))
  const fresh = [...metrics.keys()].filter((key) => !known.has(key)).sort((a, b) => a.localeCompare(b, 'en'))
  let changed = false

  if (index >= 0) {
    for (const row of table.rows) {
      const value = metrics.get(row.key)
      // Kennzahl kennt dieser Lauf nicht: stehen lassen, nicht leeren.
      if (value === undefined || row.cells[index] === value) continue
      row.cells[index] = value
      changed = true
    }
  } else {
    table.columns.push(column)
    for (const row of table.rows) row.cells.push(metrics.get(row.key) ?? '')
    changed = true
  }

  // Neue Kennzahlen kommen unten dazu, in fester Reihenfolge. Bestehende
  // Zeilen wandern nicht.
  const position = table.columns.indexOf(column)
  for (const key of fresh) {
    const cells = new Array(table.columns.length).fill('')
    cells[position] = metrics.get(key)
    table.rows.push({ key, cells })
    changed = true
  }
  return changed ? { table, mode: index >= 0 ? 'aufgefrischt' : 'angehaengt' } : null
}

function writeCsv(text) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true })
  const temp = `${FILE}.tmp-${process.pid}`
  fs.writeFileSync(temp, text)
  fs.renameSync(temp, FILE)
}

// --- Nur fuer `--resolve` --------------------------------------------------
// Manueller Befehl nach einem Merge-Konflikt: er darf umsortieren, weil ein
// Mensch ihn aufruft und das Ergebnis liest. Der Hook benutzt ihn nie.
// Werte sind Ganzzahlen oder kurze Strings ohne Komma; deshalb reicht split.
function parseCsv(source) {
  const state = new Map()
  let columns = []
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    if (/^(<{7}|={7}|>{7}|\|{7})/.test(line)) continue
    if (/^metric(,|$)/.test(line)) {
      columns = line.split(',').slice(1).map((cell) => cell.trim()).filter(Boolean)
      for (const column of columns) if (!state.has(column)) state.set(column, new Map())
      continue
    }
    const cells = line.split(',')
    const key = cells[0].trim()
    if (!key) continue
    const values = cells.slice(1).map((cell) => cell.trim())
    for (let i = 0; i < values.length && i < columns.length; i += 1) {
      if (values[i] === '') continue
      state.get(columns[i]).set(key, values[i])
    }
  }
  return state
}

function render(state) {
  const columns = [...state.keys()].sort()
  const keys = [...new Set(columns.flatMap((column) => [...state.get(column).keys()]))]
    .sort((a, b) => a.localeCompare(b, 'en'))
  const lines = [`metric,${columns.join(',')}`]
  for (const key of keys) {
    lines.push([key, ...columns.map((column) => state.get(column).get(key) ?? '')].join(','))
  }
  return `${lines.join('\n')}\n`
}

const isConflicted = (source) => /^(<{7}|>{7}|\|{7}|={7}\s*$)/m.test(source)

function latestColumn(state) {
  const columns = [...state.keys()].sort()
  return columns.length ? columns[columns.length - 1] : null
}

function sameValues(state, column, metrics) {
  const existing = state.get(column)
  if (!existing) return false
  const keys = new Set([...existing.keys(), ...metrics.keys()])
  for (const key of keys) {
    if ((existing.get(key) ?? '') !== (metrics.get(key) ?? '')) return false
  }
  return true
}

function putSnapshot(state, column, metrics) {
  if (!state.has(column)) state.set(column, new Map())
  const target = state.get(column)
  for (const [key, value] of metrics) target.set(key, value)
}

function resolveWrite(state) {
  writeCsv(render(state))
}

function stageFile() {
  if (NO_STAGE) return
  const rel = path.relative(ROOT, FILE).split(path.sep).join('/')
  if (rel.startsWith('..') || path.isAbsolute(rel)) return
  // Laufzeitdaten werden nicht versioniert und nicht gestaged.
  if (rel.startsWith('factory/data/')) return
  // Kein Warten auf fremde Git-Prozesse: eigener Timeout, Fehler nur Warnung.
  const result = spawnSync('git', ['add', '--', rel], { cwd: ROOT, timeout: 5000, stdio: 'ignore' })
  if (result.error || result.status !== 0) warn(`metrics: git add ${rel} fehlgeschlagen (weiter ohne Staging)`)
}

function stamp() {
  // Minute reicht: mehrere Commits in derselben Minute aktualisieren dieselbe
  // Spalte, statt eine Historie zu erfinden, die keine ist.
  // `FACTORY_METRICS_STAMP` setzt nur der Test; ohne ihn laeuft die Uhr.
  const fixed = String(process.env.FACTORY_METRICS_STAMP || '').trim()
  return fixed || `${new Date().toISOString().slice(0, 16)}Z`
}

// Ein Lauf, der die Datei nicht sicher fortschreiben kann, schreibt gar nichts
// und sagt es. Kein stiller Fallback auf "dann eben alles neu".
function refuse(reason) {
  const message = `metrics: ${path.relative(ROOT, FILE)} bleibt unveraendert (${reason}).`
  warn(HOOK ? `${message} Commit laeuft weiter.` : message)
  if (!HOOK) process.exitCode = 1
}

async function main() {
  const previous = fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8') : ''
  const conflicted = previous !== '' && isConflicted(previous)

  if (conflicted && !RESOLVE) {
    refuse('Merge-Konflikt; aufloesen mit `npm run metrics:resolve`')
    return
  }

  const metrics = collect()
  const column = stamp()

  if (conflicted) {
    // Manueller Befehl: beide Seiten vereinigen, eine neue Spalte eintragen.
    const state = parseCsv(previous)
    const latest = latestColumn(state)
    if (latest && sameValues(state, latest, metrics)) {
      resolveWrite(state)
      say(`metrics: Konflikt zusammengefuehrt, keine neue Spalte (Werte wie ${latest})`)
    } else {
      putSnapshot(state, column, metrics)
      resolveWrite(state)
      say(`metrics: Konflikt zusammengefuehrt, neue Spalte ${column}`)
    }
    stageFile()
    return
  }

  let table = null
  if (previous) {
    try {
      table = parseTable(previous)
    } catch (error) {
      refuse(error.message)
      return
    }
  } else {
    // Erster Lauf: es gibt noch nichts, was verloren gehen koennte.
    table = { columns: [], rows: [] }
  }

  const result = putColumn(table, column, metrics)
  if (!result) {
    say(`metrics: unveraendert (${column})`)
    return
  }
  writeCsv(renderTable(result.table))
  say(`metrics: Spalte ${column} ${result.mode} (${result.table.rows.length} Kennzahlen)`)
  // Staging nur, wenn wirklich geschrieben wurde. Vorher wurde auch eine
  // unveraenderte Datei gestaged und nahm fremde Aenderungen mit in den Commit.
  stageFile()
}

main().catch((error) => {
  warn(`metrics: ${error.message}`)
  // Der Hook darf einen Commit niemals verhindern.
  if (!HOOK) process.exitCode = 1
})
