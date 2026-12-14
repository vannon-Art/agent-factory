// Deterministischer Routing-E2E gegen den lokalen HTTP-Stub. Kein echter
// Provider, keine echten Credentials: alle drei Provider-Basen zeigen auf den
// Stub. Geprueft werden Spread, Contracts, Scores, Release-Kanal, 429-Fallback
// und Schreibrecht. Der Modus wird vor dem Lauf sichtbar ausgewiesen.
import http from 'node:http'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { assureOwnDaemon } from './lib/daemon-identity.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.routing-live')
const PORT = 7804
const BASE = `http://127.0.0.1:${PORT}`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })

let stubRequests = 0
const stub = http.createServer(async (req, res) => {
  stubRequests += 1
  let raw = ''
  for await (const chunk of req) raw += chunk
  const parsed = (() => {
    try { return JSON.parse(raw) } catch { return {} }
  })()
  const messages = parsed.messages || []
  const text = messages.map((message) => typeof message.content === 'string' ? message.content : '').join('\n')
  const role = [...text.matchAll(/role="([a-z0-9-]+)"/g)].at(-1)?.[1] || 'thinker'
  const hasTool = messages.some((message) => message.role === 'tool')
  // Genug Zeit, damit der Release-Test den Job wirklich im Zustand running trifft.
  await sleep(120)
  if (String(parsed.model || '').startsWith('nvidia/') && text.includes('429-FALLBACK')) {
    res.writeHead(429, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: { message: 'rate limited by stub' } }))
    return
  }
  if (!hasTool) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      id: 'routing-live-tool',
      choices: [{
        index: 0,
        message: {
          role: 'assistant',
          content: null,
          tool_calls: [{ id: 'live-1', type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: 'factory/config.json' }) } }],
        },
        finish_reason: 'tool_calls',
      }],
      usage: { prompt_tokens: 5, completion_tokens: 5 },
    }))
    return
  }
  const contract = {
    role,
    status: 'complete',
    summary: 'Routing-Live-Stub hat die Konfiguration gelesen.',
    evidence: ['factory/config.json:1'],
    ...(role === 'thinker' ? { scope: 'Routing live pruefen.', acceptance: 'Drei Jobs, mehrere Provider, gueltige Contracts.' } : {}),
    ...(role === 'crosscheck' ? { verdict: 'pass', findings: [] } : {}),
    board: {
      state: 'idle',
      summary: 'Live-Routing abgeschlossen.',
      openTasks: [],
      knownIssues: [],
      checked: ['thinker', 'crosscheck'],
      handoff: 'Keine offenen Punkte.',
    },
  }
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({
    id: 'routing-live-contract',
    choices: [{ index: 0, message: { role: 'assistant', content: `Bericht.\n\nCONTRACT:\n\`\`\`json\n${JSON.stringify(contract, null, 2)}\n\`\`\`` }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 8, completion_tokens: 12 },
  }))
})

const json = async (url, options) => {
  const response = await fetch(url, options)
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(`${url} -> ${response.status} ${data.error || ''}`)
  return data
}
const post = (url, body) => json(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})
const waitFor = async (url) => {
  for (let i = 0; i < 80; i++) {
    // Testaufbau: Fehler absichtlich ignoriert
    try { if ((await fetch(url)).ok) return true } catch {}
    await sleep(150)
  }
  return false
}
const waitJob = async (id) => {
  let last = null
  for (let i = 0; i < 160; i++) {
    last = await json(`${BASE}/api/jobs/${id}`)
    if (!['running', 'queued', 'waiting'].includes(last.state)) return last
    await sleep(100)
  }
  return last
}
const waitRunning = async (id) => {
  let last = null
  for (let i = 0; i < 200; i++) {
    last = await json(`${BASE}/api/jobs/${id}`)
    if (last.state === 'running') return last
    if (last.state !== 'queued') return last
    await sleep(20)
  }
  return last
}

