// Der Pre-Commit-Hook darf die versionierte CSV fortschreiben, nicht ersetzen.
//
// Der Fall, der das Repo erwischt hat: ein Hook-Lauf mit lokal abweichenden
// Zahlen schrieb die ganze Tabelle neu (181 von 180 Zeilen), statt eine Spalte
// anzuhängen. Eine Zeile kam dazu, die Kopfzeile war danach eine andere, und
// niemand sah es im Commit.
//
// Geprueft wird hier genau die Reihenfolge, in der es passiert:
//   1. Erstlauf auf leerer Datei legt Kopf und Spalte an.
//   2. Ein fremder Lauf schreibt eine eigene Spalte mit einer Kennzahl, die
//      dieser Baum nicht kennt.
//   3. Der naechste Hook-Lauf haengt an. Danach: eine Kopfzeile, alle alten
//      Spalten, alle alten Zeilen, die fremde Kennzahl.
//   4. Dieselbe Minute nochmal: auffrischen statt anhaengen.
//   5. Datei nicht fortschreibbar: keine Aenderung, eine Meldung.
//
// `FACTORY_METRICS_STAMP` pinnt die Spalte, damit kein Test an der Minutengrenze
// umkippt. Der Hook setzt die Variable nie.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SYNC = path.join(ROOT, 'factory', 'metrics', 'sync.mjs')

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-sync-'))
const FILE = path.join(dir, 'factory-metrics.csv')
// Eigenen Messstand in das Temp-Verzeichnis legen, statt einen Doku-Pfad zu
// erwarten. Der Lauf bleibt damit auf einem frischen Paket reproduzierbar.
const SOURCE = path.join(dir, 'last-run.json')
fs.writeFileSync(SOURCE, JSON.stringify({
  measuredAt: '2026-12-12T09:00Z', commit: 'abc1234', wallMs: 12345,
  pass: 500, fail: 2, missing: 1, rotation: '7/8',
}))

function run(stamp, hook = true) {
  const result = spawnSync(process.execPath, [SYNC, ...(hook ? ['--hook'] : [])], {
    cwd: ROOT,
    encoding: 'utf8',
    env: {
      ...process.env,
      FACTORY_METRICS_FILE: FILE,
      FACTORY_METRICS_STAMP: stamp,
      FACTORY_METRICS_SOURCE: SOURCE,
    },
  })
  return { status: result.status, out: result.stdout || '', err: result.stderr || '' }
}

const readFile = () => fs.readFileSync(FILE, 'utf8')
const writeFile = (text) => fs.writeFileSync(FILE, text)
const bodyRows = (text) => text.split(/\r?\n/).filter((line) => line.trim() && !line.startsWith('metric,'))
const headerOf = (text) => text.split(/\r?\n/).find((line) => line.startsWith('metric,')) || ''
const columnsOf = (text) => headerOf(text).split(',').slice(1)
const keysOf = (text) => bodyRows(text).map((line) => line.split(',')[0])
const cell = (text, key, column) => {
  const index = columnsOf(text).indexOf(column)
  const row = bodyRows(text).find((line) => line.split(',')[0] === key)
  if (!row || index < 0) return undefined
  return row.split(',')[index + 1]
}
const valuesOf = (text, column) => new Map(keysOf(text).map((key) => [key, cell(text, key, column)]))

