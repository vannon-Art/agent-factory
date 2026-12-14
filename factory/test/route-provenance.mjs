// Provenienz der Route: der Trace muss sagen, WARUM gewechselt wurde, und er
// muss auch sagen, wenn NICHT gewechselt wurde. Vorher schrieb der Fallback
// hartkodiert 'no_key' (auch nach einem Contract-Advance) und der Retry auf
// der letzten Route lief ohne jedes Trace-Ereignis.
import http from 'node:http'
import path from 'node:path'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { rm, mkdir } from 'node:fs/promises'
import { rmWithRetry } from './cleanup.mjs'
import { stripProviderKeys } from './provider-env.mjs'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.route-provenance')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })

// Ein Stub fuer beide Teile: Prosa ohne CONTRACT nur bei 'SINGLE-ROUTE',
// sonst ein gueltiger Contract.
const stub = http.createServer(async (req, res) => {
  let raw = ''
  for await (const chunk of req) raw += chunk
  const parsed = (() => { try { return JSON.parse(raw) } catch { return {} } })()
  const text = (parsed.messages || []).map((message) => typeof message.content === 'string' ? message.content : '').join('\n')
  const role = [...text.matchAll(/role="([a-z0-9-]+)"/g)].at(-1)?.[1] || 'thinker'
  const body = text.includes('SINGLE-ROUTE')
    ? 'Bericht ohne CONTRACT-Block: absichtlich ungueltig.'
    : `Bericht.\n\nCONTRACT:\n\`\`\`json\n${JSON.stringify({
      version: 1,
      role,
      status: 'complete',
      summary: 'Stub.',
      evidence: ['factory/config.json:1'],
      scope: 'Provenienz.',
      acceptance: 'Trace nennt den Grund.',
      board: { state: 'idle', summary: 'Stub.', openTasks: [], knownIssues: [], checked: ['orchestrator'], handoff: 'keine' },
    })}\n\`\`\``
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({
    id: 'provenance-stub',
    choices: [{ index: 0, message: { role: 'assistant', content: body }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 4, completion_tokens: 6 },
  }))
})
await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve))
const stubBase = `http://127.0.0.1:${stub.address().port}/v1`

// --- Teil A: chat() direkt, ohne Daemon. Der Grund kommt vom Aufrufer. ---
Object.assign(process.env, {
  FACTORY_DATA_DIR: path.relative(ROOT, TMP),
  FACTORY_DB: path.relative(ROOT, path.join(TMP, 'unit.db')),
  FACTORY_PROVIDER: 'agnes',
  FACTORY_MODEL: '',
  AGNES_BASE_URL: stubBase,
  AGNES_API_KEY: 'agnes-provenance-123456',
  AGNES_MODEL: '',
})

try {
  const { chat } = await import('../lib/llm.mjs')
  const { getProvider, providerModel } = await import('../lib/providers.mjs')
  const { all, closeDb } = await import('../lib/db.mjs')

  const model = providerModel(getProvider('agnes'), 'agnes-2.5-flash')
  const routes = [{ providerId: 'agnes', model }]
  const messages = [{ role: 'user', content: 'Provenienz: Route kommt vom Router.' }]

  await chat({
    config: { maxSteps: 1, keyWaitMs: 50 },
    messages: [...messages],
    providerId: 'nvidia',
    routes,
    fallbackReason: 'contract_advance',
    role: 'thinker',
    jobId: 'job-provenance-contract',
  })
  const advanceEvent = all("SELECT data FROM events WHERE type = 'routing.fallback' ORDER BY seq DESC LIMIT 1")
    .map((row) => JSON.parse(row.data))[0]
  ok('provenance.fallback_trace', Boolean(advanceEvent), JSON.stringify(advanceEvent || null).slice(0, 160))
  ok('provenance.advance_reason', advanceEvent?.grund === 'contract_advance', String(advanceEvent?.grund))

  await chat({
    config: { maxSteps: 1, keyWaitMs: 50 },
    messages: [...messages],
    providerId: 'nvidia',
    routes,
    role: 'thinker',
    jobId: 'job-provenance-default',
  })
  const defaultEvent = all("SELECT data FROM events WHERE type = 'routing.fallback' ORDER BY seq DESC LIMIT 1")
    .map((row) => JSON.parse(row.data))[0]
  ok('provenance.default_reason', defaultEvent?.grund === 'no_key', String(defaultEvent?.grund))
  closeDb()
} catch (error) {
  failed += 1
  console.log(`FAIL  provenance.unit — ${error.message}`)
}

// --- Teil B: Daemon, eine einzige Route, kein Wechsel moeglich. ---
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
  FACTORY_DB: path.relative(ROOT, path.join(TMP, 'daemon.db')),
  FACTORY_PROVIDER: 'agnes',
  FACTORY_MODEL: '',
  FACTORY_WORKERS: '1',
  FACTORY_RPM_LIMIT: '100',
  AGNES_BASE_URL: stubBase,
  AGNES_API_KEY: 'agnes-provenance-123456',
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

