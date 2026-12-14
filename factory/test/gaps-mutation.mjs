// Statisten-Detektor: Mutationsprobe statt Regex-Verdacht.
//
// Die Frage ist nicht "hat der Test ein assert?", sondern "merkt der Test es,
// wenn die Funktion luegt?". Deshalb wird der Rumpf einer exportierten Funktion
// versuchsweise durch eine Konstante und einmal je Datei durch `throw` ersetzt,
// die zustaendige Suite gefahren und der Baum danach byte-genau
// zurueckgeschrieben. Bleibt die Suite gruen, hat der Mutant ueberlebt — der
// harte Befund. Ein Verdacht (kein `assert`, nur `truthy`) ist Vorarbeit, kein
// Urteil und steht getrennt im Bericht.
//
// Grenzen, ehrlich benannt:
// - Nicht das ganze Repo. Priorisiert wird nach Aenderungsrate der letzten
//   30 Tage (git) mal gemessener Zeilenabdeckung (NODE_V8_COVERAGE) mal
//   Verzweigungs-Hinweisen (Tokenzaehlung, keine Coverage).
// - Nur Rumpf-Mutanten (`return undefined`, `throw`). Keine Operator-Mutanten.
// - Ein Mutant, der die Datei syntaktisch kaputt macht, wird verworfen
//   (`invalid`), nie als "getoetet" gezaehlt. Sonst waere ein Syntaxfehler ein
//   Beweis fuer Abdeckung.
// - Die Probe schreibt in den echten Baum und restauriert sofort. Sie laeuft
//   deshalb nur allein (Lock) und nur auf einem sauberen Arbeitsbaum fuer die
//   betroffenen Dateien. Ein zweiter Lauf gleichzeitig ist verboten, nicht
//   unhoeflich.
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NATIVE_SUITES } from './suites.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const factoryRoot = path.resolve(here, '..')
const root = path.resolve(factoryRoot, '..')
const LIB = path.join(factoryRoot, 'lib')
const TEST = path.join(factoryRoot, 'test')
export const REPORT_FILE = path.join(root, 'factory/data/audits/testkette/gaps-mutation.json')
const LOCK_FILE = path.join(os.tmpdir(), 'factory-gaps-mutation.lock')
// Sidecar mit dem Original. Ein abgebrochener Lauf (Timeout, Strg+C, Host)
// hinterlaesst sonst einen Mutanten im Baum — und niemand sieht es. Beim
// naechsten Start wird die Datei daraus wiederhergestellt, vor allem anderen.
const BACKUP_FILE = `${LOCK_FILE}.backup`

const CHURN_DAYS = 30
const MAX_FILES = 6
const MAX_EXPORTS = 3
// Ein Mutant, der eine Suite haengen laesst, ist erkannt — aber ein 90-s-Limit
// pro Mutant macht aus einem Lauf einen Nachmittag. 30 s reichen fuer jede
// Suite, die hier als Beweis taugt.
const TEST_TIMEOUT_MS = 30000
// Ein Mutant, der ueberlebt, wird gegen zwei weitere zustaendige Suiten
// gegengeprueft. Das kostet Zeit — und ein abgeschnittenes Budget ist kein
// Befund, sondern eine Luecke. Deshalb lieber grosszuegig: 15 Minuten.
const PROBE_BUDGET_MS = 900000

const sha1 = (value) => createHash('sha1').update(value).digest('hex')
const norm = (value) => String(value).replace(/\\/g, '/').toLowerCase()
const toPosix = (value) => String(value).replace(/\\/g, '/')

function walk(dir, suffix = '.mjs') {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(abs, suffix))
    else if (entry.name.endsWith(suffix)) out.push(abs)
  }
  return out
}

// --- Importgraph: welche Suite ist fuer welche Datei zustaendig? -----------
// Direkte Importe zuerst, Barrel-Reexports ueber die Closure. Ohne diese
// Zuordnung waere "die Tests laufen lassen" ein Sammellauf ueber alles und
// damit eine Laufzeitbehauptung statt einer Messung.
function edgesOf(file) {
  const text = fs.readFileSync(file, 'utf8')
  const out = []
  for (const match of text.matchAll(/\bfrom\s*['"](\.[^'"]+)['"]|\bimport\s*['"](\.[^'"]+)['"]|\bimport\s*\(\s*['"](\.[^'"]+)['"]\s*\)/g)) {
    const spec = match[1] || match[2] || match[3]
    const abs = path.resolve(path.dirname(file), spec)
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) out.push(abs)
  }
  return out
}

