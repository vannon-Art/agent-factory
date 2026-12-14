// Standard-Verifikation (nativ): die Kette steht in `suites.mjs`, dieser Treiber
// faehrt sie mit einem begrenzten Worker-Pool. Jeder Teil behaelt seine eigene
// Erwartung; eine globale Summe besitzt die Teile nicht.
//
// Testzeit-Regel: `npm test` ist das **Gate**. Der schnelle Pool bleibt im
// Gesamtbudget aus den Messungen (`totalBudget` in `budgets.mjs`); jede Suite
// wird aus ihrer eigenen gemessenen Dauer getaktet, ohne festes Fenster. Reisst es, ist das ein Befund
// und kein Grund fuer `--no-verify`. Ein gerissenes Budget ist ein namentlicher FAIL
// (`GATE fail: testzeit`), kein stilles Kuerzen. Danach laufen die als
// `separated` markierten Kerntests **seriell und ohne Wanduhr** (Mission,
// lokales Release, Progression, Delegation, poolKeys): sie brauchen echte
// Daemons, Git-Baeume und
// HTTP, und ihre Dauer haengt am Host, nicht an der Assertion. Ihre
// Ergebnisse zaehlen in dasselbe Gate; `npm test` ist nur gruen, wenn beide
// Bloecke gruen sind. `npm run test:separated` faehrt genau diesen Block
// allein; `--skip-separated=<keys>` nimmt einzelne Teile heraus und nennt sie
// danach `skip` in der SUMMARY (MR-Linie, gleicher Aufruf wie main). Alles,
// was Chromium braucht, bleibt manuelle Abnahme.
//
// GitHub Actions laufen auf diesem Account nicht; das
// Pflichtgate ist der Pre-Push-Hook (`.githooks/pre-push`, aktiviert mit
// `npm run hooks:install`).
//
// Parallelitaet ist kein Selbstzweck: Suiten mit gemeinsamem Zustand tragen in
// `suites.mjs` eine Sperre und laufen nie gleichzeitig. `--jobs 1` faehrt exakt
// die alte Reihenfolge; `--jobs N` startet lange Teile zuerst.
import { spawn, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkNames, decideGate, effectiveJobs, isCleanUnit, registryFaults, shouldRetrySpawn, skipVerdict } from './runner-gate.mjs'
import { budgetNote, measuredFallbackMs, readGateMs, suiteBudget, totalBudget, writeGateMs } from './budgets.mjs'
import { AREAS, planScope } from './scope.mjs'
import {
  acquireScopeLock, clearResumeState, foreignNodeRuns, liveRuns, readResumeState, registerRun, releaseScopeLock, resumeStatePath, timeoutIsLoad, unregisterRun, writeResumeState,
} from './run-load.mjs'
import { pendingAfterResume } from './runner-gate.mjs'
import { classifyRun } from '../lib/run-summary.mjs'
import { probes } from './probes.mjs'
import { applyBrowserLibs } from '../tools/browser-libs.mjs'
import { applyGhPath } from '../tools/gh-bin.mjs'
import { stripProviderKeys } from './provider-env.mjs'
import { REQUIRED } from './checks.mjs'
import {
  ROTATION_CASES,
  ROTATION_EST_MS,
  ROTATION_SUITE,
  NATIVE_SUITES,
  SELF_SUITES,
  SEPARATED_KEYS,
  SEPARATED_SUITES,
  selectSuites,
} from './suites.mjs'

// Fallback fuer Teile ohne eigene Messung: der Median der gemessenen `estMs`
// aller registrierten Teile. Gemessen an diesem Bestand, nicht geraten.
const FALLBACK_EST_MS = measuredFallbackMs([
  ...NATIVE_SUITES.map((suite) => suite.estMs),
  ...SELF_SUITES.map((suite) => suite.estMs),
  ...Object.values(ROTATION_EST_MS),
])
const budgetFor = (suite) => suiteBudget(suite.estMs, FALLBACK_EST_MS)

const here = path.dirname(fileURLToPath(import.meta.url))
const argv = process.argv.slice(2)


function argValue(name, fallback) {
  const inline = argv.find((arg) => arg.startsWith(`${name}=`))
  if (inline) return inline.slice(name.length + 1)
  const at = argv.indexOf(name)
  if (at !== -1 && argv[at + 1] && !argv[at + 1].startsWith('--')) return argv[at + 1]
  return fallback
}

function intInRange(value, fallback, min, max) {
  const parsed = Number.parseInt(value, 10)
  if (!Number.isFinite(parsed) || parsed < min) return fallback
  return Math.min(max, parsed)
}

