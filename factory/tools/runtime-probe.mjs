#!/usr/bin/env node
// Runtime-Probe: echte Zahlen statt Gefuehl.
//
// Misst gegen einen eigenen Daemon auf Loopback mit Temp-DB und Stub-Provider:
//   - Kaltstart (Spawn bis /api/health 200)
//   - Idle: Endpoint-Latenz, RSS/Heap, Event-Loop-Lag
//   - Jobs: 1, 2, 4 parallel, je Submit bis terminal, Health-Latenz unter Last
//   - Neustart: gleiche DB, Zeit bis Health (Recovery)
//
// Kein echtes Netz, keine Ambient-Keys (stripProviderKeys). Das Ergebnis ist
// ein JSON plus eine kurze Markdown-Tabelle; beides ist Messung, keine Note.
//
//   node factory/tools/runtime-probe.mjs
//   node factory/tools/runtime-probe.mjs --parallel 1,4 --runs 2
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { stripProviderKeys } from '../test/provider-env.mjs'
import { rmWithRetry } from '../test/cleanup.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT_DIR = path.join(ROOT, 'factory', 'test', '.runtime-probe')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const arg = (name, fallback) => {
  const at = process.argv.indexOf(name)
  return at !== -1 && process.argv[at + 1] ? process.argv[at + 1] : fallback
}

const PARALLEL = String(arg('--parallel', '1,2,4')).split(',').map(Number).filter((n) => n > 0)
const RUNS = Math.max(1, Number(arg('--runs', '2')) || 2)
const MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b'
const TERMINAL = new Set(['failed', 'blocked', 'complete', 'complete_with_errors', 'invalid_contract', 'cancelled'])

const percentile = (values, p) => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const rank = Math.ceil((p / 100) * sorted.length)
  return Math.round(sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))])
}

const freePort = async () => {
  const probe = net.createServer()
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const port = probe.address().port
  await new Promise((resolve) => probe.close(resolve))
  return port
}

const contract = () => `Bericht.\n\nCONTRACT:\n\`\`\`json\n${JSON.stringify({
  version: 1,
  role: 'thinker',
  status: 'complete',
  summary: 'Stub.',
  evidence: ['factory/config.json:1'],
  scope: 'Runtime-Probe.',
  acceptance: 'Stub antwortet.',
  board: { state: 'idle', summary: 'Stub.', openTasks: [], knownIssues: [], checked: ['orchestrator'], handoff: 'keine' },
})}\n\`\`\``

// --- Stub ------------------------------------------------------------------
const stub = http.createServer(async (req, res) => {
  if (String(req.url || '').endsWith('/models')) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ data: [{ id: MODEL }] }))
    return
  }
  for await (const _chunk of req) { /* Body lesen, Inhalt ist fuer den Stub egal */ }
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({
    id: 'probe', choices: [{ index: 0, message: { role: 'assistant', content: contract() }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 8, completion_tokens: 8 },
  }))
})
await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve))
const stubBase = `http://127.0.0.1:${stub.address().port}/v1`

// --- Daemon ----------------------------------------------------------------
let daemon = null
let base = ''
let port = 0
let dataDir = ''
let daemonLog = ''

function startDaemon() {
  const env = {
    ...stripProviderKeys(process.env),
    FACTORY_PORT: String(port),
    FACTORY_HOST: '127.0.0.1',
    FACTORY_DATA_DIR: path.relative(ROOT, dataDir),
    FACTORY_DB: path.relative(ROOT, path.join(dataDir, 'factory.db')),
    FACTORY_PROVIDER: 'nvidia',
    FACTORY_MODEL: MODEL,
    FACTORY_WORKERS: String(Math.max(2, ...PARALLEL)),
    FACTORY_RPM_LIMIT: '1000',
    FACTORY_API_KEY: '',
    FACTORY_TEST_YIELD: '0',
    NVIDIA_BASE_URL: stubBase,
    NVIDIA_API_KEY: 'runtime-probe-fixture-123456',
  }
  const child = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
    cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.on('data', (chunk) => (daemonLog += chunk))
  child.stderr.on('data', (chunk) => (daemonLog += chunk))
  return child
}

