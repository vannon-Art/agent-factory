#!/usr/bin/env node
// Beweis, dass die Linie rot wird: je Fall eine Zeile Verhalten brechen, die
// zustaendige Suite fahren, den FAIL lesen, die Zeile zuruecknehmen.
// Kein Test wird abgeschaltet und keine Grenze gesenkt — nur der Defekt
// eingebaut, den die Pruefung behauptet zu finden.
//
// Aufruf: node factory/tools/prove-red.mjs
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const EMPTY_CATCH = `catch {${'}'}`

const cases = [
  {
    name: 'run-status: ein Fehllauf gilt als vollstaendig',
    file: 'factory/lib/run-summary.mjs',
    from: 'const complete = counts.fail === 0 && counts.skip === 0 && counts.notRun === 0',
    to: 'const complete = counts.fail >= 0 && counts.skip === 0 && counts.notRun === 0',
    suite: 'factory/test/run-summary.mjs',
    expect: /status|complete|fail/i,
  },
  {
    name: 'Pfadgrenze: geschuetzter Pfad wird nicht mehr erkannt',
    file: 'factory/lib/paths.mjs',
    from: '  return PROTECTED_PATHS.some((prefix) => matches(rel, prefix))',
    to: '  return false && PROTECTED_PATHS.some((prefix) => matches(rel, prefix))',
    suite: 'factory/test/paths-guard.mjs',
    expect: /path|gesch|protect/i,
  },
  {
    name: 'Catch-Hygiene: unbegruendeter leerer Catch im Code',
    file: 'factory/lib/run-summary.mjs',
    // Der Anker muss hinter einer Codezeile stehen: steht darueber ein
    // Kommentar, gilt der leere Catch als begruendet und der Bruch waere
    // keiner.
    from: '  const complete = counts.fail === 0 && counts.skip === 0 && counts.notRun === 0\n',
    to: `  const complete = counts.fail === 0 && counts.skip === 0 && counts.notRun === 0\n  try { throw new Error('probe') } ${EMPTY_CATCH}\n`,
    suite: 'factory/test/catch-hygiene.mjs',
    expect: /catch\.explained|ohne Grund/,
  },
  {
    name: 'skills: safeParse liefert bei Nicht-Objekt `{}` statt Fallback',
    file: 'factory/lib/skills/shared.mjs',
    from: "    return parsed && typeof parsed === 'object' ? parsed : fallback",
    to: "    return parsed && typeof parsed === 'object' ? parsed : {}",
    suite: 'factory/test/skills.mjs',
    expect: /safe_parse_guard_returns_fallback|123 ->/,
  },
  {
    name: 'Zeilen-Grenze: Limit still von 400 auf 300 gesenkt',
    file: 'factory/test/loc-limit.mjs',
    from: 'const LIMIT = 400',
    to: 'const LIMIT = 300',
    suite: 'factory/test/loc-limit.mjs',
    expect: /loc\.unlisted|ohne Baseline-Eintrag/,
  },
]

const rows = []
for (const entry of cases) {
  const abs = path.join(ROOT, entry.file)
  const original = fs.readFileSync(abs, 'utf8')
  if (!original.includes(entry.from)) {
    rows.push({ name: entry.name, result: 'NICHT AUSGEFUEHRT', detail: `Ankertext fehlt in ${entry.file}` })
    continue
  }
  fs.writeFileSync(abs, original.replace(entry.from, entry.to))
  try {
    const run = spawnSync(process.execPath, [path.join(ROOT, entry.suite)], { cwd: ROOT, encoding: 'utf8' })
    const output = `${run.stdout}\n${run.stderr}`
    const failLine = output.split('\n').find((line) => /^FAIL  /.test(line)) || ''
    const red = run.status !== 0 && entry.expect.test(output)
    rows.push({ name: entry.name, result: red ? 'ROT' : 'GRUEN (kein Beweis)', detail: (failLine || `exit=${run.status}`).trim().slice(0, 130) })
  } finally {
    fs.writeFileSync(abs, original)
  }
}

for (const row of rows) console.log(`${row.result.padEnd(20)} ${row.name}\n${''.padEnd(20)} ${row.detail}`)
const bad = rows.filter((row) => row.result !== 'ROT')
console.log(`\n${rows.length - bad.length}/${rows.length} Brueche wurden rot gesehen.`)
process.exitCode = bad.length ? 1 : 0
