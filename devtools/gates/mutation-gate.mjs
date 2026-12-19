#!/usr/bin/env node
// Mutations-Gate: Ein Test, der nie rot wird, ist kein Test. Jeder Mutant im
// Manifest tests/mutation/*.json bricht genau eine Stelle im Produktcode; die
// zustaendige Test-Suite muss danach rot laufen. Rot heisst hier nachweisbar:
// Die Baseline des Scopes ist unmutiert gruen, und nach der Mutation scheitert
// mindestens ein echter Testfall. Ein falscher Scope oder ein reiner
// Importfehler ist kein Beweis und zaehlt nicht als getoetet. Mutiert wird nur
// eine Wegwerf-Kopie des Baums, nie der Arbeitsbaum.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseShardArg, partitionMutants, toLf } from './mutation-shard.mjs'
import { formatFailure, sourceFailure } from './failure-format.mjs'

export { parseShardArg, partitionMutants } from './mutation-shard.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SKIP_ANY = new Set(['.git', 'node_modules', '.freebuff', 'artifacts', '.env', 'keys.env'])
const SKIP_IN_FACTORY = new Set(['ui', 'ui-dist', 'data', 'state', 'secrets', 'workspaces', 'targets'])
const RUN_TIMEOUT_MS = 120000
const REPORT_SCHEMA = 'factory.mutation-report.v1'
const SELF = 'devtools/gates/mutation-gate.mjs'
const failLine = (code, anchor, message) => `FAIL  ${formatFailure(sourceFailure(code, SELF, anchor, message))}`

function isSafeRelative(rel) {
  if (typeof rel !== 'string' || !rel || path.isAbsolute(rel)) return false
  const norm = path.posix.normalize(rel.replace(/\\/g, '/'))
  return !norm.startsWith('../') && norm !== '..' && !norm.includes('/../') && !norm.startsWith('/')
}

export function readManifests(root) {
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

function parseRunnerJson(stdout) {
  const text = String(stdout ?? '').trim()
  if (!text) return null
  const candidates = [text]
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start >= 0 && end > start) candidates.push(text.slice(start, end + 1))
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
    } catch {
      // naechster Kandidat; der Runner schreibt normalerweise nur das JSON.
    }
  }
  return null
}

function errorsOf(report) {
  const found = []
  if (Array.isArray(report?.errors)) found.push(...report.errors.map(String))
  if (Array.isArray(report?.files)) {
    for (const file of report.files) {
      if (Array.isArray(file?.errors)) found.push(...file.errors.map(String))
    }
  }
  return found.filter(Boolean)
}

function failureCount(report) {
  const total = Number(report?.totals?.failed)
  const fromTotals = Number.isFinite(total) && total > 0 ? total : 0
  let fromCases = 0
  if (Array.isArray(report?.files)) {
    for (const file of report.files) {
      if (!Array.isArray(file?.cases)) continue
      fromCases += file.cases.filter((entry) => entry && entry.ok === false).length
    }
  }
  return Math.max(fromTotals, fromCases)
}

function runScope(root, scope) {
  return spawnSync(process.execPath, ['tests/run.mjs', '--scope', scope, '--json', '--no-cache'], {
    cwd: root,
    encoding: 'utf8',
    timeout: RUN_TIMEOUT_MS,
  })
}

// Die Baseline beweist, dass der Scope ueberhaupt echte, gruene Tests findet.
// Ohne sie waere jeder Tippfehler im Scope ein falscher "Kill".
function baselineProblem(root, scope) {
  const run = runScope(root, scope)
  if (run.error) return `Baseline fuer Scope "${scope}" nicht ausfuehrbar: ${run.error.message}`
  const report = parseRunnerJson(run.stdout)
  if (!report) return `Baseline fuer Scope "${scope}" liefert kein Runner-JSON (Exit ${run.status})`
  const files = Number(report.totals?.files ?? 0)
  const cases = Number(report.totals?.cases ?? 0)
  if (run.status !== 0 || report.ok !== true || files < 1 || cases < 1) {
    const detail = errorsOf(report).slice(0, 1).join('')
    return `Baseline fuer Scope "${scope}" nicht gruen (Exit ${run.status}, Dateien ${files}, Faelle ${cases})${detail ? `: ${detail}` : ''}`
  }
  return ''
}

