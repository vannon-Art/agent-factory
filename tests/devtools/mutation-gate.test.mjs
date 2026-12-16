// Pflichtfaelle fuer das Mutations-Gate selbst: Ein Mutant gilt nur dann als
// getoetet, wenn die Baseline des Scopes gruen ist und wirklich ein Testfall
// scheitert — nicht schon bei falschem Scope oder reinem Importfehler.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes, notOk } from '../helpers/harness.mjs'
import { runGate, buildReport, writeReport, parseReportArg } from '../../devtools/gates/mutation-gate.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const NOW = new Date('2026-12-16T12:00:00.000Z')

export const required = [
  'devtools.mutation.killed_mutant',
  'devtools.mutation.survivor_red',
  'devtools.mutation.invalid_find',
  'devtools.mutation.path_escape_invalid',
  'devtools.mutation.wrong_scope_baseline_red',
  'devtools.mutation.import_error_not_killed',
  'devtools.mutation.baseline_red',
  'devtools.mutation.report_killed',
  'devtools.mutation.report_survivor',
  'devtools.mutation.report_fatal',
  'devtools.mutation.report_write',
  'devtools.mutation.report_write_error',
  'devtools.mutation.report_arg_error',
]

const CLEAN = 'export function add(a, b) {\n  return a + b\n}\n'
const ALREADY_RED = 'export function add(a, b) {\n  return a - b\n}\n'

// Fake-Runner im Fixture-Baum: kennt nur Scope `fixture`, liefert echtes
// Runner-JSON und unterscheidet Testfall-Fehler von Importfehlern.
const FAKE_RUNNER = [
  "import fs from 'node:fs'",
  'const args = process.argv.slice(2)',
  "const scope = args.includes('--scope') ? args[args.indexOf('--scope') + 1] : ''",
  'const emit = (report, code) => { console.log(JSON.stringify(report)); process.exit(code) }',
  "if (scope !== 'fixture') emit({ ok: false, files: [], totals: { files: 0, cases: 0, passed: 0, failed: 0 }, errors: ['keine Testdateien gefunden'] }, 1)",
  "const src = fs.readFileSync('factory/core/calc.mjs', 'utf8')",
  "if (src.includes('SYNTAX_BROKEN')) emit({ ok: false, files: [{ file: 'fixture.test.mjs', ok: false, errors: ['Importfehler: SyntaxError'], cases: [] }], totals: { files: 1, cases: 0, passed: 0, failed: 0 } }, 1)",
  "if (src.includes('return a - b')) emit({ ok: false, files: [{ file: 'fixture.test.mjs', ok: false, errors: [], cases: [{ id: 'fixture.case', ok: false, error: 'MUTANT' }] }], totals: { files: 1, cases: 1, passed: 0, failed: 1 } }, 1)",
  "emit({ ok: true, files: [{ file: 'fixture.test.mjs', ok: true, errors: [], cases: [{ id: 'fixture.case', ok: true }] }], totals: { files: 1, cases: 1, passed: 1, failed: 0 } }, 0)",
].join('\n')

function withFixture(name, mutant, source = CLEAN) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-mutation-test-'))
  const root = path.join(base, name)
  fs.mkdirSync(path.join(root, 'factory', 'core'), { recursive: true })
  fs.mkdirSync(path.join(root, 'tests', 'mutation'), { recursive: true })
  fs.writeFileSync(path.join(root, 'factory', 'core', 'calc.mjs'), source)
  fs.writeFileSync(path.join(root, 'tests', 'run.mjs'), FAKE_RUNNER)
  fs.writeFileSync(path.join(root, 'tests', 'mutation', 'fixture.json'), JSON.stringify({ mutants: [mutant] }))
  return { root, cleanup: () => fs.rmSync(base, { recursive: true, force: true }) }
}

const mutant = (over = {}) => ({
  id: 'fixture.mutant',
  file: 'factory/core/calc.mjs',
  find: 'return a + b',
  replace: 'return a - b',
  scope: 'fixture',
  ...over,
})

test('devtools.mutation.killed_mutant', () => {
  const fx = withFixture('killed', mutant())
  try {
    const result = runGate(fx.root)
    eq(result.ok, true)
    eq(result.killed, 1)
    eq(result.total, 1)
    eq(result.results[0].status, 'killed')
    includes(result.results[0].reason, 'Testfall')
  } finally {
    fx.cleanup()
  }
})

test('devtools.mutation.survivor_red', () => {
  const fx = withFixture('survivor', mutant({ replace: 'return a + b + 0' }))
  try {
    const result = runGate(fx.root)
    eq(result.ok, false)
    eq(result.killed, 0)
    eq(result.results[0].status, 'survived')
  } finally {
    fx.cleanup()
  }
})

test('devtools.mutation.invalid_find', () => {
  const fx = withFixture('invalid', mutant({ find: 'gibt es nicht' }))
  try {
    const result = runGate(fx.root)
    eq(result.ok, false)
    eq(result.results[0].status, 'invalid')
    includes(result.results[0].reason, '0x')
  } finally {
    fx.cleanup()
  }
})

test('devtools.mutation.path_escape_invalid', () => {
  const fx = withFixture('escape', mutant({ file: '../aussen.mjs' }))
  try {
    const result = runGate(fx.root)
    eq(result.ok, false)
    eq(result.results[0].status, 'invalid')
    notOk(result.ok)
  } finally {
    fx.cleanup()
  }
})