// 4 ist der gemessene Kompromiss auf einem freien Rechner: die Daemon-Gruppe
// war mit 4 Startern 2,27x schneller und in drei von drei Laeufen identisch
// gruen. Auf Windows ist der
// Prozessstart der Flaschenhals: vier Node-Kinder gleichzeitig brachen auf
// einem FX-6300 mit 0xC0000142 (STATUS_DLL_INIT_FAILED) ab, bevor eine Zeile
// Testcode lief. Default dort 2; `--jobs`/`FACTORY_TEST_JOBS` bleibt die
// ausdrueckliche Uebersteuerung.
const defaultJobs = process.platform === 'win32' ? 2 : 4
const requestedJobs = intInRange(argValue('--jobs', process.env.FACTORY_TEST_JOBS || String(defaultJobs)), defaultJobs, 1, 16)
// Ausweichen (`FACTORY_TEST_YIELD`, Default auto): erkennt dieser Lauf beim
// Start einen fremden Testlauf auf dieser Maschine, nimmt er je fremdem Lauf
// einen Worker weniger. Parallele Arbeit wird nicht durch einen zweiten Pool
// gebremst; der Lauf meldet das als YIELD-Zeile statt still langsamer zu sein.
// `FACTORY_TEST_YIELD=1` senkt ausserdem die eigene Prozessprioritaet
// (Windows: BelowNormal; Kinder erben sie), `=0` schaltet beides ab.
const yieldMode = process.env.FACTORY_TEST_YIELD || 'auto'
const foreignAtStart = yieldMode === '0' ? 0 : Math.max(liveRuns().length, foreignNodeRuns())
const jobs = effectiveJobs(requestedJobs, foreignAtStart)
if (foreignAtStart > 0) {
  console.log(`YIELD  ${foreignAtStart} fremde(r) Lauf/Läufe erkannt — Worker ${requestedJobs} → ${jobs} (FACTORY_TEST_YIELD=${yieldMode})`)
}
if (yieldMode === '1' && process.platform === 'win32') {
  // Testaufbau: Priorität ist ein Angebot an das System, kein Testergebnis
  try { spawnSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${process.pid}).PriorityClass='BelowNormal'`], { stdio: 'ignore' }) } catch {}
}

// Bereichslauf: `--scope <bereich>` (auch mehrere, Komma) oder `--scope auto`
// aus den geaenderten Dateien gegen `--base` (Default `origin/main`). Er laeuft
// ohne Gesamtbudget; die Grenze je Suite kommt aus der Messung.
const scopeArg = argValue('--scope', '')
const scopeMode = Boolean(scopeArg)
const scopeBase = argValue('--base', 'origin/main')
// `--fast` schneidet einen Bereichslauf auf die Suiten, die auch das Gate
// faehrt. Es gilt nur mit `--scope`: ohne Bereich waere es der Gate-Lauf und
// damit eine zweite, stillere Standardlinie.
const fastScope = argv.includes('--fast')
if (fastScope && !scopeMode) {
  console.error('`--fast` gilt nur mit `--scope <bereich>`.')
  process.exit(1)
}
const FAST_KEYS = new Set(NATIVE_SUITES.filter((suite) => suite.fast).map((suite) => suite.key))

let failed = false

// Hermetik vor dem ersten Suite-Spawn: keine Provider-Zugaenge aus der Shell.
// Der Filter ist musterbasiert ("provider-env.mjs"); eine Suite, die einen Stub
// braucht, setzt ihn in ihrem eigenen `env` und gewinnt damit.
Object.assign(process.env, stripProviderKeys(process.env))

// Das Gate haengt an einer Pro-Klon-Konfiguration. `prepare` setzt den Hook bei
// `npm ci` und `npm install`; fehlt er trotzdem, ist das ein benannter FAIL und
// kein Hinweis, den man ueberliest. Ausserhalb eines Git-Baums (Tarball,
// Container ohne .git) gibt es nichts zu setzen.
// Ein Container ohne Git-Binary ist kein Git-Baum, kein Crash: `spawnSync`
// liefert dann `stdout: null` und `status: null`.
const gitText = (args) => {
  const result = spawnSync('git', args, { encoding: 'utf8' })
  return result.status === 0 ? String(result.stdout || '') : ''
}
const inGit = gitText(['rev-parse', '--is-inside-work-tree']).trim() === 'true'
const hookPath = gitText(['config', 'core.hooksPath']).trim()
if (inGit && hookPath !== '.githooks') {
  console.error('FAIL  gate.hooks — core.hooksPath ist nicht .githooks. `npm run hooks:install` setzt es; `prepare` erledigt das bei `npm ci` und `npm install`.')
  failed = true
}
// Tiefenabnahme: ausdruecklich angefordert, nie Teil der Standardlinie.
const deep = argv.includes('--deep') || process.env.FACTORY_TEST_DEEP === '1'
// Im Tiefenlauf laeuft jede Suite: dort ist ein fehlendes Pruefmanifest ein
// Fehler (die Suite ist da, ihre Pflichtfaelle sind unbekannt). In der
// Standardlinie kann ein Tiefen-Teil ohne Manifest stehen; er wird namentlich
// genannt und fordert `npm run checks:record` aus einem Tiefenlauf.
const strictManifest = deep
const separatedFlag = argv.includes('--separated')
// Pool-only: die Standardlinie ohne den seriellen separierten Block. Die CI
// faehrt diesen Block als eigenen Job (`npm run test:separated`); lokal ist er
// damit nicht mehr Teil von `npm run test:native`. Der volle Lauf bleibt
// `npm run test:full`.
const poolOnly = argv.includes('--pool-only')
if (poolOnly && (deep || separatedFlag)) {
  console.error('`--pool-only` laesst sich nicht mit `--deep` oder `--separated` kombinieren.')
  process.exit(1)
}
if (separatedFlag && deep) {
  console.error('`--separated` laesst sich nicht mit `--deep` kombinieren.')
  process.exit(1)
}
// Nur der separierte Block: `npm run test:separated`. Seriell, ohne Pool und
// ohne Gesamtbudget; die Teile behalten ihre eigenen Timeouts.
const separatedOnly = separatedFlag
// Ein Nachweis-Filter fuer den seriellen Block: `--skip-separated=delegation`.
// MR und main rufen denselben `verify`-Aufruf; der Filter nimmt nur Teile
// heraus, die auf diesem Host nicht verlaesslich laufen. Ein herausgenommener
// Teil ist danach `skip` in der SUMMARY, nicht `PASS` — er zaehlt nicht zu
// Pflichtmenge und Manifest, weil er in diesem Lauf nicht dran war.
const skipSeparatedKeys = new Set(
  String(argValue('--skip-separated', '') || '')
    .split(',')
    .map((key) => key.trim())
    .filter(Boolean),
)
const separatedSelection = SEPARATED_SUITES.filter((suite) => !skipSeparatedKeys.has(suite.key))
// Ein Lauf, der ohne SUMMARY endet, ist ein Befund. Die Marke liegt im
// System-Temp (nicht im Baum) und wird nur bei normalem Ende entfernt; der
// naechste Lauf nennt einen abgebrochenen Vorgaenger beim Namen, statt ihn als
// frischen Start zu verkaufen. SIGKILL kann sie nicht aufraeumen — genau dann
// ist die Warnung noetig.
const runMode = scopeMode ? 'scope' : separatedOnly ? 'separated' : poolOnly ? 'pool' : deep ? 'deep' : 'gate'
const markerPath = path.join(os.tmpdir(), `factory-test-${runMode}-${crypto.createHash('sha1').update(process.cwd()).digest('hex').slice(0, 12)}.json`)
function claimRunMarker() {
  try {
    const previous = JSON.parse(fs.readFileSync(markerPath, 'utf8'))
    let alive = false
    if (Number.isInteger(previous.pid)) {
      // Testaufbau: Fehler absichtlich ignoriert
      try { process.kill(previous.pid, 0); alive = true } catch {}
    }
    if (!alive) {
      console.error(`Hinweis: voriger ${runMode}-Lauf (Start ${previous.startedAt || '?'}, PID ${previous.pid || '?'}) endete ohne SUMMARY — abgebrochen oder vom Host beendet.`)
    }
  // Testaufbau: Fehler absichtlich ignoriert
  } catch {}
  try {
    fs.writeFileSync(markerPath, JSON.stringify({ pid: process.pid, mode: runMode, startedAt: new Date().toISOString() }))
  // Testaufbau: Fehler absichtlich ignoriert
  } catch {}
}
function releaseRunMarker() {
  // Testaufbau: Fehler absichtlich ignoriert
  try { fs.unlinkSync(markerPath) } catch {}
}
claimRunMarker()
process.on('exit', releaseRunMarker)
// Ein Lauf meldet sich an. Ein zweiter sieht ihn und darf einen Timeout als
// Ressourcenkonkurrenz benennen statt als Code-Fehler.
const runFile = registerRun({ mode: runMode })
process.on('exit', () => unregisterRun(runFile))
// Wiederaufnahme: jeder sauber beendete Teil meldet sich in der Resume-Datei.
// Stirbt dieser Prozess, bleibt sie liegen; `--resume` faehrt nur den Rest.
const resumeFlag = argv.includes('--resume')
const resumeFile = resumeStatePath(runMode)
const resumeDone = {}
function recordResume(unit, result) {
  if (result.status !== 0 || result.timedOut) return
  if (/^FAIL  /m.test(`${result.stdout}\n${result.stderr}`)) return
  resumeDone[unit.label] = {
    key: unit.key,
    pass: (result.stdout.match(/^PASS  /gm) || []).length,
    at: new Date().toISOString(),
  }
  writeResumeState(resumeFile, { mode: runMode, startedAt: new Date().toISOString(), done: resumeDone })
}
const loadTimeouts = []
const loadKeys = new Set()
// E2E ist eigene Abnahme: kontrollierter Benchmark (`npm run test:e2e`) oder
// ein manueller Test-Turn, dessen Mitlesen das Log ist. In der Tiefenabnahme
// laeuft er nur auf ausdruecklichen Wunsch.
const e2eIncluded = argv.includes('--e2e') || process.env.FACTORY_TEST_E2E === '1'
if (e2eIncluded && !deep) {
  console.error('Hinweis: `--e2e` gilt nur mit `--deep`; das Gate faehrt nie den Browserlauf.')
}
// Startzeit des Gates fuer das Gesamtbudget. Nur der Gate-Lauf wird gemessen.
const START_MS = Date.now()
const budgetBreaches = []
// Bereichsplan vor dem ersten Spawn: unbekannte Pfade oder Bereiche sind ein
// benannter Abbruch, kein "dann eben alles".
function changedFiles(base) {
  const result = spawnSync('git', ['diff', '--name-only', base, '--'], { encoding: 'utf8' })
  if (result.status !== 0) return []
  // Neue, noch nicht hinzugefuegte Dateien stehen in keinem Diff. Ohne diesen
  // Teil waere eine frisch angelegte Datei fuer den Bereichslauf unsichtbar.
  const untracked = spawnSync('git', ['ls-files', '--others', '--exclude-standard', '--'], { encoding: 'utf8' })
  return [...new Set(`${result.stdout || ''}\n${untracked.status === 0 ? untracked.stdout || '' : ''}`
    .split('\n').map((line) => line.trim()).filter(Boolean))]
}
function resolveScope() {
  if (scopeArg !== 'auto') {
    const areas = scopeArg.split(',').map((entry) => entry.trim()).filter(Boolean)
    const bad = areas.filter((area) => !AREAS[area])
    if (bad.length) {
      console.error(`Bereich unbekannt: ${bad.join(', ')} — bekannt: ${Object.keys(AREAS).join(', ')}`)
      process.exit(1)
    }
    return { ...planScope({ areas }), files: [] }
  }
  let files = changedFiles(scopeBase)
  let usedBase = scopeBase
  if (!files.length) {
    files = changedFiles('HEAD~1')
    usedBase = 'HEAD~1'
  }
  if (!files.length) {
    console.error(`Bereichslauf ohne Dateien: \`${scopeBase}\` und \`HEAD~1\` liefern keinen Diff.`)
    process.exit(1)
  }
  return { ...planScope({ files }), files, base: usedBase }
}
const scopePlan = scopeMode ? resolveScope() : null
if (scopePlan) {
  if (fastScope) scopePlan.suites = scopePlan.suites.filter((key) => FAST_KEYS.has(key))
  if (scopePlan.unknown.length) {
    console.error(`Datei ohne Bereich: ${scopePlan.unknown.join(', ')} — Bereich in factory/test/scope.mjs ergaenzen.`)
    process.exit(1)
  }
  if (!scopePlan.suites.length) {
    console.log(`SCOPE  bereiche=${scopePlan.areas.join(',') || 'keine'} suiten=0 — Doku-only: \`npm run test:docs\``)
    process.exit(0)
  }
  const scopeLock = acquireScopeLock()
  if (!scopeLock.ok) {
    const holder = scopeLock.holder ? ` (PID ${scopeLock.holder.pid}, ${scopeLock.holder.startedAt || '?'})` : ''
    console.error(`Bereichslauf laeuft bereits auf diesem Arbeitsbaum${holder} — ein Baum, ein Lauf.`)
    process.exit(1)
  }
  process.on('exit', () => releaseScopeLock(scopeLock.file))
  console.log(`SCOPE  bereiche=${scopePlan.areas.join(',')} suiten=${scopePlan.suites.length}${fastScope ? ' fast' : ''}${scopePlan.files.length ? ` dateien=${scopePlan.files.length} basis=${scopePlan.base}` : ''}`)
}
// Was in diesem Lauf absichtlich nicht dran war, heisst `skip` und nicht `0`:
// eine Null waere eine Behauptung ueber einen Test, der nie lief.
let ranKeys = new Set()
const part = (key, value) => (!ranKeys.has(key) ? 'skip' : String(value))

