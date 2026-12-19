// Pflichtfaelle fuer den Test-Cache: gruene Dateien laufen nur bei Inhalts-,
// Import- oder Datenaenderung neu; rote Dateien werden nie gecacht, und
// --no-cache erzwingt echte Laeufe. Der Cache liegt ausserhalb des Baums im
// Temp-Verzeichnis des Tests.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test, eq, ok, includes } from '../helpers/harness.mjs'
import { loadMergedCache, resolveCacheFiles } from '../helpers/test-cache.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const RUN = path.join(ROOT, 'tests', 'run.mjs')
const HARNESS = pathToFileURL(path.join(ROOT, 'tests', 'helpers', 'harness.mjs')).href

export const required = [
  'devtools.cache.hit_and_invalidate',
  'devtools.cache.data_touch',
  'devtools.cache.dir_content_portable',
  'devtools.cache.failure_not_cached',
  'devtools.cache.no_cache_flag',
  'devtools.cache.merge_union',
  'devtools.cache.overlay_files',
  'devtools.cache.usage_exit2',
]

function setup() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-test-cache-'))
  const testsDir = path.join(base, 'tests')
  fs.mkdirSync(testsDir, { recursive: true })
  const counter = path.join(base, 'counter.txt')
  const cacheFile = path.join(base, 'cache.json')
  return { base, testsDir, counter, cacheFile, cleanup: () => fs.rmSync(base, { recursive: true, force: true }) }
}

function writeTest(fx, name, body) {
  fs.writeFileSync(path.join(fx.testsDir, name), [
    `import fs from 'node:fs'`,
    `import { test } from ${JSON.stringify(HARNESS)}`,
    `export const required = ['cache.fall']`,
    body,
  ].join('\n'))
}

function run(fx, extra = []) {
  const result = spawnSync(process.execPath, [
    RUN, '--tests-dir', fx.testsDir, '--cache-file', fx.cacheFile, '--json', ...extra,
  ], { cwd: ROOT, encoding: 'utf8', timeout: 30000 })
  let parsed = null
  try { parsed = JSON.parse(result.stdout) } catch { /* Fehlerpfad unten */ }
  return { status: result.status, parsed, out: result.stdout || '', err: result.stderr || '' }
}

const count = (fx) => (fs.existsSync(fx.counter) ? fs.readFileSync(fx.counter, 'utf8').length : 0)

test('devtools.cache.hit_and_invalidate', () => {
  const fx = setup()
  try {
    fs.writeFileSync(path.join(fx.testsDir, 'dep.mjs'), 'export const value = 1\n')
    fs.mkdirSync(path.join(fx.testsDir, '.cache'), { recursive: true })
    fs.writeFileSync(path.join(fx.testsDir, '.cache', 'marker'), '1')
    writeTest(fx, 'a.test.mjs', [
      `import { value } from './dep.mjs'`,
      `const cacheHint = '.cache'`,
      `test('cache.fall', () => { fs.appendFileSync(${JSON.stringify(fx.counter)}, 'x'); if (!cacheHint || value > 2) throw new Error('dep') })`,
    ].join('\n'))
    const first = run(fx)
    eq(first.status, 0, first.out + first.err)
    eq(first.parsed.cached, 0)
    eq(count(fx), 1)
    const second = run(fx)
    eq(second.status, 0, second.out + second.err)
    eq(second.parsed.cached, 1)
    eq(second.parsed.files[0].cached, true)
    eq(count(fx), 1, 'Cache-Treffer darf den Test nicht ausfuehren')
    fs.writeFileSync(path.join(fx.testsDir, '.cache', 'marker'), '2')
    const ignored = run(fx)
    eq(ignored.status, 0, ignored.out + ignored.err)
    eq(ignored.parsed.cached, 1, 'Cache-Verzeichnis darf sich nicht selbst invalidieren')
    eq(count(fx), 1)
    fs.appendFileSync(path.join(fx.testsDir, 'a.test.mjs'), '\n// geaendert\n')
    const third = run(fx)
    eq(third.status, 0, third.out + third.err)
    eq(third.parsed.cached, 0)
    eq(count(fx), 2, 'Inhaltsaenderung muss neu ausfuehren')
    fs.writeFileSync(path.join(fx.testsDir, 'dep.mjs'), 'export const value = 2\n')
    const fourth = run(fx)
    eq(fourth.status, 0, fourth.out + fourth.err)
    eq(fourth.parsed.cached, 0)
    eq(count(fx), 3, 'Importaenderung muss neu ausfuehren')
  } finally {
    fx.cleanup()
  }
})

