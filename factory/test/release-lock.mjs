// Der Release-Snapshot machte sechs bis zehn `spawnSync('git', …)` unter dem
// missionLock. Ergebnis: HTTP, UI und Heartbeat standen still, solange ein
// Release vorbereitet wurde. Dieser Test beweist das Gegenteil:
//  - waehrend der Snapshot laeuft, antwortet /api/health in unter 500 ms,
//  - der Snapshot dauert nachweislich ueber eine Sekunde (langsamer git-Shim),
//  - ein zweiter prepare-Aufruf legt kein zweites Release an,
//  - ein zu kleines Budget bricht mit Grund ab, statt zu haengen.
import http from 'node:http'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { mkdir, rm, writeFile, chmod } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { assureOwnDaemon } from './lib/daemon-identity.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.release-lock')
const PORT = 7826
const BASE = `http://127.0.0.1:${PORT}`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

// Siehe release-approve.mjs: MSYS-Pfade aus `which` sind fuer Node unter
// Windows nicht ausfuehrbar, `git` ueber PATH ist es.
const realGit = process.env.GIT_BIN || 'git'
if (spawnSync(realGit, ['--version'], { encoding: 'utf8' }).status !== 0) {
  console.log('FAIL  release.git_missing — kein git im PATH')
  process.exit(1)
}

const gitSetup = (args, cwd) => {
  const result = spawnSync(realGit, args, { cwd, encoding: 'utf8' })
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr || result.stdout}`)
  return String(result.stdout || '').trim()
}

await rm(TMP, { recursive: true, force: true })
const repo = path.join(TMP, 'repo')
const remote = path.join(TMP, 'remote.git')
const bin = path.join(TMP, 'bin')
await mkdir(repo, { recursive: true })
await mkdir(bin, { recursive: true })

gitSetup(['init', '--bare', remote], TMP)
gitSetup(['init', '-b', 'main'], repo)
gitSetup(['config', 'user.name', 'Release Lock Test'], repo)
gitSetup(['config', 'user.email', 'release-lock@example.invalid'], repo)
await writeFile(path.join(repo, 'app.txt'), 'Release-Lock-Fixture\n')
gitSetup(['add', 'app.txt'], repo)
gitSetup(['commit', '-m', 'Fixture'], repo)
gitSetup(['remote', 'add', 'origin', remote], repo)
gitSetup(['push', '-u', 'origin', 'main'], repo)

// Jeder git-Aufruf kostet 250 ms. Ein Snapshot mit acht Aufrufen dauert damit
// rund zwei Sekunden — lang genug, um einen blockierten Event-Loop zu sehen.
//
// Der Shim darf sich dabei nicht selbst aufrufen: `bin` steht in PATH vor dem
// echten git, ein blosses `exec git` landet wieder im Shim und laeuft in einer
// Rekursion bis zum Snapshot-Budget (gemessen: 20 s statt 2 s, danach riss das
// Budget und fuenf Faelle fielen um). Deshalb wird die echte Git-Instanz
// einmal VOR dem PATH-Eingriff in der POSIX-Form der Shell bestimmt
// (`command -v` liefert `C:\…`-Pfade als `/c/…`, also genau die Form, die
// `exec` in `/bin/sh` versteht). Fehlt sie, entfernt der Shim sein eigenes
// Verzeichnis aus PATH; als letzte Sicherung bricht eine Rekursion sofort ab,
// statt das Budget zu fressen.
const resolved = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' })
const shimGit = resolved.status === 0 && String(resolved.stdout || '').trim()
  ? String(resolved.stdout).trim().split(/\r?\n/)[0]
  : null
const shim = path.join(bin, 'git')
await writeFile(shim, [
  '#!/bin/sh',
  'sleep 0.25',
  '[ -n "$FACTORY_GIT_SHIM_DEPTH" ] && { echo "git-Shim: Rekursion, echtes git nicht aufloesbar" >&2; exit 97; }',
  'FACTORY_GIT_SHIM_DEPTH=1',
  'export FACTORY_GIT_SHIM_DEPTH',
  shimGit
    ? `exec ${JSON.stringify(shimGit)} "$@"`
    : `PATH=$(printf '%s' "$PATH" | sed "s|^$(dirname "$0"):||") exec ${realGit} "$@"`,
  '',
].join('\n'))
await chmod(shim, 0o755)

const stub = http.createServer((req, res) => {
  let raw = ''
  req.on('data', (chunk) => { raw += chunk })
  req.on('end', () => {
    const contract = {
      role: 'thinker',
      status: 'complete',
      summary: 'Release-Lock-Stub: Job fuer das Release-Gate.',
      evidence: ['app.txt:1'],
      scope: 'Release-Snapshot und Event-Loop.',
      acceptance: 'Health antwortet waehrend des Snapshots.',
      board: {
        state: 'idle',
        summary: 'Release-Lock-Test abgeschlossen.',
        openTasks: [],
        knownIssues: [],
        checked: ['orchestrator'],
        handoff: 'keine',
      },
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      id: 'stub-release-lock',
      object: 'chat.completion',
      choices: [{
        index: 0,
        message: { role: 'assistant', content: `Bericht.\n\nCONTRACT:\n\`\`\`json\n${JSON.stringify(contract)}\n\`\`\`` },
        finish_reason: 'stop',
      }],
      usage: { prompt_tokens: 5, completion_tokens: 10 },
    }))
  })
})
await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve))
const stubBase = `http://127.0.0.1:${stub.address().port}/v1`

