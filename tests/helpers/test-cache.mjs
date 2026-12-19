// Test-Cache: eine gruene Testdatei laeuft nur neu, wenn sich ihr Inhalt,
// ihre Importkette oder eine von ihr beruehrte Datendatei aendert. Rote
// Dateien werden nie gecacht. Der Schluessel enthaelt Runner-/Harness-Stand,
// Node-Version und Plattform; ein Cache-Treffer spart nur den Prozessstart.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { parseImports } from '../../devtools/catalog/build-catalog.mjs'

export const CACHE_SCHEMA = 'factory.test-cache.v2'
const SOURCE_EXT = new Set(['.mjs', '.js', '.jsx'])
const CODE_EXT = new Set(['.mjs', '.js', '.jsx', '.css'])
const SKIP_DIRS = new Set(['node_modules', '.git', '.freebuff', '.factory', '.cache', 'ui-dist', 'data', 'state', 'secrets', 'workspaces', 'targets', 'artifacts'])
const LITERAL_RE = /['"`]([^'"`\n]{2,200})['"`]/g

const sha = (text) => crypto.createHash('sha256').update(text).digest('hex')
const toPosix = (value) => String(value).replace(/\\/g, '/')
const inside = (root, abs) => {
  const rel = path.relative(root, abs)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

// Nur der Node-Major teilt Cache-Eintraege zwischen Patch-Versionen.
export function nodeMajor(version = process.versions.node) {
  return String(version).split('.')[0]
}

export function saltHeader(version = process.versions.node) {
  return `node:${nodeMajor(version)}`
}

function hashFile(abs, memo) {
  if (memo.has(abs)) return memo.get(abs)
  let value = 'missing'
  try {
    // Inhalt statt mtime: committete Cache-Eintraege treffen nach jedem
    // frischen Checkout auf Windows und Linux gleich.
    value = sha(fs.readFileSync(abs))
  } catch {
    // fehlende Datei bleibt ein stabiler Marker; die Testdatei selbst ist Pflicht
  }
  memo.set(abs, value)
  return value
}

function hashDir(abs, memo) {
  if (memo.has(abs)) return memo.get(abs)
  const rows = []
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isSymbolicLink() || SKIP_DIRS.has(entry.name)) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile()) {
        rows.push(`${toPosix(path.relative(abs, full))}:${hashFile(full, memo)}`)
      }
    }
  }
  try {
    walk(abs)
  } catch {
    rows.push('unreadable')
  }
  const value = sha(rows.join('\n'))
  memo.set(abs, value)
  return value
}

function hashPath(abs, memo) {
  try {
    const stat = fs.statSync(abs)
    return stat.isDirectory() ? hashDir(abs, memo) : hashFile(abs, memo)
  } catch {
    return 'missing'
  }
}

// Datenverzeichnisse duerfen gehasht werden; Codeordner nicht, sonst wuerde
// jedes Pfad-Literal auf factory/core oder devtools die halbe Suite invalidieren.
function isDataDirectory(abs) {
  let hasFile = false
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isSymbolicLink() || SKIP_DIRS.has(entry.name)) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (!walk(full)) return false
      } else if (entry.isFile()) {
        if (CODE_EXT.has(path.extname(entry.name))) return false
        hasFile = true
      }
    }
    return true
  }
  try {
    return walk(abs) && hasFile
  } catch {
    return false
  }
}

function resolveImport(fromAbs, spec) {
  const base = path.resolve(path.dirname(fromAbs), spec)
  const candidates = [base, `${base}.mjs`, `${base}.js`, `${base}.jsx`, path.join(base, 'index.mjs'), path.join(base, 'index.js')]
  return candidates.find((candidate) => {
    try { return fs.statSync(candidate).isFile() } catch { return false }
  }) || null
}

function dataTargets(literal, fromAbs, root, testsDir) {
  const out = []
  if (literal.length < 2 || literal.length > 200 || /\s/.test(literal) || /^(https?:|node:|data:)/.test(literal)) return out
  if (!literal.includes('/') && !literal.includes('\\') && !/\.[a-z0-9]{1,8}$/i.test(literal)) return out
  const cacheDir = path.join(testsDir, '.cache')
  const broad = new Set([root, path.join(root, 'factory'), path.join(root, 'tests'), testsDir, path.join(root, '.git'), path.join(root, '.freebuff'), path.join(root, '.factory')])
  const candidates = literal.startsWith('.')
    ? [path.resolve(path.dirname(fromAbs), literal)]
    : [path.resolve(root, literal), path.resolve(path.dirname(fromAbs), literal)]
  for (const candidate of candidates) {
    if (broad.has(candidate) || path.basename(candidate) === '.cache' || inside(cacheDir, candidate)) continue
    if (!inside(root, candidate) && !inside(testsDir, candidate)) continue
    try {
      const stat = fs.statSync(candidate)
      if (stat.isFile()) out.push(candidate)
      else if (stat.isDirectory()) {
        const explicit = /[\\/]$/.test(literal)
        if (explicit || isDataDirectory(candidate)) out.push(candidate)
      }
    } catch {
      // Literal zeigt auf nichts im Baum; kein Datenbezug
    }
  }
  return out
}

function collectClosure(entryAbs, root, testsDir) {
  const seen = new Set()
  const data = new Set()
  const queue = [entryAbs]
  while (queue.length > 0) {
    const abs = queue.pop()
    if (seen.has(abs)) continue
    seen.add(abs)
    if (!SOURCE_EXT.has(path.extname(abs))) continue
    let text = ''
    try { text = fs.readFileSync(abs, 'utf8') } catch { continue }
    const specs = parseImports(text)
    for (const spec of specs) {
      const target = resolveImport(abs, spec)
      if (target && !seen.has(target)) queue.push(target)
    }
    for (const match of text.matchAll(LITERAL_RE)) {
      if (specs.includes(match[1])) continue
      for (const target of dataTargets(match[1], abs, root, testsDir)) {
        if (target === abs || seen.has(target) || data.has(target)) continue
        data.add(target)
      }
    }
  }
  return { seen, data }
}

export function buildSalt(root) {
  const files = [
    'tests/run.mjs', 'tests/helpers/run-file.mjs', 'tests/helpers/harness.mjs', 'tests/helpers/test-cache.mjs',
    'tests/helpers/runner-pool.mjs', 'tests/helpers/runner-options.mjs',
  ]
  const parts = files.map((rel) => `${rel}:${hashFile(path.join(root, rel), new Map())}`)
  parts.push(saltHeader(), `platform:${process.platform}`, `arch:${process.arch}`, `schema:${CACHE_SCHEMA}`)
  return sha(parts.join('\n'))
}

export function cacheKey(entryAbs, root) {
  const abs = path.resolve(entryAbs)
  const rel = inside(root, abs) ? toPosix(path.relative(root, abs)) : toPosix(abs)
  // Plattform, Architektur und Node-Major trennen die Matrix-Teile; so
  // koennen Ubuntu- und Windows-Eintraege in derselben Repo-Datei leben.
  const platform = `${process.platform}-${process.arch}-${nodeMajor()}`
  return `${platform}:${rel}`
}

export function fingerprintFor({ entryAbs, root, testsDir, salt, memo = new Map() }) {
  const { seen, data } = collectClosure(path.resolve(entryAbs), root, testsDir)
  const parts = []
  for (const abs of [...seen, ...data].sort()) {
    const key = inside(root, abs) ? toPosix(path.relative(root, abs)) : toPosix(abs)
    parts.push(`${key}:${hashPath(abs, memo)}`)
  }
  return sha([salt, ...parts].join('\n'))
}

export function resolveCacheFiles({ explicitFile = null, testsDir = '', defaultTestsDir = '' } = {}) {
  if (explicitFile) return { read: [explicitFile], write: explicitFile }
  if (!defaultTestsDir || testsDir !== defaultTestsDir) return null
  const dir = path.join(defaultTestsDir, '.cache')
  return {
    read: [path.join(dir, 'test-cache.json'), path.join(dir, 'test-cache.local.json')],
    write: path.join(dir, 'test-cache.local.json'),
  }
}

export function loadMergedCache(files = []) {
  const entries = {}
  for (const file of Array.isArray(files) ? files : []) Object.assign(entries, loadCache(file).entries)
  return { schema: CACHE_SCHEMA, entries }
}

export function loadCache(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (parsed?.schema !== CACHE_SCHEMA || !parsed.entries || typeof parsed.entries !== 'object' || Array.isArray(parsed.entries)) {
      return { schema: CACHE_SCHEMA, entries: {} }
    }
    return parsed
  } catch {
    return { schema: CACHE_SCHEMA, entries: {} }
  }
}

export function saveCache(file, cache) {
  const text = `${JSON.stringify({ schema: CACHE_SCHEMA, entries: cache.entries }, null, 2)}\n`
  try {
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) return false
  } catch {
    // unlesbarer Altbestand wird ersetzt
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text, 'utf8')
  return true
}
