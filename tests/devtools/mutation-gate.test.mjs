// Pflichtfaelle fuer das Mutations-Gate selbst: Ein Mutant gilt nur dann als
// getoetet, wenn die Baseline des Scopes gruen ist und wirklich ein Testfall
// scheitert — nicht schon bei falschem Scope oder reinem Importfehler.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes, notOk } from '../helpers/harness.mjs'
import { runGate, buildReport, writeReport, parseReportArg, parseShardArg, partitionMutants } from '../../devtools/gates/mutation-gate.mjs'
import { resolveMutantScopes, baselineScopes } from '../../devtools/gates/mutation-scope.mjs'
import { aggregateReports } from '../../devtools/gates/mutation-aggregate.mjs'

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
  'devtools.mutation.shard_partition_covers_all',
  'devtools.mutation.shard_arg_validation',
  'devtools.mutation.aggregate_complete_and_gaps',
  'devtools.mutation.crlf_find_matches',
  'devtools.mutation.shard_pipeline_fixture',
  'devtools.mutation.scope_narrows_import_graph',
  'devtools.mutation.baseline_scopes_unique',
  'devtools.mutation.partition_scope_grouped',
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

test('devtools.mutation.shard_partition_covers_all', () => {
  const mutants = [
    { id: 'b', manifest: 'm1.json' }, { id: 'a', manifest: 'm2.json' },
    { id: 'c', manifest: 'm1.json' }, { id: 'd', manifest: 'm2.json' }, { id: 'e', manifest: 'm1.json' },
  ]
  const buckets = [1, 2, 3].map((index) => partitionMutants(mutants, { index, total: 3 }))
  const ids = buckets.flat().map((m) => m.id).sort()
  eq(ids, ['a', 'b', 'c', 'd', 'e'])
  eq(buckets.map((bucket) => bucket.length), [2, 2, 1])
  eq(partitionMutants(mutants, { index: 2, total: 3 }).map((m) => m.id), ['c', 'd'])
  eq(partitionMutants(mutants, null), mutants)
})

test('devtools.mutation.shard_arg_validation', () => {
  eq(parseShardArg(['--only', 'x']).total, 0)
  eq(parseShardArg(['--shard', '2/3']).index, 2)
  eq(parseShardArg(['--shard', '2/3']).total, 3)
  for (const args of [['--shard'], ['--shard', '0/3'], ['--shard', '4/3'], ['--shard', 'a/b'], ['--shard', '1/0']]) {
    ok(parseShardArg(args).error.length > 0, `ungueltig: ${args.join(' ')}`)
  }
  const cli = spawnSync(process.execPath, ['devtools/gates/mutation-gate.mjs', '--shard', '9/2'], { cwd: ROOT, encoding: 'utf8' })
  eq(cli.status, 2)
})

test('devtools.mutation.aggregate_complete_and_gaps', () => {
  const fx = withFixture('aggregate', mutant({ id: 'fixture.a' }))
  try {
    const id2 = { ...mutant({ id: 'fixture.b' }), find: 'return a + b', replace: 'return a - b' }
    fs.writeFileSync(path.join(fx.root, 'tests', 'mutation', 'fixture.json'), JSON.stringify({ mutants: [mutant({ id: 'fixture.a' }), id2] }))
    const report = (ids, status = 'killed') => ({
      schema: 'factory.mutation-report.v1', ok: status === 'killed', fatal: null,
      results: ids.map((id) => ({ id, status })),
    })
    eq(aggregateReports(fx.root, [report(['fixture.a']), report(['fixture.b'])], { shards: 2 }).ok, true)
    const missing = aggregateReports(fx.root, [report(['fixture.a'])], { shards: 2 })
    includes(missing.errors.join('\n'), 'Shard-Anzahl falsch')
    includes(missing.errors.join('\n'), 'Mutant fehlt in allen Shards: fixture.b')
    const dupe = aggregateReports(fx.root, [report(['fixture.a']), report(['fixture.a']), report(['fixture.b'])], { shards: 3 })
    includes(dupe.errors.join('\n'), 'Mutant doppelt: fixture.a')
    const survived = aggregateReports(fx.root, [report(['fixture.a']), report(['fixture.b'], 'survived')], { shards: 2 })
    includes(survived.errors.join('\n'), 'Mutant nicht getoetet: fixture.b')
    const unknown = aggregateReports(fx.root, [report(['fixture.a', 'fremd']), report(['fixture.b'])], { shards: 2 })
    includes(unknown.errors.join('\n'), 'Unbekannter Mutant: fremd')
  } finally { fx.cleanup() }
})

test('devtools.mutation.crlf_find_matches', () => {
  const fx = withFixture('crlf', mutant(), CLEAN.replace(/\n/g, '\r\n'))
  try {
    const result = runGate(fx.root)
    eq(result.ok, true)
    eq(result.results[0].status, 'killed')
    eq(fs.readFileSync(path.join(fx.root, 'factory', 'core', 'calc.mjs'), 'utf8'), CLEAN.replace(/\n/g, '\r\n'))
  } finally { fx.cleanup() }
})