// Zaehler je Teil. `hooks` hat keine Summary-Spalte, braucht aber trotzdem einen
// Key: ohne ihn wuerde ein PASS-Defizit in `shortfalls` uebersprungen und ein
// Exit != 0 koennte als Umgebungsluecke durchgehen.
const counts = {
  hooks: 0, domain: 0, release: 0, releaseApi: 0, responsive: 0, e2e: 0, models: 0, weights: 0,
  fallback: 0, keyless: 0, cooldown: 0, ledger: 0, contractAdvance: 0, gate: 0,
  exhausted: 0, missionOrphan: 0, cancelLedger: 0, routeProvenance: 0, releaseLock: 0,
  auth: 0, routingMetrics: 0, rpmWindow: 0, rpmWave: 0, missionMarkers: 0, jobInput: 0,
  releaseApprove: 0, sessionApi: 0, idleChannel: 0, mission: 0, preflight: 0, delegation: 0,
  jobContract: 0, outbox: 0, transitions: 0, plan: 0,
  schema: 0, contextLifecycle: 0, recovery: 0, scheduler: 0, pumpGuard: 0, inbox: 0,
  controlPlaneE2e: 0, events: 0, uiScheduler: 0, progression: 0,
  workspaceRegistry: 0, workspaceIsolation: 0, baselineGate: 0,
  patches: 0, graph: 0, patchesApi: 0, rotation: 0, pass: 0, fail: 0,
}
// Ein Teil ist nur sauber, wenn Exit 0, kein FAIL, die erwartete PASS-Zahl und
// kein harter bzw. Shortfall-Verdacht zusammenkommen. `separated=3/3` darf
// nicht aus einer PASS-Zahl allein entstehen.
const unitClean = new Map()

