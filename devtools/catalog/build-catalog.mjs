// Baut den Testkatalog rein aus dem Baum: Testdateien samt Pflichtfaellen,
// Mutationsmanifeste, Tier-Schema und statischem Importgraphen. Keine Handzahlen.
import fs from 'node:fs'
import path from 'node:path'
import { collect as collectLoc } from '../gates/loc-cap.mjs'
import { collectKennzahlen } from './kennzahlen.mjs'

export const CATALOG_SCHEMA = 'factory.test-catalog.v1'
const PRODUCT_EXT = new Set(['.mjs', '.js', '.jsx', '.css'])
const SOURCE_EXT = new Set(['.mjs', '.js', '.jsx'])
const SKIP_DIRS = new Set(['node_modules', '.git', 'ui-dist', 'data', 'state', 'secrets', 'workspaces', 'targets', '.freebuff'])

function walk(dir, base = dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(full, base, out)
    } else if (PRODUCT_EXT.has(path.extname(entry.name))) {
      out.push(path.relative(base, full).split(path.sep).join('/'))
    }
  }
  return out
}

export function productFiles(root) {
  return walk(path.join(root, 'factory'), root).sort()
}

export function parseImports(source) {
  const specs = new Set()
  const patterns = [
    /(?:import|export)\s+[^'"]*?\s+from\s+['"]([^'"]+)['"]/g,
    /import\s+['"]([^'"]+)['"]/g,
    /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ]
  for (const pattern of patterns) {
    let match
    while ((match = pattern.exec(source)) !== null) specs.add(match[1])
  }
  return [...specs].filter((spec) => spec.startsWith('.'))
}

function resolveImport(relative, spec, known) {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(relative), spec))
  const candidates = [base, `${base}.mjs`, `${base}.js`, `${base}.jsx`,
    `${base}/index.mjs`, `${base}/index.js`]
  return candidates.find((candidate) => known.has(candidate)) || null
}

function testTreeFiles(root) {
  const out = []
  const walkTests = (dir, base) => {
    if (!fs.existsSync(dir)) return
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walkTests(full, base)
      else if (SOURCE_EXT.has(path.extname(entry.name))) out.push(path.relative(base, full).split(path.sep).join('/'))
    }
  }
  walkTests(path.join(root, 'tests'), root)
  return out
}

// Erreichbarkeit ab Tests ueber relative Importe inklusive Test-Helfern; UI-JSX/CSS
// werden nicht von Node-Tests importiert und brauchen eine begruendete Ausnahme.
export function computeReachability(root, testFiles, products) {
  const known = new Set([...products, ...testTreeFiles(root), ...testFiles.map((rel) => `tests/${rel}`)])
  const seen = new Set()
  const queue = testFiles.map((rel) => `tests/${rel}`)
  while (queue.length > 0) {
    const rel = queue.pop()
    if (seen.has(rel)) continue
    seen.add(rel)
    const abs = path.join(root, rel)
    if (!SOURCE_EXT.has(path.extname(rel)) || !fs.existsSync(abs)) continue
    const source = fs.readFileSync(abs, 'utf8')
    for (const spec of parseImports(source)) {
      const target = resolveImport(rel, spec, known)
      if (target && !seen.has(target)) queue.push(target)
    }
  }
  return [...seen].filter((rel) => rel.startsWith('factory/')).sort()
}

const KNOWN_OWNERS = new Set(['ui', 'runtime', 'api', 'core', 'delivery', 'skills', 'devtools'])

export function loadExemptions(root) {
  const file = path.join(root, 'devtools', 'test-coverage-exempt.json')
  if (!fs.existsSync(file)) return { entries: {}, errors: [] }
  let data
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    return { entries: {}, errors: [`Coverage-Ausnahmen nicht lesbar: ${error.message}`] }
  }
  const source = data?.exempt && typeof data.exempt === 'object' && !Array.isArray(data.exempt) ? data.exempt : data
  const entries = {}
  const errors = []
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return { entries, errors: ['Coverage-Ausnahmen muessen ein Objekt sein'] }
  }
  for (const [rel, value] of Object.entries(source)) {
    const reason = typeof value?.reason === 'string' ? value.reason.trim() : ''
    const owner = typeof value?.owner === 'string' ? value.owner.trim() : ''
    if (!reason || !owner) errors.push(`Ausnahme ohne Owner oder Grund: ${rel}`)
    else if (!KNOWN_OWNERS.has(owner)) errors.push(`Ausnahme mit unbekanntem Owner: ${rel}`)
    entries[rel] = { reason, owner }
  }
  return { entries, errors }
}

export function loadTiers(root) {
  const file = path.join(root, 'tests', 'test-schema.json')
  if (!fs.existsSync(file)) return { fast: new Set(), hard: new Set(), errors: ['tests/test-schema.json fehlt'] }
  let data
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    return { fast: new Set(), hard: new Set(), errors: [`Test-Schema nicht lesbar: ${error.message}`] }
  }
  if (data?.schema !== 'factory.test-schema.v1') {
    return { fast: new Set(), hard: new Set(), errors: ['Test-Schema hat falsche Kennung'] }
  }
  const fast = data?.tiers?.fast
  const hard = data?.tiers?.hard
  if (!Array.isArray(fast) || !Array.isArray(hard)) {
    return { fast: new Set(), hard: new Set(), errors: ['Test-Schema braucht tiers.fast und tiers.hard'] }
  }
  const errors = []
  for (const [name, list] of [['fast', fast], ['hard', hard]]) {
    if (list.some((entry) => typeof entry !== 'string' || !entry.trim())) errors.push(`Tier ${name} enthaelt ungueltige Eintraege`)
    if (new Set(list).size !== list.length) errors.push(`Tier ${name} enthaelt doppelte Eintraege`)
  }
  return { fast: new Set(fast), hard: new Set(hard), errors }
}