test('devtools.cache.data_touch', () => {
  const fx = setup()
  try {
    fs.writeFileSync(path.join(fx.testsDir, 'data.txt'), 'eins\n')
    writeTest(fx, 'd.test.mjs', [
      `test('cache.fall', () => {`,
      `  fs.appendFileSync(${JSON.stringify(fx.counter)}, 'x')`,
      `  const text = fs.readFileSync(new URL('./data.txt', import.meta.url), 'utf8')`,
      `  if (!text.trim()) throw new Error('leer')`,
      `})`,
    ].join('\n'))
    eq(run(fx).status, 0)
    eq(count(fx), 1)
    eq(run(fx).parsed.cached, 1)
    eq(count(fx), 1)
    fs.writeFileSync(path.join(fx.testsDir, 'data.txt'), 'zwei\n')
    const changed = run(fx)
    eq(changed.status, 0, changed.out + changed.err)
    eq(changed.parsed.cached, 0)
    eq(count(fx), 2, 'Daten-Touch muss neu ausfuehren')
  } finally {
    fx.cleanup()
  }
})

test('devtools.cache.dir_content_portable', () => {
  const fx = setup()
  try {
    const dataDir = path.join(fx.testsDir, 'data')
    fs.mkdirSync(dataDir)
    const file = path.join(dataDir, 'inhalt.txt')
    fs.writeFileSync(file, 'eins\n')
    writeTest(fx, 'p.test.mjs', [
      `test('cache.fall', () => {`,
      `  fs.appendFileSync(${JSON.stringify(fx.counter)}, 'x')`,
      `  const hint = './data'`,
      `  const text = fs.readFileSync(new URL('./data/inhalt.txt', import.meta.url), 'utf8')`,
      `  if (!hint || !text.trim()) throw new Error('leer')`,
      `})`,
    ].join('\n'))
    eq(run(fx).status, 0)
    const future = new Date(Date.now() + 60000)
    fs.utimesSync(file, future, future)
    const touched = run(fx)
    eq(touched.status, 0, touched.out + touched.err)
    eq(touched.parsed.cached, 1, 'mtime allein darf den Cache nicht verwerfen')
    eq(count(fx), 1)
    fs.writeFileSync(file, 'zwei\n')
    const changed = run(fx)
    eq(changed.status, 0, changed.out + changed.err)
    eq(changed.parsed.cached, 0)
    eq(count(fx), 2)
  } finally {
    fx.cleanup()
  }
})

test('devtools.cache.failure_not_cached', () => {
  const fx = setup()
  try {
    writeTest(fx, 'f.test.mjs', [
      `test('cache.fall', () => {`,
      `  fs.appendFileSync(${JSON.stringify(fx.counter)}, 'x')`,
      `  throw new Error('absichtlich rot')`,
      `})`,
    ].join('\n'))
    const first = run(fx)
    eq(first.status, 1)
    eq(first.parsed.cached, 0)
    const second = run(fx)
    eq(second.status, 1)
    eq(second.parsed.cached, 0)
    eq(count(fx), 2, 'rote Dateien duerfen nie aus dem Cache kommen')
    ok(second.out.includes('E_TEST_ASSERT'), second.out)
    const stored = fs.existsSync(fx.cacheFile) ? JSON.parse(fs.readFileSync(fx.cacheFile, 'utf8')) : { entries: {} }
    ok(!Object.keys(stored.entries).some((key) => key.endsWith('f.test.mjs')), 'rote Datei darf nicht im Cache landen')
  } finally {
    fx.cleanup()
  }
})

test('devtools.cache.no_cache_flag', () => {
  const fx = setup()
  try {
    writeTest(fx, 'n.test.mjs', `test('cache.fall', () => { fs.appendFileSync(${JSON.stringify(fx.counter)}, 'x') })`)
    eq(run(fx).status, 0)
    eq(run(fx).parsed.cached, 1)
    eq(count(fx), 1)
    const forced = run(fx, ['--no-cache'])
    eq(forced.status, 0, forced.out + forced.err)
    eq(forced.parsed.cached, 0)
    eq(count(fx), 2, '--no-cache muss den Cache umgehen')
  } finally {
    fx.cleanup()
  }
})

