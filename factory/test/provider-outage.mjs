// Provider-Ausfall ueber den echten Job-Pfad: Ein 500er des Anbieters ist ein
// technischer Ausfall, kein fachlicher Fehler des Agenten. Geprueft wird am
// laufenden Daemon, dass der Job mit Exit 90 endet, kein `contract_error`
// traegt und nicht als `invalid_contract` (95) in der Historie steht. Ein
// Kind-Job, der wegen eines Providerausfalls stirbt, darf den Parent nicht als
// Contract-Luegner dastehen lassen.
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { rmWithRetry } from './cleanup.mjs'
import { stripProviderKeys } from './provider-env.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
// Ausserhalb des Projektbaums: `baselineGate` scannt ihn parallel und darf
// beim Anlegen/Aufraeumen keine halbe Datei sehen.
const TMP = mkdtempSync(path.join(os.tmpdir(), 'factory-provider-outage-'))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

let requests = 0
let mode = '500'
const stub = http.createServer(async (_req, res) => {
  requests += 1
  if (mode === 'contract') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      id: 'contract-control',
      choices: [{ index: 0, message: { role: 'assistant', content: 'Kein Vertrag, nur Prosa.' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 4, completion_tokens: 4 },
    }))
    return
  }
  res.writeHead(500, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ error: { message: 'simulierter Provider-Ausfall', type: 'server_error' } }))
})
await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve))
const stubBase = `http://127.0.0.1:${stub.address().port}/v1`

const probe = net.createServer()
await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve))
const PORT = probe.address().port
await new Promise((resolve) => probe.close(resolve))
const base = `http://127.0.0.1:${PORT}`

const env = {
  ...process.env,
  FACTORY_PORT: String(PORT),
  FACTORY_HOST: '127.0.0.1',
  FACTORY_DATA_DIR: path.relative(ROOT, TMP),
  FACTORY_DB: path.relative(ROOT, path.join(TMP, 'factory.db')),
  FACTORY_PROVIDER: 'agnes',
  FACTORY_MODEL: '',
  FACTORY_WORKERS: '1',
  FACTORY_RPM_LIMIT: '100',
  AGNES_BASE_URL: stubBase,
  AGNES_API_KEY: 'agnes-provider-outage-123456',
  AGNES_MODEL: '',
  NVIDIA_API_KEY: '',
  OPENROUTER_API_KEY: '',
  FACTORY_API_KEY: '',
  AGENT_KEYS: '',
  AGENT_KEYS_FILE: '',
}

const json = async (url, options = {}) => {
  const response = await fetch(url, options)
  return response.json().catch(() => ({}))
}
const post = (url, body) => json(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})
const waitFor = async (url, ms = 20000) => {
  const until = Date.now() + ms
  while (Date.now() < until) {
    // Testaufbau: Fehler absichtlich ignoriert
    try { if ((await fetch(url)).ok) return true } catch {}
    await sleep(100)
  }
  return false
}

const freePort = async () => {
  const probe = net.createServer()
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const port = probe.address().port
  await new Promise((resolve) => probe.close(resolve))
  return port
}

