// Pflichtfaelle fuer das Migrationsregister: 100-%-Abdeckung und keine
// stille Loeschung. Jeder Fehlerfall wird einzeln gegen eine Kopie des echten
// Registers geprueft, damit der Test nicht an einem Nebenfehler haengen bleibt.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { test, eq, ok, includes, throws } from '../helpers/harness.mjs'
import {
  SCHEMA,
  SOURCE_COMMIT,
  DEFAULT_REGISTER_FILE,
  loadRegister,
  validateRegister,
  buildRegister,
  pathHash,
  originalPathsFromGit,
} from '../../devtools/migration/register.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const GATE = path.join(ROOT, 'devtools/gates/migration-register-gate.mjs')
const GEN = path.join(ROOT, 'devtools/migration/build-register.mjs')
const actual = loadRegister(DEFAULT_REGISTER_FILE)
const clone = () => structuredClone(actual)
const runGateCli = (file) => spawnSync(process.execPath, [GATE, ...(file ? ['--file', file] : [])], { cwd: ROOT, encoding: 'utf8' })

export const required = [
  'devtools.migration.register_actual_valid',
  'devtools.migration.register_hash_sort_stable',
  'devtools.migration.register_build_sorted_open',
  'devtools.migration.register_missing_entry_red',
  'devtools.migration.register_duplicate_path_red',
  'devtools.migration.register_unknown_status_red',
  'devtools.migration.register_dropped_without_owner_red',
  'devtools.migration.register_dropped_without_reason_red',
  'devtools.migration.register_ported_without_target_red',
  'devtools.migration.register_ported_target_missing_red',
  'devtools.migration.gate_cli_green',
  'devtools.migration.gate_cli_red_dropped_without_owner',
  'devtools.migration.gate_cli_red_unreadable',
  'devtools.migration.gate_wired_npm_and_ci',
  'devtools.migration.register_tampered_anchor_red',
  'devtools.migration.register_count_field_mismatch_red',
  'devtools.migration.register_merged_into_target_required_red',
  'devtools.migration.register_merged_into_target_missing_red',
  'devtools.migration.register_schema_and_source_invalid_red',
  'devtools.migration.register_additions_invalid_red',
  'devtools.migration.gate_cli_file_without_value_red',
  'devtools.migration.generator_pinned_commit_and_idempotent',
  'devtools.migration.register_open_entry_red',
]

test('devtools.migration.register_actual_valid', () => {
  const result = validateRegister(actual, { repoRoot: ROOT })
  eq(result.ok, true, result.errors.join('; '))
  eq(actual.schema, SCHEMA)
  eq(actual.source.commit, SOURCE_COMMIT)
  eq(actual.entries.length, actual.sourcePathCount)
  eq(actual.entries.length, actual.sourcePathCount)
  ok(actual.entries.every((entry) => ['open', 'ported', 'merged-into', 'dropped'].includes(entry.status)))
})

test('devtools.migration.register_hash_sort_stable', () => {
  eq(pathHash(['b', 'a']), pathHash(['a', 'b']))
  throws(() => pathHash(['a', '']), /String-Array/i)
})

test('devtools.migration.register_build_sorted_open', () => {
  const built = buildRegister(['b', 'a'])
  eq(built.entries.map((entry) => entry.path), ['a', 'b'])
  eq(built.entries.every((entry) => entry.status === 'open'), true)
  eq(built.sourcePathCount, 2)
  eq(built.sourcePathsHash, pathHash(['a', 'b']))
})

test('devtools.migration.register_missing_entry_red', () => {
  const broken = clone()
  broken.entries = broken.entries.slice(0, -1)
  const result = validateRegister(broken, { repoRoot: ROOT })
  eq(result.ok, false)
  includes(result.errors.join('\n'), 'coverage_count_mismatch')
  includes(result.errors.join('\n'), 'coverage_hash_mismatch')
})

test('devtools.migration.register_open_entry_red', () => {
  const broken = clone()
  broken.entries[0].status = 'open'
  const result = validateRegister(broken, { repoRoot: ROOT })
  eq(result.ok, false)
  includes(result.errors.join('\n'), 'open_entries')
})

test('devtools.migration.register_duplicate_path_red', () => {
  const broken = clone()
  broken.entries.push({ ...broken.entries[0] })
  const result = validateRegister(broken, { repoRoot: ROOT })
  eq(result.ok, false)
  includes(result.errors.join('\n'), 'path_duplicate')
})

