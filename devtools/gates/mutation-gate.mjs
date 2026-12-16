#!/usr/bin/env node
// Mutations-Gate: Ein Test, der nie rot wird, ist kein Test. Jeder Mutant im
// Manifest tests/mutation/*.json bricht genau eine Stelle im Produktcode; die
// zustaendige Test-Suite muss danach rot laufen. Bleibt sie gruen, hat der
// Mutant ueberlebt und das Gate blockiert. Mutiert wird nur eine Wegwerf-Kopie
// des Baums, nie der Arbeitsbaum.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SKIP_ANY = new Set(['.git', 'node_modules', '.freebuff', 'artifacts', 'docs', '.env'])
const SKIP_IN_FACTORY = new Set(['ui', 'ui-dist', 'data', 'state', 'secrets', 'workspaces'])
const RUN_TIMEOUT_MS = 120000

function isSafeRelative(rel) {
  if (typeof rel !== 'string' || !rel || path.isAbsolute(rel)) return false
  const norm = path.posix.normalize(rel.replace(/\\/g, '/'))
  return !norm.startsWith('../') && norm !== '..' && !norm.includes('/../') && !norm.startsWith('/')
}

function readManifests(root) {
  const dir = path.join(root, 'tests', 'mutation')
  if (!fs.existsSync(dir)) throw new Error('tests/mutation/ fehlt — keine Mutanten definiert.')
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
  if (!files.length) throw new Error('tests/mutation/ enthaelt kein Manifest.')
  const mutants = []
  for (const file of files) {
    let data
    try {
      data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'))
    } catch (error) {
      throw new Error(`Manifest ${file} nicht lesbar: ${error.message}`)
    }
    const list = Array.isArray(data?.mutants) ? data.mutants : []
    if (!list.length) throw new Error(`Manifest ${file} enthaelt keine Mutanten.`)
    for (const m of list) mutants.push({ ...m, manifest: file })
  }
  return mutants
}

function copyTree(src, dest, rel = '') {
  fs.mkdirSync(dest, { recursive: true })
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (SKIP_ANY.has(entry.name)) continue
    if (rel === 'factory' && SKIP_IN_FACTORY.has(entry.name)) continue
    const from = path.join(src, entry.name)
    const to = path.join(dest, entry.name)
    const childRel = rel ? `${rel}/${entry.name}` : entry.name
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory()) copyTree(from, to, childRel)
    else if (entry.isFile()) fs.copyFileSync(from, to)
  }
}

function validate(mutant, root) {
  if (typeof mutant.id !== 'string' || !mutant.id.trim()) return 'id fehlt'
  if (!isSafeRelative(mutant.file)) return `ungueltiger Dateipfad "${mutant.file}"`
  if (typeof mutant.find !== 'string' || !mutant.find) return 'find fehlt'
  if (typeof mutant.replace !== 'string') return 'replace fehlt'
  if (typeof mutant.scope !== 'string' || !mutant.scope.trim()) return 'scope fehlt'
  if (!fs.existsSync(path.join(root, mutant.file))) return `Datei ${mutant.file} fehlt`
  return ''
}

function applyMutant(mutant, root) {
  const target = path.join(root, mutant.file)
  const original = fs.readFileSync(target, 'utf8')
  const occurrences = original.split(mutant.find).length - 1
  if (occurrences !== 1) {
    return { ok: false, status: 'invalid', reason: `find kommt ${occurrences}x vor (genau 1x noetig)` }
  }
  fs.writeFileSync(target, original.replace(mutant.find, () => mutant.replace))
  let run
  try {
    run = spawnSync(process.execPath, ['tests/run.mjs', '--scope', mutant.scope], {
      cwd: root,
      encoding: 'utf8',
      timeout: RUN_TIMEOUT_MS,
      env: { ...process.env, FACTORY_MUTATION_RUN: '1' },
    })
  } finally {
    fs.writeFileSync(target, original)
  }
  if (run.error) return { ok: false, status: 'error', reason: run.error.message }
  if (run.status === 0) return { ok: false, status: 'survived', reason: 'Suite blieb gruen (Exit 0)' }
  return { ok: true, status: 'killed', reason: `Suite rot (Exit ${run.status})` }
}