function scopeHits(scope, testFiles) {
  const clean = String(scope).replace(/^\.?\//, '').replace(/\/$/, '')
  return testFiles.some((rel) => rel === clean || rel.startsWith(`${clean}/`) || rel.startsWith(`${clean}.`))
}

export function validateCatalog({ testFiles, tiers, manifests, products, reachable, exemptions }) {
  const errors = []
  const fileSet = new Set(testFiles)
  for (const rel of testFiles) {
    const fast = tiers.fast.has(rel)
    const hard = tiers.hard.has(rel)
    if (fast && hard) errors.push(`Testdatei in beiden Tiers: ${rel}`)
    if (!fast && !hard) errors.push(`Testdatei ohne Tier: ${rel}`)
  }
  for (const rel of [...tiers.fast, ...tiers.hard]) {
    if (!fileSet.has(rel)) errors.push(`Tier nennt unbekannte Testdatei: ${rel}`)
  }
  for (const manifest of manifests) {
    if (manifest.mutants < 1) errors.push(`Manifest ohne Mutanten: ${manifest.manifest}`)
    for (const scope of manifest.scopes) {
      if (!scopeHits(scope, testFiles)) errors.push(`Scope ${scope} aus ${manifest.manifest} trifft keine Testdatei`)
    }
  }
  const productSet = new Set(products)
  const reachSet = new Set(reachable)
  for (const rel of products) {
    if (reachSet.has(rel)) continue
    const entry = exemptions.entries[rel]
    if (!entry) errors.push(`Produktdatei ohne Testbezug: ${rel}`)
  }
  for (const rel of Object.keys(exemptions.entries)) {
    if (!productSet.has(rel)) errors.push(`Ausnahme fuer unbekannte Produktdatei: ${rel}`)
    else if (reachSet.has(rel)) errors.push(`Ausnahme fuer bereits erreichbare Datei: ${rel}`)
  }
  return errors
}

function legacyCount(root) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(root, 'devtools', 'legacy-loc.json'), 'utf8'))
    return data && typeof data === 'object' && !Array.isArray(data) ? Object.keys(data).length : 0
  } catch {
    return 0
  }
}

function locSummary(root, products) {
  const files = collectLoc(root)
  let productLines = 0
  let toolFiles = 0
  let toolLines = 0
  for (const [rel, lines] of Object.entries(files)) {
    if (rel.startsWith('factory/')) productLines += lines
    else if (rel.startsWith('devtools/') || rel.startsWith('tests/')) { toolFiles += 1; toolLines += lines }
  }
  return { productLines, toolFiles, toolLines, legacyFiles: legacyCount(root) }
}

export function buildCatalog({ root, list, tierInfo, exemptions, manifests }) {
  const products = productFiles(root)
  const loc = locSummary(root, products)
  const files = Array.isArray(list?.files) ? list.files : []
  const testFiles = files.map((entry) => entry.file).sort()
  const reachable = computeReachability(root, testFiles, products)
  const errors = []
  if (!list?.ok) errors.push('Runner-Sammellauf ist rot')
  for (const entry of files) {
    if (entry.errors?.length) errors.push(`${entry.file}: ${entry.errors.join('; ')}`)
    if (!Array.isArray(entry.required) || entry.required.length === 0) errors.push(`${entry.file}: required fehlt`)
  }
  errors.push(...tierInfo.errors, ...exemptions.errors)
  errors.push(...validateCatalog({
    testFiles, tiers: tierInfo, manifests, products, reachable, exemptions,
  }))
  const tests = files.map((entry) => ({
    file: entry.file,
    scope: entry.file,
    tier: tierInfo.hard.has(entry.file) ? 'hard' : 'fast',
    required: [...(entry.required || [])].sort(),
    cases: [...(entry.caseIds || [])].sort(),
    meta: entry.meta ?? null,
  }))
  const sortedManifests = [...manifests].sort((a, b) => a.manifest.localeCompare(b.manifest))
  const catalog = {
    schema: CATALOG_SCHEMA,
    totals: {
      testFiles: testFiles.length,
      cases: tests.reduce((sum, test) => sum + test.cases.length, 0),
      required: tests.reduce((sum, test) => sum + test.required.length, 0),
      manifests: sortedManifests.length,
      mutants: sortedManifests.reduce((sum, item) => sum + item.mutants, 0),
      scopes: new Set(sortedManifests.flatMap((item) => item.scopes)).size,
      productFiles: products.length,
      productLines: loc.productLines,
      toolFiles: loc.toolFiles,
      toolLines: loc.toolLines,
      legacyFiles: loc.legacyFiles,
      reachable: reachable.length,
      exempt: Object.keys(exemptions.entries).length,
    },
    kennzahlen: collectKennzahlen(root),
    tests,
    manifests: sortedManifests,
    coverage: products.map((file) => ({
      file,
      reachable: reachable.includes(file),
      exempt: Object.hasOwn(exemptions.entries, file),
      reason: exemptions.entries[file]?.reason || '',
      owner: exemptions.entries[file]?.owner || '',
    })),
  }
  return { catalog, errors }
}