const json = async (url, options) => {
  const response = await fetch(base + url, options)
  return { status: response.status, data: await response.json().catch(() => ({})) }
}
const post = (url, body) => json(url, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
})

async function waitHealth(timeoutMs = 30000) {
  const until = Date.now() + timeoutMs
  while (Date.now() < until) {
    try { if ((await fetch(`${base}/api/health`)).ok) return true } catch { /* startet noch */ }
    await sleep(50)
  }
  return false
}

async function boot() {
  daemon = startDaemon()
  const started = Date.now()
  if (!(await waitHealth())) throw new Error(`Daemon startet nicht:\n${daemonLog.slice(-1200)}`)
  return Date.now() - started
}

async function stop() {
  if (!daemon) return
  const dying = daemon
  daemon = null
  dying.kill('SIGTERM')
  await Promise.race([new Promise((resolve) => dying.once('exit', resolve)), sleep(4000)])
  dying.kill('SIGKILL')
}

async function waitJob(id, timeoutMs = 30000) {
  const until = Date.now() + timeoutMs
  while (Date.now() < until) {
    const { data } = await json(`/api/jobs/${id}`)
    if (TERMINAL.has(String(data.state))) return data
    await sleep(60)
  }
  return null
}

async function latency(url, count = 25) {
  const values = []
  for (let i = 0; i < count; i += 1) {
    const started = process.hrtime.bigint()
    try { await fetch(base + url) } catch { /* Fehler zaehlt als Latenz */ }
    values.push(Number(process.hrtime.bigint() - started) / 1e6)
  }
  return { p50: percentile(values, 50), p95: percentile(values, 95), max: Math.round(Math.max(...values)) }
}

async function runBatch(parallel) {
  const health = []
  let polling = true
  const poller = (async () => {
    while (polling) {
      const started = process.hrtime.bigint()
      try { await fetch(`${base}/api/health`) } catch { /* Last */ }
      health.push(Number(process.hrtime.bigint() - started) / 1e6)
      await sleep(40)
    }
  })()
  const started = Date.now()
  const created = await Promise.all(Array.from({ length: parallel }, () => post('/api/jobs', {
    role: 'thinker', task: 'runtime-probe: Antworte mit einem gueltigen CONTRACT.',
  })))
  const jobs = await Promise.all(created.map((hit) => waitJob(hit.data.id)))
  const totalMs = Date.now() - started
  polling = false
  await poller
  const status = (await json('/api/status')).data
  // Phasen eines Jobs: nur Typ, Zeit und Dauer. Keine Prompts, keine Fehlertexte
  // mit Payload — der Report ist eine Messung, kein Log-Dump.
  const ids = new Set(created.map((hit) => hit.data.id))
  const events = (await json('/api/trace?limit=4000')).data.events || []
  const phases = events
    .filter((event) => ids.has(event.jobId))
    .map((event) => ({
      type: event.type,
      t: event.t,
      jobId: event.jobId,
      ...(Number.isFinite(Number(event.ms)) ? { ms: Math.round(Number(event.ms)) } : {}),
      ...(Number.isFinite(Number(event.durationMs)) ? { durationMs: Math.round(Number(event.durationMs)) } : {}),
    }))
  return {
    phases,
    parallel,
    totalMs,
    completed: jobs.filter((job) => job?.state === 'complete').length,
    exited: jobs.map((job) => job?.exit ?? null),
    health: { p50: percentile(health, 50), p95: percentile(health, 95), max: Math.round(Math.max(...health)) },
    runtime: status.runtime || null,
  }
}

const out = { generatedAt: new Date().toISOString(), node: process.version, platform: process.platform, cpus: os.cpus().length, totalMemBytes: os.totalmem(), runs: RUNS, batches: [] }
let failed = 1