// Checkouts unter Windows tragen CRLF, Manifeste und Linux LF. Vor dem Vergleich
// auf LF normalisieren und den Originalstand beim Zurueckschreiben roh erhalten.
function applyMutant(mutant, root) {
  const target = path.join(root, mutant.file)
  const original = fs.readFileSync(target, 'utf8')
  const content = toLf(original)
  const needle = toLf(mutant.find)
  const replacement = toLf(mutant.replace)
  const occurrences = content.split(needle).length - 1
  if (occurrences !== 1) {
    return { ok: false, status: 'invalid', reason: `find kommt ${occurrences}x vor (genau 1x noetig)` }
  }
  fs.writeFileSync(target, content.replace(needle, () => replacement))
  let run
  try {
    run = runScope(root, mutant.scope)
  } finally {
    fs.writeFileSync(target, original)
  }
  if (run.error) return { ok: false, status: 'error', reason: `Lauf nicht ausfuehrbar: ${run.error.message}` }
  const report = parseRunnerJson(run.stdout)
  if (!report) return { ok: false, status: 'error', reason: `kein lesbares Runner-JSON (Exit ${run.status})` }
  if (run.status === 0) return { ok: false, status: 'survived', reason: 'Suite blieb gruen (Exit 0)' }
  const failed = failureCount(report)
  if (failed < 1) {
    const detail = errorsOf(report).slice(0, 1).join('')
    return { ok: false, status: 'error', reason: `rot ohne gescheiterten Testfall (Exit ${run.status})${detail ? `: ${detail}` : ''}` }
  }
  return { ok: true, status: 'killed', reason: `Suite rot (Exit ${run.status}, ${failed} Testfall/Testfaelle gescheitert)` }
}