let log = ''
let controlDaemon = null
let controlLog = ''
const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
  cwd: ROOT,
  // Ohne das Strippen blieb `NVIDIA_NIM_API_KEY` aus der Shell stehen, der
  // Router wich auf echte Nemotron-Routen aus, und der Job lief am 500er-Stub
  // vorbei ins Netz: `running` nach 25 s, drei Pruefungen rot.
  env: { ...stripProviderKeys(env), AGNES_API_KEY: 'agnes-provider-outage-123456' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
daemon.stdout.on('data', (chunk) => (log += chunk))
daemon.stderr.on('data', (chunk) => (log += chunk))

try {
  const healthy = await waitFor(`${base}/api/health`)
  ok('provider.daemon_health', healthy, `port ${PORT}`)
  if (!healthy) throw new Error(`Daemon startet nicht:\n${log.slice(-1200)}`)

  const seeded = await post(`${base}/api/config/models`, { provider: 'agnes', model: 'agnes-2.5-flash', pool: true })
  ok('provider.pool', Boolean(seeded.saved), JSON.stringify(seeded).slice(0, 120))

  const created = await post(`${base}/api/jobs`, {
    role: 'thinker',
    task: 'provider-outage: Der Anbieter antwortet mit 500. Das ist ein Ausfall, kein Contract-Fehler.',
  })
  ok('provider.job_created', Boolean(created.id), String(created.id || JSON.stringify(created).slice(0, 120)))

  let job = created
  const until = Date.now() + 25000
  while (Date.now() < until && !['failed', 'blocked', 'complete', 'complete_with_errors', 'invalid_contract', 'cancelled'].includes(job.state)) {
    await sleep(150)
    job = await json(`${base}/api/jobs/${created.id}`)
  }

  ok('provider.terminal', ['failed', 'blocked'].includes(job.state), `${job.state}/${job.exit}`)
  ok('provider.exit_is_90', Number(job.exit) === 90, String(job.exit))
  ok('provider.no_contract_error', Object.hasOwn(job, 'contractError') && job.contractError === null, Object.hasOwn(job, 'contractError') ? JSON.stringify(job.contractError) : 'Feld fehlt')
  ok('provider.error_names_cause', /http_500|Provider|500/i.test(String(job.error || '')), String(job.error || '').slice(0, 160))
  ok('provider.not_invalid_contract', job.state !== 'invalid_contract' && Number(job.exit) !== 95, `${job.state}/${job.exit}`)
  ok('provider.retried', requests >= 2, `${requests} Anfragen`)

  const trace = await json(`${base}/api/trace?limit=400`)
  const events = trace.events || []
  const end = events.find((event) => event.type === 'job.end' && event.jobId === created.id)
  ok('provider.trace_end', Boolean(end) && Number(end.exit) === 90 && end.status === 'failed', JSON.stringify(end || null).slice(0, 160))
  const wrong = events.find((event) => event.type === 'job.end' && event.jobId === created.id && Number(event.exit) === 95)
  ok('provider.trace_no_contract', !wrong, wrong ? JSON.stringify(wrong).slice(0, 160) : 'kein Exit 95')

  // Gegenprobe: derselbe Testaufbau erkennt einen echten Contract-Fehler.
  // Auf einem **frischen** Daemon mit eigenem Datenverzeichnis: der Ausfall hat
  // fuenf Anfragen verbraucht, der Key ist fuer den Rest des 60-s-Fensters voll
  // (Start-RPM 5). Auf demselben Daemon wartete der Kontrolljob ~57 s am
  // RPM-Fenster und frass das Gate-Budget (38 Suiten liefen nicht). Ein eigener
  // Daemon isoliert den Zustand, statt den Test zu verlangsamen; das Fenster
  // selbst prueft `rpm-window`.
  mode = 'contract'
  const controlPort = await freePort()
  const controlBase = `http://127.0.0.1:${controlPort}`
  controlDaemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
    cwd: ROOT,
    env: {
      ...stripProviderKeys(env),
      FACTORY_PORT: String(controlPort),
      FACTORY_DATA_DIR: path.relative(ROOT, path.join(TMP, 'control')),
      FACTORY_DB: path.relative(ROOT, path.join(TMP, 'control', 'factory.db')),
      AGNES_API_KEY: 'agnes-provider-outage-control-123456',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  controlDaemon.stdout.on('data', (chunk) => (controlLog += chunk))
  controlDaemon.stderr.on('data', (chunk) => (controlLog += chunk))
  if (!(await waitFor(`${controlBase}/api/health`))) {
    throw new Error(`Kontroll-Daemon startet nicht:\n${controlLog.slice(-800)}`)
  }
  await post(`${controlBase}/api/config/models`, { provider: 'agnes', model: 'agnes-2.5-flash', pool: true })
  const malformed = await post(`${controlBase}/api/jobs`, {
    role: 'thinker',
    task: 'contract-control: Der Stub liefert Prosa ohne CONTRACT-Block.',
  })
  let control = malformed
  const controlUntil = Date.now() + 25000
  while (Date.now() < controlUntil && !['failed', 'blocked', 'complete', 'complete_with_errors', 'invalid_contract', 'cancelled'].includes(control.state)) {
    await sleep(150)
    control = await json(`${controlBase}/api/jobs/${malformed.id}`)
  }
  const controlTrace = ((await json(`${controlBase}/api/trace?limit=500`)).events || [])
    .filter((event) => event.jobId === malformed.id)
  ok('provider.control_contract_error', Boolean(control.contractError), String(control.contractError || 'null'))
  ok('provider.control_exit_95', Number(control.exit) === 95,
    `${control.state}/${control.exit} · ${JSON.stringify(controlTrace.at(-1) || null).slice(0, 200)}`)
} catch (error) {
  failed += 1
  console.log(`FAIL  provider.setup — ${error.message}`)
} finally {
  const exited = new Promise((resolve) => daemon.once('exit', resolve))
  daemon.kill('SIGTERM')
  const graceful = await Promise.race([exited.then(() => true), sleep(5000).then(() => false)])
  if (!graceful) {
    daemon.kill('SIGKILL')
    await Promise.race([exited.then(() => true), sleep(2000).then(() => false)])
  }
  if (controlDaemon) {
    controlDaemon.kill('SIGTERM')
    await Promise.race([new Promise((resolve) => controlDaemon.once('exit', resolve)), sleep(3000)])
    controlDaemon.kill('SIGKILL')
  }
  stub.close()
  await rmWithRetry(TMP)
}

if (failed) {
  console.log(`${failed} Pruefung(en) rot`)
  process.exit(1)
}
console.log('Provider-Ausfall-Pruefungen gruen (Exit 90, kein Contract-Fehler, Retry, Trace)')
