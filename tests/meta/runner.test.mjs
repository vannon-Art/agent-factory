// Meta-Tests: beweisen, dass der Runner nie still gruen wird. Jeder Fall
// startet tests/run.mjs gegen ein Fixture und prueft den Exit-Code.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes, notOk } from '../helpers/harness.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const RUN = path.join(ROOT, 'tests/run.mjs')
const FIX = path.join(ROOT, 'tests/meta/fixtures')

function run(args, timeout = 15000) {
  const result = spawnSync(process.execPath, [RUN, ...args], { cwd: ROOT, encoding: 'utf8', timeout })
  return { code: result.status, signal: result.signal, pid: result.pid, out: result.stdout || '', err: result.stderr || '' }
}

const fixture = (name) => path.join(FIX, name)
const output = (result) => `${result.out}\n${result.err}`

export const required = [
  'meta.runner.pass_exit0',
  'meta.runner.assertion_fail_exit1',
  'meta.runner.no_required_exit1',
  'meta.runner.empty_required_exit1',
  'meta.runner.missing_required_id_exit1',
  'meta.runner.zero_cases_exit1',
  'meta.runner.duplicate_id_exit1',
  'meta.runner.import_error_exit1',
  'meta.runner.timeout_exit1',
  'meta.runner.no_test_files_exit1',
  'meta.runner.scope_filter',
  'meta.runner.scope_without_match_exit1',
  'meta.runner.json_output',
  'meta.runner.human_lists_pass_and_fail',
  'meta.runner.multi_scope_missing_exit1',
  'meta.runner.cross_file_duplicate_exit1',
  'meta.runner.dynamic_registration_fails',
  'meta.runner.invalid_required_entries_exit1',
  'meta.runner.json_failure_path',
  'meta.runner.timeout_equals_invalid_exit2',
  'meta.runner.timeout_equals_nonpositive_exit2',
  'meta.runner.timeout_equals_valid',
  'meta.runner.empty_equals_values_exit2',
  'meta.runner.structured_failure_line',
  'meta.runner.parallel_pool',
  'meta.runner.jobs_validation',
]

test('meta.runner.pass_exit0', () => {
  const result = run(['--tests-dir', fixture('pass')])
  eq(result.code, 0, output(result))
  includes(result.out, 'PASS  meta.fx.pass_add')
  includes(result.out, 'GATE gruen')
})

test('meta.runner.assertion_fail_exit1', () => {
  const result = run(['--tests-dir', fixture('fail')])
  eq(result.code, 1, output(result))
  includes(result.out, 'E_TEST_ASSERT meta.fx.fail_assert')
  includes(result.out, 'GATE fail')
})

test('meta.runner.no_required_exit1', () => {
  const result = run(['--tests-dir', fixture('no-required')])
  eq(result.code, 1, output(result))
  includes(result.out, 'required fehlt oder ist leer')
})

test('meta.runner.empty_required_exit1', () => {
  const result = run(['--tests-dir', fixture('empty-required')])
  eq(result.code, 1, output(result))
  includes(result.out, 'required fehlt oder ist leer')
})

test('meta.runner.missing_required_id_exit1', () => {
  const result = run(['--tests-dir', fixture('missing-required-id')])
  eq(result.code, 1, output(result))
  includes(result.out, 'required-ID nicht registriert: meta.fx.fehlt')
})

test('meta.runner.zero_cases_exit1', () => {
  const result = run(['--tests-dir', fixture('zero-cases')])
  eq(result.code, 1, output(result))
  includes(result.out, 'keine Testfaelle registriert')
})

test('meta.runner.duplicate_id_exit1', () => {
  const result = run(['--tests-dir', fixture('duplicate')])
  eq(result.code, 1, output(result))
  includes(result.out, 'doppelte Fall-ID: meta.fx.doppelt')
})

test('meta.runner.import_error_exit1', () => {
  const result = run(['--tests-dir', fixture('import-error')])
  eq(result.code, 1, output(result))
  includes(result.out, 'Importfehler')
})

test('meta.runner.timeout_exit1', () => {
  const result = run(['--tests-dir', fixture('timeout'), '--timeout', '300'])
  eq(result.code, 1, output(result))
  includes(result.out, 'Timeout nach 300ms')
})