// Tiefe 6 statt 3: `test -> orchestrator.mjs -> pool.mjs -> turn/run.mjs ->
// turn/route.mjs` sind vier Kanten. Bei Tiefe 3 fehlten die Mutanten genau der
// Module, die den Delegationspfad tragen.
function closure(start, graph, depth = 6) {
  const seen = new Set()
  const queue = [[start, 0]]
  while (queue.length) {
    const [node, level] = queue.shift()
    if (seen.has(node)) continue
    seen.add(node)
    if (level >= depth) continue
    for (const next of graph.get(node) || []) queue.push([next, level + 1])
  }
  return seen
}

// Teure Suiten (Browser, Daemon, echte Netze) sind als Beweis nicht
// besser, nur langsamer. Sie werden nur genommen, wenn es nichts anderes gibt —
// sonst dauert die Probe Stunden und wird deshalb nie gefahren.
const HEAVY = new Set([
  'e2e.mjs', 'responsive-ui.mjs',
  'control-plane-e2e.mjs', 'battle-path.mjs', 'release-api.mjs',
  'release-approve.mjs', 'mission.mjs', 'delegation-loop.mjs', 'session-api.mjs',
  'events-pipeline.mjs', 'intake.mjs', 'model-pool.mjs', 'routing-live.mjs',
  'auth-read-default.mjs', 'pool-ui.mjs', 'github-connector.mjs',   'escalation-close.mjs',
  'progression.mjs', 'guild.mjs', 'release-lock.mjs', 'rpm-window.mjs', 'session-lifecycle.mjs',
  // 80 s echter Retry-Backoff. Als Beweis nicht besser, nur teurer.
  'llm-auth-error.mjs',
])

export function responsibleTests(graph, testFiles, target) {
  const direct = []
  const indirect = []
  for (const test of testFiles) {
    const reach = closure(test, graph)
    if (!reach.has(target)) continue
    ;(edgesOf(test).includes(target) ? direct : indirect).push(test)
  }
  const rank = (file) => {
    const name = path.basename(file)
    const base = path.basename(file, '.mjs')
    const targetBase = path.basename(target, '.mjs')
    const heavy = HEAVY.has(name) ? 60000 : 0
    const est = EST_MS.has(name) ? EST_MS.get(name) : 8000
    const similar = base.includes(targetBase) || targetBase.includes(base) ? 0 : 500
    return heavy + est + similar
  }
  direct.sort((a, b) => rank(a) - rank(b))
  indirect.sort((a, b) => rank(a) - rank(b))
  return [...direct, ...indirect]
}

// --- Exporte und Rumpf-Grenzen --------------------------------------------
// Nur Funktionsdeklarationen und Block-Arrows. Expression-Arrows werden
// uebersprungen und im Bericht als `skipped` gefuehrt, nicht still verschluckt.
function matchPair(text, open, opener, closer) {
  let depth = 0
  let quote = null
  for (let index = open; index < text.length; index += 1) {
    const char = text[index]
    const next = text[index + 1]
    if (quote) {
      if (char === '\\') { index += 1; continue }
      if (char === quote) { quote = null; continue }
      if (quote === '`' && char === '$' && next === '{') {
        // Template-Ausdruck: bis zur passenden Schliessklammer vorspulen.
        let inner = 1
        index += 2
        while (index < text.length && inner > 0) {
          if (text[index] === '{') inner += 1
          else if (text[index] === '}') inner -= 1
          index += 1
        }
        index -= 1
      }
      continue
    }
    if (char === '/' && next === '/') {
      const end = text.indexOf('\n', index)
      index = end === -1 ? text.length : end
      continue
    }
    if (char === '/' && next === '*') {
      const end = text.indexOf('*/', index + 2)
      index = end === -1 ? text.length : end + 1
      continue
    }
    if (char === "'" || char === '"' || char === '`') { quote = char; continue }
    if (char === opener) depth += 1
    else if (char === closer) {
      depth -= 1
      if (depth === 0) return index
    }
  }
  return -1
}