await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve))
const stubBase = `http://127.0.0.1:${stub.address().port}/v1`
console.log(`MODE  routing-e2e/local-stub — ${stubBase} (keine echten Provider-Credentials)`)
const env = {
  ...process.env,
  FACTORY_PORT: String(PORT),
  FACTORY_HOST: '127.0.0.1',
  FACTORY_DATA_DIR: path.relative(ROOT, TMP),
  FACTORY_DB: path.relative(ROOT, path.join(TMP, 'factory.db')),
  FACTORY_RUN_SOURCE: 'routing-live',
  FACTORY_PROVIDER: 'nvidia',
  // Kein Modell-Pin: der Stub-Test behauptet Multi-Provider-Spread und muss
  // diese Behauptung selbst erzeugen koennen. Explizit leer, damit auch ein
  // geerbtes FACTORY_MODEL aus der Shell den Test nicht unbemerkt pinnen kann.
  FACTORY_MODEL: '',
  NVIDIA_MODEL: '',
  AGNES_MODEL: '',
  OPENROUTER_MODEL: '',
  FACTORY_WORKERS: '3',
  FACTORY_RPM_LIMIT: '100',
  FACTORY_BASE_URL: stubBase,
  AGNES_BASE_URL: stubBase,
  OPENROUTER_BASE_URL: stubBase,
  NVIDIA_API_KEY: 'nvapi-routing-live-123456',
  AGNES_API_KEY: 'agnes-routing-live-123456',
  OPENROUTER_API_KEY: 'or-routing-live-123456',
  NVIDIA_NIM_API_KEY: '',
  NVIDIA_API_KEYS: '',
  FACTORY_API_KEY: '',
  AGENT_KEYS: '',
  AGENT_KEYS_FILE: '',
  GROQ_API_KEY: '',
}
const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
  cwd: ROOT,
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
})
let daemonLog = ''
daemon.stdout.on('data', (data) => (daemonLog += data))
daemon.stderr.on('data', (data) => (daemonLog += data))