test('devtools.mutation.shard_pipeline_fixture', () => {
  const fx = withFixture('shard-pipeline', mutant({ id: 'fixture.a' }))
  try {
    const manifest = path.join(fx.root, 'tests', 'mutation', 'fixture.json')
    fs.writeFileSync(manifest, JSON.stringify({ mutants: [mutant({ id: 'fixture.a' }), mutant({ id: 'fixture.b' })] }))
    const first = runGate(fx.root, { shard: { index: 1, total: 2 } })
    const second = runGate(fx.root, { shard: { index: 2, total: 2 } })
    eq([first.total, second.total], [1, 1])
    eq([first.ok, second.ok], [true, true])
    const combined = aggregateReports(fx.root, [
      { ...buildReport(first, { now: NOW }), name: 'shard-1.json' },
      { ...buildReport(second, { now: NOW }), name: 'shard-2.json' },
    ], { shards: 2 })
    eq(combined.ok, true, combined.errors.join('; '))
    eq(combined.killed, 2)
  } finally { fx.cleanup() }
})

test('devtools.mutation.scope_narrows_import_graph', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-mutation-scope-'))
  try {
    const write = (rel, text = '') => { const file = path.join(base, rel); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
    write('tests/test-schema.json', JSON.stringify({ schema: 'factory.test-schema.v1', platforms: ['win32', 'linux'],
      tiers: { fast: ['core/a.test.mjs', 'core/b.test.mjs'], hard: ['core/h.test.mjs', 'onlyhard/y.test.mjs'] } }))
    for (const [rel, text] of Object.entries({ 'factory/core/a.mjs': 'export const a = 1\n', 'factory/core/solo.mjs': 'export const solo = 1\n',
      'tests/core/a.test.mjs': "import '../../factory/core/a.mjs'\n", 'tests/core/b.test.mjs': 'export const helper = 1\n',
      'tests/core/h.test.mjs': "import '../../factory/core/a.mjs'\n", 'tests/onlyhard/y.test.mjs': 'export const hard = 1\n' })) write(rel, text)
    const resolved = resolveMutantScopes(base, [
      { id: 'hit', file: 'factory/core/a.mjs', scope: 'core' }, { id: 'miss', file: 'factory/core/solo.mjs', scope: 'core' },
      { id: 'hardonly', file: 'factory/core/solo.mjs', scope: 'onlyhard' }, { id: 'explicit', file: 'factory/core/a.mjs', scope: 'core/h.test.mjs' },
    ])
    eq(resolved[0].runScopes, ['core/a.test.mjs'])
    eq(resolved[0].weight, 1)
    eq(resolved[1].runScopes, ['core/a.test.mjs', 'core/b.test.mjs'], 'Fallback nutzt alle Fast-Dateien ohne Hard-Tests')
    eq(resolved[2].runScopes, ['onlyhard/y.test.mjs'], 'Hard-only-Scope darf seine Hard-Datei behalten')
    eq(resolved[3].runScopes, ['core/h.test.mjs'], 'expliziter Dateiscope bleibt unveraendert')
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('devtools.mutation.baseline_scopes_unique', () => {
  eq(baselineScopes([
    { scope: 'x', runScopes: ['x/b.test.mjs', 'x/a.test.mjs'] },
    { scope: 'x/a.test.mjs', runScopes: ['x/a.test.mjs', 'x/a.test.mjs'] },
    { scope: 'nur-scope' },
  ]), ['nur-scope', 'x/a.test.mjs', 'x/b.test.mjs'])
  eq(baselineScopes([{ scope: 'einzel' }]), ['einzel'])
})

test('devtools.mutation.partition_scope_grouped', () => {
  const grouped = [
    { id: 'r1', manifest: 'r.json', scope: 'runtime', weight: 2 }, { id: 'r2', manifest: 'r.json', scope: 'runtime', weight: 2 },
    { id: 'u1', manifest: 'u.json', scope: 'ui', weight: 2 }, { id: 'u2', manifest: 'u.json', scope: 'ui', weight: 2 },
  ]
  const first = partitionMutants(grouped, { index: 1, total: 2 }).map((m) => m.id)
  const second = partitionMutants(grouped, { index: 2, total: 2 }).map((m) => m.id)
  eq([...first, ...second].sort(), ['r1', 'r2', 'u1', 'u2'])
  eq(first, ['r1', 'r2'], 'kleine Scope-Gruppe bleibt zusammen')
  eq(second, ['u1', 'u2'])
  const heavy = [
    { id: 'z-heavy', manifest: 'z.json', scope: 'z', weight: 3 },
    { id: 'a-light', manifest: 'a.json', scope: 'a', weight: 2 }, { id: 'b-light', manifest: 'b.json', scope: 'b', weight: 2 },
  ]
  const buckets = [1, 2].map((index) => partitionMutants(heavy, { index, total: 2 }).map((m) => m.id))
  eq(buckets[0], ['z-heavy'], 'schwerste Gruppe zuerst in den ersten Shard')
  eq(buckets[1], ['a-light', 'b-light'])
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