export function exportedFunctions(source) {
  const found = []
  const skipped = []
  const add = (name, kind, paramsAt, arrow) => {
    const close = matchPair(source, paramsAt, '(', ')')
    if (close === -1) { skipped.push(`${name}: Parameter nicht schliessbar`); return }
    let cursor = close + 1
    while (cursor < source.length && /\s/.test(source[cursor])) cursor += 1
    if (source.startsWith('=>', cursor)) {
      if (arrow !== true) { skipped.push(`${name}: Pfeil ohne Block`); return }
      cursor += 2
      while (cursor < source.length && /\s/.test(source[cursor])) cursor += 1
      if (source[cursor] !== '{') { skipped.push(`${name}: Expression-Rumpf`); return }
    } else if (source[cursor] === ':') {
      // Rueckgabetyp gibt es in .mjs nicht; ein Doppelpunkt hier ist kein Rumpf.
      skipped.push(`${name}: kein Rumpf gefunden`)
      return
    }
    if (source[cursor] !== '{') { skipped.push(`${name}: Rumpf nicht gefunden`); return }
    const end = matchPair(source, cursor, '{', '}')
    if (end === -1) { skipped.push(`${name}: Rumpf nicht schliessbar`); return }
    found.push({ name, kind, start: cursor, end: end + 1 })
  }

  for (const match of source.matchAll(/\bexport\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g)) {
    add(match[1], 'function', match.index + match[0].length - 1, null)
  }
  for (const match of source.matchAll(/\bexport\s+const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:function\s*[\w$]*\s*)?\(/g)) {
    add(match[1], 'const', match.index + match[0].length - 1, true)
  }
  // Doppelte Namen (z. B. `export { x }` daneben) nicht zweimal mutieren.
  const unique = new Map()
  for (const entry of found) if (!unique.has(entry.name)) unique.set(entry.name, entry)
  return { functions: [...unique.values()], skipped }
}

export function mutantSource(source, fn, kind) {
  const body = kind === 'throw'
    ? "{ throw new Error('gaps-mutant') }"
    : '{ return undefined }'
  return source.slice(0, fn.start) + body + source.slice(fn.end)
}

// --- Laufzeit -------------------------------------------------------------
// `spawnSync` mit `timeout` beendet den direkten Sohn, nicht die Enkel. Eine
// Suite, die einen Daemon startet, haelt die Pipes offen — und der Aufruf
// wartet ewig. Genau so blieb der erste volle Lauf nach vier Minuten stehen.
// Deshalb: eigener Prozessbaum, eigener Timer, `taskkill /T` auf Windows.
const POSIX = process.platform !== 'win32'
function killTree(child) {
  if (!child.pid) return
  // Direkt toeten zuerst: `child.kill` kehrt immer sofort zurueck. `taskkill
  // /T` raeumt danach die Enkel ab — aber es darf den Lauf nicht blockieren,
  // wenn es selbst haengt (genau das ist hier passiert).
  try { child.kill('SIGKILL') } catch {}
  if (POSIX) {
    try { process.kill(-child.pid, 'SIGKILL') } catch {} // Aufraeumen: Gruppe ist mit dem Kind weg
    return
  }
  spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', timeout: 10000 })
}

// Schnellste zustaendige Suite zuerst. `estMs` ist gemessen (suites.mjs), keine
// Schaetzung; unbekannte Teile gelten als teuer.
const EST_MS = new Map(
  NATIVE_SUITES.filter(Boolean).map((suite) => [suite.script, Number(suite.estMs) > 0 ? Number(suite.estMs) : 8000]),
)

