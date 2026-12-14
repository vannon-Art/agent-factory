// RPM-Fenster statt fixer 5 s: Ein voller Key ist kein Urteil ueber den Job.
// Vorher wartete der Aufrufer genau `min(1000, keyWaitMs=5000)` und starb dann
// mit Exit 3, obwohl der Slot nach dem Rest des 60-s-Fensters wieder frei war.
// Geprueft wird beides: die Wartezeit folgt dem Fenster (Job wird fertig), und
// eine zu kleine Obergrenze endet sauber mit Exit 3 statt zu haengen.
import http from 'node:http'
import path from 'node:path'
import net from 'node:net'
import { spawn, spawnSync } from 'node:child_process'
import { rm, mkdir } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.rpm-window')
const MODEL = 'agnes-2.5-flash'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const contract = (summary) => JSON.stringify({
  role: 'thinker',
  status: 'complete',
  summary,
  evidence: ['factory/config.json:1'],
  scope: 'RPM-Fenster pruefen.',
  acceptance: 'Job endet mit gueltigem Contract.',
  board: { state: 'idle', summary, openTasks: [], knownIssues: [], checked: ['orchestrator'], handoff: 'keine' },
})

// Der Stub zaehlt die echten Modellaufrufe. Ein Busy-Loop wuerde die Zahl
// hochtreiben, ohne dass ein Job fertig wird.
const calls = []
const callTimes = []
const stub = http.createServer((req, res) => {
  let body = ''
  req.on('data', (chunk) => { body += chunk })
  req.on('end', () => {
    let payload = {}
    // Testaufbau: Fehler absichtlich ignoriert
    try { payload = JSON.parse(body || '{}') } catch {}
    calls.push(String(payload.model || ''))
    callTimes.push(Date.now())
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      id: 'stub-rpm-window',
      object: 'chat.completion',
      choices: [{
        index: 0,
        message: {
          role: 'assistant',
          content: `Bericht.\n\nCONTRACT:\n\`\`\`json\n${contract('RPM-Fenster belegt.')}\n\`\`\``,
        },
        finish_reason: 'stop',
      }],
      usage: { prompt_tokens: 10, completion_tokens: 20 },
    }))
  })
})
await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve))
const stubUrl = `http://127.0.0.1:${stub.address().port}/v1`

async function freePort() {
  const probe = net.createServer()
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const port = probe.address().port
  await new Promise((resolve) => probe.close(resolve))
  return port
}