export function runGate(root, { only = '' } = {}) {
  let mutants
  try {
    mutants = readManifests(root)
  } catch (error) {
    return { ok: false, fatal: error.message, results: [], total: 0, killed: 0 }
  }
  if (only) mutants = mutants.filter((m) => String(m.id).includes(only))
  if (!mutants.length) return { ok: false, fatal: `kein Mutant passt zu "${only}"`, results: [], total: 0, killed: 0 }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-mutation-'))
  try {
    copyTree(root, tmp)
    const nodeModules = path.join(root, 'node_modules')
    if (fs.existsSync(nodeModules)) fs.symlinkSync(nodeModules, path.join(tmp, 'node_modules'), 'dir')
    const results = []
    for (const mutant of mutants) {
      const problem = validate(mutant, tmp)
      if (problem) {
        results.push({ id: mutant.id || '(ohne id)', manifest: mutant.manifest, status: 'invalid', reason: problem })
        continue
      }
      const outcome = applyMutant(mutant, tmp)
      results.push({ id: mutant.id, manifest: mutant.manifest, scope: mutant.scope, ...outcome })
    }
    const killed = results.filter((r) => r.status === 'killed').length
    return { ok: results.every((r) => r.status === 'killed'), results, total: results.length, killed }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

function selfTest() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-mutation-selftest-'))
  const runner = [
    "import fs from 'node:fs'",
    "const src = fs.readFileSync('factory/core/calc.mjs', 'utf8')",
    "if (src.includes('a - b') || src.includes('return 0')) { console.error('FAIL fixture'); process.exit(1) }",
    "console.log('PASS fixture'); process.exit(0)",
  ].join('\n')
  const make = (name, mutant) => {
    const root = path.join(base, name)
    fs.mkdirSync(path.join(root, 'factory', 'core'), { recursive: true })
    fs.mkdirSync(path.join(root, 'tests', 'mutation'), { recursive: true })
    fs.writeFileSync(path.join(root, 'factory', 'core', 'calc.mjs'), 'export function add(a, b) {\n  return a + b\n}\n')
    fs.writeFileSync(path.join(root, 'tests', 'run.mjs'), runner)
    fs.writeFileSync(path.join(root, 'tests', 'mutation', 'fixture.json'), JSON.stringify({ mutants: [mutant] }))
    return root
  }
  try {
    const killed = runGate(make('killed', { id: 'fixture.killed', file: 'factory/core/calc.mjs', find: 'return a + b', replace: 'return a - b', scope: 'fixture' }))
    const survived = runGate(make('survived', { id: 'fixture.survived', file: 'factory/core/calc.mjs', find: 'return a + b', replace: 'return a + b + 0', scope: 'fixture' }))
    const invalid = runGate(make('invalid', { id: 'fixture.invalid', file: 'factory/core/calc.mjs', find: 'gibt es nicht', replace: 'x', scope: 'fixture' }))
    const cases = [
      { name: 'killed_green', ok: killed.ok === true && killed.killed === 1 && killed.total === 1 },
      { name: 'survivor_red', ok: survived.ok === false && survived.results[0]?.status === 'survived' },
      { name: 'invalid_red', ok: invalid.ok === false && invalid.results[0]?.status === 'invalid' },
      { name: 'path_escape_red', ok: runGate(make('escape', { id: 'fixture.escape', file: '../aussen.mjs', find: 'x', replace: 'y', scope: 'fixture' })).ok === false },
    ]
    return cases
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href
if (isMain) {
  const onlyIndex = process.argv.indexOf('--only')
  const only = onlyIndex > -1 ? String(process.argv[onlyIndex + 1] || '') : ''
  if (process.argv.includes('--self-test')) {
    const cases = selfTest()
    for (const c of cases) console.log(`${c.ok ? 'PASS' : 'FAIL'}  mutation.selftest.${c.name}`)
    const failed = cases.filter((c) => !c.ok)
    if (failed.length) {
      console.error(`MUTATION GATE fail — Selbsttest ${failed.length} rot.`)
      process.exit(1)
    }
    console.log(`MUTATION GATE pass — Selbsttest ${cases.length} Faelle.`)
    process.exit(0)
  }
  const result = runGate(ROOT, { only })
  if (result.fatal) {
    console.error(`MUTATION GATE fail — ${result.fatal}`)
    process.exit(1)
  }
  for (const r of result.results) {
    if (r.status === 'killed') console.log(`PASS  mutant ${r.id} — getoetet (${r.reason})`)
    else console.error(`FAIL  mutant ${r.id} — ${r.status}: ${r.reason} [${r.manifest}]`)
  }
  if (!result.ok) {
    console.error(`MUTATION GATE fail — ${result.killed}/${result.total} getoetet, ${result.total - result.killed} ueberlebt oder ungueltig.`)
    process.exit(1)
  }
  console.log(`MUTATION GATE pass — ${result.killed}/${result.total} Mutanten getoetet.`)
}
