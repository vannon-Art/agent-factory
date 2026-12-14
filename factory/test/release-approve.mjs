// `POST /api/releases/:id/approve` war nur gemockt (release-api.mjs:77): der
// Handler-Zweig in server.mjs wurde von keinem Test je ueber echtes HTTP
// erreicht. Dieser Test faehrt ihn viermal:
//   - Erfolg: echter Push in ein Bare-Remote, Zustand wird 'complete',
//   - unbekannte ID: 404 statt 500,
//   - ohne Token / fremder Origin: 403 (Auth und Origin sind nicht optional),
//   - Doppel-Approve: 200, gleicher Zustand, kein zweiter Push.
// Aufbau wie release-lock.mjs: Temp-Repo, Bare-Remote, echter Daemon, echter
// Stub-Provider. Kein Chromium, kein Netz nach aussen.
import http from 'node:http'
import net from 'node:net'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.release-approve')
const TOKEN = 'release-approve-fixture-token'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

async function freePort() {
  const probe = net.createServer()
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const port = probe.address().port
  await new Promise((resolve) => probe.close(resolve))
  return port
}

// `which git` liefert in Git Bash einen MSYS-Pfad (/ucrt64/bin/git), den Node
// unter Windows nicht starten kann. `git` ueber PATH ist portabel; GIT_BIN
// erlaubt einen expliziten Pfad.
const realGit = process.env.GIT_BIN || 'git'
if (spawnSync(realGit, ['--version'], { encoding: 'utf8' }).status !== 0) {
  console.log('FAIL  approve.git_missing — kein git im PATH')
  process.exit(1)
}
const git = (args, cwd) => {
  const result = spawnSync(realGit, args, { cwd, encoding: 'utf8' })
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr || result.stdout}`)
  return String(result.stdout || '').trim()
}

await rm(TMP, { recursive: true, force: true })
const repo = path.join(TMP, 'repo')
const remote = path.join(TMP, 'remote.git')
await mkdir(repo, { recursive: true })
await mkdir(TMP, { recursive: true })

git(['init', '--bare', remote], TMP)
git(['init', '-b', 'main'], repo)
git(['config', 'user.name', 'Release Approve Test'], repo)
git(['config', 'user.email', 'release-approve@example.invalid'], repo)
await writeFile(path.join(repo, 'app.txt'), 'Release-Approve-Fixture\n')
git(['add', 'app.txt'], repo)
git(['commit', '-m', 'Fixture'], repo)
git(['remote', 'add', 'origin', remote], repo)
git(['push', '-u', 'origin', 'main'], repo)
const cleanTree = () => {
  // Was der Job im Projektverzeichnis schreibt, darf den Release-Snapshot im
  // Temp-Repo nicht beeinflussen; falls doch, wird es committet statt maskiert.
  const dirty = git(['status', '--porcelain'], repo)
  if (!dirty) return
  git(['add', '-A'], repo)
  git(['commit', '-m', 'Arbeitsstand vor Freigabe'], repo)
}

const stub = http.createServer((req, res) => {
  req.on('data', () => {})
  req.on('end', () => {
    const contract = {
      role: 'thinker',
      status: 'complete',
      summary: 'Release-Approve-Stub: Job fuer das Freigabe-Gate.',
      evidence: ['app.txt:1'],
      scope: 'Release-Freigabe ueber HTTP.',
      acceptance: 'Approve antwortet mit echtem Zustandswechsel.',
      board: {
        state: 'idle',
        summary: 'Release-Approve-Test abgeschlossen.',
        openTasks: [],
        knownIssues: [],
        checked: ['orchestrator'],
        handoff: 'keine',
      },
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      id: 'stub-release-approve',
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

const PORT = await freePort()
const BASE = `http://127.0.0.1:${PORT}`

const env = {
  ...process.env,
  FACTORY_PORT: String(PORT),
  FACTORY_HOST: '127.0.0.1',
  FACTORY_DATA_DIR: TMP,
  FACTORY_DB: path.join(TMP, 'factory.db'),
  FACTORY_WORKERS: '1',
  FACTORY_RPM_LIMIT: '100',
  FACTORY_PROVIDER: 'agnes',
  AGNES_API_KEY: 'agnes-release-approve-fixture',
  AGNES_BASE_URL: stubBase,
  FACTORY_RELEASE_ROOT: repo,
  FACTORY_TOKEN: TOKEN,
  FACTORY_TOKEN_REQUIRED: '1',
  FACTORY_HEARTBEAT_MS: '60000',
}
delete env.FACTORY_MODEL
delete env.FACTORY_BASE_URL

let log = ''
const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
  cwd: ROOT,
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
})
daemon.stdout.on('data', (chunk) => (log += chunk))
daemon.stderr.on('data', (chunk) => (log += chunk))

