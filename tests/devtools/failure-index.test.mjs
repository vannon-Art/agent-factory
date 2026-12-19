// Pflichtfaelle fuer das einheitliche Fehlerformat und den automatisch
// gefuehrten Fehlerindex: jede Zeile traegt Datei, Zeile und Code; unbekannte
// oder unbenutzte Codes machen das Gate rot, Drift ebenso.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test, eq, ok, includes, notOk } from '../helpers/harness.mjs'
import { FAILURE_CODES, formatFailure, locationFromStack } from '../../devtools/gates/failure-format.mjs'
import { generateErrorIndex, scanFailureCodes, renderErrorIndex, INDEX_FILE } from '../../devtools/gates/error-index.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const CLI = path.join(ROOT, 'devtools', 'gates', 'error-index.mjs')

export const required = [
  'devtools.failure.format_line',
  'devtools.failure.unknown_code_red',
  'devtools.failure.unused_code_red',
  'devtools.failure.current_index_green',
  'devtools.failure.usage_exit2',
]

test('devtools.failure.format_line', () => {
  eq(formatFailure({ code: 'E_TEST_ASSERT', file: 'tests\\a.test.mjs', line: 7, message: 'kaputt' }),
    'tests/a.test.mjs:7 E_TEST_ASSERT kaputt')
  eq(formatFailure({ code: 'E_TEST_FILE', file: 'tests/a.test.mjs', line: 0, message: '' }),
    'tests/a.test.mjs:1 E_TEST_FILE')
  eq(formatFailure({ code: 'E_LOC_CAP', file: 'factory/a.mjs', line: Number.NaN, message: 'zu lang' }),
    'factory/a.mjs:1 E_LOC_CAP zu lang')
  ok(Object.keys(FAILURE_CODES).length > 10, 'Register muss die Testlinien-Codes fuehren')
  notOk('E_COMMIT_SECRET' in FAILURE_CODES, 'Commit-Gate bleibt ausserhalb des Registers')
  const sample = path.join(os.tmpdir(), 'mein ordner', 'tests', 'a.test.mjs')
  const stack = `Error\n    at fn (${pathToFileURL(sample).href}:12:4)`
  eq(locationFromStack(stack, sample, os.tmpdir()).line, 12)
  eq(locationFromStack('ohne rahmen', sample, os.tmpdir()).line, 1)
})

test('devtools.failure.unknown_code_red', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-error-index-'))
  try {
    fs.mkdirSync(path.join(base, 'devtools', 'gates'), { recursive: true })
    fs.mkdirSync(path.join(base, 'tests'), { recursive: true })
    fs.writeFileSync(path.join(base, 'devtools', 'gates', 'sample.mjs'), [
      "export const ok = 'E_TEST_ASSERT'",
      "export const fremd = 'E_BOGUS'",
      "export const doppelt = 'E_TEST_ASSERT' + 'E_TEST_ASSERT'",
    ].join('\n'))
    fs.writeFileSync(path.join(base, 'tests', 'run.mjs'), "console.log('E_TEST_ASSERT')\n")
    const codes = { E_TEST_ASSERT: 'Testfall rot.', E_TEST_UNUSED: 'Nirgends benutzt.' }
    const scan = scanFailureCodes(base, { codes })
    const joined = scan.errors.join('\n')
    includes(joined, 'devtools/gates/sample.mjs:2 E_INDEX_UNKNOWN unbekannter Fehlercode E_BOGUS')
    includes(joined, 'devtools/gates/failure-format.mjs:1 E_INDEX_UNUSED Fehlercode E_TEST_UNUSED')
    eq(scan.locations.get('E_TEST_ASSERT'), [
      'tests/run.mjs:1', 'devtools/gates/sample.mjs:1', 'devtools/gates/sample.mjs:3',
    ])
    eq(scan.used, ['E_TEST_ASSERT'])
    const text = renderErrorIndex(codes, scan.locations)
    includes(text, '| `E_TEST_ASSERT` | Testfall rot. |')
    includes(text, '`tests/run.mjs:1`')
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('devtools.failure.unused_code_red', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-error-index-'))
  try {
    fs.mkdirSync(path.join(base, 'devtools', 'gates'), { recursive: true })
    fs.writeFileSync(path.join(base, 'devtools', 'gates', 'nur.mjs'), "export const x = 'E_TEST_FILE'\n")
    const scan = scanFailureCodes(base, { codes: { E_TEST_FILE: 'Datei rot.', E_TEST_ASSERT: 'Ungenutzt.' } })
    includes(scan.errors.join('\n'), 'E_INDEX_UNUSED Fehlercode E_TEST_ASSERT')
    notOk(scan.errors.some((line) => line.includes('E_INDEX_UNKNOWN')), 'bekannter Code darf nicht unbekannt sein')
    eq(renderErrorIndex({ E_TEST_ASSERT: 'Ungenutzt.' }, new Map()).split('\n').some((line) => line.includes('| `E_TEST_ASSERT` | Ungenutzt. | — |')), true)
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('devtools.failure.current_index_green', () => {
  const result = generateErrorIndex(ROOT)
  eq(result.errors, [], result.errors.join('\n'))
  const onDisk = fs.readFileSync(path.join(ROOT, INDEX_FILE), 'utf8').replace(/\r\n/g, '\n')
  eq(onDisk, result.text)
  for (const code of Object.keys(FAILURE_CODES)) {
    includes(result.text, `\`${code}\``)
  }
  const cli = spawnSync(process.execPath, ['devtools/gates/error-index.mjs', '--check'], { cwd: ROOT, encoding: 'utf8' })
  eq(cli.status, 0, `${cli.stdout}\n${cli.stderr}`)
  includes(cli.stdout, 'FEHLERINDEX GATE gruen')
})

test('devtools.failure.usage_exit2', () => {
  const cli = spawnSync(process.execPath, [CLI, '--nein'], { cwd: ROOT, encoding: 'utf8' })
  eq(cli.status, 2, cli.stderr)
  ok(/devtools\/gates\/error-index\.mjs:\d+ E_INDEX_USAGE/.test(cli.stderr), cli.stderr)
  const missing = spawnSync(process.execPath, [CLI], { cwd: ROOT, encoding: 'utf8' })
  eq(missing.status, 2, missing.stderr)
})
