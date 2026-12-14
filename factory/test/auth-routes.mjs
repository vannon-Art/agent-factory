// Auth-Pflicht fuer mutierende Routen. Vorher schuetzte nur der Same-Origin-
// Guard, und der steigt ohne Origin-Header sofort aus: `curl` auf denselben
// Host schrieb Sessions, Jobs, Releases und Keys ohne jede Pruefung. Geprueft
// wird beides: Token greift (exponierter Bind) und Loopback bleibt bedienbar.
import path from 'node:path'
import net from 'node:net'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.auth-routes')
const TOKEN = 'test-token-nur-fuer-diese-suite'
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

const call = async (url, options = {}) => {
  const response = await fetch(url, options)
  const body = await response.json().catch(() => ({}))
  return { status: response.status, body }
}

const baseEnv = () => {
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
  }
  delete env.FACTORY_MODEL
  delete env.FACTORY_BASE_URL
  delete env.FACTORY_API_KEY
  delete env.FACTORY_ROUTE_STRATEGY
  delete env.FACTORY_TOKEN
  delete env.FACTORY_ALLOW_INSECURE_BIND
  return env
}

const logs = new Map()
const startDaemon = (name, env) => {
  const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const state = { daemon, log: '', exited: null }
  daemon.stdout.on('data', (chunk) => (state.log += chunk))
  daemon.stderr.on('data', (chunk) => (state.log += chunk))
  daemon.on('exit', (code) => (state.exited = code))
  logs.set(name, state)
  return state
}

const waitHealth = async (base) => {
  for (let i = 0; i < 120; i++) {
    try {
      const { status } = await call(`${base}/api/health`)
      if (status === 200) return true
    // Testaufbau: Fehler absichtlich ignoriert
    } catch {}
    await sleep(100)
  }
  return false
}

const stopAll = () => {
  for (const state of logs.values()) {
    if (state.exited === null) state.daemon.kill('SIGKILL')
  }
}

await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })

const sessions = (base, headers = {}) => call(`${base}/api/sessions`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify({ name: 'auth-probe', project: 'factory' }),
})

// 1. Exponierter Bind ohne Token: Start verweigert.
const refusedPort = await freePort()
const refused = startDaemon('refused', {
  ...baseEnv(),
  FACTORY_HOST: '0.0.0.0',
  FACTORY_PORT: String(refusedPort),
})
// Warten, bis das Kind den Start verweigert hat: die Zusage ist "Exit ungleich 0",
// nicht "innerhalb von 6 s". Unter Last braucht ein Node-Kind auf OneDrive
// allein fuer die Modulaufladung laenger als die alten 6 s.
for (let i = 0; i < 600 && refused.exited === null; i++) await sleep(100)
ok('auth.bind_without_token_refused', refused.exited !== null && refused.exited !== 0,
  `exit=${refused.exited} · ${refused.log.trim().split('\n').pop() || ''}`)
ok('auth.refusal_names_token', /FACTORY_TOKEN/.test(refused.log),
  refused.log.trim().split('\n').pop() || 'keine Meldung')

// 2. Exponierter Bind mit Token.
const PORT = await freePort()
const base = `http://127.0.0.1:${PORT}`
const exposed = startDaemon('exposed', {
  ...baseEnv(),
  FACTORY_HOST: '0.0.0.0',
  FACTORY_PORT: String(PORT),
  FACTORY_TOKEN: TOKEN,
})
ok('auth.health_without_token', await waitHealth(base).then(async (up) => up && (await call(`${base}/api/health`)).status === 200), 'GET bleibt frei')

const anonymous = await sessions(base)
ok('auth.write_without_token_403', anonymous.status === 403, `status=${anonymous.status} · ${anonymous.body.error || ''}`)

const wrong = await sessions(base, { Authorization: 'Bearer falsch' })
ok('auth.wrong_token_403', wrong.status === 403, `status=${wrong.status}`)

const bearer = await sessions(base, { Authorization: `Bearer ${TOKEN}` })
ok('auth.bearer_accepted', bearer.status === 200 || bearer.status === 201,
  `status=${bearer.status} · id=${String(bearer.body.id || '').slice(-6)}`)