function runWith(script, extraEnv = {}, timeoutMs = TEST_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const started = Date.now()
    const child = spawn(process.execPath, [script], {
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: POSIX,
      env: { ...process.env, FACTORY_TEST_GAPS_MUTANT: '1', ...extraEnv },
    })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    let settled = false
    const settle = (status) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      clearTimeout(bell)
      try { child.stdout?.destroy() } catch {} // Aufraeumen: Stream schon zu
      try { child.stderr?.destroy() } catch {} // Aufraeumen: Stream schon zu
      resolve({
        status,
        timedOut,
        pass: (stdout.match(/^PASS  /gm) || []).length,
        fail: (`${stdout}\n${stderr}`.match(/^FAIL  /gm) || []).length,
        ms: Date.now() - started,
        tail: `${stdout}\n${stderr}`.trim().split('\n').slice(-4).join(' | ').slice(0, 400),
      })
    }
    const timer = setTimeout(() => { timedOut = true; killTree(child) }, timeoutMs)
    // Ein Enkel, der die Pipes haelt, laesst `close` nie feuern. `exit` und ein
    // Notfall-Timer raeumen genau den Fall ab — sonst haengt die Probe an einer
    // Suite, die laengst tot ist, und niemand sieht warum.
    const bell = setTimeout(() => settle(null), timeoutMs + 10000)
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { stderr += chunk })
    child.on('error', (error) => { stderr += String(error.message || error); settle(null) })
    child.on('exit', (status) => { setTimeout(() => settle(status), 2000) })
    child.on('close', (status) => settle(status))
  })
}

const runSuite = (script) => runWith(script)

function syntaxOk(file) {
  return spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' }).status === 0
}

// Zeilenabdeckung aus V8-Coverage. Die Grenzen sind Offsets; eine Zeile gilt
// als ausgefuehrt, wenn ihr erstes Nicht-Leerzeichen im innersten Bereich mit
// count > 0 liegt. Zaehlende Kommentare sind kein Befund: sie werden gemessen.
function coverageOf(sourceText, scripts) {
  const ranges = []
  for (const script of scripts) {
    for (const fn of script.functions || []) {
      for (const range of fn.ranges || []) ranges.push(range)
    }
  }
  if (!ranges.length) return { ratio: 0, lines: 0, covered: 0 }
  ranges.sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset)
  let offset = 0
  let total = 0
  let covered = 0
  for (const line of sourceText.split('\n')) {
    const first = line.search(/\S/)
    if (first !== -1) {
      const at = offset + first
      let best = null
      for (const range of ranges) {
        if (range.startOffset > at) break
        if (range.endOffset > at) best = range
      }
      total += 1
      if (best && best.count > 0) covered += 1
    }
    offset += line.length + 1
  }
  return { ratio: total ? covered / total : 0, lines: total, covered }
}

// Die Messung ist auch die Vorauswahl der Suite: Eine Suite, die schon fuer
// die Abdeckung 30 s braucht, ist als Mutantenzeuge unbezahlbar. Deshalb wird
// jede Kandidatin mit kurzem Limit probiert; die erste, die fertig wird,
// liefert Abdeckung UND den Mutantenlauf.
async function measureCoverage(target, tests) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-gaps-cov-'))
  let chosen = null
  try {
    for (const test of tests.slice(0, 2)) {
      const run = await runWith(test, { NODE_V8_COVERAGE: dir }, 45000)
      if (!run.timedOut && run.status === 0) { chosen = { test, ms: run.ms }; break }
    }
    if (!chosen) chosen = { test: tests[0], ms: null }
    const wanted = norm(target)
    const scripts = []
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith('.json')) continue
      let parsed
      try { parsed = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) } catch { continue }
      for (const script of parsed.result || []) {
        if (!script.url || !script.url.startsWith('file:')) continue
        if (norm(decodeURIComponent(script.url)).endsWith(wanted)) scripts.push(script)
      }
    }
    if (!scripts.length) return { ratio: 0, lines: 0, covered: 0, measured: false, suite: chosen.test, ms: chosen.ms }
    const result = coverageOf(fs.readFileSync(target, 'utf8'), scripts)
    return { ...result, measured: true, suite: chosen.test, ms: chosen.ms }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