test('devtools.mutation.wrong_scope_baseline_red', () => {
  const fx = withFixture('wrong-scope', mutant({ scope: 'gibts-nicht' }))
  try {
    const result = runGate(fx.root)
    eq(result.ok, false)
    eq(result.total, 0)
    eq(result.killed, 0)
    includes(result.fatal, 'Baseline')
    includes(result.fatal, 'gibts-nicht')
  } finally {
    fx.cleanup()
  }
})

test('devtools.mutation.import_error_not_killed', () => {
  const fx = withFixture('import-error', mutant({ replace: 'SYNTAX_BROKEN' }))
  try {
    const result = runGate(fx.root)
    eq(result.ok, false)
    eq(result.killed, 0)
    eq(result.results[0].status, 'error')
    notOk(result.results[0].ok)
  } finally {
    fx.cleanup()
  }
})

test('devtools.mutation.baseline_red', () => {
  const fx = withFixture('baseline-red', mutant({ find: 'return a - b', replace: 'return a - b + 0' }), ALREADY_RED)
  try {
    const result = runGate(fx.root)
    eq(result.ok, false)
    eq(result.total, 0)
    eq(result.killed, 0)
    ok(typeof result.fatal === 'string' && result.fatal.startsWith('Baseline'))
  } finally {
    fx.cleanup()
  }
})

test('devtools.mutation.report_killed', () => {
  const fx = withFixture('report-killed', mutant())
  try {
    const report = buildReport(runGate(fx.root), { now: NOW, argv: ['--report', 'out.json'] })
    eq(report.schema, 'factory.mutation-report.v1')
    eq(report.generatedAt, NOW.toISOString())
    ok(!Number.isNaN(Date.parse(report.generatedAt)))
    includes(report.command, 'mutation-gate.mjs')
    includes(report.command, '--report out.json')
    eq(report.argv, ['--report', 'out.json'])
    eq(report.ok, true)
    eq(report.exitCode, 0)
    eq(report.fatal, null)
    eq(report.totals, { total: 1, killed: 1, survived: 0, invalid: 0, error: 0 })
    eq(report.manifests, ['fixture.json'])
    eq(report.results[0].status, 'killed')
  } finally {
    fx.cleanup()
  }
})

test('devtools.mutation.report_survivor', () => {
  const fx = withFixture('report-survivor', mutant({ replace: 'return a + b + 0' }))
  try {
    const report = buildReport(runGate(fx.root), { now: NOW, argv: ['--report', 'out.json'] })
    eq(report.ok, false)
    eq(report.exitCode, 1)
    eq(report.totals, { total: 1, killed: 0, survived: 1, invalid: 0, error: 0 })
    eq(report.results[0].status, 'survived')
  } finally {
    fx.cleanup()
  }
})

test('devtools.mutation.report_fatal', () => {
  const fx = withFixture('report-fatal', mutant({ scope: 'gibts-nicht' }))
  try {
    const report = buildReport(runGate(fx.root), { now: NOW, argv: [] })
    eq(report.ok, false)
    eq(report.exitCode, 1)
    eq(report.totals, { total: 0, killed: 0, survived: 0, invalid: 0, error: 0 })
    eq(report.results, [])
    eq(report.manifests, [])
    includes(report.fatal, 'Baseline')
  } finally {
    fx.cleanup()
  }
})

test('devtools.mutation.report_write', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-mutation-report-'))
  try {
    const file = path.join(base, 'tief', 'neu', 'report.json')
    const report = buildReport({
      ok: true,
      results: [{ id: 'a', manifest: 'fixture.json', scope: 'fixture', status: 'killed', reason: 'x' }],
    }, { now: NOW, argv: ['--report', file] })
    eq(writeReport(file, report), file)
    const raw = fs.readFileSync(file, 'utf8')
    ok(raw.endsWith('\n'))
    const parsed = JSON.parse(raw)
    eq(parsed.schema, 'factory.mutation-report.v1')
    eq(parsed.generatedAt, NOW.toISOString())
    eq(parsed.totals, { total: 1, killed: 1, survived: 0, invalid: 0, error: 0 })
    eq(parsed.results[0].id, 'a')
    eq(parsed.ok, true)
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('devtools.mutation.report_write_error', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-mutation-report-err-'))
  try {
    const dirTarget = path.join(base, 'zielordner')
    fs.mkdirSync(dirTarget)
    let dirFailed = false
    try { writeReport(dirTarget, { ok: true }) } catch { dirFailed = true }
    ok(dirFailed, 'Verzeichnis als Report-Ziel muss werfen')
    const blocker = path.join(base, 'datei')
    fs.writeFileSync(blocker, 'keine Tuer')
    let parentFailed = false
    try { writeReport(path.join(blocker, 'report.json'), { ok: true }) } catch { parentFailed = true }
    ok(parentFailed, 'Datei als Elternpfad muss werfen')
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('devtools.mutation.report_arg_error', () => {
  const none = parseReportArg(['--only', 'x'])
  eq(none.path, '')
  eq(none.error, '')
  const good = parseReportArg(['--report', '.freebuff/context/report.json'])
  eq(good.path, '.freebuff/context/report.json')
  eq(good.error, '')
  for (const args of [['--report'], ['--report', '--only', 'x'], ['--report', '   ']]) {
    const parsed = parseReportArg(args)
    eq(parsed.path, '')
    ok(parsed.error.length > 0, 'ungueltiger Report-Aufruf muss Fehler liefern')
  }
  const cli = spawnSync(process.execPath, ['devtools/gates/mutation-gate.mjs', '--report'], { cwd: ROOT, encoding: 'utf8' })
  ok(cli.status !== 0, 'CLI mit --report ohne Pfad muss rot sein')
  includes(String(cli.stderr), '--report')
})