const header = await sessions(base, { 'x-factory-token': TOKEN })
ok('auth.header_token_accepted', header.status === 200 || header.status === 201,
  `status=${header.status} · id=${String(header.body.id || '').slice(-6)}`)

// Der Lese-Token gilt seit dem 09.12.2026 fuer jede /api-Route, also auch fuer
// die Liste selbst. Die Aussage bleibt: zwei Schreibvorgaenge, zwei Sessions.
const listed = await call(`${base}/api/sessions`, { headers: { Authorization: `Bearer ${TOKEN}` } })
const created = (listed.body.sessions || []).filter((entry) => entry.name === 'auth-probe').length
ok('auth.denied_writes_not_persisted', created === 2, `sessions=${created} (2 erwartet: Bearer + Header)`)

ok('auth.token_not_logged', !exposed.log.includes(TOKEN), 'Token steht nicht im Log')

// 2c. Lesen ist nicht automatisch harmlos: /api/trace traegt Provider-Fehler-
// texte, /api/config die Key-Namen. Auf exponierter Bindung sind beide zu.
const traceAnon = await call(`${base}/api/trace?limit=5`)
const traceAuthed = await call(`${base}/api/trace?limit=5`, { headers: { Authorization: `Bearer ${TOKEN}` } })
ok('auth.trace_read_requires_token', traceAnon.status === 403 && traceAuthed.status === 200,
  `anon=${traceAnon.status} authed=${traceAuthed.status}`)

const eventsAnonResponse = await fetch(`${base}/api/events`)
const eventsAnonStatus = eventsAnonResponse.status
await eventsAnonResponse.body?.cancel().catch(() => {})
const eventsAuthedResponse = await fetch(`${base}/api/events`, {
  headers: { Authorization: `Bearer ${TOKEN}` },
})
const eventsAuthedStatus = eventsAuthedResponse.status
await eventsAuthedResponse.body?.cancel().catch(() => {})
ok('auth.events_read_requires_token', eventsAnonStatus === 403 && eventsAuthedStatus === 200,
  `anon=${eventsAnonStatus} authed=${eventsAuthedStatus}`)

const configAnon = await call(`${base}/api/config`)
const configAuthed = await call(`${base}/api/config`, { headers: { Authorization: `Bearer ${TOKEN}` } })
ok('auth.config_read_requires_token', configAnon.status === 403 && configAuthed.status === 200,
  `anon=${configAnon.status} authed=${configAuthed.status}`)

// 2d. Ein zu grosser Body ist ein Clientfehler (413), kein Serverfehler (500).
const huge = await call(`${base}/api/jobs`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
  body: JSON.stringify({ task: 'x'.repeat(1_100_000), role: 'editor' }),
})
ok('auth.body_too_large_413', huge.status === 413, `status=${huge.status} · ${huge.body.error || ''}`)

// 2b. Wildcard ist keine Origin. Mit gueltigem Token, damit der 403 aus dem
// Origin-Guard kommt und nicht aus der Token-Pruefung.
const wildcardOrigin = await sessions(base, {
  Authorization: `Bearer ${TOKEN}`,
  Origin: `http://0.0.0.0:${PORT}`,
})
ok('auth.wildcard_origin_rejected', wildcardOrigin.status === 403,
  `status=${wildcardOrigin.status} · ${wildcardOrigin.body.error || ''}`)

const loopbackOrigin = await sessions(base, {
  Authorization: `Bearer ${TOKEN}`,
  Origin: `http://127.0.0.1:${PORT}`,
})
ok('auth.loopback_origin_accepted', loopbackOrigin.status === 200 || loopbackOrigin.status === 201,
  `status=${loopbackOrigin.status}`)

// 3. Loopback ohne Token: Regression, lokale UI und Tests bleiben bedienbar.
const loopPort = await freePort()
const loopBase = `http://127.0.0.1:${loopPort}`
startDaemon('loopback', {
  ...baseEnv(),
  FACTORY_DB: `${TMP}/loopback.db`,
  FACTORY_HOST: '127.0.0.1',
  FACTORY_PORT: String(loopPort),
})
const loopUp = await waitHealth(loopBase)
const loopWrite = loopUp ? await sessions(loopBase) : { status: 0 }
ok('auth.loopback_without_token_ok', loopWrite.status === 200 || loopWrite.status === 201,
  `status=${loopWrite.status}`)