test('devtools.migration.register_unknown_status_red', () => {
  const broken = clone()
  broken.entries[0].status = 'maybe'
  const result = validateRegister(broken, { repoRoot: ROOT })
  eq(result.ok, false)
  includes(result.errors.join('\n'), 'status_invalid')
})

test('devtools.migration.register_dropped_without_owner_red', () => {
  const broken = clone()
  Object.assign(broken.entries[0], { status: 'dropped', owner: '', reason: 'Grund' })
  const result = validateRegister(broken, { repoRoot: ROOT })
  eq(result.ok, false)
  includes(result.errors.join('\n'), 'dropped_owner_missing')
})

test('devtools.migration.register_dropped_without_reason_red', () => {
  const broken = clone()
  Object.assign(broken.entries[0], { status: 'dropped', owner: 'lead', reason: '' })
  const result = validateRegister(broken, { repoRoot: ROOT })
  eq(result.ok, false)
  includes(result.errors.join('\n'), 'dropped_reason_missing')
})

test('devtools.migration.register_ported_without_target_red', () => {
  const broken = clone()
  Object.assign(broken.entries[0], { status: 'ported', target: '' })
  const result = validateRegister(broken, { repoRoot: ROOT })
  eq(result.ok, false)
  includes(result.errors.join('\n'), 'ported_target_missing')
})

test('devtools.migration.register_ported_target_missing_red', () => {
  const broken = clone()
  Object.assign(broken.entries[0], { status: 'ported', target: 'factory/does-not-exist-m0.mjs' })
  const result = validateRegister(broken, { repoRoot: ROOT })
  eq(result.ok, false)
  includes(result.errors.join('\n'), 'target_missing')
})

test('devtools.migration.gate_cli_green', () => {
  const result = runGateCli()
  eq(result.status, 0, result.stderr)
  includes(result.stdout, 'GATE gruen')
})

