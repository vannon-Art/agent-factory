// Erschoepfte Route: Ein Job ohne jeden Schluessel darf nicht als Codefehler
// enden. Vorher warf der Abort-Trace `attemptOutcomes is not defined`, der
// ReferenceError ersetzte die Fehlerbehandlung, und der Job meldete Exit 99
// mit "attemptOutcomes is not defined" statt Exit 3 mit dem echten Grund.
// Geprueft wird der ganze Weg: POST /api/jobs -> Router -> Pump-Catch -> Trace.
import path from 'node:path'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.routing-exhausted')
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

const json = async (url, options = {}) => {
  const response = await fetch(url, options)
  const body = await response.json().catch(() => ({}))
  return body
}

await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })

const env = {
  ...process.env,
  FACTORY_PORT: '',
  FACTORY_DB: `${TMP}/factory.db`,
  FACTORY_DATA_DIR: TMP,
  FACTORY_PROVIDER: 'agnes',
  FACTORY_RPM_LIMIT: '100',
  FACTORY_WORKERS: '1',
  AGENT_KEYS: '',
  AGENT_KEYS_FILE: '',
  AGNES_API_KEY: '',
  AGNES_API_KEYS: '',
  // Auch die Rohnamen der anderen Provider. Der Fall behauptet "kein
  // Schluessel"; blieb `OPENROUTER_API_KEY` aus der Shell stehen, wich der
  // Router auf einen echten Provider aus, und der Job hing am Netzwerk statt
  // mit Exit 3 zu enden (`running` nach 12 s, Testabbruch).
  NVIDIA_API_KEY: '',
  NVIDIA_NIM_API_KEY: '',
  OPENROUTER_API_KEY: '',
}
// Deployment-Aliase (`Agnes`, `Nvidia`) gehoeren nicht in einen Testlauf:
// sonst haengt der Fall "keine Schluessel" an der Umgebung des Ausfuehrers und
// endet als echter 401 statt als Kapazitaetsgrenze.
delete env.Agnes
delete env.Nvidia
delete env.FACTORY_MODEL
delete env.FACTORY_BASE_URL
delete env.FACTORY_API_KEY
delete env.FACTORY_ROUTE_STRATEGY

const PORT = await freePort()
env.FACTORY_PORT = String(PORT)
const base = `http://127.0.0.1:${PORT}`

let log = ''
const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
  cwd: ROOT,
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
})
daemon.stdout.on('data', (chunk) => (log += chunk))
daemon.stderr.on('data', (chunk) => (log += chunk))

const waitFor = async (url, ms = 20000) => {
  const until = Date.now() + ms
  while (Date.now() < until) {
    try {
      const response = await fetch(url)
      if (response.ok) return true
    // Testaufbau: Fehler absichtlich ignoriert
    } catch {}
    await sleep(100)
  }
  return false
}

try {
  const healthy = await waitFor(`${base}/api/health`)
  ok('exhausted.daemon_health', healthy, `port ${PORT}`)
  if (!healthy) throw new Error(`Daemon startet nicht:\n${log.slice(-1200)}`)

  // Der Pool ist die Routing-Wahrheit: ohne Eintrag gibt es keinen Kandidaten.
  const seeded = await json(`${base}/api/config/models`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'agnes', model: 'agnes-2.5-flash', pool: true }),
  })
  ok('exhausted.pool', Boolean(seeded.saved), JSON.stringify(seeded).slice(0, 120))

  const queued = await json(`${base}/api/jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'thinker', task: 'exhausted: kein Schluessel vorhanden, Route muss sauber scheitern.' }),
  })
  ok('exhausted.job_created', Boolean(queued.id), queued.id || JSON.stringify(queued).slice(0, 120))

  let done = null
  for (let i = 0; i < 100; i++) {
    done = await json(`${base}/api/jobs/${queued.id}`)
    if (!['running', 'queued', 'waiting'].includes(done.state)) break
    await sleep(120)
  }

  ok('exhausted.terminal', done?.state === 'failed', `${done?.state}/${done?.exit} · ${done?.error || ''}`.slice(0, 160))
  ok('exhausted.exit_3', done?.exit === 3, `exit=${done?.exit} · ${done?.error || ''}`.slice(0, 160))
  ok(
    'exhausted.real_reason',
    !/attemptOutcomes|not defined|ReferenceError/.test(String(done?.error || '')) && /Schluessel/.test(String(done?.error || '')),
    String(done?.error || '').slice(0, 120),
  )

  const trace = await json(`${base}/api/trace?limit=400`)
  const events = trace.events || []
  const abort = events.find((event) => event.type === 'routing.retry_abort' && event.jobId === queued.id)
  ok(
    'exhausted.retry_abort_trace',
    Boolean(abort) && Array.isArray(abort.outcomes) && abort.outcomes.length === 1 && Boolean(abort.fehler),
    JSON.stringify(abort || null).slice(0, 200),
  )
  ok(
    'exhausted.no_score_error',
    !events.some((event) => String(event.fehler || '').includes('recordScores is not defined')),
    'kein recordScores-ReferenceError im Trace',
  )
} catch (error) {
  failed += 1
  console.log(`FAIL  exhausted.setup — ${error.message}`)
} finally {
  daemon.kill('SIGTERM')
  await sleep(300)
  if (!daemon.killed) daemon.kill('SIGKILL')
  await rm(TMP, { recursive: true, force: true })
}

if (failed) {
  console.log(`${failed} Pruefung(en) rot`)
  process.exit(1)
}
console.log('Exhausted-Pruefungen gruen (kein Schluessel -> Exit 3, Abort-Trace mit Historie)')