test('meta.runner.no_test_files_exit1', () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-tests-empty-'))
  try {
    const result = run(['--tests-dir', empty])
    eq(result.code, 1, output(result))
    includes(result.out, 'keine Testdateien gefunden')
  } finally {
    fs.rmSync(empty, { recursive: true, force: true })
  }
})

test('meta.runner.scope_filter', () => {
  const onlyA = run(['--tests-dir', fixture('scope'), '--scope', 'a'])
  eq(onlyA.code, 0, output(onlyA))
  includes(onlyA.out, 'PASS  meta.fx.scope_a')
  notOk(onlyA.out.includes('meta.fx.scope_b'), 'scope b darf nicht mitlaufen')
  const both = run(['--tests-dir', fixture('scope'), '--scope', 'a', '--scope', 'b'])
  eq(both.code, 0, output(both))
  includes(both.out, 'PASS  meta.fx.scope_a')
  includes(both.out, 'PASS  meta.fx.scope_b')
})

test('meta.runner.scope_without_match_exit1', () => {
  const result = run(['--tests-dir', fixture('scope'), '--scope', 'gibt-es-nicht'])
  eq(result.code, 1, output(result))
  includes(result.out, 'keine Testdateien gefunden')
})

test('meta.runner.json_output', () => {
  const result = run(['--tests-dir', fixture('pass'), '--json'])
  eq(result.code, 0, output(result))
  const parsed = JSON.parse(result.out)
  ok(parsed.ok, 'json.ok muss true sein')
  eq(parsed.totals.files, 1)
  eq(parsed.totals.cases, 2)
  eq(parsed.totals.failed, 0)
})

test('meta.runner.human_lists_pass_and_fail', () => {
  const result = run(['--tests-dir', fixture('mixed')])
  eq(result.code, 1, output(result))
  includes(result.out, 'PASS  meta.fx.mixed_pass')
  includes(result.out, 'E_TEST_ASSERT meta.fx.mixed_fail — absichtlich kaputt')
  includes(result.out, '2 Dateien')
  includes(result.out, 'GATE fail')
})

test('meta.runner.multi_scope_missing_exit1', () => {
  const result = run(['--tests-dir', fixture('scope'), '--scope', 'a', '--scope', 'gibt-es-nicht'])
  eq(result.code, 1, output(result))
  includes(result.out, 'keine Testdateien gefunden fuer Scope: gibt-es-nicht')
  includes(result.out, 'GATE fail')
  notOk(result.out.includes('PASS  meta.fx.scope_a'), 'ein fehlender Scope darf keinen gruenen Lauf erlauben')
})

test('meta.runner.cross_file_duplicate_exit1', () => {
  const result = run(['--tests-dir', fixture('cross-duplicate')])
  eq(result.code, 1, output(result))
  includes(result.out, 'doppelte Fall-ID ueber Dateien: meta.fx.cross_doppelt')
  includes(result.out, 'GATE fail')
})

test('meta.runner.dynamic_registration_fails', () => {
  const result = run(['--tests-dir', fixture('dynamic')])
  eq(result.code, 1, output(result))
  includes(result.out, 'E_TEST_ASSERT meta.fx.dynamic_outer')
  includes(result.out, 'gesperrt')
  includes(result.out, 'GATE fail')
})

test('meta.runner.invalid_required_entries_exit1', () => {
  const result = run(['--tests-dir', fixture('invalid-required')])
  eq(result.code, 1, output(result))
  includes(result.out, 'required enthaelt ungueltige IDs')
  includes(result.out, 'GATE fail')
})

test('meta.runner.json_failure_path', () => {
  const result = run(['--tests-dir', fixture('fail'), '--json'])
  eq(result.code, 1, output(result))
  const parsed = JSON.parse(result.out)
  eq(parsed.ok, false)
  eq(parsed.totals.failed, 1)
  eq(parsed.files[0].ok, false)
  const scoped = run(['--tests-dir', fixture('scope'), '--scope', 'a', '--scope', 'gibt-es-nicht', '--json'])
  eq(scoped.code, 1, output(scoped))
  const bad = JSON.parse(scoped.out)
  eq(bad.ok, false)
  ok(Array.isArray(bad.errors) && bad.errors.some((line) => line.includes('gibt-es-nicht')), 'JSON-Fehlerpfad muss errors nennen')
})