// 4. Loopback MIT gesetztem Token, aber ohne FACTORY_TOKEN_REQUIRED: die UI
// sendet keinen Token, darf also nicht ausgesperrt werden.
const uiPort = await freePort()
const uiBase = `http://127.0.0.1:${uiPort}`
startDaemon('loopback-token', {
  ...baseEnv(),
  FACTORY_DB: `${TMP}/loopback-token.db`,
  FACTORY_HOST: '127.0.0.1',
  FACTORY_PORT: String(uiPort),
  FACTORY_TOKEN: TOKEN,
})
const uiUp = await waitHealth(uiBase)
const uiWrite = uiUp ? await sessions(uiBase) : { status: 0 }
ok('auth.loopback_token_does_not_lock_ui', uiWrite.status === 200 || uiWrite.status === 201,
  `status=${uiWrite.status}`)

// 5. Und die Gegenprobe: wer den Token lokal erzwingen will, kann es.
const strictPort = await freePort()
const strictBase = `http://127.0.0.1:${strictPort}`
startDaemon('loopback-strict', {
  ...baseEnv(),
  FACTORY_DB: `${TMP}/loopback-strict.db`,
  FACTORY_HOST: '127.0.0.1',
  FACTORY_PORT: String(strictPort),
  FACTORY_TOKEN: TOKEN,
  FACTORY_TOKEN_REQUIRED: '1',
})
const strictUp = await waitHealth(strictBase)
const strictAnon = strictUp ? await sessions(strictBase) : { status: 0 }
const strictAuthed = strictUp ? await sessions(strictBase, { Authorization: `Bearer ${TOKEN}` }) : { status: 0 }
ok('auth.token_required_switch', strictAnon.status === 403 && (strictAuthed.status === 200 || strictAuthed.status === 201),
  `anon=${strictAnon.status} authed=${strictAuthed.status}`)

// 6. Host-Guard: ein GET traegt keinen Origin, ein curl auch nicht. Deshalb
// wird der Host-Header gegen die Bindung geprueft. Erlaubte Namen bleiben
// bedienbar (auch ohne Origin), fremde Namen und Wildcards fallen mit 403.
const rawGet = (port, path, host) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, path, method: 'GET', headers: { Host: host } }, (res) => {
    let body = ''
    res.on('data', (chunk) => (body += chunk))
    res.on('end', () => resolve({ status: res.statusCode, body }))
  })
  req.on('error', reject)
  req.end()
})
const ownHost = loopUp ? await rawGet(loopPort, '/api/sessions', `127.0.0.1:${loopPort}`) : { status: 0, body: '' }
ok('host.allowed_accepted', ownHost.status === 200, `status=${ownHost.status} ohne Origin`)
const localHost = loopUp ? await rawGet(loopPort, '/api/sessions', `localhost:${loopPort}`) : { status: 0, body: '' }
ok('host.localhost_accepted', localHost.status === 200, `status=${localHost.status}`)
const foreignHost = loopUp ? await rawGet(loopPort, '/api/sessions', `evil.example:${loopPort}`) : { status: 0, body: '' }
ok('host.foreign_forbidden', foreignHost.status === 403 && /Host nicht erlaubt/.test(foreignHost.body),
  `status=${foreignHost.status} · ${String(foreignHost.body).slice(0, 120)}`)
const wildcardHost = loopUp ? await rawGet(loopPort, '/api/sessions', `0.0.0.0:${loopPort}`) : { status: 0, body: '' }
ok('host.wildcard_forbidden', wildcardHost.status === 403, `status=${wildcardHost.status}`)

stopAll()
await sleep(200)
await rm(TMP, { recursive: true, force: true })

if (failed) {
  console.log(`Auth-Pruefungen rot: ${failed}`)
  process.exit(1)
}
console.log('Auth-Pruefungen gruen (Token greift, Loopback bleibt offen)')
