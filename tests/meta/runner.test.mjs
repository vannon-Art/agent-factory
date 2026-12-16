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
  return { code: result.status, signal: result.signal, out: result.stdout || '', err: result.stderr || '' }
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
  includes(result.out, 'FAIL  meta.fx.fail_assert')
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
  includes(result.out, 'FAIL  meta.fx.mixed_fail — absichtlich kaputt')
  includes(result.out, '2 Dateien')
  includes(result.out, 'GATE fail')
})