const baseEnv = {
  ...process.env,
  FACTORY_PORT: String(PORT),
  FACTORY_HOST: '127.0.0.1',
  FACTORY_DATA_DIR: TMP,
  FACTORY_DB: path.join(TMP, 'factory.db'),
  FACTORY_WORKERS: '1',
  FACTORY_RPM_LIMIT: '100',
  FACTORY_PROVIDER: 'agnes',
  AGNES_API_KEY: 'agnes-release-lock-fixture',
  AGNES_BASE_URL: stubBase,
  FACTORY_RELEASE_ROOT: repo,
  PATH: `${bin}:${process.env.PATH}`,
  FACTORY_HEARTBEAT_MS: '60000',
}
delete baseEnv.FACTORY_MODEL
delete baseEnv.FACTORY_BASE_URL

const daemons = []
function startDaemon(extra = {}) {
  const proc = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
    cwd: ROOT,
    env: { ...baseEnv, ...extra },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const entry = { proc, log: '' }
  proc.stdout.on('data', (chunk) => { entry.log += chunk })
  proc.stderr.on('data', (chunk) => { entry.log += chunk })
  daemons.push(entry)
  return entry
}

async function stopDaemon(entry) {
  if (!entry || entry.proc.exitCode !== null) return
  entry.proc.kill('SIGTERM')
  for (let i = 0; i < 50 && entry.proc.exitCode === null; i++) await sleep(100)
  if (entry.proc.exitCode === null) entry.proc.kill('SIGKILL')
}

const json = async (url, init) => {
  const response = await fetch(url, init)
  const text = await response.text()
  let body = null
  try { body = JSON.parse(text) } catch { body = text }
  return { status: response.status, body }
}
const post = (url, body) => json(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body || {}),
})

async function waitFor(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url)
      if (response.ok) return true
    // Testaufbau: Fehler absichtlich ignoriert
    } catch {}
    await sleep(150)
  }
  return false
}

async function waitJob(id) {
  let last = null
  for (let i = 0; i < 120; i++) {
    const { body } = await json(`${BASE}/api/jobs/${id}`)
    last = body
    if (last && !['running', 'queued', 'waiting'].includes(last.state)) return last
    await sleep(100)
  }
  return last
}

