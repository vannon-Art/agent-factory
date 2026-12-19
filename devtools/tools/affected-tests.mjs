#!/usr/bin/env node
// Betroffene Tests fuer die lokale Schleife: aus Git-Diff, Importgraph und
// geaenderten Mutationsmanifesten. Doku/Cache aendert keine Tests;
// Infrastruktur oder nicht abbildbare Aenderungen fallen konservativ auf die
// schnelle Linie zurueck. Die volle Linie faehrt CI.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { productFiles, parseImports } from '../catalog/build-catalog.mjs'
import { FAILURE_CODES, formatFailure, sourceFailure } from '../gates/failure-format.mjs'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SOURCE_EXT = new Set(['.mjs', '.js', '.jsx'])
const INFRA = [
  /^tests\/test-schema\.json$/, /^tests\/helpers\//,
  /^devtools\/gates\//, /^devtools\/catalog\//, /^devtools\/tools\//,
  /^devtools\/test-coverage-exempt\.json$/, /^devtools\/legacy-loc\.json$/,
  /^package(-lock)?\.json$/, /^\.github\//, /^\.node-version$/,
]
const SKIP = [/^docs\//, /^\.freebuff\//, /^tests\/\.cache\//, /^LICENSE$/, /^THIRD-PARTY\.md$/, /\.md$/i, /\.txt$/i]
const MANIFEST = /^tests\/mutation\/[^/]+\.json$/

const toPosix = (value) => String(value).replace(/\\/g, '/').replace(/^\.\//, '')

function walkTests(root, dir = path.join(root, 'tests'), base = path.join(root, 'tests'), out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name !== 'fixtures' && entry.name !== 'node_modules') walkTests(root, full, base, out)
    } else if (entry.isFile() && SOURCE_EXT.has(path.extname(entry.name))) {
      out.push(toPosix(path.relative(base, full)))
    }
  }
  return out
}

function resolveImport(relative, spec, known) {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(relative), spec))
  const candidates = [base, `${base}.mjs`, `${base}.js`, `${base}.jsx`, `${base}/index.mjs`, `${base}/index.js`]
  return candidates.find((candidate) => known.has(candidate)) || null
}

export function manifestScopes(root, rels = []) {
  const scopes = new Set()
  const errors = []
  for (const rel of rels) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'))
      const list = Array.isArray(data?.mutants) ? data.mutants : []
      if (list.length === 0) throw new Error('keine Mutanten')
      for (const entry of list) {
        const scope = typeof entry?.scope === 'string' ? entry.scope.trim().replace(/^tests\//, '') : ''
        if (!scope) throw new Error('scope fehlt')
        scopes.add(scope)
      }
    } catch (error) {
      errors.push(`${rel}: ${error.message}`)
    }
  }
  return { scopes: [...scopes].sort(), errors }
}