const json = async (base, route, options = {}) => {
  const response = await fetch(`${base}${route}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  })
  const text = await response.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  return { status: response.status, data }
}

const waitHealth = async (base, tries = 150) => {
  for (let i = 0; i < tries; i += 1) {
    try {
      const health = await fetch(`${base}/api/health`)
      if (health.ok) return true
    // Testaufbau: Fehler absichtlich ignoriert
    } catch {}
    await sleep(120)
  }
  return false
}

const waitJob = async (base, id) => {
  let done = null
  for (let i = 0; i < 200; i += 1) {
    done = await json(base, `/api/jobs/${id}`)
    if (done.data?.state && !['running', 'queued', 'waiting'].includes(done.data.state)) break
    await sleep(120)
  }
  return done.data
}

async function phase({ name, windowMs, capMs, jobs, checks }) {
  const dir = path.join(TMP, name)
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  const port = await freePort()
  const base = `http://127.0.0.1:${port}`
  const env = {
    ...process.env,
    FACTORY_PORT: String(port),
    FACTORY_HOST: '127.0.0.1',
    FACTORY_DATA_DIR: dir,
    FACTORY_DB: path.join(dir, 'factory.db'),
    FACTORY_PROVIDER: 'agnes',
    // Kein Deployment-Alias aus der Umgebung: dieser Fall setzt seine eigenen Keys.
    Agnes: undefined,
    Nvidia: undefined,
    // Auch die Rohnamen muessen weg. Vorher blieb `NVIDIA_API_KEY` aus der
    // Shell stehen: als agnes am Deckel hing, wich der Router auf nvidia aus,
    // und der Job wartete am echten Netzwerk statt am 250-ms-Budget — 24 s
    // `running`, dann Testabbruch. Der Fall prueft das Fenster, nicht das
    // Internet.
    NVIDIA_API_KEY: '',
    NVIDIA_NIM_API_KEY: '',
    OPENROUTER_API_KEY: '',
    AGNES_API_KEY_2: '',
    AGENT_KEYS: '',
    AGENT_KEYS_FILE: '',
    AGNES_API_KEY: 'agnes-rpm-window-fixture',
    AGNES_BASE_URL: stubUrl,
    FACTORY_WORKERS: '1',
    FACTORY_RPM_LIMIT: '1',
    // Testmodus: nur dann darf der Fenster-Schalter das echte 60-s-Fenster
    // verkuerzen. Ohne ihn bleibt der Limiter bei 60000 ms (siehe rpm.window_guard).
    FACTORY_TEST_MODE: '1',
    FACTORY_RPM_WINDOW_MS: String(windowMs),
    FACTORY_HEARTBEAT_MS: '5000',
  }
  if (capMs) env.FACTORY_KEY_WAIT_MS = String(capMs)
  else delete env.FACTORY_KEY_WAIT_MS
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
  try {
    if (!(await waitHealth(base))) throw new Error(`Daemon startet nicht:\n${log.slice(-1500)}`)
    const seeded = await json(base, '/api/config/models', {
      method: 'POST',
      body: JSON.stringify({ provider: 'agnes', model: MODEL, pool: true, weight: 1 }),
    })
    if (seeded.data?.saved !== true) throw new Error(`Pool-Seed fehlgeschlagen: ${JSON.stringify(seeded.data)}`)
    return await checks(base, daemon, log, { windowMs, capMs, jobs })
  } finally {
    daemon.kill('SIGKILL')
    await sleep(150)
  }
}

// Probe ohne Daemon: das aufgeloeste Fenster im Kindprozess. So laesst sich der
// Guard pruefen, ohne 60 s zu warten — und ohne Testmodus-Umgehung.
const ROUTER_URL = pathToFileURL(path.join(ROOT, 'factory', 'lib', 'router.mjs')).href
const probeDir = path.join(TMP, 'probe')

const windowProbe = (extra) => {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `import { rpmWindowMs } from ${JSON.stringify(ROUTER_URL)}; console.log(rpmWindowMs())`], {
    cwd: ROOT,
    encoding: 'utf8',
    env: {
      ...process.env,
      ...extra,
      FACTORY_DATA_DIR: probeDir,
      FACTORY_DB: path.join(probeDir, 'probe.db'),
    },
  })
  const lines = String(result.stdout || '').trim().split('\n').filter(Boolean)
  return { ms: Number(lines[lines.length - 1]), output: `${result.stdout || ''}${result.stderr || ''}` }
}

