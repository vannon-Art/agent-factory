// Wegwerf-Diagnose: Welche Routen hat der SINGLE-ROUTE-Job, und warum endet er
// nicht terminal? Kopie des Daemon-Teils aus route-provenance, mit Trace-Dump.
import http from 'node:http'
import path from 'node:path'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { rmWithRetry } from './cleanup.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.probe-p4a')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })

const stub = http.createServer(async (req, res) => {
  let raw = ''
  for await (const chunk of req) raw += chunk
  const parsed = (() => { try { return JSON.parse(raw) } catch { return {} } })()
  const text = (parsed.messages || []).map((m) => typeof m.content === 'string' ? m.content : '').join('\n')
  const body = text.includes('SINGLE-ROUTE')
    ? 'Bericht ohne CONTRACT-Block: absichtlich ungueltig.'
    : 'Bericht ohne CONTRACT.'
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({
    id: 'probe', choices: [{ index: 0, message: { role: 'assistant', content: body }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 4, completion_tokens: 6 },
  }))
})
await new Promise((r) => stub.listen(0, '127.0.0.1', r))
const stubBase = `http://127.0.0.1:${stub.address().port}/v1`

const probe = net.createServer()
await new Promise((r) => probe.listen(0, '127.0.0.1', r))
const PORT = probe.address().port
await new Promise((r) => probe.close(r))
const base = `http://127.0.0.1:${PORT}`

const env = {
  ...process.env,
  FACTORY_PORT: String(PORT), FACTORY_HOST: '127.0.0.1',
  FACTORY_DATA_DIR: path.relative(ROOT, TMP), FACTORY_DB: path.relative(ROOT, path.join(TMP, 'daemon.db')),
  FACTORY_PROVIDER: 'agnes', FACTORY_MODEL: '', FACTORY_WORKERS: '1', FACTORY_RPM_LIMIT: '100',
  AGNES_BASE_URL: stubBase, AGNES_API_KEY: 'agnes-provenance-123456', AGNES_MODEL: '',
  AGNES_API_KEY_2: '', NVIDIA_API_KEY: '', NVIDIA_NIM_API_KEY: '', OPENROUTER_API_KEY: '',
  FACTORY_API_KEY: '', AGENT_KEYS: '', AGENT_KEYS_FILE: '',
}
delete env.FACTORY_BASE_URL
delete env.FACTORY_ROUTE_STRATEGY

const json = async (url, options = {}) => {
  const response = await fetch(url, options)
  return response.json().catch(() => ({}))
}
const post = (url, body) => json(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

let log = ''
const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] })
daemon.stdout.on('data', (c) => (log += c))
daemon.stderr.on('data', (c) => (log += c))

try {
  let up = false
  for (let i = 0; i < 150 && !up; i += 1) { try { up = (await fetch(`${base}/api/health`)).ok } catch { await sleep(100) } }
  if (!up) throw new Error(log.slice(-1500))
  console.log('SEED', JSON.stringify(await post(`${base}/api/config/models`, { provider: 'agnes', model: 'agnes-2.5-flash', pool: true })).slice(0, 160))
  const caps = await json(`${base}/api/capabilities?provider=agnes`)
  const pool = (caps.capabilities || []).map((e) => e.model).filter(Boolean)
  console.log('MODELS', pool.join(','))
  for (const model of pool) if (model !== 'agnes-2.5-flash') await post(`${base}/api/config/models`, { provider: 'agnes', model, pool: false })
  console.log('AFTER', JSON.stringify(await json(`${base}/api/capabilities?provider=agnes`)).match(/"model":"[^"]+"/g)?.join(','))
  const session = await post(`${base}/api/sessions`, { name: 'Probe', budgetBytes: 300 })
  const queued = await post(`${base}/api/jobs`, { role: 'thinker', sessionId: session.id, task: 'SINGLE-ROUTE: nur eine Route, Contract bleibt kaputt.' })
  let done = null
  const seen = []
  for (let i = 0; i < 300; i += 1) {
    done = await json(`${base}/api/jobs/${queued.id}`)
    if (i % 10 === 0) seen.push(`${i * 120}ms:${done.state}/${done.exit ?? '-'}`)
    if (!['running', 'queued', 'waiting'].includes(done.state)) break
    await sleep(120)
  }
  console.log('STATES', seen.join(' '))
  console.log('JOB', JSON.stringify({ id: queued.id, state: done.state, status: done.status, exit: done.exit, error: String(done.error || '').slice(0, 200), provider: done.provider, model: done.model }))
  const trace = await json(`${base}/api/trace?limit=600`)
  const events = (trace.events || []).filter((e) => e.jobId === queued.id)
  console.log('EVENTS', events.map((e) => `${e.type}${e.grund ? `[${e.grund}]` : ''}${e.provider ? `:${e.provider}/${e.model || e.modell || ''}` : ''}${e.rest !== undefined ? ` rest=${e.rest}` : ''}`).join('\n  '))
  const model = events.find((e) => e.type === 'routing.model')
  console.log('ROUTING_MODEL', JSON.stringify(model))
  console.log('LOG', log.slice(-1200))
} finally {
  daemon.kill('SIGKILL')
  await new Promise((r) => stub.close(r))
  await rmWithRetry(TMP)
}