function churnMap() {
  const result = spawnSync('git', ['log', `--since=${CHURN_DAYS}.days`, '--name-only', '--pretty=format:', '--', 'factory/lib'], {
    cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
  })
  const counts = new Map()
  if (result.status !== 0) return { counts, error: (result.stderr || '').trim() }
  for (const line of (result.stdout || '').split('\n')) {
    const rel = line.trim().replace(/\\/g, '/')
    if (!rel.startsWith('factory/lib/')) continue
    counts.set(rel, (counts.get(rel) || 0) + 1)
  }
  return { counts, error: null }
}

const branchHints = (text) => (text.match(/\b(if|else if|switch|case|while|for|catch)\b|\?\?|\?\.|&&|\|\||\?[^.?]/g) || []).length

function dirtyFiles(files) {
  const result = spawnSync('git', ['status', '--porcelain', '--', ...files], { cwd: root, encoding: 'utf8' })
  return (result.stdout || '').split('\n').map((line) => line.trim()).filter(Boolean)
}

function recoverBackup() {
  try {
    const backup = JSON.parse(fs.readFileSync(BACKUP_FILE, 'utf8'))
    if (backup?.file && typeof backup.content === 'string') {
      fs.writeFileSync(backup.file, Buffer.from(backup.content, 'base64'))
      console.error(`# Abbruch erkannt: ${backup.file} aus dem Sidecar wiederhergestellt`)
    }
    fs.unlinkSync(BACKUP_FILE)
  } catch {} // Aufraeumen: kein Sidecar da, nichts einzuspielen
}

function dropBackup() {
  try { fs.unlinkSync(BACKUP_FILE) } catch {} // Aufraeumen: Sidecar ist schon weg
}

function acquireLock() {
  recoverBackup()
  try {
    const previous = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'))
    if (Number.isInteger(previous.pid)) {
      try { process.kill(previous.pid, 0); throw new Error(`Mutationsprobe laeuft bereits (PID ${previous.pid}, Start ${previous.startedAt})`) } catch (error) {
        if (error.message.startsWith('Mutationsprobe')) throw error
      }
    }
  } catch (error) {
    if (error.message?.startsWith('Mutationsprobe')) throw error
  }
  fs.writeFileSync(LOCK_FILE, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }))
  const cleanup = () => {
    recoverBackup()
    try { fs.unlinkSync(LOCK_FILE) } catch {} // Aufraeumen: Lock weg, auch wenn er fehlt
  }
  process.on('exit', cleanup)
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(signal, () => { cleanup(); process.exit(130) })
  }
}