test('devtools.cache.merge_union', () => {
  const fx = setup()
  try {
    const ubuntuDir = path.join(fx.base, 'cache-parts', 'test-cache-ubuntu-latest')
    const windowsDir = path.join(fx.base, 'cache-parts', 'test-cache-windows-latest')
    fs.mkdirSync(ubuntuDir, { recursive: true })
    fs.mkdirSync(windowsDir, { recursive: true })
    const a = path.join(ubuntuDir, 'test-cache.json')
    const b = path.join(windowsDir, 'test-cache.json')
    const out = path.join(fx.base, 'out.json')
    fs.writeFileSync(a, JSON.stringify({ schema: 'factory.test-cache.v1', entries: {
      'linux-x64-24:a.test.mjs': { fingerprint: 'a', result: { ok: true } },
      'win32-x64-24:a.test.mjs': { fingerprint: 'alt', result: { ok: true } },
    } }))
    fs.writeFileSync(b, JSON.stringify({ schema: 'factory.test-cache.v1', entries: {
      'linux-x64-24:a.test.mjs': { fingerprint: 'alt', result: { ok: true } },
      'win32-x64-24:a.test.mjs': { fingerprint: 'neu', result: { ok: true } },
    } }))
    const merge = path.join(ROOT, 'devtools', 'tools', 'merge-test-cache.mjs')
    const first = spawnSync(process.execPath, [merge, '--out', out, a, b], { cwd: ROOT, encoding: 'utf8', timeout: 30000 })
    eq(first.status, 0, first.stdout + first.stderr)
    includes(first.stdout, 'geschrieben')
    const merged = JSON.parse(fs.readFileSync(out, 'utf8'))
    eq(merged.entries['linux-x64-24:a.test.mjs'].fingerprint, 'a')
    eq(merged.entries['win32-x64-24:a.test.mjs'].fingerprint, 'neu')
    const second = spawnSync(process.execPath, [merge, '--out', out, a, b], { cwd: ROOT, encoding: 'utf8', timeout: 30000 })
    eq(second.status, 0, second.stdout + second.stderr)
    includes(second.stdout, 'unveraendert')
    const bad = spawnSync(process.execPath, [merge, '--out', out, a, path.join(fx.base, 'fehlt.json')], { cwd: ROOT, encoding: 'utf8', timeout: 30000 })
    eq(bad.status, 1)
    includes(bad.stderr, 'E_CACHE_MERGE')
  } finally {
    fx.cleanup()
  }
})

test('devtools.cache.overlay_files', () => {
  const fx = setup()
  try {
    const defaultTestsDir = path.join(fx.base, 'tests')
    const files = resolveCacheFiles({ explicitFile: null, testsDir: defaultTestsDir, defaultTestsDir })
    const local = path.join(defaultTestsDir, '.cache', 'test-cache.local.json')
    eq(files, { read: [path.join(defaultTestsDir, '.cache', 'test-cache.json'), local], write: local })
    eq(resolveCacheFiles({ explicitFile: fx.cacheFile, testsDir: defaultTestsDir, defaultTestsDir }), { read: [fx.cacheFile], write: fx.cacheFile })
    eq(resolveCacheFiles({ explicitFile: null, testsDir: path.join(fx.base, 'andere'), defaultTestsDir }), null)
    const base = path.join(fx.base, 'base.json')
    const overlay = path.join(fx.base, 'overlay.json')
    fs.writeFileSync(base, JSON.stringify({ schema: 'factory.test-cache.v1', entries: {
      'linux-x64-24:a.test.mjs': { fingerprint: 'basis', result: { ok: true } },
      'linux-x64-24:b.test.mjs': { fingerprint: 'b', result: { ok: true } },
    } }))
    fs.writeFileSync(overlay, JSON.stringify({ schema: 'factory.test-cache.v1', entries: {
      'linux-x64-24:a.test.mjs': { fingerprint: 'lokal', result: { ok: true } },
    } }))
    const merged = loadMergedCache([base, overlay, path.join(fx.base, 'fehlt.json')])
    eq(merged.entries['linux-x64-24:a.test.mjs'].fingerprint, 'lokal')
    eq(merged.entries['linux-x64-24:b.test.mjs'].fingerprint, 'b')
  } finally {
    fx.cleanup()
  }
})

test('devtools.cache.usage_exit2', () => {
  const result = spawnSync(process.execPath, [RUN, '--cache-file'], { cwd: ROOT, encoding: 'utf8' })
  eq(result.status, 2, result.stderr)
  includes(result.stderr, '--cache-file braucht einen Wert')
  includes(result.stderr, 'E_TEST_USAGE')
})
