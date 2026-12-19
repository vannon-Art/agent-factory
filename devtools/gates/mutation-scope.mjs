// Scope-Aufloesung des Mutations-Gates: breite Scope-Namen (z.B. "runtime")
// werden auf die Testdateien verengt, die die mutierte Datei wirklich
// importieren. Hard-Tests laufen nur ueber ihren expliziten Dateiscope oder
// wenn ein Scope ausschliesslich Hard-Dateien besitzt.
import fs from 'node:fs'
import path from 'node:path'
import { parseImports } from '../catalog/build-catalog.mjs'

const SOURCE_EXT = new Set(['.mjs', '.js', '.jsx'])
const SKIP_DIRS = new Set(['node_modules', '.git', '.freebuff', '.factory', 'ui-dist', 'data', 'state', 'secrets', 'workspaces', 'targets', 'artifacts'])
const SOURCE_ROOTS = ['factory', 'devtools', 'tests']
const toPosix = (value) => String(value).replace(/\\/g, '/')

export function scopeMatches(rel, scope) {
  const clean = String(scope).replace(/^\.?\//, '').replace(/\/$/, '')
  return rel === clean || rel.startsWith(`${clean}/`) || rel.startsWith(`${clean}.`)
}

function loadTiers(root) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'test-schema.json'), 'utf8').replace(/\r\n/g, '\n'))
    const fast = Array.isArray(data?.tiers?.fast) ? data.tiers.fast.filter((entry) => typeof entry === 'string') : []
    const hard = Array.isArray(data?.tiers?.hard) ? data.tiers.hard.filter((entry) => typeof entry === 'string') : []
    const all = [...new Set([...fast, ...hard])].sort()
    if (all.length === 0) return null
    return { fast: new Set(fast), hard: new Set(hard), all }
  } catch {
    // Fixture-Baeume ohne Schema fallen auf den deklarierten Scope zurueck.
    return null
  }
}

function collectSources(root) {
  const out = []
  const walk = (dir, base) => {
    if (!fs.existsSync(dir)) return
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || SKIP_DIRS.has(entry.name)) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full, base)
      else if (entry.isFile() && SOURCE_EXT.has(path.extname(entry.name))) {
        out.push(toPosix(path.relative(base, full)))
      }
    }
  }
  for (const name of SOURCE_ROOTS) walk(path.join(root, name), root)
  return out
}

function resolveImport(relative, spec, known) {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(relative), spec))
  const candidates = [base, `${base}.mjs`, `${base}.js`, `${base}.jsx`, `${base}/index.mjs`, `${base}/index.js`]
  return candidates.find((candidate) => known.has(candidate)) || null
}

function buildClosures(root, testFiles) {
  const known = new Set(collectSources(root))
  const graph = new Map()
  const targetsOf = (node) => {
    if (graph.has(node)) return graph.get(node)
    let targets = []
    try {
      const text = fs.readFileSync(path.join(root, node), 'utf8')
      targets = [...new Set(parseImports(text).map((spec) => resolveImport(node, spec, known)).filter(Boolean))]
    } catch {
      targets = []
    }
    graph.set(node, targets)
    return targets
  }
  const closures = new Map()
  for (const rel of testFiles) {
    const entry = `tests/${rel}`
    const seen = new Set([entry])
    const queue = [entry]
    while (queue.length > 0) {
      const node = queue.pop()
      for (const next of targetsOf(node)) {
        if (seen.has(next)) continue
        seen.add(next)
        queue.push(next)
      }
    }
    closures.set(rel, seen)
  }
  return closures
}

export function resolveMutantScopes(root, mutants) {
  const list = Array.isArray(mutants) ? mutants : []
  const tiers = loadTiers(root)
  const all = tiers?.all ?? []
  let closures = null
  const closureFor = () => {
    if (!closures) closures = buildClosures(root, all)
    return closures
  }
  return list.map((mutant) => {
    const scope = typeof mutant?.scope === 'string' ? mutant.scope.trim() : ''
    let chosen = scope ? [scope] : []
    if (scope && !scope.endsWith('.test.mjs') && tiers) {
      const matching = all.filter((rel) => scopeMatches(rel, scope))
      if (matching.length > 0) {
        const fastCandidates = matching.filter((rel) => tiers.fast.has(rel))
        // Hard-Tests nur dort, wo der breite Scope keine Fast-Dateien hat.
        const candidates = fastCandidates.length > 0 ? fastCandidates : matching
        const file = typeof mutant.file === 'string' ? toPosix(mutant.file) : ''
        const hits = file ? candidates.filter((rel) => closureFor().get(rel)?.has(file)) : []
        chosen = hits.length > 0 ? hits : candidates
      }
    }
    const runScopes = [...new Set(chosen)].sort()
    return { ...mutant, runScopes, weight: Math.max(1, runScopes.length) }
  })
}

export function baselineScopes(mutants) {
  const scopes = []
  for (const mutant of Array.isArray(mutants) ? mutants : []) {
    const list = Array.isArray(mutant?.runScopes) && mutant.runScopes.length > 0
      ? mutant.runScopes
      : (typeof mutant?.scope === 'string' && mutant.scope.trim() ? [mutant.scope.trim()] : [])
    for (const scope of list) if (typeof scope === 'string' && scope.trim()) scopes.push(scope.trim())
  }
  return [...new Set(scopes)].sort()
}