// Umgebungsluecken sind keine Testfehler und Testfehler keine Umgebungsluecke.
// Beides wird beim Namen genannt, statt die Zahl schoen zu rechnen: `gh` und
// Chromium werden vor dem Lauf geprobt, nicht aus einem Fehlschlag geraten.
// Die Chromium-Probe unten erbt die Umgebung dieses Prozesses. Ohne diesen
// Aufruf startet der Kopf dort ohne die entpackten Bibliotheken und die Suite
// bleibt "Umgebungsluecke", obwohl `npm run test:ui:libs` sie geschlossen hat.
applyBrowserLibs()
// `gh` liegt nach `npm run test:ui:libs` in `~/.local/bin`. Ohne diesen Pfad
// waere die Sonde falsch-negativ und `release` bliebe "Umgebungsluecke".
applyGhPath()
// Werkzeuge werden geprobt, nicht aus einem Fehlschlag geraten. Jede Sonde
// liefert `ok`, `command` und `detail`; eine fehlende Umgebung wird als SKIP
// gezaehlt, eine vorhandene Umgebung, die trotzdem scheitert, als FAIL.
const probed = probes()
const tool = (name) => probed[name] || { ok: true, command: name, detail: 'keine Sonde', missing: false }
// Ein Skip braucht eine benannte, ausgefuehrte Sonde. `requires` in
// `suites.mjs` nennt genau ein Werkzeug; fehlt es, wird die Suite nicht
// gestartet und nicht als PASS gezaehlt. Ist das Werkzeug da, aber kaputt
// (`missing: false`, `ok: false`), ist das kein Skip, sondern ein Fehler: eine
// defekte Umgebung ist kein Umgebungsfall.
function skipFor(unit) {
  if (!unit.requires) return null
  return skipVerdict(unit, tool(unit.requires))
}
const failNames = new Set()
// Fehlende Pflichtfaelle und neue Namen sammeln: die Zahl der Pruefungen ist
// eine Information, die Namen sind die Aussage.
const missingNames = []
const freshNames = []
const manifestGaps = []
// Ein Lauf zaehlt Skip und nicht_gelaufen getrennt. Beides ist nicht gruen:
// die Frueher-Einordnung "Umgebungsluecke -> GATE pass_with_environment_gaps"
// versteckte, dass vier Teile nie gelaufen sind.
const skips = []
// Ein Teil kann sich selbst als `not_run` melden (`NOT_RUN  key — Grund`).
// Das ist ehrlicher als eine PASS-Luege und genauer als die rein arithmetische
// Differenz: der Grund steht in der GATE-Zeile, nicht nur eine Zahl.
const notRuns = new Map()
// Ausfuehrungsfehler ohne belegte Umgebungsluecke. Getrennt von `failed`, weil
// nur diese Menge darueber entscheidet, ob heruntergestuft werden darf.
const hardExit = new Set()
// Erwartungsverstoss ohne belegte Umgebungsluecke (z. B. eine Self-Suite, die
// 4/5 PASS schreibt und sauber mit 0 endet). Ebenfalls ein harter Grund.
const expectedMisses = new Set()

// Laufende Kinder fuer einen sauberen SIGINT-Abbruch. Ohne das bleiben
// Daemon-Stubs und Testserver nach Strg+C als Zombies stehen.
//
// Suiten starten eigene Daemons und Stubs; ein `SIGKILL` nur an das direkte
// Kind laesst die Enkel weiterlaufen und im Parallelmodus einen Lock
// (Port 7814, gemeinsame Temp-Wurzel) besetzen. Auf POSIX laeuft deshalb jede
// Suite als Leiter einer eigenen Prozessgruppe (`detached`), die als Ganzes
// beendet wird. Windows kennt keine negativen PIDs; dort beendet `taskkill /T`
// den Baum, sonst bleiben Daemon und Stub nach einem Timeout auf ihren Ports.
const POSIX = process.platform !== 'win32'
const children = new Set()
function killTree(child) {
  if (!child.pid) return
  if (POSIX) {
    try {
      process.kill(-child.pid, 'SIGKILL')
      return
    // Testaufbau: Fehler absichtlich ignoriert
    } catch {}
  } else {
    const killed = spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    if (killed.status === 0) return
  }
  child.kill('SIGKILL')
}
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) {
  process.on(signal, () => {
    for (const child of children) killTree(child)
    process.exit(code)
  })
}

function spawnOnce(unit) {
  return new Promise((resolve) => {
    const started = performance.now()
    const child = spawn(process.execPath, [path.join(here, unit.script)], {
      env: stripProviderKeys(unit.env || process.env),
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: POSIX,
    })
    children.add(child)
    let stdout = ''
    let stderr = ''
    let error = null
    let timedOut = false
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { stderr += chunk })
    const timer = setTimeout(() => {
      timedOut = true
      killTree(child)
    }, unit.timeoutMs)
    child.on('error', (err) => { error = err })
    child.on('close', (status, signal) => {
      clearTimeout(timer)
      children.delete(child)
      resolve({ status, signal, stdout, stderr, error, timedOut, ms: performance.now() - started })
    })
  })
}

// Ein Prozessstart ist kein Testergebnis. Windows bricht unter Ressourcenlast
// mit 0xC0000142 (STATUS_DLL_INIT_FAILED) ab, bevor das Kind eine Zeile Code
// sieht. Genau dieser Fall — und nur er, mit leerer Ausgabe — bekommt einen
// zweiten Versuch, aber nur auf freiem Rechner: unter Last (`liveRuns` oder
// fremde Node-Testprozesse) gibt es keinen Retry, weil er dieselbe Konkurrenz
// erzeugt, die den Fehlstart verursacht hat (`shouldRetrySpawn`). Ein roter
// Test oder ein Timeout wird nie wiederholt.
async function runOne(unit) {
  const first = await spawnOnce(unit)
  const foreign = Math.max(liveRuns().length, foreignNodeRuns())
  if (shouldRetrySpawn(first, foreign)) {
    console.error(`Prozessstart ${unit.label} fehlgeschlagen (0xC0000142 STATUS_DLL_INIT_FAILED) — zweiter Versuch seriell`)
    await new Promise((resolve) => setTimeout(resolve, 1000))
    return { ...(await spawnOnce(unit)), retried: true }
  }
  return first
}

// Ausgabe je Kind wird gepuffert und als Block gedruckt: sonst schreiben vier
// Prozesse gleichzeitig mitten in eine PASS-Zeile und das Gate parst Muell.
function emit(unit, result) {
  const exit = result.timedOut ? 'timeout' : String(result.status)
  const retry = result.retried ? ' retry=1' : ''
  process.stdout.write(`\n### ${unit.label} ${Math.round(result.ms)}ms exit=${exit}${retry}\n`)
  if (result.stdout) process.stdout.write(result.stdout)
  if (result.stderr) process.stderr.write(result.stderr)
}