// --- Probe ---------------------------------------------------------------
export async function runMutationProbe(options = {}) {
  const maxFiles = Number(options.maxFiles || MAX_FILES)
  const maxExports = Number(options.maxExports || MAX_EXPORTS)
  const explicit = options.targets || []
  // Bereichsfilter: die Probe kann auf einen Teilbaum gezogen werden, ohne die
  // Kandidatenwahl zu veraendern. Leer heisst ganz `factory/lib`.
  const scope = (options.scope || []).map((entry) => toPosix(String(entry || ''))).filter(Boolean)
  const started = Date.now()
  acquireLock()

  const libFiles = walk(LIB)
  const testFiles = walk(TEST)
  const graph = new Map()
  for (const file of [...libFiles, ...testFiles]) graph.set(file, edgesOf(file))

  const churn = churnMap()
  const texts = new Map(libFiles.map((file) => [file, fs.readFileSync(file, 'utf8')]))

  // Zulaessige Ziele: exportierte Funktionen vorhanden, mindestens eine Suite
  // importiert die Datei, keine fremde unversionierte Aenderung im Baum.
  const candidates = []
  for (const file of libFiles) {
    const rel = toPosix(path.relative(root, file))
    if (scope.length && !scope.some((prefix) => rel.startsWith(prefix))) continue
    const tests = responsibleTests(graph, testFiles, file)
    if (!tests.length) continue
    const { functions } = exportedFunctions(texts.get(file))
    if (!functions.length) continue
    candidates.push({
      file,
      rel,
      tests,
      churn: churn.counts.get(rel) || 0,
      functions: functions.length,
      branchHints: branchHints(texts.get(file)),
    })
  }

  const choosable = explicit.length
    ? candidates.filter((entry) => explicit.includes(entry.rel))
    : candidates
  const dirty = dirtyFiles(choosable.map((entry) => entry.rel))
  if (dirty.length && !options.force) {
    throw new Error(`Arbeitsbaum hat unversionierte Aenderungen in Zielen: ${dirty.join(', ')} — erst committen oder --force`)
  }

  // Phase 1: Aenderungsrate. Phase 2: Abdeckung fuer die heissesten Kandidaten.
  const heated = [...choosable].sort((a, b) => b.churn - a.churn || b.functions - a.functions).slice(0, maxFiles)
  const files = []
  for (const entry of heated) {
    const coverage = await measureCoverage(entry.file, entry.tests)
    process.stderr.write(`# coverage ${entry.rel} ${Math.round(coverage.ratio * 100)}% (${toPosix(path.relative(TEST, coverage.suite))}, ${coverage.ms ?? '?'} ms)\n`)
    files.push({
      file: entry.rel,
      churn30d: entry.churn,
      lineCoverage: Number(coverage.ratio.toFixed(3)),
      coveredLines: coverage.covered,
      measuredLines: coverage.lines,
      coverageMeasured: coverage.measured,
      branchHints: entry.branchHints,
      exports: entry.functions,
      testPaths: entry.tests,
      suitePath: coverage.suite,
      coverageMs: coverage.ms,
      tests: entry.tests.map((test) => toPosix(path.relative(TEST, test))),
      hotzone: Number((entry.churn * (1 - coverage.ratio) * (1 + entry.branchHints / 40)).toFixed(3)),
    })
  }
  files.sort((a, b) => b.hotzone - a.hotzone)

  const mutants = []
  for (const entry of files) {
    process.stderr.write(`# probe ${entry.file} (${entry.tests.slice(0, 1).join(',')})\n`)
    const absolute = path.join(root, entry.file)
    const original = fs.readFileSync(absolute)
    const originalHash = sha1(original)
    const source = original.toString('utf8')
    const { functions, skipped } = exportedFunctions(source)
    const chosen = functions.slice(0, maxExports)
    const plans = chosen.map((fn) => ({ fn, kind: 'constant' }))
    if (chosen.length) plans.push({ fn: chosen[0], kind: 'throw' })

    for (const plan of plans) {
      const id = `${entry.file}::${plan.fn.name}:${plan.kind}`
      const suite = entry.suitePath || entry.testPaths[0]
      const mutant = mutantSource(source, plan.fn, plan.kind)
      const record = {
        id,
        file: entry.file,
        line: source.slice(0, plan.fn.start).split('\n').length,
        export: plan.fn.name,
        kind: plan.kind,
        suite: toPosix(path.relative(TEST, suite)),
        status: 'pending',
        pass: 0,
        fail: 0,
        ms: 0,
        detail: '',
      }
      if (!fs.existsSync(suite)) {
        // Ein falscher Suite-Pfad ist ein Werkzeugfehler, kein Befund. Er darf
        // nie als "getoetet" durchgehen: das war der erste Lauf dieses
        // Detektors, und 17/17 Gruen war nur ein 404.
        record.status = 'invalid'
        record.detail = `Suite nicht gefunden: ${toPosix(path.relative(TEST, suite))}`
        mutants.push(record)
        continue
      }
      if (Date.now() - started > (options.budgetMs || PROBE_BUDGET_MS)) {
        record.status = 'skipped'
        record.detail = 'Zeitbudget der Probe erschoepft — kein Befund, keine Entschuldigung'
        mutants.push(record)
        continue
      }
      fs.writeFileSync(BACKUP_FILE, JSON.stringify({ file: absolute, content: original.toString('base64'), at: new Date().toISOString() }))
      try {
        fs.writeFileSync(absolute, mutant)
        if (!syntaxOk(absolute)) {
          record.status = 'invalid'
          record.detail = 'Mutant ist syntaktisch ungueltig — nicht gewertet'
        } else {
          const run = await runSuite(suite)
          record.pass = run.pass
          record.fail = run.fail
          record.ms = run.ms
          if (run.timedOut) {
            record.status = 'killed'
            record.detail = `Suite lief in das ${TEST_TIMEOUT_MS} ms-Limit — Haenger ist erkannt`
          } else if (run.status !== 0 && run.pass === 0 && run.fail === 0) {
            // Die Suite stirbt, bevor eine Pruefung schreibt. Das belegt eine
            // Abhaengigkeit (Import/Start), nicht eine Zusicherung — deshalb
            // ein eigener Status und keine stille Zuordnung zu "getoetet".
            record.status = 'killed_import'
            record.detail = 'Suite stirbt ohne PASS/FAIL — Abhaengigkeit belegt, Verhalten nicht'
          } else if (run.status !== 0 || run.fail > 0) {
            record.status = 'killed'
          } else if (run.pass === 0) {
            // Exit 0 ohne eine einzige Pruefung beweist nichts. Das ist keine
            // Abdeckung, sondern ein stiller Ausfall mit gruenem Anstrich.
            record.status = 'unproven'
            record.detail = 'Suite endet mit 0, schreibt aber keine PASS-Zeile'
          } else {
            // Ein ueberlebender Mutant gegen EINE Suite ist noch kein Befund:
            // die schnellste zustaendige Suite ist nicht die einzige. Erst wenn
            // keine der zustaendigen Suiten ihn toetet, ist die Stelle
            // ungeschuetzt. Die Datei ist hier noch mutiert — die weiteren
            // Laeufe brauchen kein erneutes Schreiben.
            const others = entry.testPaths.filter((test) => test !== suite).slice(0, 4)
            const tried = [suite]
            let killer = null
            for (const other of others) {
              tried.push(other)
              const second = await runSuite(other)
              if (second.timedOut || second.status !== 0 || second.fail > 0) { killer = other; break }
            }
            record.suitesTried = tried.map((test) => toPosix(path.relative(TEST, test)))
            if (killer) {
              record.status = 'killed_by_other'
              record.detail = `nur ${toPosix(path.relative(TEST, killer))} faengt den Mutanten — die schnellste Suite allein nicht`
            } else {
              record.status = 'survived'
              record.detail = `keine zustaendige Suite (${record.suitesTried.join(', ')}) faengt den ${plan.kind}-Mutanten`
            }
          }
        }
      } finally {
        fs.writeFileSync(absolute, original)
        dropBackup()
        if (sha1(fs.readFileSync(absolute)) !== originalHash) {
          throw new Error(`Restore fehlgeschlagen: ${entry.file} weicht nach der Probe ab`)
        }
      }
      mutants.push(record)
    }
    if (skipped.length) {
      mutants.push({
        id: `${entry.file}::skipped`, file: entry.file, line: 0, export: '', kind: 'skip',
        suite: '', status: 'invalid', pass: 0, fail: 0, ms: 0,
        detail: skipped.slice(0, 5).join('; '),
      })
    }
  }

  const survivors = mutants.filter((entry) => entry.status === 'survived' || entry.status === 'unproven')
  const report = {
    schema: 1,
    measuredAt: new Date().toISOString(),
    runtimeMs: Date.now() - started,
    commit: (spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout || '').trim(),
    churnDays: CHURN_DAYS,
    scope,
    testTimeoutMs: TEST_TIMEOUT_MS,
    files,
    mutants,
    survivors,
    skippedFiles: candidates.length - heated.length,
    counts: {
      files: files.length,
      mutants: mutants.filter((entry) => entry.kind !== 'skip').length,
      killed: mutants.filter((entry) => entry.status === 'killed').length,
      killedImport: mutants.filter((entry) => entry.status === 'killed_import').length,
      killedByOther: mutants.filter((entry) => entry.status === 'killed_by_other').length,
      survived: mutants.filter((entry) => entry.status === 'survived').length,
      unproven: mutants.filter((entry) => entry.status === 'unproven').length,
      invalid: mutants.filter((entry) => entry.status === 'invalid' && entry.kind !== 'skip').length,
      skipped: mutants.filter((entry) => entry.status === 'skipped').length,
    },
    fingerprints: Object.fromEntries(files.map((entry) => [entry.file, sha1(fs.readFileSync(path.join(root, entry.file)))])),
    // Auch die Suiten sind Beleg. Aendert sich ein Test, ist der Befund ueber
    // ihn veraltet — sonst behauptet der Bericht ewig, eine Stelle sei blind,
    // obwohl laengst eine Pruefung dazugekommen ist.
    suiteFingerprints: Object.fromEntries(
      [...new Set(files.flatMap((entry) => entry.tests))]
        .map((rel) => [rel, sha1(fs.readFileSync(path.join(TEST, rel)))]),
    ),
  }
  fs.mkdirSync(path.dirname(REPORT_FILE), { recursive: true })
  fs.writeFileSync(REPORT_FILE, `${JSON.stringify(report, null, 2)}\n`)
  return report
}

