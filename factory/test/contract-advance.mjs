// Contract-Advance: Der erste invalid_contract ist eine Aussage ueber die Route.
// Sie verlaesst die Kette, der zweite Versuch geht auf den naechsten Kandidaten.
// Der Stub liefert fuer das erste Modell Prosa ohne CONTRACT, fuer das zweite
// einen gueltigen Contract. Beweis ueber die echte API: Job, Trace, Stub-Zaehler.
import http from 'node:http'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { assureOwnDaemon } from './lib/daemon-identity.mjs'
import { stripProviderKeys } from './provider-env.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.contract-advance')
const PORT = 7821
const BASE = `http://127.0.0.1:${PORT}`
const BAD = 'agnes-2.5-flash'
const GOOD = 'agnes-2.0-flash'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const contractFor = (summary) => JSON.stringify({
  role: 'thinker',
  status: 'complete',
  summary,
  evidence: ['factory/lib/mission.mjs:459'],
  scope: 'Contract-Advance-Beweis.',
  acceptance: 'Der Job endet auf dem zweiten Kandidaten mit gueltigem Contract.',
  board: { state: 'idle', summary, openTasks: [], knownIssues: [], checked: ['orchestrator'], handoff: 'keine' },
})

const calls = []
const stub = http.createServer((req, res) => {
  let body = ''
  req.on('data', (chunk) => { body += chunk })
  req.on('end', () => {
    let payload = {}
    // Testaufbau: Fehler absichtlich ignoriert
    try { payload = JSON.parse(body || '{}') } catch {}
    const model = String(payload.model || '')
    calls.push(model)
    // Erstes Modell: Prosa ohne CONTRACT. Zweites: gueltiger Contract.
    const content = model === BAD
      ? 'Ich habe viel nachgedacht, aber keinen CONTRACT geliefert.'
      : `Bericht.\n\nCONTRACT:\n\`\`\`json\n${contractFor('Zweiter Kandidat hat geliefert.')}\n\`\`\``
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      id: 'stub-contract-advance',
      object: 'chat.completion',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 20 },
    }))
  })
})
await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve))
const stubPort = stub.address().port

await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })

const env = {
  ...stripProviderKeys(process.env),
  FACTORY_PORT: String(PORT),
  FACTORY_HOST: '127.0.0.1',
  FACTORY_DATA_DIR: TMP,
  FACTORY_DB: path.join(TMP, 'factory.db'),
  FACTORY_PROVIDER: 'agnes',
  AGNES_API_KEY: 'agnes-contract-advance-fixture',
  AGNES_BASE_URL: `http://127.0.0.1:${stubPort}/v1`,
  FACTORY_WORKERS: '1',
  FACTORY_RPM_LIMIT: '100',
  FACTORY_HEARTBEAT_MS: '5000',
}
delete env.FACTORY_MODEL
delete env.FACTORY_BASE_URL
delete env.FACTORY_ROUTE_STRATEGY

let log = ''
const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
  cwd: ROOT,
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
})
daemon.stdout.on('data', (chunk) => { log += chunk })
daemon.stderr.on('data', (chunk) => { log += chunk })

const json = async (route, options = {}) => {
  const response = await fetch(`${BASE}${route}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  })
  const text = await response.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  return { status: response.status, data }
}

const waitFor = async (route, tries = 120) => {
  for (let i = 0; i < tries; i += 1) {
    try {
      const health = await fetch(`${BASE}${route}`)
      if (health.ok) return true
    // Testaufbau: Fehler absichtlich ignoriert
    } catch {}
    await sleep(150)
  }
  return false
}

try {
  const healthy = await waitFor('/api/health')
  ok('advance.daemon_health', healthy, `port ${PORT}`)
  if (!healthy) throw new Error(`Daemon startet nicht:\n${log.slice(-1500)}`)
  // Die PID aus `/api/health` muss das gestartete Kind sein; sonst misst der
  // Test einen fremden Daemon auf dem festen Port.
  const own = await assureOwnDaemon(BASE, daemon.pid)
  if (!own.ok) throw new Error(own.reason)

  // Beide Kandidaten sind Pool-Modelle; das kaputte Modell steht durch das
  // Gewicht vorne, damit der Advance-Beweis nicht vom Zufall abhaengt.
  const poolBad = await json('/api/config/models', {
    method: 'POST',
    body: JSON.stringify({ provider: 'agnes', model: BAD, pool: true, weight: 10 }),
  })
  const poolGood = await json('/api/config/models', {
    method: 'POST',
    body: JSON.stringify({ provider: 'agnes', model: GOOD, pool: true, weight: 1 }),
  })
  ok('advance.pool', poolBad.data?.saved === true && poolGood.data?.saved === true, `${BAD} w10 · ${GOOD} w1`)

  const created = await json('/api/jobs', {
    method: 'POST',
    body: JSON.stringify({ role: 'thinker', task: 'contract-advance: erster Contract kaputt, zweiter muss liefern.' }),
  })
  ok('advance.job_created', created.status === 202 && Boolean(created.data?.id), JSON.stringify(created.data).slice(0, 120))

  let done = null
  for (let i = 0; i < 160; i += 1) {
    done = await json(`/api/jobs/${created.data.id}`)
    if (done.data?.state && !['running', 'queued', 'waiting'].includes(done.data.state)) break
    await sleep(150)
  }
  ok('advance.job_complete', done.data?.state === 'complete' && done.data?.exit === 0, `${done.data?.state}/${done.data?.exit} · ${done.data?.error || ''}`)
  ok('advance.second_candidate', done.data?.provider === 'agnes' && done.data?.model === GOOD, `${done.data?.provider}/${done.data?.model}`)

  const trace = await json('/api/trace?limit=400')
  const events = (trace.data?.events || []).filter((event) => event.jobId === created.data.id)
  const advances = events.filter((event) => event.type === 'routing.contract_advance')
  const retries = events.filter((event) => event.type === 'routing.contract_retry')
  const advance = advances[0]
  const picks = events.filter((event) => event.type === 'routing.pick')
  ok('advance.trace', advance?.vonModell === BAD && advance?.nachModell === GOOD && /Contract/i.test(String(advance?.grund || '')), JSON.stringify(advance || null))
  // Ein Wechsel, nicht zwei: die zweite Route war die letzte, also gibt es dort
  // einen Retry auf derselben Route statt eines zweiten Advance.
  ok('advance.single_advance', advances.length === 1 && retries.length === 0, `${advances.length} advance, ${retries.length} retry`)
  ok('advance.picks', picks.length >= 2 && picks[0]?.provider === 'agnes' && picks[picks.length - 1]?.provider === 'agnes', picks.map((event) => event.model || event.provider).join(' → '))

  // Der kaputte Kandidat wurde genau einmal gefragt, nicht dreimal.
  ok('advance.single_attempt', calls.filter((model) => model === BAD).length === 1 && calls.filter((model) => model === GOOD).length === 1, JSON.stringify(calls))
} catch (error) {
  failed += 1
  console.log(`FAIL  advance.lauf — ${error.message}`)
  console.log(log.slice(-2000))
} finally {
  daemon.kill('SIGKILL')
  await new Promise((resolve) => stub.close(resolve))
  await sleep(200)
  await rm(TMP, { recursive: true, force: true })
}

if (failed) process.exit(1)
console.log('Contract-Advance-Pruefungen gruen (erste Route faellt, zweite liefert)')