const call = async (route, { method = 'GET', body, token = true, origin } = {}) => {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers['x-factory-token'] = TOKEN
  if (origin) headers.Origin = origin
  const response = await fetch(`${BASE}${route}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  let parsed = null
  try { parsed = JSON.parse(text) } catch { parsed = text }
  return { status: response.status, body: parsed }
}

async function waitFor(url, ms = 25000) {
  const until = Date.now() + ms
  while (Date.now() < until) {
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
  for (let i = 0; i < 150; i++) {
    const { body } = await call(`/api/jobs/${id}`)
    last = body
    if (last && !['running', 'queued', 'waiting'].includes(last.state)) return last
    await sleep(100)
  }
  return last
}

try {
  const healthy = await waitFor(`${BASE}/api/health`)
  ok('approve.daemon_health', healthy, `port ${PORT}`)
  if (!healthy) throw new Error(`Daemon startet nicht:\n${log.slice(-2000)}`)

  const seeded = await call('/api/config/models', { method: 'POST', body: { provider: 'agnes', model: 'agnes-2.0-flash', pool: true } })
  ok('approve.pool_seeded', seeded.status === 200, String(seeded.status))

  const session = await call('/api/sessions', { method: 'POST', body: { name: 'Release-Approve', project: 'factory' } })
  ok('approve.session', [200, 201].includes(session.status) && Boolean(session.body?.id), String(session.status))

  const job = await call('/api/jobs', {
    method: 'POST',
    body: { role: 'thinker', task: 'Release-Approve-Test: Job fuer das Freigabe-Gate.', sessionId: session.body?.id },
  })
  const finished = await waitJob(job.body?.id)
  ok('approve.job_terminal', finished?.state === 'complete', `${finished?.state}/${finished?.exit}`)

  // Etwas zu pushen ist ehrlicher als ein No-op: der zweite Commit ist der
  // Unterschied zwischen "Push passiert" und "Zustand behauptet Push".
  await writeFile(path.join(repo, 'freigabe.txt'), 'Freigabe-Kandidat\n')
  git(['add', 'freigabe.txt'], repo)
  git(['commit', '-m', 'Freigabe-Kandidat'], repo)
  cleanTree()

  const prepared = await call('/api/releases/prepare', { method: 'POST', body: { scopeType: 'session', scopeId: session.body?.id } })
  const releaseId = prepared.body?.id
  ok('approve.release_prepared', prepared.status === 200 && Boolean(releaseId) && prepared.body?.state === 'ready',
    `${prepared.status} ${prepared.body?.state} ${prepared.body?.error || ''}`)

  const unknown = await call('/api/releases/gibtsnicht/approve', { method: 'POST', body: {} })
  ok('approve.unknown_id_404', unknown.status === 404, `${unknown.status} ${JSON.stringify(unknown.body).slice(0, 120)}`)

  if (releaseId) {
    const noToken = await call(`/api/releases/${releaseId}/approve`, { method: 'POST', body: {}, token: false })
    ok('approve.requires_token', noToken.status === 403, `${noToken.status} ${JSON.stringify(noToken.body).slice(0, 120)}`)

    const foreignOrigin = await call(`/api/releases/${releaseId}/approve`, { method: 'POST', body: {}, origin: 'http://evil.example' })
    ok('approve.foreign_origin_403', foreignOrigin.status === 403, `${foreignOrigin.status} ${JSON.stringify(foreignOrigin.body).slice(0, 120)}`)

    const remoteBefore = Number(git(['rev-list', '--count', 'main'], remote))

    const approved = await call(`/api/releases/${releaseId}/approve`, { method: 'POST', body: {} })
    ok('approve.success', approved.status === 200 && approved.body?.state === 'complete',
      `${approved.status} ${approved.body?.state} ${approved.body?.error || ''}`)

    const remoteAfter = Number(git(['rev-list', '--count', 'main'], remote))
    ok('approve.push_happened', remoteAfter === remoteBefore + 1, `${remoteBefore} -> ${remoteAfter} Commits im Remote`)

    const completedAt = approved.body?.completedAt || approved.body?.completed_at || null
    const again = await call(`/api/releases/${releaseId}/approve`, { method: 'POST', body: {} })
    const completedAtAgain = again.body?.completedAt || again.body?.completed_at || null
    const remoteAgain = Number(git(['rev-list', '--count', 'main'], remote))
    ok('approve.idempotent', again.status === 200 && again.body?.state === 'complete' && again.body?.id === releaseId,
      `${again.status} ${again.body?.state}`)
    ok('approve.no_second_push', remoteAgain === remoteAfter, `${remoteAfter} -> ${remoteAgain}`)
    ok('approve.completed_at_stable', completedAt === completedAtAgain, `${completedAt} / ${completedAtAgain}`)
  }
} catch (error) {
  failed += 1
  console.log(`FAIL  approve.setup — ${error.message}`)
  if (log) console.log(log.slice(-1500))
} finally {
  daemon.kill('SIGTERM')
  await new Promise((resolve) => stub.close(resolve))
  await sleep(300)
  if (!daemon.killed) daemon.kill('SIGKILL')
  await rm(TMP, { recursive: true, force: true })
}

if (failed) {
  console.log(`${failed} Pruefung(en) rot`)
  process.exit(1)
}
console.log('Release-Approve-Pruefungen gruen (echtes HTTP, echter Push, kein zweiter Push)')
