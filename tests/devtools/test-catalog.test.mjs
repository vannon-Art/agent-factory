// Pflichtfaelle fuer Test-Schema und Testkatalog: Sammellauf ohne Ausfuehrung,
// statischer Importgraph, Ausnahmen mit Grund/Owner, Doku-Marker und Gate.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { buildCatalog, computeReachability, loadExemptions, parseImports, validateCatalog } from '../../devtools/catalog/build-catalog.mjs'
import { MARKER_END, MARKER_START, renderMarker, replaceMarker } from '../../devtools/catalog/render.mjs'
import { generate, syncTestSchema } from '../../devtools/catalog/catalog-gate.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const HARNESS = pathToFileURL(path.join(ROOT, 'tests', 'helpers', 'harness.mjs')).href
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'factory-catalog-'))

export const required = [
  'devtools.catalog.runner_list_no_execution',
  'devtools.catalog.runner_tier_filter',
  'devtools.catalog.imports_and_reachability',
  'devtools.catalog.validation_errors',
  'devtools.catalog.exemption_reason_owner',
  'devtools.catalog.markers_and_drift',
  'devtools.catalog.schema_sync',
  'devtools.catalog.gate_current_green',
]

test('devtools.catalog.runner_list_no_execution', () => {
  const base = tmp()
  try {
    const testsDir = path.join(base, 'tests')
    fs.mkdirSync(testsDir)
    const marker = path.join(base, 'lief.txt')
    fs.writeFileSync(path.join(testsDir, 'probe.test.mjs'), [
      `import fs from 'node:fs'`,
      `import { test } from ${JSON.stringify(HARNESS)}`,
      `export const required = ['probe.eins']`,
      `export const meta = { description: 'nur sammeln' }`,
      `test('probe.eins', () => { fs.writeFileSync(${JSON.stringify(marker)}, 'x') })`,
    ].join('\n'))
    const run = spawnSync(process.execPath, ['tests/run.mjs', '--list', '--json', '--tests-dir', testsDir], {
      cwd: ROOT, encoding: 'utf8', timeout: 30000,
    })
    eq(run.status, 0, run.stderr)
    const parsed = JSON.parse(run.stdout)
    eq(parsed.ok, true)
    eq(parsed.totals, { files: 1, cases: 1 })
    eq(parsed.files[0].required, ['probe.eins'])
    eq(parsed.files[0].caseIds, ['probe.eins'])
    eq(parsed.files[0].meta, { description: 'nur sammeln' })
    eq(fs.existsSync(marker), false, '--list darf keinen Testfall ausfuehren')
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('devtools.catalog.runner_tier_filter', () => {
  const base = tmp()
  try {
    const testsDir = path.join(base, 'tests')
    fs.mkdirSync(testsDir)
    const writeTest = (name, id) => fs.writeFileSync(path.join(testsDir, name), [
      `import { test } from ${JSON.stringify(HARNESS)}`,
      `export const required = ['${id}']`,
      `test('${id}', () => {})`,
    ].join('\n'))
    writeTest('fast.test.mjs', 'fixture.fast')
    writeTest('hard.test.mjs', 'fixture.hard')
    fs.writeFileSync(path.join(testsDir, 'test-schema.json'), JSON.stringify({
      schema: 'factory.test-schema.v1', tiers: { fast: ['fast.test.mjs'], hard: ['hard.test.mjs'] },
    }))
    const call = (...args) => spawnSync(process.execPath, ['tests/run.mjs', '--json', '--tests-dir', testsDir, ...args], { cwd: ROOT, encoding: 'utf8', timeout: 30000 })
    const fast = call('--tier', 'fast')
    eq(fast.status, 0, fast.stderr)
    eq(JSON.parse(fast.stdout).files.map((f) => f.file), ['fast.test.mjs'])
    const hard = call('--tier', 'hard')
    eq(hard.status, 0, hard.stderr)
    eq(JSON.parse(hard.stdout).files.map((f) => f.file), ['hard.test.mjs'])
    // Unklassifizierte Datei oder kaputtes Schema sind rot, nie stiller Skip.
    fs.writeFileSync(path.join(testsDir, 'neu.test.mjs'), `import { test } from ${JSON.stringify(HARNESS)}\nexport const required = ['fixture.neu']\ntest('fixture.neu', () => {})\n`)
    const gap = call('--tier', 'fast')
    eq(gap.status, 1)
    includes(gap.stdout, 'Testdatei ohne Tier: neu.test.mjs')
    fs.rmSync(path.join(testsDir, 'test-schema.json'))
    const missing = call('--tier', 'fast')
    eq(missing.status, 1)
    includes(missing.stdout, 'Test-Schema nicht lesbar')
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('devtools.catalog.imports_and_reachability', () => {
  const base = tmp()
  try {
    fs.mkdirSync(path.join(base, 'factory', 'core'), { recursive: true })
    fs.mkdirSync(path.join(base, 'tests', 'core'), { recursive: true })
    fs.writeFileSync(path.join(base, 'factory', 'core', 'a.mjs'), "import './b.mjs'\nexport const a = 1\n")
    fs.writeFileSync(path.join(base, 'factory', 'core', 'b.mjs'), 'export const b = 2\n')
    fs.writeFileSync(path.join(base, 'factory', 'core', 'lose.mjs'), 'export const lose = 3\n')
    fs.writeFileSync(path.join(base, 'tests', 'core', 'a.test.mjs'), "import '../../factory/core/a.mjs'\n")
    eq(parseImports("import x from './x.mjs'\nimport('./y.mjs')\nimport 'z.css'"), ['./x.mjs', './y.mjs'])
    const products = ['factory/core/a.mjs', 'factory/core/b.mjs', 'factory/core/lose.mjs']
    const reachable = computeReachability(base, ['core/a.test.mjs'], products)
    eq(reachable, ['factory/core/a.mjs', 'factory/core/b.mjs'])
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('devtools.catalog.validation_errors', () => {
  const base = {
    testFiles: ['a.test.mjs'],
    tiers: { fast: new Set(['a.test.mjs', 'geist.test.mjs']), hard: new Set(['a.test.mjs']) },
    manifests: [{ manifest: 'm.json', mutants: 1, scopes: ['fehlt', 'a.test.mjs'] }, { manifest: 'leer.json', mutants: 0, scopes: [] }],
    products: ['factory/a.mjs', 'factory/b.mjs'],
    reachable: ['factory/a.mjs'],
    exemptions: { entries: { 'factory/b.mjs': { reason: 'x', owner: 'y' } }, errors: [] },
  }
  const errors = validateCatalog(base)
  includes(errors.join('\n'), 'in beiden Tiers')
  includes(errors.join('\n'), 'Tier nennt unbekannte Testdatei')
  includes(errors.join('\n'), 'trifft keine Testdatei')
  includes(errors.join('\n'), 'Manifest ohne Mutanten')
  ok(!errors.some((line) => line.includes('Produktdatei ohne Testbezug')))
  const withoutTier = validateCatalog({
    ...base, testFiles: ['a.test.mjs', 'b.test.mjs'], tiers: { fast: new Set(['a.test.mjs']), hard: new Set() },
  })
  includes(withoutTier.join('\n'), 'Testdatei ohne Tier: b.test.mjs')
  // Ohne Ausnahme ist die unerreichbare Datei rot; Ausnahmen fuer erreichbare oder fremde Dateien ebenso.
  const missing = validateCatalog({ ...base, tiers: { fast: new Set(['a.test.mjs']), hard: new Set() }, exemptions: { entries: {}, errors: [] } })
  includes(missing.join('\n'), 'Produktdatei ohne Testbezug: factory/b.mjs')
  const dead = validateCatalog({
    ...base,
    tiers: { fast: new Set(['a.test.mjs']), hard: new Set() },
    exemptions: { entries: { 'factory/a.mjs': { reason: 'x', owner: 'y' }, 'factory/weg.mjs': { reason: 'x', owner: 'y' } }, errors: [] },
  })
  includes(dead.join('\n'), 'bereits erreichbare Datei')
  includes(dead.join('\n'), 'unbekannte Produktdatei')
})

test('devtools.catalog.exemption_reason_owner', () => {
  const base = tmp()
  try {
    fs.mkdirSync(path.join(base, 'devtools'))
    fs.writeFileSync(path.join(base, 'devtools', 'test-coverage-exempt.json'), JSON.stringify({
      exempt: {
        'factory/a.mjs': { reason: 'Einstieg', owner: 'runtime' },
        'factory/b.mjs': { reason: '', owner: 'runtime' },
      },
    }))
    const loaded = loadExemptions(base)
    includes(loaded.errors.join('\n'), 'ohne Owner oder Grund: factory/b.mjs')
    ok(!loaded.errors.some((line) => line.includes('factory/a.mjs')))
    eq(loaded.entries['factory/a.mjs'].owner, 'runtime')
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('devtools.catalog.markers_and_drift', () => {
  const base = tmp()
  try {
    const root = path.join(base, 'repo')
    fs.mkdirSync(path.join(root, 'tests', 'mutation'), { recursive: true })
    fs.mkdirSync(path.join(root, 'factory', 'core'), { recursive: true })
    fs.mkdirSync(path.join(root, 'docs'), { recursive: true })
    fs.mkdirSync(path.join(root, 'devtools'), { recursive: true })
    fs.writeFileSync(path.join(root, 'tests', 'test-schema.json'), JSON.stringify({
      schema: 'factory.test-schema.v1', tiers: { fast: ['core/a.test.mjs'], hard: [] },
    }))
    fs.writeFileSync(path.join(root, 'tests', 'mutation', 'm.json'), JSON.stringify({ mutants: [
      { id: 'm1', file: 'factory/core/a.mjs', find: 'x', replace: 'y', scope: 'core/a.test.mjs' },
    ] }))
    fs.writeFileSync(path.join(root, 'factory', 'core', 'a.mjs'), 'export const a = 1\n')
    fs.mkdirSync(path.join(root, 'tests', 'core'), { recursive: true })
    fs.writeFileSync(path.join(root, 'tests', 'core', 'a.test.mjs'), "import '../../factory/core/a.mjs'\n")
    fs.writeFileSync(path.join(root, 'devtools', 'test-coverage-exempt.json'), JSON.stringify({ exempt: {} }))
    fs.writeFileSync(path.join(root, 'AGENTS.md'), `# A\n\n${MARKER_START}\nalt\n${MARKER_END}\n`)
    fs.writeFileSync(path.join(root, 'docs', 'TESTGATE.md'), `# T\n\n${MARKER_START}\n${MARKER_END}\n`)
    fs.writeFileSync(path.join(root, 'README.md'), `# R\n\nText.\n\n${MARKER_START}\n${MARKER_END}\n`)
    fs.writeFileSync(path.join(root, 'docs', 'AUDIT_TESTLINIE.md'), `# Aud\n\n${MARKER_START}\n${MARKER_END}\n`)
    const list = {
      ok: true,
      files: [{ file: 'core/a.test.mjs', ok: true, errors: [], required: ['core.a'], caseIds: ['core.a'], meta: null }],
    }
    const first = generate(root, { list })
    eq(first.errors, [])
    const { catalog } = first
    eq(catalog.totals.testFiles, 1)
    eq(catalog.totals.cases, 1)
    eq(catalog.totals.mutants, 1)
    eq(catalog.totals.exempt, 0)
    ok(catalog.totals.productLines > 0, 'Produktzeilen muessen gezaehlt werden')
    ok(catalog.totals.toolFiles > 0, 'Werkzeugdateien muessen gezaehlt werden')
    eq(catalog.totals.legacyFiles, 0)
    includes(first.files['docs/TESTKATALOG.md'], 'core/a.test.mjs')
    includes(first.files['AGENTS.md'], 'Testdateien: 1')
    includes(first.files['README.md'], 'Testdateien: 1')
    includes(first.files['README.md'], 'Text.')
    notOk(first.files['AGENTS.md'].includes('\nalt\n'))
    // Marker fehlt -> Fehler statt stiller Doku (auch im README).
    fs.writeFileSync(path.join(root, 'AGENTS.md'), '# A ohne Marker\n')
    const broken = generate(root, { list })
    includes(broken.errors.join('\n'), 'AGENTS.md: Marker')
    fs.writeFileSync(path.join(root, 'AGENTS.md'), `# A\n\n${MARKER_START}\n${MARKER_END}\n`)
    fs.writeFileSync(path.join(root, 'README.md'), '# R ohne Marker\n')
    const brokenReadme = generate(root, { list })
    includes(brokenReadme.errors.join('\n'), 'README.md: Marker')
    // Marker-Ersetzung ist rein und bytegleich bei erneutem Lauf.
    const marker = renderMarker(catalog)
    const doc = `x\n${MARKER_START}\n${MARKER_END}\ny\n`
    const once = replaceMarker(doc, marker)
    eq(replaceMarker(once, marker), once)
    eq(replaceMarker('ohne marker', marker), null)
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('devtools.catalog.schema_sync', () => {
  const base = tmp()
  try {
    fs.mkdirSync(path.join(base, 'tests'), { recursive: true })
    const file = path.join(base, 'tests', 'test-schema.json')
    fs.writeFileSync(file, JSON.stringify({
      schema: 'factory.test-schema.v1', platforms: ['win32', 'linux'],
      tiers: { fast: ['alt.test.mjs', 'core/a.test.mjs', 'core/h.test.mjs'], hard: ['core/h.test.mjs', 'weg.test.mjs'] },
    }))
    const list = { ok: true, files: [
      { file: 'core/a.test.mjs' }, { file: 'core/h.test.mjs' }, { file: 'core/neu.test.mjs' },
    ] }
    const first = syncTestSchema(base, list)
    eq(first, { changed: true, error: '' })
    const synced = JSON.parse(fs.readFileSync(file, 'utf8'))
    eq(synced.schema, 'factory.test-schema.v1')
    eq(synced.platforms, ['win32', 'linux'])
    eq(synced.tiers.fast, ['core/a.test.mjs', 'core/neu.test.mjs'])
    eq(synced.tiers.hard, ['core/h.test.mjs'])
    const second = syncTestSchema(base, list)
    eq(second, { changed: false, error: '' })
    const broken = path.join(base, 'kaputt')
    fs.mkdirSync(path.join(broken, 'tests'), { recursive: true })
    fs.writeFileSync(path.join(broken, 'tests', 'test-schema.json'), '{kaputt')
    includes(syncTestSchema(broken, list).error, 'nicht lesbar')
    includes(syncTestSchema(base, { ok: false, files: [] }).error, 'Sammellauf rot')
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('devtools.catalog.gate_current_green', () => {
  const run = spawnSync(process.execPath, ['devtools/catalog/catalog-gate.mjs', '--check'], {
    cwd: ROOT, encoding: 'utf8', timeout: 180000,
  })
  eq(run.status, 0, `${run.stdout}\n${run.stderr}`)
  includes(run.stdout, 'TESTKATALOG GATE gruen')
  const bad = spawnSync(process.execPath, ['devtools/catalog/catalog-gate.mjs'], { cwd: ROOT, encoding: 'utf8' })
  eq(bad.status, 2, 'Aufruf ohne Modus ist Exit 2')
})