let log = ''
const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
  cwd: ROOT,
  // Der Stub-Key wird nach dem Strippen wieder gesetzt: `NVIDIA_NIM_API_KEY`
  // aus der Shell liess den Router auf echte Nemotron-Routen ausweichen, und
  // der Fall "eine Route" hatte plotzlich zwei.
  env: { ...stripProviderKeys(env), AGNES_API_KEY: 'agnes-provenance-123456' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
daemon.stdout.on('data', (chunk) => (log += chunk))
daemon.stderr.on('data', (chunk) => (log += chunk))

try {
  if (!(await waitFor(`${base}/api/health`))) throw new Error(`Daemon startet nicht:\n${log.slice(-1200)}`)

  await post(`${base}/api/config/models`, { provider: 'agnes', model: 'agnes-2.5-flash', pool: true })
  // Der Fall heisst SINGLE-ROUTE. Der Agnes-Katalog bringt aber drei
  // Pool-Modelle mit; ohne diese Zeilen waren es drei Routen, und zwei
  // Contract-Advances waren echte Wechsel — der Test haette eine falsche
  // Produktregel behauptet ("nie vorwaerts") statt seiner eigenen.
  const caps = await json(`${base}/api/capabilities?provider=agnes`)
  const pool = (caps.capabilities || []).map((entry) => entry.model).filter(Boolean)
  for (const model of pool) {
    if (model !== 'agnes-2.5-flash') await post(`${base}/api/config/models`, { provider: 'agnes', model, pool: false })
  }
  // Ein enges Session-Budget: der Digest muss entweder die Notiz tragen oder
  // sie verwerfen — beides ist ein messbarer Kontextverlust, kein n/a.
  const session = await post(`${base}/api/sessions`, { name: 'Provenienz-Digest', budgetBytes: 300 })
  const queued = await post(`${base}/api/jobs`, { role: 'thinker', sessionId: session.id, task: 'SINGLE-ROUTE: nur eine Route, Contract bleibt kaputt.' })

  let done = null
  // Drei Contract-Versuche mit Kompression dauern 13-15 s; 14,4 s waren zu
  // knapp und machten den Lauf von der Maschinenlast abhaengig.
  for (let i = 0; i < 300; i++) {
    done = await json(`${base}/api/jobs/${queued.id}`)
    if (!['running', 'queued', 'waiting'].includes(done.state)) break
    await sleep(120)
  }
  ok('provenance.single_route_terminal', done?.exit === 95 && done?.status === 'invalid_contract', `${done?.state}/${done?.status}/${done?.exit} · ${String(done?.error || '').slice(0, 80)}`)

  const trace = await json(`${base}/api/trace?limit=500`)
  const events = (trace.events || []).filter((event) => event.jobId === queued.id)
  const retry = events.filter((event) => event.type === 'routing.contract_retry')
  const advance = events.filter((event) => event.type === 'routing.contract_advance')
  ok('provenance.retry_trace', retry.length >= 1, `${retry.length} contract_retry von ${events.length} Events: ${events.slice(-8).map((event) => event.type).join(',')}`)
  ok('provenance.retry_reason', Boolean(retry[0]?.grund) && retry[0]?.rest === 1 && retry[0]?.wechsel === false, JSON.stringify(retry[0] || null).slice(0, 180))
  // Genau ein Retry je Formatfehler: zwei Ereignisse mit demselben `versuch`
  // waeren ein doppelter Trace fuer denselben Fehler, kein zweiter Versuch.
  const retryAttempts = retry.map((event) => Number(event.versuch))
  ok('provenance.retry_once_per_attempt',
    retry.length > 0 && retryAttempts.every(Number.isFinite) &&
      new Set(retryAttempts).size === retryAttempts.length &&
      retry.every((event) => event.wechsel === false),
    `${retry.length} Retry(s), Versuche ${retryAttempts.join(',')}`)
  ok('provenance.no_fake_advance', advance.length === 0,
    `${advance.length} contract_advance: ${advance.map((event) => `${event.vonModell}->${event.nachModell}`).join(',')} · Pool ${pool.join(',')}`)

  // Der Digest wird protokolliert, genau einmal je Job, und seine Zahlen sind
  // die des Digests, der wirklich im Prompt landete (session.context). Ohne
  // diesen Event ist contextLossRate dauerhaft n/a.
  const digests = events.filter((event) => event.type === 'session.digest')
  const context = events.filter((event) => event.type === 'session.context')
  const digest = digests[0]
  const digestAsserts = Boolean(digest)
    && digests.length === 1
    && digest.jobId === queued.id
    && digest.sessionId === session.id
    && Number.isFinite(Number(digest.notes)) && Number.isFinite(Number(digest.dropped))
    && Number(digest.droppedHigh) <= Number(digest.dropped)
    && Number(digest.bytes) <= Number(digest.budget)
    && context.length === 1
    && Number(digest.notes) === Number(context[0].notes)
    && Number(digest.dropped) === Number(context[0].dropped)
  ok('provenance.digest_trace', digestAsserts, JSON.stringify({
    digests: digests.length,
    event: digest ? { jobId: digest.jobId, sessionId: digest.sessionId, notes: digest.notes, dropped: digest.dropped, droppedHigh: digest.droppedHigh, bytes: digest.bytes, budget: digest.budget } : null,
    context: context[0] ? { notes: context[0].notes, dropped: context[0].dropped, bytes: context[0].bytes } : null,
  }).slice(0, 220))
} catch (error) {
  failed += 1
  console.log(`FAIL  provenance.setup — ${error.message}`)
} finally {
  daemon.kill('SIGTERM')
  await sleep(300)
  if (!daemon.killed) daemon.kill('SIGKILL')
  stub.close()
  // Windows haelt die SQLite-Handles kurz: mit einem einzelnen `rm` starb der
  // Lauf im `finally` und die eigentlichen Pruefungen waren nie zu sehen.
  await rmWithRetry(TMP)
}

if (failed) {
  console.log(`${failed} Pruefung(en) rot`)
  process.exit(1)
}
console.log('Provenienz-Pruefungen gruen (Grund im Trace, Retry ohne Wechsel sichtbar)')
