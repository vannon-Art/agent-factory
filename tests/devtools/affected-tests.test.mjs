// Pflichtfaelle fuer die betroffene Testauswahl: Doku aendert keine Tests,
// der Importgraph findet die zustaendige Suite, und alles Unabbildbare faellt
// konservativ auf die schnelle Linie zurueck statt still zu ueberspringen.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes } from '../helpers/harness.mjs'
import { affectedPlan } from '../../devtools/tools/affected-tests.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const CLI = path.join(ROOT, 'devtools', 'tools', 'affected-tests.mjs')

export const required = [
  'devtools.affected.graph',
  'devtools.affected.docs_skip',
  'devtools.affected.fallbacks',
  'devtools.affected.direct_test',
  'devtools.affected.usage_exit2',
]

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-affected-'))
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    fs.writeFileSync(path.join(root, rel), text)
  }
  write('factory/core/a.mjs', "import './b.mjs'\nexport const a = 1\n")
  write('factory/core/b.mjs', 'export const b = 2\n')
  write('factory/core/lose.mjs', 'export const lose = 3\n')
  write('tests/core/a.test.mjs', "import '../../factory/core/a.mjs'\nexport const x = 1\n")
  write('tests/core/other.test.mjs', "import { test } from '../helpers/harness.mjs'\n")
  write('tests/helpers/harness.mjs', 'export const test = () => {}\n')
  return { root, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) }
}

test('devtools.affected.graph', () => {
  const fx = fixture()
  try {
    const direct = affectedPlan({ root: fx.root, changed: ['factory/core/a.mjs'] })
    eq(direct.mode, 'tests')
    eq(direct.tests, ['core/a.test.mjs'])
    const transitive = affectedPlan({ root: fx.root, changed: ['factory/core/b.mjs'] })
    eq(transitive.mode, 'tests')
    eq(transitive.tests, ['core/a.test.mjs'])
    const twice = affectedPlan({ root: fx.root, changed: ['factory/core/b.mjs', 'factory/core/b.mjs'] })
    eq(twice.tests, ['core/a.test.mjs'])
    const empty = affectedPlan({ root: fx.root, changed: [] })
    eq(empty.mode, 'skip')
  } finally {
    fx.cleanup()
  }
})

test('devtools.affected.docs_skip', () => {
  const fx = fixture()
  try {
    const plan = affectedPlan({ root: fx.root, changed: ['README.md', 'docs/TESTGATE.md', 'docs/bild.png'] })
    eq(plan.mode, 'skip')
    eq(plan.tests, [])
    includes(plan.reason, 'Doku')
  } finally {
    fx.cleanup()
  }
})

test('devtools.affected.fallbacks', () => {
  const fx = fixture()
  try {
    const infra = affectedPlan({ root: fx.root, changed: ['devtools/gates/loc-cap.mjs'] })
    eq(infra.mode, 'fast-all')
    includes(infra.reason, 'Infrastruktur')
    const packageJson = affectedPlan({ root: fx.root, changed: ['package.json'] })
    eq(packageJson.mode, 'fast-all')
    const noEdge = affectedPlan({ root: fx.root, changed: ['factory/core/lose.mjs'] })
    eq(noEdge.mode, 'fast-all')
    includes(noEdge.reason, 'ohne Testkante')
    const unknown = affectedPlan({ root: fx.root, changed: ['factory/neu/unbekannt.mjs'] })
    eq(unknown.mode, 'fast-all')
    includes(unknown.reason, 'nicht abbildbar')
    const unknownTest = affectedPlan({ root: fx.root, changed: ['tests/neu/unbekannt.test.mjs'] })
    eq(unknownTest.mode, 'fast-all')
  } finally {
    fx.cleanup()
  }
})

test('devtools.affected.direct_test', () => {
  const fx = fixture()
  try {
    const plan = affectedPlan({ root: fx.root, changed: ['tests/core/other.test.mjs'] })
    eq(plan.mode, 'tests')
    eq(plan.tests, ['core/other.test.mjs'])
    const helper = affectedPlan({ root: fx.root, changed: ['tests/helpers/harness.mjs'] })
    eq(helper.mode, 'fast-all')
  } finally {
    fx.cleanup()
  }
})

test('devtools.affected.usage_exit2', () => {
  const missing = spawnSync(process.execPath, [CLI, '--base'], { cwd: ROOT, encoding: 'utf8' })
  eq(missing.status, 2, missing.stderr)
  ok(/devtools\/tools\/affected-tests\.mjs:\d+ E_AFFECTED_USAGE/.test(missing.stderr), missing.stderr)
  const unknown = spawnSync(process.execPath, [CLI, '--nein'], { cwd: ROOT, encoding: 'utf8' })
  eq(unknown.status, 2, unknown.stderr)
  includes(unknown.stderr, 'unbekannte Option: --nein')
})