try {
  await rm(TMP, { recursive: true, force: true })
  await mkdir(probeDir, { recursive: true })

  // Ohne Testmodus ist der Schalter wirkungslos: eine falsch gesetzte Env darf
  // die Provider-Limits nicht real verletzen. Warnung muss sichtbar sein.
  const guarded = windowProbe({ FACTORY_RPM_WINDOW_MS: '2500', FACTORY_TEST_MODE: '', NODE_ENV: 'production' })
  ok(
    'rpm.window_guard',
    guarded.ms === 60000 && /ignoriert/.test(guarded.output),
    `Fenster=${guarded.ms} ms, Warnung=${/ignoriert/.test(guarded.output)}`,
  )

  // Im Testmodus bleibt der Schalter scharf, sonst waere kein Lauf in 2,5 s moeglich.
  const allowed = windowProbe({ FACTORY_RPM_WINDOW_MS: '2500', FACTORY_TEST_MODE: '1' })
  ok('rpm.window_test_override', allowed.ms === 2500, `Fenster=${allowed.ms} ms`)

  // 8000 ms: das Fenster muss sicher groesser sein als der erste Job inklusive
  // Prompt-Montage. Bei 4000 ms war der Rest unter Last null — dann wartet der
  // zweite Job nicht mehr und es gibt kein `routing.key_wait` zu pruefen.
  const WINDOW_MS = 8000

  // Phase 1: Der Slot ist belegt, wird aber innerhalb des Fensters frei. Der
  // Job muss warten und liefern, nicht mit Exit 3 sterben.
  // 4000 ms statt 2500: der erste Job dauert auf diesem Host ~2 s, bei 2500 ms
  // war das Fenster fast abgelaufen und die Wartezeit schrumpfte auf wenige
  // hundert Millisekunden. Das Fenster muss groesser sein als ein Job.
  await phase({
    name: 'window',
    windowMs: WINDOW_MS,
    capMs: null,
    jobs: 2,
    async checks(base) {
      const first = await json(base, '/api/jobs', { method: 'POST', body: JSON.stringify({ role: 'thinker', task: 'rpm: erster Job belegt den einzigen Key.' }) })
      const firstDone = await waitJob(base, first.data.id)
      // `job_kind` wird vom Server mitgeliefert (`jobs`-Tabelle, Default 'work'):
      // der erste Job muss ein normaler Arbeitsjob sein, kein Skill-Outjob.
      // Vorher stand hier `true` — ein Literal, das nie rot werden konnte.
      // Feld heisst im API-Payload `jobKind` (records.mjs mappt `job_kind`
      // dorthin), nicht `job_kind`: erster Lauf war mit dem DB-Spaltennamen
      // rot (`leer`) — Feldname korrigiert, Bedingung bleibt echt.
      ok('rpm.first_job_kind', firstDone?.jobKind === 'work', String(firstDone?.jobKind || 'leer'))
      ok('rpm.first_job_complete', firstDone?.state === 'complete' && firstDone?.exit === 0, `${firstDone?.state}/${firstDone?.exit}`)

      const started = Date.now()
      const second = await json(base, '/api/jobs', { method: 'POST', body: JSON.stringify({ role: 'thinker', task: 'rpm: zweiter Job muss aufs Fenster warten.' }) })
      const secondDone = await waitJob(base, second.data.id)
      const elapsed = Date.now() - started

      ok(
        'rpm.second_job_complete',
        secondDone?.state === 'complete' && secondDone?.exit === 0,
        `${secondDone?.state}/${secondDone?.exit} · ${String(secondDone?.error || '').slice(0, 100)}`,
      )
      ok('rpm.waited_for_window', elapsed >= 1200, `${elapsed} ms`)

      // 2000 statt 400: ein beschaeftigter Daemon schreibt in einem Lauf mehr
      // als 400 Trace-Zeilen; das gesuchte `routing.key_wait` lag dann ausserhalb
      // des Fensters und die Pruefung meldete "kein Ereignis" statt "Rest falsch".
      const trace = await json(base, '/api/trace?limit=2000')
      const waits = (trace.data?.events || []).filter((event) => event.type === 'routing.key_wait' && event.jobId === second.data.id)
      const wait = waits[0]
      // Beweis gegen die alte feste Zahl: 1000 ms waren es vorher, 5000 ms der
      // Deckel. Die Wartezeit ist der REST des Fensters ab dem Moment, in dem
      // der Router den Slot belegt — nicht eine feste Groesse und nicht
      // vorhersagbar: zwischen Slot-Belegung und Modellaufruf liegt die
      // Prompt-Montage, und wie viel davon schon verbraucht ist, haengt am
      // Host. Deshalb prueft diese Zeile die Grenze, die das Fenster setzt,
      // und die beiden alten Konstanten — nicht ein geratenes Zeitband.
      const waitMs = Number(wait?.waitMs || 0)
      ok(
        'rpm.wait_from_window',
        Boolean(wait) && waitMs > 0 && waitMs <= WINDOW_MS + 250 && waitMs !== 5000 && waitMs !== 1000,
        `${JSON.stringify(wait || null).slice(0, 140)} · Fenster ${WINDOW_MS} ms, Rest ${waitMs} ms`,
      )
      ok(
        'rpm.retry_after_reported',
        Boolean(wait) && Number(wait.retryAfterMs) === Number(wait.waitMs) && Number(wait.capMs) >= 60000,
        `retryAfter=${wait?.retryAfterMs} cap=${wait?.capMs}`,
      )
      ok('rpm.no_busy_loop', calls.length === 2, `Stub-Aufrufe=${calls.length} (2 Jobs = 2 Aufrufe)`)
      return true
    },
  })

  // Phase 2: Deckel kleiner als das Fenster. Dann ist Aufgeben richtig — aber
  // mit Exit 3 und Grund, nicht als Haenger und nicht als Codefehler.
  //
  // 300 s statt 5 s: bei 5 s hing der Fall an der Uhr. War der Host langsam,
  // lief der erste Job ueber die Fenstergrenze, der Slot wurde frei und der
  // zweite Job endete `complete` — der Test wurde rot, ohne dass sich das
  // Verhalten geaendert hatte. Ein Fenster, das den Test ueberdauert, macht die
  // Aussage deterministisch; die Zeitrechnung selbst prueft `rpm-clock.mjs`
  // gegen eine injizierte Uhr.
  calls.length = 0
  callTimes.length = 0
  await phase({
    name: 'cap',
    windowMs: 300000,
    capMs: 250,
    jobs: 2,
    async checks(base) {
      const first = await json(base, '/api/jobs', { method: 'POST', body: JSON.stringify({ role: 'thinker', task: 'rpm-cap: erster Job belegt den Key.' }) })
      await waitJob(base, first.data.id)
      const second = await json(base, '/api/jobs', { method: 'POST', body: JSON.stringify({ role: 'thinker', task: 'rpm-cap: Deckel kleiner als Fenster, muss mit Grund scheitern.' }) })
      const done = await waitJob(base, second.data.id)
      ok(
        'rpm.cap_exit_3',
        done?.state === 'failed' && done?.exit === 3,
        `${done?.state}/${done?.exit} · ${String(done?.error || '').slice(0, 120)}`,
      )
      ok(
        'rpm.cap_reason',
        /Schluessel|gesperrt|keys_busy/i.test(String(done?.error || '')),
        String(done?.error || '').slice(0, 140),
      )
      const trace = await json(base, '/api/trace?limit=400')
      const wait = (trace.data?.events || []).find((event) => event.type === 'routing.key_wait' && event.jobId === second.data.id)
      ok(
        'rpm.cap_binds',
        // Der Deckel bindet, weil das Restfenster groesser ist als er: genau
        // dann ist Aufgeben richtig. Die alte Zahl `>= 1000` war eine Annahme
        // ueber den Rest des 5000-ms-Fensters — hier waren es unter Last 536 ms.
        Boolean(wait) && Number(wait.waitMs) <= 250 && Number(wait.retryAfterMs) > 250,
        JSON.stringify(wait || null).slice(0, 220),
      )
      return true
    },
  })
} catch (error) {
  failed += 1
  console.log(`FAIL  rpm.lauf — ${error.message}`)
} finally {
  await new Promise((resolve) => stub.close(resolve))
  await rm(TMP, { recursive: true, force: true })
}

if (failed) {
  console.log(`${failed} Pruefung(en) rot`)
  process.exit(1)
}
console.log('RPM-Window-Pruefungen gruen (Wartezeit aus dem Fenster, Deckel endet mit Grund)')