try {
  const first = startDaemon({ FACTORY_RELEASE_SNAPSHOT_MS: '20000' })
  const healthy = await waitFor(`${BASE}/api/health`)
  ok('release.daemon_health', healthy, `Port ${PORT}`)
  if (!healthy) throw new Error(`Daemon nicht erreichbar:\n${first.log.slice(-2000)}`)
  // Ein fremder Daemon auf dem festen Port haette eine andere DB: Health allein
  // ist kein Beweis, die PID des Kindes ist einer.
  const own = await assureOwnDaemon(BASE, first.proc.pid)
  if (!own.ok) throw new Error(own.reason)

  const seeded = await post(`${BASE}/api/config/models`, { provider: 'agnes', model: 'agnes-2.0-flash', pool: true })
  const session = await post(`${BASE}/api/sessions`, { name: 'Release-Lock', project: 'factory' })
  const job = await post(`${BASE}/api/jobs`, {
    role: 'thinker',
    task: 'Release-Lock-Test: Job fuer das Release-Gate.',
    sessionId: session.body?.id,
  })
  const finished = await waitJob(job.body?.id)
  ok('release.job_terminal', Boolean(session.body?.id) && finished?.state === 'complete', `${finished?.state}/${finished?.exit}`)

  // Snapshot starten und waehrenddessen den Server fragen, ob er noch lebt.
  const startedAt = Date.now()
  let settled = false
  const preparePromise = post(`${BASE}/api/releases/prepare`, { scopeType: 'session', scopeId: session.body.id })
    .then((result) => { settled = true; return result })
  const latencies = []
  while (!settled) {
    const probeStart = Date.now()
    const health = await fetch(`${BASE}/api/health`).then((response) => response.ok).catch(() => false)
    latencies.push(health ? Date.now() - probeStart : 9999)
    await sleep(80)
  }
  const prepared = await preparePromise
  const duration = Date.now() - startedAt

  ok(
    'release.snapshot_slow',
    duration >= 1000,
    `${duration} ms fuer den Snapshot (Shim 250 ms je git-Aufruf)`,
  )
  ok(
    'release.prepared',
    prepared.status === 200 && Boolean(prepared.body?.id) && ['ready', 'blocked'].includes(prepared.body?.state),
    `${prepared.status} ${JSON.stringify(prepared.body?.state || prepared.body).slice(0, 120)}`,
  )
  const worst = latencies.length ? Math.max(...latencies) : 9999
  ok(
    'release.health_responsive',
    latencies.length >= 3 && worst < 500,
    `${latencies.length} Proben, max ${worst} ms waehrend ${duration} ms Snapshot`,
  )

  const again = await post(`${BASE}/api/releases/prepare`, { scopeType: 'session', scopeId: session.body.id })
  const list = await json(`${BASE}/api/releases?limit=50`)
  const forSession = (list.body?.releases || []).filter((entry) => entry.sessionId === session.body.id)
  ok(
    'release.no_duplicate',
    again.status === 200 && again.body?.id === prepared.body?.id && forSession.length === 1,
    `${forSession.length} Release(s) fuer die Session`,
  )

  // Zwei Vorbereitungen gleichzeitig: beide lesen "kein Release", der Snapshot
  // dauert rund zwei Sekunden, beide wollen einfuegen. Der Unique-Index
  // (scope_type, scope_id) entscheidet; der Verlierer liest den Gewinner,
  // statt zu werfen oder eine zweite Zeile anzulegen.
  const parallelSession = await post(`${BASE}/api/sessions`, { name: 'Release-Lock-Parallel', project: 'factory' })
  const parallelJob = await post(`${BASE}/api/jobs`, {
    role: 'thinker',
    task: 'Release-Lock-Parallel: zweiter Scope fuer den Konflikt.',
    sessionId: parallelSession.body?.id,
  })
  await waitJob(parallelJob.body?.id)
  const [raceA, raceB] = await Promise.all([
    post(`${BASE}/api/releases/prepare`, { scopeType: 'session', scopeId: parallelSession.body.id }),
    post(`${BASE}/api/releases/prepare`, { scopeType: 'session', scopeId: parallelSession.body.id }),
  ])
  ok(
    'release.parallel_single_id',
    raceA.status === 200 && raceB.status === 200 && Boolean(raceA.body?.id) && raceA.body?.id === raceB.body?.id,
    `${raceA.status}/${raceB.status} ids ${raceA.body?.id} / ${raceB.body?.id}`,
  )
  const parallelList = await json(`${BASE}/api/releases?limit=50`)
  const parallelRows = (parallelList.body?.releases || []).filter((entry) => entry.sessionId === parallelSession.body.id)
  const third = await post(`${BASE}/api/releases/prepare`, { scopeType: 'session', scopeId: parallelSession.body.id })
  ok(
    'release.parallel_single_row',
    parallelRows.length === 1 && third.body?.id === raceA.body?.id && ['ready', 'blocked'].includes(third.body?.state),
    `${parallelRows.length} Zeile(n) fuer den Scope, dritter Aufruf ${third.body?.id} ${third.body?.state}`,
  )
  // Der Verlierer des Rennens darf nicht stillschweigend nichts tun: er meldet
  // den Konflikt im Trace und uebernimmt die Gewinner-ID.
  const conflictTrace = await json(`${BASE}/api/trace?limit=400`)
  const conflicts = (conflictTrace.body?.events || []).filter((entry) =>
    entry.type === 'release.conflict' && (entry.sessionId === parallelSession.body.id || entry.sessionID === parallelSession.body.id))
  ok(
    'release.conflict_traced',
    conflicts.length >= 1,
    `${conflicts.length} release.conflict fuer den parallelen Scope`,
  )

  await stopDaemon(first)

  // Zu kleines Budget: der Snapshot muss mit Grund abbrechen, nicht haengen.
  const second = startDaemon({ FACTORY_RELEASE_SNAPSHOT_MS: '5' })
  if (!(await waitFor(`${BASE}/api/health`))) throw new Error(`Daemon (Budget) nicht erreichbar:\n${second.log.slice(-2000)}`)
  const budgetStart = Date.now()
  const budget = await post(`${BASE}/api/releases/prepare`, { scopeType: 'session', scopeId: session.body.id })
  const budgetMs = Date.now() - budgetStart
  const budgetText = String(budget.body?.error || budget.body?.message || '')
  ok(
    'release.budget_abort',
    budget.status === 409 && /Budget|Zeitbudget/.test(budgetText) && budgetMs < 10000,
    `${budget.status} nach ${budgetMs} ms: ${budgetText.slice(0, 120)}`,
  )
  await stopDaemon(second)
} catch (error) {
  failed += 1
  console.log(`FAIL  release.crash — ${error?.stack || error}`)
} finally {
  for (const entry of daemons) await stopDaemon(entry)
  await new Promise((resolve) => stub.close(resolve))
  await rm(TMP, { recursive: true, force: true })
}

console.log(failed
  ? `${failed} Release-Lock-Pruefung(en) rot`
  : 'Release-Lock-Pruefungen gruen (Snapshot blockiert den Event-Loop nicht)')
process.exit(failed ? 1 : 0)
