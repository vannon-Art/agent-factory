// Pflichtfaelle fuer das Mutations-Gate selbst: Ein Mutant gilt nur dann als
// getoetet, wenn die Baseline des Scopes gruen ist und wirklich ein Testfall
// scheitert — nicht schon bei falschem Scope oder reinem Importfehler.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, eq, ok, includes, notOk } from '../helpers/harness.mjs'
import { runGate } from '../../devtools/gates/mutation-gate.mjs'

export const required = [
  'devtools.mutation.killed_mutant',
  'devtools.mutation.survivor_red',
  'devtools.mutation.invalid_find',
  'devtools.mutation.path_escape_invalid',
  'devtools.mutation.wrong_scope_baseline_red',
  'devtools.mutation.import_error_not_killed',
  'devtools.mutation.baseline_red',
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