// Ein Erwartungsvergleich pro Teil, exakt die Semantik des alten Runners.
function account(unit, result) {
  // FAIL Zeilen stehen je nach Suite auf stdout oder stderr. Beide zaehlen —
  // sonst meldet eine Suite "0 FAIL", obwohl direkt darueber einer steht, und
  // ein FAIL nur auf stderr bliebe sogar ganz unsichtbar.
  const output = `${result.stdout}\n${result.stderr}`
  const pass = (result.stdout.match(/^PASS  /gm) || []).length
  const passNames = [...result.stdout.matchAll(/^PASS  (\S+)/gm)].map((match) => match[1])
  const fail = (output.match(/^FAIL  /gm) || []).length
  const unitFails = [...output.matchAll(/^FAIL {2}(\S+)/gm)].map((match) => match[1])
  // Selbst gemeldetes `not_run`: kein PASS, kein FAIL, kein Shortfall. Die
  // Suite hat ihre Pruefungen nicht gefahren und sagt warum.
  const declared = [...result.stdout.matchAll(/^NOT_RUN {2}(\S+) — (.+)$/gm)]
  if (declared.length && result.status === 0 && fail === 0) {
    for (const match of declared) notRuns.set(unit.key, match[2].trim())
    counts[unit.key] = 0
    return
  }
  for (const name of unitFails) failNames.add(name)
  counts.pass += pass
  counts.fail += fail
  // Ein Timeout unter fremder Last ist kein Code-Fehler. Er wird als solcher
  // benannt und nicht als FAIL verkauft: die Assertions sind nicht gelaufen,
  // der Code ist nicht widerlegt. Die Grenze je Suite kommt aus der Messung;
  // ein Timeout ohne fremde Last heisst: die Grenze ist falsch bemessen.
  if (result.timedOut) {
    const foreign = Math.max(liveRuns().length, foreignNodeRuns())
    if (timeoutIsLoad(foreign)) {
      loadTimeouts.push({ label: unit.label, timeoutMs: unit.timeoutMs, foreign })
      loadKeys.add(unit.key)
      console.error(`Verifikation ${unit.label}: Timeout ${unit.timeoutMs} ms unter Last (${foreign} fremde Laeufe) — kein Code-Fehler, Lauf unvollstaendig`)
      counts[unit.key] = pass
      return
    }
    console.error(`Verifikation ${unit.label}: Zeitlimit ${unit.timeoutMs} ms ueberschritten — Grenze falsch bemessen (${budgetNote(unit.estMs, FALLBACK_EST_MS)})`)
  }
  // Ein rotes Kind schreibt seinen FAIL oft nach stderr. Ein Exit-Code ohne
  // PASS/FAIL-Zeile ist trotzdem ein Fehler, keine stille Null.
  if (result.status !== 0 && fail === 0) counts.fail += 1
  if (result.error) {
    console.error(`Verifikation ${unit.label} konnte nicht starten: ${result.error.message}`)
    failed = true
  } else if (result.status !== 0) {
    failed = true
  }
  if (result.timedOut) {
    console.error(`Verifikation ${unit.label}: Zeitlimit ${unit.timeoutMs} ms ueberschritten`)
  }
  // Ist das Werkzeug da, gibt es keine Ausrede: ein FAIL oder ein Exit != 0
  // ist ein Fehler. Fehlende Werkzeuge werden vor dem Start als SKIP erkannt
  // (`skipFor`) und kommen hier gar nicht an.
  if (result.error || result.timedOut || unitFails.length > 0 || result.status !== 0) {
    hardExit.add(unit.label)
    // `decideGate` kehrt bei `failed=false` sofort zurueck. Ein harter Exit
    // muss deshalb auch dann `failed` setzen, wenn die Suite mit 0 endet.
    failed = true
  }

  // Der Pflichtstand einer Suite ist die Menge ihrer Namen, nicht ihre Summe.
  // Rotation laeuft als Fall je Prozess und traegt ihren Fall im Key.
  const requiredKey = unit.kind === 'rotation' ? `rotation.${unit.caseId}` : unit.key
  const required = REQUIRED[requiredKey] || []
  const verdict = required.length ? checkNames({ required, pass: passNames }) : { missing: [], fresh: [], ok: true }
  const report = () => {
    const parts = []
    if (!required.length) parts.push('kein Prüfmanifest — `npm run checks:record`')
    if (verdict.missing.length) parts.push(`fehlt: ${verdict.missing.slice(0, 12).join(', ')}${verdict.missing.length > 12 ? ` … +${verdict.missing.length - 12}` : ''}`)
    if (fail) parts.push(`${fail} FAIL`)
    return parts.join(' · ') || 'rot ohne Namen'
  }

  if (unit.kind === 'rotation') {
    if (!verdict.ok || fail !== 0 || !required.length) {
      console.error(`Verifikation ${unit.kind} ${unit.caseId}: ${report()}`)
      failed = true
      expectedMisses.add(unit.key)
      for (const name of verdict.missing) missingNames.push(`${requiredKey}: ${name}`)
    } else {
      counts.rotation += 1
    }
    return
  }

  // e2e schreibt seine eigene Summe (`N/N Prüfungen grün`). Es ist die
  // ausdrueckliche Abnahme (`npm run test:e2e`), nicht Teil der Standardlinie:
  // ein Sollwert von 80 waere wieder eine Zahl, die man nachzieht.
  if (unit.summary) {
    const summary = result.stdout.match(unit.summary)
    if (fail !== 0 || !summary || summary[1] !== summary[2]) {
      console.error(`Verifikation ${unit.label}: ${fail} FAIL, Summe ${summary ? `${summary[1]}/${summary[2]}` : 'fehlt'}`)
      failed = true
      expectedMisses.add(unit.key)
    }
    counts[unit.key] = summary ? Number(summary[1]) : 0
    return
  }

  if (!required.length && !strictManifest) {
    // Kein stiller Durchlauf: der Teil ist gruen, seine Pflichtfaelle sind aber
    // unbekannt. Das steht als Warnzeile im Lauf, nicht im Nichts.
    manifestGaps.push(unit.key)
  } else if (!verdict.ok || fail !== 0 || !required.length) {
    console.error(`Verifikation ${unit.key}: ${report()}`)
    failed = true
    // Ein fehlender Pflichtfall ist kein Umgebungsfall: Umgebungen werden vor
    // dem Start geprobt.
    expectedMisses.add(unit.key)
    for (const name of verdict.missing) missingNames.push(`${requiredKey}: ${name}`)
  }
  // Neue Namen sind erlaubt und sichtbar. Sie sind kein Grund fuer Rot: die
  // Suite deckt mehr ab, nicht weniger. Aufgenommen werden sie bewusst.
  for (const name of verdict.fresh) freshNames.push(`${requiredKey}: ${name}`)
  // Auch rot bleibt die tatsaechliche Zahl sichtbar: 18 PASS-Zeilen sind eine
  // Aussage, 0 waere eine Luege ueber den Lauf.
  counts[unit.key] = pass
  if (unit.kind === 'suite') {
    unitClean.set(unit.key, isCleanUnit({
      status: result.status, error: result.error, timedOut: result.timedOut,
      fail, missing: verdict.missing.length,
      hard: hardExit.has(unit.label),
    }))
  }
}

// Begrenzter Pool. Eine benannte Sperre ist ein Mutex mit Kapazitaet 1: die
// Suite wartet, ohne einen Worker zu blockieren.
function runPool(units, limit) {
  const queue = [...units]
  const locks = new Set()
  let activeCount = 0
  let finish
  const finished = new Promise((resolve) => { finish = resolve })

  const pump = () => {
    if (queue.length === 0 && activeCount === 0) return finish()
    for (let i = 0; i < queue.length && activeCount < limit; i += 1) {
      const unit = queue[i]
      if (unit.lock && locks.has(unit.lock)) continue
      queue.splice(i, 1)
      i -= 1
      if (unit.lock) locks.add(unit.lock)
      const skip = skipFor(unit)
      if (skip) {
        if (unit.lock) locks.delete(unit.lock)
        if (skip.hard) {
          // Werkzeug vorhanden, aber kaputt: kein Skip, sondern ein Fehler.
          failed = true
          hardExit.add(unit.label)
          process.stdout.write(`\n### ${unit.label} tool_fault\nFAIL  ${unit.key}.werkzeug — ${skip.reason} (Sonde: ${skip.command})\n`)
        } else {
          skips.push(skip)
          process.stdout.write(`\n### ${unit.label} skip\nSKIP  ${unit.key} — ${skip.reason} (Sonde: ${skip.command})\n`)
        }
        continue
      }
      activeCount += 1
      runOne(unit).then((result) => {
        activeCount -= 1
        if (unit.lock) locks.delete(unit.lock)
        emit(unit, result)
        account(unit, result)
        recordResume(unit, result)
        pump()
      })
    }
  }
  pump()
  return finished
}