test('devtools.migration.gate_cli_red_dropped_without_owner', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-m0-gate-'))
  try {
    const broken = clone()
    Object.assign(broken.entries[0], { status: 'dropped', owner: '', reason: 'Grund' })
    const file = path.join(dir, 'register.json')
    fs.writeFileSync(file, JSON.stringify(broken))
    const result = runGateCli(file)
    eq(result.status, 1)
    includes(result.stderr, 'dropped_owner_missing')
    includes(result.stderr, 'GATE fail')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('devtools.migration.gate_cli_red_unreadable', () => {
  const result = runGateCli(path.join(os.tmpdir(), 'factory-m0-register-fehlt.json'))
  eq(result.status, 1)
  includes(result.stderr, 'nicht lesbar')
})

test('devtools.migration.gate_wired_npm_and_ci', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  eq(pkg.scripts['gate:migration'], 'node devtools/gates/migration-register-gate.mjs')
  includes(pkg.scripts.gate, 'gate:migration')
  const ci = fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8')
  includes(ci, 'npm run gate:migration')
})

test('devtools.migration.register_tampered_anchor_red', () => {
  const broken = clone()
  broken.entries = broken.entries.slice(0, -1)
  broken.sourcePathCount = broken.entries.length
  broken.sourcePathsHash = pathHash(broken.entries.map((entry) => entry.path))
  const result = validateRegister(broken, { repoRoot: ROOT })
  const text = result.errors.join('\n')
  eq(result.ok, false, 'gepinnter Anker muss Manipulation erkennen')
  includes(text, 'coverage_count_mismatch')
  includes(text, 'coverage_hash_mismatch')
  includes(text, 'source_count_invalid')
  includes(text, 'source_hash_anchor_mismatch')
})

test('devtools.migration.register_count_field_mismatch_red', () => {
  const broken = clone()
  broken.sourcePathCount = broken.entries.length + 1
  const result = validateRegister(broken, { repoRoot: ROOT })
  eq(result.ok, false)
  includes(result.errors.join('\n'), `coverage_count_mismatch: ${broken.entries.length} von ${broken.sourcePathCount} Pfaden`)
})

test('devtools.migration.register_merged_into_target_required_red', () => {
  const broken = clone()
  Object.assign(broken.entries[0], { status: 'merged-into', target: '' })
  const result = validateRegister(broken, { repoRoot: ROOT })
  eq(result.ok, false)
  includes(result.errors.join('\n'), 'ported_target_missing')
})

test('devtools.migration.register_merged_into_target_missing_red', () => {
  const broken = clone()
  Object.assign(broken.entries[0], { status: 'merged-into', target: 'factory/fehlt-m0.mjs' })
  const result = validateRegister(broken, { repoRoot: ROOT })
  eq(result.ok, false)
  includes(result.errors.join('\n'), 'target_missing')
})

test('devtools.migration.register_schema_and_source_invalid_red', () => {
  const cases = [
    ['schema_invalid', (broken) => { broken.schema = 'falsch' }],
    ['source_repo_invalid', (broken) => { broken.source.repo = 'https://example.invalid/x' }],
    ['source_commit_invalid', (broken) => { broken.source.commit = '0'.repeat(40) }],
    ['source_count_invalid', (broken) => { broken.sourcePathCount = 0 }],
    ['source_hash_invalid', (broken) => { broken.sourcePathsHash = 'kein-hex' }],
  ]
  for (const [code, breakIt] of cases) {
    const broken = clone()
    breakIt(broken)
    const result = validateRegister(broken, { repoRoot: ROOT })
    eq(result.ok, false, `${code} muss rot sein`)
    includes(result.errors.join('\n'), code)
  }
})

test('devtools.migration.register_additions_invalid_red', () => {
  const notArray = clone()
  notArray.additions = {}
  includes(validateRegister(notArray, { repoRoot: ROOT }).errors.join('\n'), 'additions_invalid')
  const badEntry = clone()
  badEntry.additions = [{ path: '', status: 'ported' }]
  includes(validateRegister(badEntry, { repoRoot: ROOT }).errors.join('\n'), 'addition_invalid')
  const duplicate = clone()
  duplicate.additions = [{ path: actual.entries[0].path, status: 'ported' }]
  includes(validateRegister(duplicate, { repoRoot: ROOT }).errors.join('\n'), 'addition_duplicate')
})

test('devtools.migration.gate_cli_file_without_value_red', () => {
  const result = spawnSync(process.execPath, [GATE, '--file'], { cwd: ROOT, encoding: 'utf8' })
  eq(result.status, 2)
  includes(result.stderr, '--file')
})

test('devtools.migration.generator_pinned_commit_and_idempotent', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-m0-gen-'))
  const git = (...args) => spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' })
  try {
    eq(git('init', '-q').status, 0)
    git('config', 'user.name', 'Test')
    git('config', 'user.email', 'test@example.invalid')
    fs.writeFileSync(path.join(dir, 'a.txt'), 'a')
    git('add', 'a.txt')
    eq(git('commit', '-q', '-m', 'A').status, 0)
    const first = git('rev-parse', 'HEAD').stdout.trim()
    fs.writeFileSync(path.join(dir, 'b.txt'), 'b')
    git('add', 'b.txt')
    eq(git('commit', '-q', '-m', 'B').status, 0)
    eq(originalPathsFromGit({ repoDir: dir, commit: first }), ['a.txt'])
    const out = path.join(dir, 'register.json')
    const run = (...extra) => spawnSync(process.execPath, [GEN, '--repo', dir, '--commit', first, '--out', out, ...extra], { encoding: 'utf8' })
    const one = run()
    eq(one.status, 0, one.stderr)
    const bytes = fs.readFileSync(out)
    const two = run()
    eq(two.status, 0, two.stderr)
    ok(bytes.equals(fs.readFileSync(out)), 'Generator muss bytegleich schreiben')
    const built = JSON.parse(bytes.toString())
    eq(built.entries.map((entry) => entry.path), ['a.txt'])
    eq(built.source.commit, first)
    eq(run('--check').status, 0)
    const classified = JSON.parse(fs.readFileSync(out, 'utf8'))
    Object.assign(classified.entries[0], { status: 'dropped', owner: 'test', reason: 'Altlast' })
    fs.writeFileSync(out, JSON.stringify(classified))
    eq(run().status, 0)
    const kept = JSON.parse(fs.readFileSync(out, 'utf8'))
    eq(kept.entries[0].status, 'dropped', 'bestehende Klassifikation bleibt beim Neuschreiben erhalten')
    eq(kept.entries[0].owner, 'test')
    eq(run('--check').status, 0)
    fs.writeFileSync(out, '{}\n')
    eq(run('--check').status, 1)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