export function readReport() {
  try { return JSON.parse(fs.readFileSync(REPORT_FILE, 'utf8')) } catch { return null }
}

// Fingerabdruck-Vergleich: ein Bericht ueber einen anderen Stand ist kein
// Beleg fuer diesen. HEAD allein reicht nicht — eine Aenderung an einer nicht
// mutierten Datei macht ihn nicht falsch.
export function staleFiles(report) {
  const stale = []
  for (const [rel, hash] of Object.entries(report.fingerprints || {})) {
    const absolute = path.join(root, rel)
    if (!fs.existsSync(absolute)) { stale.push(`${rel}: fehlt`); continue }
    if (sha1(fs.readFileSync(absolute)) !== hash) stale.push(`${rel}: geaendert seit der Probe`)
  }
  for (const [rel, hash] of Object.entries(report.suiteFingerprints || {})) {
    const absolute = path.join(TEST, rel)
    if (!fs.existsSync(absolute)) { stale.push(`factory/test/${rel}: fehlt`); continue }
    if (sha1(fs.readFileSync(absolute)) !== hash) stale.push(`factory/test/${rel}: geaendert seit der Probe`)
  }
  return stale
}

function printReport(report) {
  console.log(`# Mutationsprobe ${report.measuredAt} (${Math.round(report.runtimeMs / 1000)} s, Commit ${report.commit})`)
  console.log('# Datei                                      Aend.30d  Abdeckung  Zweige  Hotzone')
  for (const entry of report.files) {
    console.log(`# ${entry.file.padEnd(42)} ${String(entry.churn30d).padStart(7)}  ${String(Math.round(entry.lineCoverage * 100)).padStart(8)}%  ${String(entry.branchHints).padStart(6)}  ${String(entry.hotzone).padStart(7)}`)
  }
  for (const entry of report.mutants.filter((row) => row.kind !== 'skip')) {
    console.log(`# ${entry.status.toUpperCase().padEnd(8)} ${entry.id} (${entry.suite || '—'})${entry.detail ? ` — ${entry.detail}` : ''}`)
  }
  const { counts } = report
  console.log(`# ${counts.mutants} Mutanten: ${counts.killed} getoetet, ${counts.killedByOther} nur von einer anderen Suite, ${counts.killedImport} nur am Import, ${counts.survived} ueberlebt, ${counts.unproven} ohne Signal, ${counts.invalid} ungueltig, ${counts.skipped} nicht gefahren`)
}

const scopeFlag = (() => {
  const index = process.argv.indexOf('--scope')
  return index > -1 ? process.argv[index + 1] || '' : ''
})()

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const report = await runMutationProbe({
      maxFiles: Number(process.env.GAPS_MAX_FILES || MAX_FILES),
      maxExports: Number(process.env.GAPS_MAX_EXPORTS || MAX_EXPORTS),
      targets: (process.env.GAPS_TARGETS || '').split(',').map((entry) => entry.trim()).filter(Boolean),
      scope: (process.env.GAPS_SCOPE || '').split(',').map((entry) => entry.trim()).filter(Boolean),
      ...(scopeFlag ? { scope: [scopeFlag] } : {}),
      force: process.argv.includes('--force'),
    })
    printReport(report)
    console.log(`# Bericht: ${toPosix(path.relative(root, REPORT_FILE))}`)
    process.exitCode = report.survivors.length ? 1 : 0
  } catch (error) {
    console.error(`FAIL  gaps.mutation — ${error.message}`)
    process.exitCode = 1
  }
}