// Lange Teile zuerst: sonst startet der laengste Gate-Teil als letztes und der
// Pool steht die halbe Zeit vor einem einzigen Kind. `--jobs 1` behaelt die
// historische Reihenfolge, damit ein Vergleich mit dem alten Lauf moeglich ist.
function schedule(units, limit) {
  if (limit === 1) return units
  return [...units].sort((a, b) => (b.estMs || 0) - (a.estMs || 0) || a.index - b.index)
}

// Gate: nur Suiten mit `gate: true`, kein Rotationsblock. Tiefenabnahme: alles
// ausser E2E (eigene Abnahme, `--e2e` holt ihn dazu). Der 60-s-Deckel gilt pro
// Teil nur im Gate; die Tiefenabnahme behaelt die grosszuegigeren Timeouts aus
// `suites.mjs`, weil sie manuell gestartet wird.
function nativeUnits() {
  if (separatedOnly) {
    return separatedSelection.map((suite, index) => ({
      ...suite, timeoutMs: budgetFor(suite), kind: 'suite', index, label: suite.key,
    }))
  }
  if (scopeMode) {
    // Genau die Suiten der betroffenen Bereiche, auch Tiefen-Teile: der Zweig
    // hat sie angefasst, also muessen sie in Sekunden geprueft werden.
    const picked = NATIVE_SUITES.filter((suite) => scopePlan.suites.includes(suite.key))
    return picked.map((suite, index) => ({
      ...suite,
      timeoutMs: budgetFor(suite),
      kind: 'suite', index, label: suite.key,
    }))
  }
  const picked = selectSuites({ deep, e2e: e2eIncluded })
  const suites = picked.map((suite, index) => ({
    ...suite,
    // Die Grenze kommt aus der gemessenen Dauer, in jeder Linie gleich: auch
    // der Tiefenlauf taktet jede Suite aus ihrer Messung, nicht aus einem
    // festen Fenster je Zeile. Ein Timeout heisst "Grenze falsch bemessen".
    timeoutMs: budgetFor(suite),
    kind: 'suite', index, label: suite.key,
  }))
  const rotation = (deep ? ROTATION_CASES : []).map((caseId, index) => {
    const env = { ...process.env, FACTORY_TEST_CASE: String(index) }
    delete env.FACTORY_TEST_CASE_ID
    return {
      key: 'rotation', kind: 'rotation', caseId, label: `rotation ${caseId}`,
      script: ROTATION_SUITE.script,
      timeoutMs: suiteBudget(ROTATION_EST_MS[caseId], FALLBACK_EST_MS), lock: ROTATION_SUITE.lock,
      estMs: ROTATION_EST_MS[caseId] || 0, env,
      index: suites.length + index,
    }
  })
  const self = (deep ? SELF_SUITES : SELF_SUITES.filter((suite) => suite.fast)).map((suite, index) => ({
    ...suite,
    timeoutMs: budgetFor(suite),
    kind: 'self', label: suite.key, index: suites.length + rotation.length + index,
  }))
  return [...suites, ...rotation, ...self]
}

let units = nativeUnits()
// `--resume`: sauber beendete Teile eines abgebrochenen Laufs stehen in der
// Resume-Datei. Sie laufen nicht erneut; ihre Zahlen werden unten aus dem
// Stand des abgestuerzten Laufs wiederhergestellt und als solche benannt.
let restoredUnits = []
let restoredDone = {}
if (resumeFlag) {
  const state = readResumeState(resumeFile)
  if (state && state.mode === runMode && Object.keys(state.done || {}).length) {
    restoredDone = state.done
    Object.assign(resumeDone, restoredDone)
    restoredUnits = units.filter((unit) => restoredDone[unit.label])
    const pending = new Set(pendingAfterResume(units.map((unit) => unit.label), Object.keys(restoredDone)))
    const skipped = units.length - pending.size
    units = units.filter((unit) => pending.has(unit.label))
    console.log(`RESUME  ${skipped} Teil(e) aus abgebrochenem Lauf wiederhergestellt, ${units.length} Teil(e) offen`)
  } else {
    console.log('RESUME  kein abgebrochener Lauf gefunden — voller Lauf')
  }
}
// Gesamtbudget aus den Messwerten der Teile, die wirklich dran sind, und aus
// dem letzten vollstaendigen Gate-Lauf dieser Maschine.
const lastGateMs = readGateMs()
const gateBudgetMs = totalBudget(units.map((unit) => unit.estMs), jobs, lastGateMs, FALLBACK_EST_MS)
if (separatedOnly && units.length === 0) {
  console.error(skipSeparatedKeys.size
    ? `Alle separierten Suiten sind per --skip-separated ausgeblendet (${[...skipSeparatedKeys].join(', ')}) — nichts zu fahren.`
    : 'Keine separierten Suiten markiert — `--separated` haette nichts zu fahren.')
  process.exit(1)
}
// Der separierte Block laeuft in der Standardlinie seriell NACH dem Pool
// und zaehlt ins Gate (Audit): er war seit 13.12.2026 aus der Standardlinie
// genommen — der Kopfkommentar dieser Datei behauptete das Gegenteil. Die
// Dauerwerte aus `suites.mjs` (progression 38,9 s, releaseLocal 39,6 s,
// mission 42,2 s, delegation 368 s, poolKeys 80 s; Summe 568,7 s) sind der
// Preis des Gates, kein Grund, sie
// still auszuklammern. Im Tiefenlauf stehen dieselben Teile im Pool;
// `npm run test:separated` faehrt nur den Block.
const separatedUnits = (!deep && !separatedOnly && !scopeMode && !poolOnly)
  ? separatedSelection.map((suite, index) => ({
      ...suite, timeoutMs: budgetFor(suite), kind: 'suite', index, label: suite.key,
    }))
  : []