test('meta.runner.timeout_equals_invalid_exit2', () => {
  for (const value of ['abc', '']) {
    const result = run(['--tests-dir', fixture('pass'), `--timeout=${value}`])
    eq(result.code, 2, output(result))
    includes(result.err, `--timeout ungueltig: ${value}`)
    notOk(output(result).includes('Timeout nach'), 'ungueltiger Timeout darf nicht als Lauf-Timeout enden')
  }
})

test('meta.runner.timeout_equals_nonpositive_exit2', () => {
  for (const value of ['0', '-5']) {
    const result = run(['--tests-dir', fixture('pass'), `--timeout=${value}`])
    eq(result.code, 2, output(result))
    includes(result.err, `--timeout ungueltig: ${value}`)
    notOk(output(result).includes('Timeout nach'), 'nichtpositiver Timeout ist ein Argumentfehler, kein Lauf-Timeout')
  }
})

test('meta.runner.timeout_equals_valid', () => {
  const result = run(['--tests-dir', fixture('pass'), '--timeout=5000'])
  eq(result.code, 0, output(result))
  includes(result.out, 'PASS  meta.fx.pass_add')
  includes(result.out, 'GATE gruen')
  notOk(output(result).includes('ungueltig'), 'gueltiger Timeout darf nicht als ungueltig gemeldet werden')
})

test('meta.runner.structured_failure_line', () => {
  const fail = run(['--tests-dir', fixture('fail')])
  eq(fail.code, 1, output(fail))
  ok(/tests\/meta\/fixtures\/fail\/assert\.test\.mjs:5 E_TEST_ASSERT meta\.fx\.fail_assert/.test(fail.out), fail.out)
  const broken = run(['--tests-dir', fixture('import-error')])
  eq(broken.code, 1, output(broken))
  ok(/broken\.test\.mjs:1 E_TEST_FILE Importfehler/.test(broken.out), broken.out)
  const usage = run(['--tests-dir', fixture('pass'), '--unbekannt'])
  eq(usage.code, 2, output(usage))
  ok(/tests\/run\.mjs:\d+ E_TEST_USAGE unbekannte Option: --unbekannt/.test(usage.err), usage.err)
})

test('meta.runner.empty_equals_values_exit2', () => {
  const scope = run(['--tests-dir', fixture('pass'), '--scope='])
  eq(scope.code, 2, output(scope))
  includes(scope.err, '--scope braucht einen Wert')
  const dir = run(['--tests-dir=', '--scope', 'pass'])
  eq(dir.code, 2, output(dir))
  includes(dir.err, '--tests-dir braucht einen Wert')
})

test('meta.runner.parallel_pool', () => {
  // Zwei Dateien warten auf einander: mit zwei Jobs gruen, mit einem rot.
  const parallel = run(['--tests-dir', fixture('parallel'), '--jobs', '2'], 15000)
  eq(parallel.code, 0, output(parallel))
  includes(parallel.out, 'PASS  meta.fx.parallel_a')
  includes(parallel.out, 'PASS  meta.fx.parallel_b')
  const serial = run(['--tests-dir', fixture('parallel'), '--jobs', '1'], 15000)
  eq(serial.code, 1, output(serial))
  includes(serial.out, 'E_TEST_ASSERT meta.fx.parallel_a')
  for (const pid of [parallel.pid, serial.pid]) fs.rmSync(path.join(os.tmpdir(), `factory-meta-parallel-${pid}`), { recursive: true, force: true })
})

test('meta.runner.jobs_validation', () => {
  for (const value of ['0', '-1', 'abc', '1.5']) {
    const result = run(['--tests-dir', fixture('pass'), '--jobs', value])
    eq(result.code, 2, output(result))
    includes(result.err, `--jobs ungueltig: ${value}`)
  }
  for (const args of [['--jobs'], ['--jobs=']]) {
    const result = run(['--tests-dir', fixture('pass'), ...args])
    eq(result.code, 2, output(result))
    includes(result.err, '--jobs braucht einen Wert')
  }
  const valid = run(['--tests-dir', fixture('pass'), '--jobs=2'])
  eq(valid.code, 0, output(valid))
  includes(valid.out, 'GATE gruen')
})