try {
  // --- 1. Erstlauf ----------------------------------------------------------
  const first = run('2026-12-12T09:00Z')
  const afterFirst = readFile()
  ok('sync.erstlauf_exit', first.status === 0, `Exit ${first.status}`)
  ok('sync.erstlauf_kopf', headerOf(afterFirst) === 'metric,2026-12-12T09:00Z', headerOf(afterFirst))
  // Die CSV fuehrt nur noch gemessene Fakten eines Laufs (Datum, Commit, Dauer,
  // PASS, FAIL, fehlende Faelle) und die Paketversion. Eine Zeile wie
  // `suite_skills` war ein Sollwert, kein Messwert.
  ok('sync.erstlauf_zeilen', bodyRows(afterFirst).length >= 4, `${bodyRows(afterFirst).length} Kennzahlen`)
  ok('sync.erstlauf_werte', cell(afterFirst, 'testrun_pass', '2026-12-12T09:00Z') !== undefined &&
    cell(afterFirst, 'pkg_version', '2026-12-12T09:00Z') !== undefined,
    `testrun_pass=${cell(afterFirst, 'testrun_pass', '2026-12-12T09:00Z')} pkg_version=${cell(afterFirst, 'pkg_version', '2026-12-12T09:00Z')}`)
  ok('sync.kein_sollwert', !keysOf(afterFirst).some((key) => /^suite_|^registry_native_sum$|testrun_native_expected/.test(key)),
    'keine Sollzahl-Zeile in der CSV')

  // --- 2. Fremder Lauf: eigene Spalte, unbekannte Kennzahl ------------------
  const foreign = ['metric,2026-12-12T09:00Z,2026-12-12T09:01Z']
  for (const key of keysOf(afterFirst)) foreign.push(`${key},${cell(afterFirst, key, '2026-12-12T09:00Z')},999`)
  foreign.push('fremd_probe,,4711')
  writeFile(`${foreign.join('\n')}\n`)
  const beforeForeign = readFile()
  ok('sync.fremd_vorbereitet', columnsOf(beforeForeign).length === 2 && cell(beforeForeign, 'fremd_probe', '2026-12-12T09:01Z') === '4711',
    `${columnsOf(beforeForeign).join(' | ')}`)

  // --- 3. Der Hook haengt an -----------------------------------------------
  const second = run('2026-12-12T09:02Z')
  const afterSecond = readFile()
  ok('sync.anhaengen_exit', second.status === 0, `Exit ${second.status}`)
  ok('sync.anhaengen_eine_kopfzeile', afterSecond.split(/\r?\n/).filter((line) => line.startsWith('metric,')).length === 1,
    'genau eine Kopfzeile')
  ok('sync.anhaengen_spalten', columnsOf(afterSecond).join(',') === '2026-12-12T09:00Z,2026-12-12T09:01Z,2026-12-12T09:02Z',
    columnsOf(afterSecond).join(' | '))
  ok('sync.anhaengen_fremde_kennzahl_bleibt', cell(afterSecond, 'fremd_probe', '2026-12-12T09:02Z') === '' &&
    cell(afterSecond, 'fremd_probe', '2026-12-12T09:01Z') === '4711',
    `09:01=${cell(afterSecond, 'fremd_probe', '2026-12-12T09:01Z')}`)
  ok('sync.anhaengen_alte_spalte_unveraendert',
    [...valuesOf(afterFirst, '2026-12-12T09:00Z')].every(([key, value]) => cell(afterSecond, key, '2026-12-12T09:00Z') === value),
    'alle Werte der ersten Spalte unveraendert')
  ok('sync.anhaengen_fremde_spalte_unveraendert',
    [...valuesOf(beforeForeign, '2026-12-12T09:01Z')].every(([key, value]) => cell(afterSecond, key, '2026-12-12T09:01Z') === value),
    'alle Werte des fremden Laufs unveraendert')
  const lostRows = keysOf(beforeForeign).filter((key) => !keysOf(afterSecond).includes(key))
  ok('sync.anhaengen_keine_zeile_verloren', lostRows.length === 0, lostRows.length ? lostRows.join(', ') : 'keine')
  ok('sync.anhaengen_neue_spalte_gefuellt', cell(afterSecond, 'pkg_version', '2026-12-12T09:02Z') === cell(afterFirst, 'pkg_version', '2026-12-12T09:00Z'),
    `pkg_version=${cell(afterSecond, 'pkg_version', '2026-12-12T09:02Z')}`)

  // --- 4. Dieselbe Minute: auffrischen, nicht anhaengen --------------------
  // Ein falscher Wert in der letzten Spalte, so wie ihn ein alter Lauf
  // hinterlassen wuerde. Der naechste Lauf muss ihn ersetzen, nicht duplizieren.
  const patched = afterSecond.split('\n').map((line) => {
    if (!line.startsWith('pkg_version,')) return line
    const cells = line.split(',')
    cells[cells.length - 1] = '1'
    return cells.join(',')
  }).join('\n')
  writeFile(patched)
  const third = run('2026-12-12T09:02Z')
  const afterThird = readFile()
  ok('sync.auffrischen_exit', third.status === 0, `Exit ${third.status}`)
  ok('sync.auffrischen_keine_neue_spalte', columnsOf(afterThird).length === 3, `${columnsOf(afterThird).length} Spalten`)
  // Gegen den echten Wert aus dem Erstlauf, nicht gegen "nicht 1": eine
  // fehlende Zelle waere sonst auch "korrigiert".
  const want = cell(afterFirst, 'pkg_version', '2026-12-12T09:00Z')
  ok('sync.auffrischen_wert_korrigiert', cell(afterThird, 'pkg_version', '2026-12-12T09:02Z') === want,
    `pkg_version=${cell(afterThird, 'pkg_version', '2026-12-12T09:02Z')} (Soll ${want})`)
  ok('sync.auffrischen_kopfzeile', afterThird.split(/\r?\n/).filter((line) => line.startsWith('metric,')).length === 1,
    'genau eine Kopfzeile')

  // --- 5. Unveraendert: keine Schreibbewegung -----------------------------
  const before = readFile()
  const again = run('2026-12-12T09:02Z', false)
  ok('sync.unveraendert_bytes', readFile() === before, 'Datei unangetastet')
  ok('sync.unveraendert_meldung', /unveraendert/i.test(again.out), again.out.trim().split('\n').pop() || 'keine Meldung')

  // --- 6. Nicht fortschreibbar: stehen lassen und sagen -------------------
  const broken = 'metric,2026-12-12T09:00Z\npkg_version,1,2,3\n'
  writeFile(broken)
  const refusal = run('2026-12-12T09:03Z')
  ok('sync.kaputt_bytes_gleich', readFile() === broken, 'Datei byte-gleich geblieben')
  ok('sync.kaputt_meldung', /bleibt unveraendert/.test(refusal.err), refusal.err.trim().split('\n').pop() || 'keine Meldung')
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}

if (failed) {
  console.log(`Metrics-Sync-Pruefungen rot (${failed})`)
  process.exit(1)
}
console.log('Metrics-Sync-Pruefungen gruen')