ranKeys = new Set([...units, ...separatedUnits].map((unit) => unit.key))
{
  if (scopeMode) {
    console.log(`SCOPE  ${units.length} Suiten, Grenze je Suite aus Messung (${units.map((unit) => `${unit.label}:${unit.timeoutMs}`).join(', ')})`)
    await runPool(schedule(units, jobs), jobs)
  } else if (separatedOnly) {
    const ausgelassen = separatedSelection.length < SEPARATED_SUITES.length
      ? ` · nicht auf dieser Linie: ${SEPARATED_KEYS.filter((key) => skipSeparatedKeys.has(key)).join(', ')}`
      : ''
    console.log(`SEPARAT  ${separatedSelection.map((suite) => suite.key).join(', ')} — seriell, Grenze je Teil aus seiner Messung${ausgelassen}`)
    await runPool(units, 1)
  } else {
    await runPool(schedule(units, jobs), jobs)
    const gateMs = Date.now() - START_MS
    // Das Gesamtbudget waechst mit den gemessenen Dauern. Eine feste Zahl
    // gegen eine wachsende Suite-Liste war die zweite Wette.
    // Der Riss ist keine Aussage ueber Code, sondern ueber Zeit. Laufen
    // fremde Gates, ist die Ursache Ressourcenkonkurrenz, nicht die Suite.
    const gateLoad = Math.max(liveRuns().length, foreignNodeRuns())
    if (!deep && gateBudgetMs > 0 && gateMs > gateBudgetMs && gateLoad > 0) {
      loadTimeouts.push({ label: 'gate-zeit', timeoutMs: gateBudgetMs, foreign: gateLoad })
      console.error(`Gate-Zeit ${(gateMs / 1000).toFixed(1)} s ueber ${Math.round(gateBudgetMs / 1000)} s unter Last (${gateLoad} fremde Laeufe) — kein Code-Fehler`)
    } else if (!deep && gateBudgetMs > 0 && gateMs > gateBudgetMs) {
      // Kein Testfehler und keine Umgebungsluecke: der schnelle Pool ist zu
      // langsam. Genau dieser Riss soll sichtbar werden, statt sich in
      // Timeouts zu verstecken, die niemand mehr liest.
      budgetBreaches.push(`testzeit (${Math.round(gateMs / 1000)} s > ${Math.round(gateBudgetMs / 1000)} s)`)
      failed = true
      console.error(`Gate-Budget ${Math.round(gateBudgetMs / 1000)} s gerissen (${Math.round(gateMs / 1000)} s) — zu langsame Teile gehoeren in den separierten Block oder in die Tiefenabnahme (npm run test:deep)`)
    } else if (!deep && !separatedOnly && gateMs > 0 && !failed) {
      // Neue Grundlage fuer den naechsten Lauf: die Grenze waechst mit der
      // Maschine, statt bei einer Zahl von 2026-12-10 zu reissen.
      writeGateMs(gateMs)
    }
    if (separatedUnits.length > 0) {
      console.log(`\nSEPARAT  ${separatedSelection.map((suite) => suite.key).join(', ')} — eigener Block, seriell, ohne 60-s-Budget`)
      const separatedStart = Date.now()
      await runPool(separatedUnits, 1)
      console.log(`SEPARAT  ${separatedSelection.length} Teile in ${((Date.now() - separatedStart) / 1000).toFixed(1)}s · Ergebnisse zaehlen ins Gate`)
    }
    // Der Rot-Beweis (`factory/tools/prove-red.mjs`) laeuft bewusst NICHT
    // im Gate: er mutiert Quelltext und verdoppelt die Laufzeit, ohne dass
    // die Suiten selbst die Brueche nicht schon faingen. Manuell nach
    // Bedarf fahren, nicht als Pflichtblock auf jedem Lauf.
  }
}


// Wiederhergestellte Teile: ihre PASS-Zahlen kommen aus der Resume-Datei des
// abgebrochenen Laufs und stehen als solche im Log. Kein stilles Mitzaehlen.
for (const unit of restoredUnits) {
  const record = restoredDone[unit.label]
  if (!record) continue
  counts.pass += Number(record.pass) || 0
  if (unit.key in counts) counts[unit.key] = Number(record.pass) || 0
  if (unit.kind === 'suite') unitClean.set(unit.key, true)
  console.log(`RESUME  ${unit.label} — ${record.pass} PASS aus abgebrochenem Lauf (${record.at || '?'})`)
}

// Spaltenlabels bleiben wie im alten Runner; nur die Werte wissen jetzt, ob ein
// Teil in diesem Modus ueberhaupt laufen sollte (dann `skip` statt `0`).
const SUMMARY_COLUMNS = [
  ['domain', 'domain'], ['release', 'release'], ['releaseApi', 'releaseApi'], ['e2e', 'e2e'],
  ['models', 'models'], ['weights', 'weights'], ['fallback', 'fallback'],
  ['keyless', 'keyless'], ['cooldown', 'cooldown'], ['ledger', 'ledger'], ['advance', 'contractAdvance'],
  ['gate', 'gate'], ['exhausted', 'exhausted'], ['orphan', 'missionOrphan'], ['cancel', 'cancelLedger'],
  ['provenance', 'routeProvenance'], ['releaseLock', 'releaseLock'], ['auth', 'auth'],
  ['metrics', 'routingMetrics'], ['rpm', 'rpmWindow'], ['wave', 'rpmWave'], ['markers', 'missionMarkers'],
  ['jobInput', 'jobInput'], ['releaseApprove', 'releaseApprove'], ['patches', 'patches'],
  ['graph', 'graph'], ['events', 'events'], ['patchesApi', 'patchesApi'], ['rotation', 'rotation'],
]
const SUMMARY_TAIL = [
  ['sessionApi', 'sessionApi'], ['idle', 'idleChannel'], ['mission', 'mission'], ['loopChar', 'loopChar'], ['delegation', 'delegation'],
  ['jobContract', 'jobContract'], ['outbox', 'outbox'], ['transitions', 'transitions'], ['plan', 'plan'],
  ['inbox', 'inbox'], ['context', 'contextLifecycle'], ['recovery', 'recovery'], ['scheduler', 'scheduler'],
  ['pumpGuard', 'pumpGuard'], ['battlePath', 'battlePath'], ['schema', 'schema'],
  ['controlE2e', 'controlPlaneE2e'], ['uiScheduler', 'uiScheduler'], ['progression', 'progression'],
]
const column = ([label, key]) => `${label}=${part(key, counts[key])}`
console.log(`SUMMARY  ${SUMMARY_COLUMNS.map(column).join(' ')}`)
console.log(`SUMMARY  ${SUMMARY_TAIL.map(column).join(' ')}`)
// Eine Formel, zwei Leser (SUMMARY und Registry-Waechter). Zwei Kopien laufen
// auseinander, sobald jemand eine Suite umhaengt.

if (!deep) {
  const separatedGreen = separatedSelection.filter((suite) => unitClean.get(suite.key) === true).length
  if (separatedOnly) {
    console.log(`SUMMARY  separated=${separatedGreen}/${separatedSelection.length} (${separatedSelection.map((suite) => suite.key).join(', ')}) · seriell, eigenes Timeout, kein Pool-Deckel`)
    if (separatedSelection.length < SEPARATED_SUITES.length) {
      console.log(`SUMMARY  separated_skip=${SEPARATED_KEYS.filter((key) => skipSeparatedKeys.has(key)).join(',')} (--skip-separated: dieser Host faehrt den Teil nicht; auf main laeuft er)`)
    }
  } else {
    const deepOnly = NATIVE_SUITES.filter((suite) => !suite.fast).length
    console.log(`SUMMARY  deep=skip (${deepOnly} Teile nur mit \`npm run test:deep\`) · Standardlinie ${NATIVE_SUITES.filter((suite) => suite.fast).length} Teile · Grenze je Suite 2x Messung, gesamt ${Math.round(gateBudgetMs / 1000)}s`)
    console.log(`SUMMARY  separated=skip (${SEPARATED_KEYS.join(', ')}) — eigener Block: \`npm run test:separated\``)
  }
}
if (deep && !e2eIncluded) {
  console.log('SUMMARY  e2e nicht gefahren — eigene Abnahme: `npm run test:e2e` (kontrollierter Benchmark) oder ein manueller Test-Turn, dessen Log gelesen wird; `--e2e` nimmt ihn in den Tiefenlauf')
}
console.log(`SUMMARY  time=${((Date.now() - START_MS) / 1000).toFixed(1)}s mode=${runMode}${separatedUnits.length ? '+separated' : ''}`)
// Die Pflichtmenge ist die Summe der Namen, die in diesem Lauf dran waren.
// Sie ist keine Behauptung ueber den Baum: eine uebersprungene Suite traegt
// nichts bei, und ein fehlender Name wird als `not_run` gezaehlt.
const skippedKeys = new Set(skips.map((entry) => entry.key))
const declaredNotRun = new Set(notRuns.keys())
const ranUnits = [...units, ...separatedUnits, ...restoredUnits]
  .filter((unit) => !skippedKeys.has(unit.key) && !declaredNotRun.has(unit.key))