export function affectedPlan({ root, changed }) {
  const changes = [...new Set((changed || []).map(toPosix).filter(Boolean))].sort()
  if (changes.length === 0) return { mode: 'skip', tests: [], reason: 'keine Aenderungen' }
  if (changes.every((rel) => SKIP.some((pattern) => pattern.test(rel)))) {
    return { mode: 'skip', tests: [], reason: 'nur Doku/Cache geaendert' }
  }
  const infra = changes.filter((rel) => INFRA.some((pattern) => pattern.test(rel)))
  if (infra.length > 0) return { mode: 'fast-all', tests: [], reason: `Infrastruktur geaendert: ${infra.join(', ')}` }

  const manifests = changes.filter((rel) => MANIFEST.test(rel))
  const manifest = manifestScopes(root, manifests)
  if (manifest.errors.length > 0) {
    return { mode: 'fast-all', tests: [], reason: `Manifest nicht lesbar: ${manifest.errors.join(', ')}` }
  }

  const tests = walkTests(root)
  const products = productFiles(root)
  const known = new Set([...products, ...tests.map((rel) => `tests/${rel}`)])
  const reverse = new Map()
  for (const node of known) {
    const abs = path.join(root, node)
    if (!SOURCE_EXT.has(path.extname(node)) || !fs.existsSync(abs)) continue
    for (const spec of parseImports(fs.readFileSync(abs, 'utf8'))) {
      const target = resolveImport(node, spec, known)
      if (!target) continue
      if (!reverse.has(target)) reverse.set(target, new Set())
      reverse.get(target).add(node)
    }
  }
  const seeds = []
  const directTests = new Set()
  const unknown = []
  let productChanged = false
  for (const rel of changes) {
    if (rel.startsWith('tests/') && rel.endsWith('.test.mjs') && !rel.includes('/fixtures/')) {
      directTests.add(rel.slice('tests/'.length))
    }
    if (rel.startsWith('factory/')) productChanged = true
    if (known.has(rel)) seeds.push(rel)
    else if (MANIFEST.test(rel)) continue
    else if (rel.startsWith('factory/') || rel.startsWith('tests/')) unknown.push(rel)
  }
  const reached = new Set()
  const queue = [...seeds]
  while (queue.length > 0) {
    const node = queue.pop()
    if (reached.has(node)) continue
    reached.add(node)
    for (const next of reverse.get(node) || []) if (!reached.has(next)) queue.push(next)
  }
  const affected = new Set([...directTests, ...manifest.scopes])
  for (const node of reached) {
    if (node.startsWith('tests/') && node.endsWith('.test.mjs')) affected.add(node.slice('tests/'.length))
  }
  if (unknown.length > 0) return { mode: 'fast-all', tests: [], reason: `nicht abbildbar: ${unknown.join(', ')}` }
  if (affected.size === 0) {
    return { mode: 'fast-all', tests: [], reason: productChanged ? 'Produktdatei ohne Testkante' : 'keine Testkante' }
  }
  return { mode: 'tests', tests: [...affected].sort(), reason: manifest.scopes.length ? 'Importgraph und Mutationsmanifest' : 'Importgraph' }
}

export function changedFiles(root, baseRef) {
  const git = (args) => spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' })
  let base = baseRef || 'origin/sammel'
  if (!baseRef && git(['rev-parse', '--verify', '-q', `${base}^{commit}`]).status !== 0) base = 'HEAD'
  if (git(['rev-parse', '--verify', '-q', `${base}^{commit}`]).status !== 0) return []
  const diff = git(['diff', '--name-only', base, '--'])
  const untracked = git(['ls-files', '--others', '--exclude-standard'])
  const names = `${diff.stdout || ''}\n${untracked.stdout || ''}`.split('\n').map((line) => line.trim()).filter(Boolean)
  return [...new Set(names)].sort()
}

function parseArgs(argv) {
  const args = argv.slice(2)
  let base = ''
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--base') {
      if (!args[i + 1] || args[i + 1].startsWith('--')) return { error: '--base braucht eine Git-Referenz' }
      base = args[i + 1]
      i += 1
    } else return { error: `unbekannte Option: ${args[i]}` }
  }
  return { base, error: '' }
}

export function runnerArgsFor(plan) {
  if (!plan || plan.mode === 'skip') return null
  if (plan.mode === 'fast-all' || !Array.isArray(plan.tests) || plan.tests.length === 0) {
    return ['tests/run.mjs', '--tier', 'fast']
  }
  const scopes = plan.tests.map((rel) => String(rel).replace(/^tests\//, ''))
  return ['tests/run.mjs', ...scopes.flatMap((scope) => ['--scope', scope])]
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const parsed = parseArgs(process.argv)
  if (parsed.error) {
    console.error(`FAIL  ${formatFailure(sourceFailure('E_AFFECTED_USAGE', 'devtools/tools/affected-tests.mjs', 'function parseArgs', parsed.error))}`)
    process.exit(2)
  }
  const plan = affectedPlan({ root: ROOT, changed: changedFiles(ROOT, parsed.base) })
  if (plan.mode === 'skip') {
    console.log(`TESTAUSWAHL uebersprungen — ${plan.reason}`)
    process.exit(0)
  }
  console.log(`TESTAUSWAHL ${plan.mode} — ${plan.reason}`)
  const args = runnerArgsFor(plan)
  const run = spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' })
  process.exit(run.status ?? 1)
}

export { FAILURE_CODES }