export function runGate(root, { only = '', shard = null } = {}) {
  let mutants
  try {
    mutants = readManifests(root)
  } catch (error) {
    return { ok: false, fatal: error.message, results: [], total: 0, killed: 0 }
  }
  if (only) mutants = mutants.filter((m) => String(m.id).includes(only))
  mutants = partitionMutants(mutants, shard)
  if (!mutants.length) {
    const label = [only ? `"${only}"` : '', shard?.total ? `Shard ${shard.index}/${shard.total}` : ''].filter(Boolean).join(' ')
    return { ok: false, fatal: `kein Mutant passt zu ${label || 'Filter'}`, results: [], total: 0, killed: 0 }
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-mutation-'))
  try {
    copyTree(root, tmp)
    const nodeModules = path.join(root, 'node_modules')
    if (fs.existsSync(nodeModules)) {
      fs.symlinkSync(nodeModules, path.join(tmp, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir')
    }
    const scopes = [...new Set(mutants.map((m) => (typeof m.scope === 'string' ? m.scope.trim() : '')).filter(Boolean))]
    const baselineFailures = scopes.map((scope) => baselineProblem(tmp, scope)).filter(Boolean)
    if (baselineFailures.length > 0) {
      return { ok: false, fatal: baselineFailures.join(' | '), results: [], total: 0, killed: 0 }
    }
    const results = []
    for (const mutant of mutants) {
      const problem = validate(mutant, tmp)
      if (problem) {
        results.push({ id: mutant.id || '(ohne id)', manifest: mutant.manifest, file: mutant.file || '', status: 'invalid', reason: problem })
        continue
      }
      const outcome = applyMutant(mutant, tmp)
      results.push({ id: mutant.id, manifest: mutant.manifest, file: mutant.file, scope: mutant.scope, ...outcome })
    }
    const killed = results.filter((r) => r.status === 'killed').length
    return { ok: results.every((r) => r.status === 'killed'), results, total: results.length, killed }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

// Persistenter Report: zaehlt nur echte Status aus den Ergebnissen, nie
// Wunschwerte. Ein falscher Report-Pfad darf nie still gruen enden.
export function buildReport(result, { now = new Date(), argv = process.argv.slice(2) } = {}) {
  const results = Array.isArray(result?.results) ? result.results : []
  const counts = { killed: 0, survived: 0, invalid: 0, error: 0 }
  for (const entry of results) {
    if (entry && Object.hasOwn(counts, entry.status)) counts[entry.status] += 1
  }
  const fatal = typeof result?.fatal === 'string' && result.fatal ? result.fatal : null
  const ok = result?.ok === true && !fatal && results.length > 0 && counts.killed === results.length
  const generatedAt = now instanceof Date ? now.toISOString() : new Date(now).toISOString()
  const manifests = [...new Set(results.map((entry) => entry?.manifest).filter(Boolean))].sort()
  const args = Array.isArray(argv) ? argv.map(String) : []
  return {
    schema: REPORT_SCHEMA,
    generatedAt,
    command: ['node', 'devtools/gates/mutation-gate.mjs', ...args].join(' '),
    argv: args,
    ok,
    exitCode: ok ? 0 : 1,
    fatal,
    totals: {
      total: results.length,
      killed: counts.killed,
      survived: counts.survived,
      invalid: counts.invalid,
      error: counts.error,
    },
    manifests,
    results,
  }
}

export function parseReportArg(argv) {
  const args = Array.isArray(argv) ? argv.map(String) : []
  const index = args.indexOf('--report')
  if (index === -1) return { path: '', error: '' }
  const value = args[index + 1]
  if (typeof value !== 'string' || !value.trim() || value.trim().startsWith('--')) {
    return { path: '', error: '--report verlangt einen Dateipfad.' }
  }
  return { path: value, error: '' }
}

export function writeReport(file, report) {
  if (typeof file !== 'string' || !file.trim()) throw new Error('Report-Pfad fehlt.')
  if (!report || typeof report !== 'object') throw new Error('Report-Inhalt fehlt.')
  const target = path.resolve(file)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  return target
}

function selfTest() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-mutation-selftest-'))
  const clean = 'export function add(a, b) {\n  return a + b\n}\n'
  const alreadyRed = 'export function add(a, b) {\n  return a - b\n}\n'
  const runner = [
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
  const make = (name, mutant, source = clean) => {
    const root = path.join(base, name)
    fs.mkdirSync(path.join(root, 'factory', 'core'), { recursive: true })
    fs.mkdirSync(path.join(root, 'tests', 'mutation'), { recursive: true })
    fs.writeFileSync(path.join(root, 'factory', 'core', 'calc.mjs'), source)
    fs.writeFileSync(path.join(root, 'tests', 'run.mjs'), runner)
    fs.writeFileSync(path.join(root, 'tests', 'mutation', 'fixture.json'), JSON.stringify({ mutants: [mutant] }))
    return root
  }
  const m = (over = {}) => ({
    id: 'fixture.mutant', file: 'factory/core/calc.mjs',
    find: 'return a + b', replace: 'return a - b', scope: 'fixture', ...over,
  })
  try {
    const killed = runGate(make('killed', m()))
    const survived = runGate(make('survived', m({ replace: 'return a + b + 0' })))
    const invalid = runGate(make('invalid', m({ find: 'gibt es nicht' })))
    const wrongScope = runGate(make('wrong-scope', m({ scope: 'gibts-nicht' })))
    const importError = runGate(make('import-error', m({ replace: 'SYNTAX_BROKEN' })))
    const baselineRed = runGate(make('baseline-red', m({ find: 'return a - b', replace: 'return a - b + 0' }), alreadyRed))
    const cases = [
      { name: 'killed_green', ok: killed.ok === true && killed.killed === 1 && killed.total === 1 },
      { name: 'survivor_red', ok: survived.ok === false && survived.results[0]?.status === 'survived' },
      { name: 'invalid_red', ok: invalid.ok === false && invalid.results[0]?.status === 'invalid' },
      { name: 'path_escape_red', ok: runGate(make('escape', m({ file: '../aussen.mjs' }))).ok === false },
      { name: 'wrong_scope_baseline_red', ok: wrongScope.ok === false && wrongScope.total === 0 && String(wrongScope.fatal).includes('Baseline') },
      { name: 'import_error_not_killed', ok: importError.ok === false && importError.killed === 0 && importError.results[0]?.status === 'error' },
      { name: 'baseline_red', ok: baselineRed.ok === false && baselineRed.total === 0 && String(baselineRed.fatal).startsWith('Baseline') },
    ]
    return cases
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href
if (isMain) {
  const argv = process.argv.slice(2)
  const onlyIndex = argv.indexOf('--only')
  const only = onlyIndex > -1 ? String(argv[onlyIndex + 1] || '') : ''
  if (argv.includes('--self-test')) {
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
  const reportArg = parseReportArg(argv)
  if (reportArg.error) {
    console.error(failLine('E_MUT_USAGE', 'function parseReportArg', reportArg.error))
    console.error(`MUTATION GATE fail — ${reportArg.error}`)
    process.exit(1)
  }
  const shardArg = parseShardArg(argv)
  if (shardArg.error) {
    console.error(failLine('E_MUT_USAGE', 'function parseShardArg', shardArg.error))
    console.error(`MUTATION GATE fail — ${shardArg.error}`)
    process.exit(2)
  }
  const shard = shardArg.total ? { index: shardArg.index, total: shardArg.total } : null
  const result = runGate(ROOT, { only, shard })
  const writeRequestedReport = () => {
    if (!reportArg.path) return
    try {
      const target = writeReport(reportArg.path, buildReport(result, { now: new Date(), argv }))
      console.log(`Report gespeichert: ${target}`)
    } catch (error) {
      console.error(failLine('E_MUT_REPORT', 'function writeReport', `Report nicht schreibbar: ${error.message}`))
      console.error(`MUTATION GATE fail — Report nicht schreibbar: ${error.message}`)
      process.exit(1)
    }
  }
  if (result.fatal) {
    console.error(failLine('E_MUT_FATAL', 'export function runGate', result.fatal))
    console.error(`MUTATION GATE fail — ${result.fatal}`)
    writeRequestedReport()
    process.exit(1)
  }
  const statusCode = { survived: 'E_MUT_SURVIVED', invalid: 'E_MUT_INVALID', error: 'E_MUT_ERROR' }
  for (const r of result.results) {
    if (r.status === 'killed') console.log(`PASS  mutant ${r.id} — getoetet (${r.reason})`)
    else {
      const code = statusCode[r.status] || 'E_MUT_ERROR'
      console.error(`FAIL  ${formatFailure({ code, file: r.file || SELF, line: 1, message: `mutant ${r.id} — ${r.status}: ${r.reason} [${r.manifest}]` })}`)
    }
  }
  writeRequestedReport()
  if (!result.ok) {
    console.error(`MUTATION GATE fail — ${result.killed}/${result.total} getoetet, ${result.total - result.killed} ueberlebt oder ungueltig.`)
    process.exit(1)
  }
  console.log(`MUTATION GATE pass — ${result.killed}/${result.total} Mutanten getoetet.`)
}