const requiredTotal = ranUnits.reduce((sum, unit) => {
  const key = unit.kind === 'rotation' ? `rotation.${unit.caseId}` : unit.key
  return sum + (REQUIRED[key] || []).length
}, 0)
// `not_run` macht die Luecke sichtbar, die vorher nur als Zahlenungleichheit
// existierte: jeder fehlende Pflichtfall und jede abgebrochene Suite zaehlt.
const notRun = missingNames.length + notRuns.size
// CI-Schalter: dort ist ein fehlender Pflichtfall ein Fehler, kein benannter
// Skip. Lokal bleibt der Befund sichtbar, blockiert aber nicht den schnellen
// Lauf.
if (process.env.FACTORY_STRICT_REQUIRED === '1' && notRun > 0) {
  console.error(`FAIL  checks.strict — ${notRun} Pflichtfall/-lauf fehlt (FACTORY_STRICT_REQUIRED=1)`)
  failed = true
}
console.log(`SUMMARY  PASS=${counts.pass} FAIL=${counts.fail} missing=${missingNames.length} required=${requiredTotal} not_run=${notRun}`)
// Die Zeile, die den Unterschied traegt: ein Lauf mit Skip ist nicht gruen und
// nicht vollstaendig. `run-summary.mjs` ist die einzige Ableitung.
const status = classifyRun({ pass: counts.pass, fail: counts.fail, skip: skips.length, notRun, skips })
console.log(status.statusLine)
if (status.skipLine) console.log(status.skipLine)
// Rotationsstand als eigene Zeile: der Wert existiert nur im Tiefenlauf und
// gehoert in denselben Messblock wie die native Summe. Im Gate ist er `skip`
// und keine Zahl — eine erfundene 0 waere schlimmer als kein Wert.
if (deep) console.log(`SUMMARY  rotation=${counts.rotation}/${ROTATION_CASES.length}`)

// Registry-Waechter: Eine Suite darf nicht dadurch verschwinden, dass sie aus
// `suites.mjs` entfernt wird. PR #60 hat 21 Tiefen-Suiten gestrichen und blieb
// gruen, weil das Gate nur `gate: true`-Teile faehrt. Damals bewachte eine
// Summe die Registry; seit 13.12.2026 ist es die Menge der Namen
// (`factory/test/checks.mjs`, `npm run checks:record`).
// Registry-Waechter: eine Suite darf nicht dadurch verschwinden, dass sie aus
// `suites.mjs` entfernt wird. Zwei Richtungen: eine Suite ohne Pflichtmanifest
// ist rot, ein Manifest ohne Suite ebenso. Die Zahl der Pruefungen ist keine
// Aussage mehr; die Menge der Namen ist es.
// Pflicht ist das Manifest fuer jeden Teil, der in dieser Linie laeuft. Ein
// Tiefen-Teil ohne Manifest ist im Gate eine benannte Luecke (`manifestGaps`),
// im Tiefenlauf ein Fehler. So ist die Standardlinie vollstaendig bewacht,
// ohne dass ein Lauf, der 80 Teile nicht faehrt, ihre Namen behauptet.
const registryKeys = [
  ...NATIVE_SUITES.filter((suite) => !suite.summary).map((suite) => suite.key),
  ...SELF_SUITES.map((suite) => suite.key),
  ...ROTATION_CASES.map((caseId) => `rotation.${caseId}`),
]
const requiredKeys = [
  ...(deep ? NATIVE_SUITES.filter((suite) => !suite.summary) : NATIVE_SUITES.filter((suite) => suite.fast)).map((suite) => suite.key),
  ...SELF_SUITES.map((suite) => suite.key),
  ...ROTATION_CASES.map((caseId) => `rotation.${caseId}`),
]
const registryMisses = registryFaults({ required: REQUIRED, keys: registryKeys, requiredKeys })
for (const fault of registryMisses) {
  console.error(`FAIL  registry — ${fault}`)
  failed = true
}

// Neue Namen sind kein Verlust: die Suite deckt mehr ab. Sie stehen als WARN
// im Lauf und werden mit `npm run checks:record` bewusst aufgenommen.
if (manifestGaps.length) {
  const unique = [...new Set(manifestGaps)]
  console.log(`WARN  checks.unknown — ${unique.length} Tiefen-Teil(e) ohne Manifest: ${unique.join(', ')} — \`npm run checks:record\` aus einem Tiefenlauf`)
}
if (freshNames.length) {
  const unique = [...new Set(freshNames)]
  console.log(`WARN  checks.new — ${unique.length} Prüfung(en) ohne Manifesteintrag: ${unique.slice(0, 10).join(', ')}${unique.length > 10 ? ` … +${unique.length - 10}` : ''} — \`npm run checks:record\``)
}
// Normaler Laufende erreicht diese Stelle: die Resume-Datei ist verbraucht.
// Ein naechster Lauf startet frisch, statt alte Staende wiederzubeleben.
clearResumeState(resumeFile)
const decision = decideGate({
  failed, skipCount: skips.length, notRun, skips,
  notRuns: [...notRuns].map(([key, reason]) => ({ key, reason })),
  missing: [...expectedMisses], missingNames,
  hardExit: [...hardExit], budgetBreaches,
})
// Jeder Lauf endet mit genau einer GATE-Zeile, auch der gruene. Ohne sie kann
// kein Auswerter den Lauf einlesen und die Messkette bricht still: die Quelle
// stand dann in keinem Log, das ein Werkzeug liest.
// Unter Last gibt es keine Freigabe: der Lauf ist unvollstaendig, nicht rot
// und nicht gruen. Exit 2 ist die eigene Antwort darauf.
const loadOnly = loadTimeouts.length > 0 && !failed
if (loadOnly) {
  const foreign = Math.max(...loadTimeouts.map((entry) => entry.foreign))
  console.log(`LOAD    unter Last: ${loadTimeouts.length} Timeout(s) bei ${foreign} fremden Laeufen — ${loadTimeouts.map((entry) => entry.label).join(', ')}`)
  console.log(`GATE    under-last (${loadTimeouts.length} Timeout(s) unter Ressourcenkonkurrenz, kein Code-Fehler) — Lauf wiederholen, wenn der Rechner frei ist`)
  process.exitCode = 2
} else {
  console.log(decision.line || 'GATE    pass')
  process.exitCode = decision.failed ? 1 : 0
}