try {
  fs.rmSync(OUT_DIR, { recursive: true, force: true })
  fs.mkdirSync(OUT_DIR, { recursive: true })
  dataDir = path.join(OUT_DIR, `run-${Date.now()}`)
  fs.mkdirSync(dataDir, { recursive: true })
  port = await freePort()
  base = `http://127.0.0.1:${port}`

  out.startupMs = await boot()
  await sleep(1500)
  const seeded = await post('/api/config/models', { provider: 'nvidia', model: MODEL, pool: true })
  out.seeded = Boolean(seeded.data.saved)

  out.idle = {
    endpoints: {
      health: await latency('/api/health'),
      status: await latency('/api/status', 15),
      config: await latency('/api/config', 15),
      providers: await latency('/api/providers', 15),
    },
    runtime: (await json('/api/status')).data.runtime || null,
  }

  for (const parallel of PARALLEL) {
    for (let run = 0; run < RUNS; run += 1) out.batches.push(await runBatch(parallel))
  }

  const dbFile = path.join(dataDir, 'factory.db')
  out.dbBytes = fs.existsSync(dbFile) ? fs.statSync(dbFile).size : 0
  await stop()
  out.restartMs = await boot()
  out.restartHealth = await waitHealth(10000)
  out.finalRuntime = (await json('/api/status')).data.runtime || null

  const lines = [
    '# Runtime-Probe',
    '',
    `- Zeit: ${out.generatedAt} · Node ${out.node} · ${out.platform} · ${out.cpus} Kerne · ${Math.round(out.totalMemBytes / 2 ** 30)} GiB`,
    `- Kaltstart: **${out.startupMs} ms** · Neustart mit Daten: **${out.restartMs} ms** · DB ${Math.round(out.dbBytes / 1024)} KiB`,
    `- Idle-RSS: ${out.idle.runtime ? Math.round(out.idle.runtime.rssBytes / 2 ** 20) : '?'} MiB · Heap ${out.idle.runtime ? Math.round(out.idle.runtime.heapUsedBytes / 2 ** 20) : '?'} MiB · Event-Loop p99 ${out.idle.runtime?.eventLoop?.p99Ms ?? '?'} ms`,
    '',
    '| Endpoint | p50 | p95 | max |',
    '| --- | --- | --- | --- |',
    ...Object.entries(out.idle.endpoints).map(([name, hit]) => `| /api/${name} | ${hit.p50} | ${hit.p95} | ${hit.max} |`),
    '',
    '| Jobs | Dauer | fertig | Health p95 | RSS | Event-Loop p99 |',
    '| --- | --- | --- | --- | --- | --- |',
    ...out.batches.map((batch) => `| ${batch.parallel} | ${batch.totalMs} ms | ${batch.completed}/${batch.parallel} | ${batch.health.p95} ms | ${batch.runtime ? Math.round(batch.runtime.rssBytes / 2 ** 20) : '?'} MiB | ${batch.runtime?.eventLoop?.p99Ms ?? '?'} ms |`),
    '',
  ]
  const first = out.batches.find((batch) => batch.parallel === 1)?.phases || []
  if (first.length) {
    lines.push('## Phasen eines Jobs', '', '| Zeit | Typ | ms |', '| --- | --- | --- |')
    const zero = new Date(first[0].t).getTime()
    for (const event of first) lines.push(`| +${new Date(event.t).getTime() - zero} ms | ${event.type} | ${event.ms ?? event.durationMs ?? ''} |`)
    lines.push('')
  }
  fs.writeFileSync(path.join(OUT_DIR, 'report.json'), JSON.stringify(out, null, 2))
  fs.writeFileSync(path.join(OUT_DIR, 'report.md'), lines.join('\n'))
  console.log(lines.join('\n'))
  failed = out.batches.some((batch) => batch.completed !== batch.parallel) ? 1 : 0
} catch (error) {
  console.error(`PROBE FAIL — ${error.message}`)
} finally {
  await stop()
  await new Promise((resolve) => stub.close(resolve))
  if (dataDir) await rmWithRetry(dataDir)
}
process.exit(failed)