try {
  if (!(await waitFor(`${BASE}/api/health`))) throw new Error(`Daemon nicht erreichbar:\n${daemonLog.slice(-2000)}`)
  // 200 auf `/api/health` beweist nicht, dass der eigene Kindprozess antwortet.
  const own = await assureOwnDaemon(BASE, daemon.pid)
  if (!own.ok) throw new Error(own.reason)
  // Der Spread-Test waehlt seine drei Provider-Modelle explizit in den Pool;
  // Template-Modelle sind Kandidaten, keine stille Routing-Auswahl.
  for (const [provider, model] of [
    ['nvidia', 'nvidia/nemotron-3.5-super-vl-120b-a12b'],
    ['nvidia', 'nvidia/nemotron-3.5-lightning-30b-a3b'],
    ['agnes', 'agnes-2.5-flash'],
    ['openrouter', 'nvidia/nemotron-3.5-lightning:free'],
  ]) {
    await post(`${BASE}/api/config/models`, { provider, model, pool: true })
  }
  ok(
    'live.mode',
    env.FACTORY_BASE_URL === stubBase && env.AGNES_BASE_URL === stubBase && env.OPENROUTER_BASE_URL === stubBase,
    'local-stub; keine echten Provider-Endpunkte',
  )
  const roles = ['thinker', 'code-researcher', 'crosscheck']
  const agents = []
  for (const role of roles) agents.push(await post(`${BASE}/api/agents`, { role, owner: 'routing-test' }))
  ok('live.spawn_model', agents.every((agent) => agent.model && agent.provider), agents.map((agent) => `${agent.provider}/${agent.model}`).join(' · '))

  const jobs = await Promise.all(roles.map((role) => post(`${BASE}/api/jobs`, {
    role,
    task: `Routing-Live ${role}: lies die Konfiguration und liefere den Contract.`,
  })))
  const running = await waitRunning(jobs[0].id)
  const released = await post(`${BASE}/api/jobs/${jobs[0].id}/release`, { approvals: ['test'], note: 'Main-Agent gibt den Testgrenzen-Kanal frei.' })
  ok('live.release', released.approvals.includes('test') && running.state === 'running' && released.state === 'running', `${running.state} -> ${released.state}`)
  const done = await Promise.all(jobs.map((job) => waitJob(job.id)))
  ok('live.jobs', done.every((job) => job.state === 'complete' && job.exit === 0), done.map((job) => `${job.role}:${job.state}/${job.exit}`).join(' · '))
  ok('live.stub_hits', stubRequests > 0, `${stubRequests} Requests am lokalen Stub`)
  const providers = [...new Set(done.map((job) => job.provider))].filter(Boolean)
  ok('live.spread', providers.length >= 2, providers.join(', '))

  // Echter 429-Pfad: der Stub lehnt JEDE Nvidia-Route ab. Geprueft wird nicht
  // ein Provider-Name, sondern das Ziel: der Job darf nicht auf der
  // gedrosselten Route kleben bleiben. Damit zwei Laeufe dasselbe Ergebnis
  // liefern, ist die Kette fuer diesen Schritt festgelegt: OpenRouter verlaesst
  // den Pool, uebrig bleiben Nvidia (429) und Agnes als einziger freier
  // Kandidat. Die Rangfolge der beiden Nvidia-Modelle ist damit egal.
  const throttledModel = 'nvidia/nemotron-3.5-lightning-30b-a3b'
  await post(`${BASE}/api/config/models`, { provider: 'openrouter', model: 'nvidia/nemotron-3.5-lightning:free', pool: false })
  const fallbackQueued = await post(`${BASE}/api/jobs`, {
    role: 'thinker',
    model: throttledModel,
    task: '429-FALLBACK: pruefe den Wechsel auf einen freien Provider.',
  })
  const fallbackDone = await waitJob(fallbackQueued.id)
  const trace = await json(`${BASE}/api/trace?limit=500`)
  const fallbackEvents = trace.events.filter((event) => event.type === 'routing.fallback' && event.jobId === fallbackQueued.id)
  const fallbackWaits = trace.events.filter((event) => event.type === 'routing.key_wait' && event.jobId === fallbackQueued.id)
  const leftThrottled = !(fallbackDone.provider === 'nvidia' && fallbackDone.model === throttledModel)
  // Geprueft wird das Ziel, nicht ein Provider-Name: der Job darf nicht auf
  // der gedrosselten Route kleben bleiben. `fallbackWaits` steht nur im
  // Detail, damit ein Fehlschlag zeigt, ob gewartet wurde.
  ok(
    'live.fallback',
    fallbackDone.state === 'complete' && fallbackDone.exit === 0 && Boolean(fallbackDone.provider) && leftThrottled,
    `${fallbackDone.state}/${fallbackDone.exit} ${fallbackDone.provider}/${fallbackDone.model} · Warteversuche ${fallbackWaits.length}`,
  )

  const routes = trace.events.filter((event) => event.type === 'routing.model')
  ok('live.trace_route', routes.length >= 4, `${routes.length} routing.model`)
  const fallbackTrace = fallbackEvents.find((event) => event.von === 'nvidia' && event.grund === 'rpm_limit')
  // S1: Der Fallback ist der naechste gerankte Kandidat, kein fester Name. Die
  // Kette darf zuerst das zweite Nvidia-Modell nehmen und erst danach den
  // Provider wechseln; entscheidend ist, dass der Wechsel mit Grund im Trace
  // steht und der Job woanders landet (live.fallback prueft das Ziel).
  ok('live.fallback_trace', Boolean(fallbackTrace?.nach) && fallbackEvents.length >= 1, JSON.stringify(fallbackTrace || fallbackEvents[0] || null))
  const releaseTrace = trace.events.find((event) => event.type === 'job.release' && event.jobId === jobs[0].id)
  const midturnTrace = trace.events.find((event) => event.type === 'board.midturn' && event.jobId === jobs[0].id)
  ok('live.release_midturn', Boolean(releaseTrace && midturnTrace), `${releaseTrace ? 'release' : 'kein release'} · ${midturnTrace ? 'board.midturn' : 'kein midturn'}`)

  const scores = await json(`${BASE}/api/model-scores`)
  ok('live.scores', scores.scores.length >= 2 && scores.scores.every((score) => score.attempts >= 1), scores.scores.map((score) => `${score.provider}:${score.attempts}`).join(' · '))
  // S4: Ein 429 auf einer Route ist kein Job. Der Score zaehlt Job-Ergebnisse,
  // deshalb bleibt die Fehlerquote bei 0, obwohl der Stub abgelehnt hat; der
  // Wechsel steht im Trace (live.fallback_trace), nicht im Modell-Score.
  const jobRows = scores.scores.filter((score) => score.attempts > 0)
  ok('live.scores_jobs_only', jobRows.length >= 2 && jobRows.every((score) => score.failures === 0 && score.contractRejectRate === 0), jobRows.map((score) => `${score.provider}:${score.attempts}/${score.valid}/${score.failures}`).join(' · '))

  // Schreibrecht ist an die Rolle gebunden, nicht an das globale Toolset.
  const { execTool } = await import('../lib/tools.mjs')
  const probe = path.join('factory', 'test', '.routing-live', 'probe.txt')
  let writerBlocked = false
  try {
    await execTool('write_file', { path: probe, content: 'blocked' }, { role: 'thinker' })
  } catch {
    writerBlocked = true
  }
  const written = await execTool('write_file', { path: probe, content: 'editor' }, { role: 'editor', workspaceRoot: ROOT, factoryWorktree: ROOT, approvals: ['edit'] })
  const content = await readFile(path.join(ROOT, probe), 'utf8')
  ok('live.editor_write', writerBlocked && written.written && content === 'editor', `${written.bytes} Bytes`)
} catch (error) {
  failed += 1
  console.error(`FAIL  live.lauf — ${error.message}`)
  if (daemonLog) console.error(daemonLog.slice(-2000))
} finally {
  const exited = new Promise((resolve) => daemon.once('exit', resolve))
  daemon.kill('SIGKILL')
  await exited
  stub.close()
  await sleep(100)
  await rm(TMP, { recursive: true, force: true })
}

if (failed) {
  console.error(`${failed} Live-Routing-Pruefung(en) rot`)
  process.exit(1)
}
console.log('Live-Routing-Prüfungen grün')
