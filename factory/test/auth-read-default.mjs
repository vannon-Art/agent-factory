// Leserecht als Standard. Vorher schuetzte eine Aufzaehlung einzelner
// Leserouten; zwoelf GET-Routen antworteten auf einer exponierten Bindung ohne
// Token mit 200 (status, missions, releases, patches, providers, workspaces,
// board, routing, model-scores, capabilities, agents, runs). Diese Suite haelt
// die Umkehrung fest: Token fuer JEDE /api-Route, zwei benannte Ausnahmen.
//
// Die Route-Liste ist explizit, weil es keine zentrale Route-Tabelle gibt: die
// Handler liegen als if-Ketten in server/routes/{system,agents,flow,github}.mjs.
// Wer dort eine GET-Route ergaenzt, ergaenzt sie hier. Ein unbekannter Pfad
// unter /api wird zusaetzlich geprueft - die Wand steht vor dem Routing.
import path from 'node:path'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.auth-read')
const TOKEN = 'test-token-read-default'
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

// Ein Timeout ist kein 403: die Wand hat durchgelassen, nur der Handler
// braucht Daten (GitHub, Provider). Fuer die Auth-Frage zaehlt genau das.
const call = async (url, headers = {}, ms = 8000) => {
  try {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(ms) })
    const body = await response.text().catch(() => '')
    let code = null
    // Testaufbau: Fehler absichtlich ignoriert
    try { code = JSON.parse(body)?.code || null } catch {}
    return { status: response.status, body, code }
  } catch (error) {
    return { status: 0, body: error.message, code: null }
  }
}

// Die Wand wirft `forbidden` (403). Ein Handler darf ebenfalls 401 sagen —
// `/api/github/repos` tut das mit `github_unauthorized`, wenn kein Konto
// verbunden ist. Ein Test, der jeden 401 als Wand liest, beschuldigt den
// Konnektor. Unterschieden wird am Code, nicht an der Zahl allein.
const refusedByGate = (result) => result.status === 403 && result.code === 'forbidden'

// GET-Routen aus den vier Route-Modulen. IDs sind absichtlich unbekannt:
// die Auth-Wand steht vor dem Handler, der Handler darf danach 404 sagen.
const GET_ROUTES = [
  '/api/status',
  '/api/runs',
  '/api/workspaces',
  '/api/workspaces/browse',
  '/api/routing',
  '/api/model-scores',
  '/api/pool',
  '/api/capabilities',
  '/api/sessions',
  '/api/sessions/unbekannt',
  '/api/sessions/unbekannt/messages',
  '/api/sessions/unbekannt/report',
  '/api/sessions/retention',
  '/api/guild',
  '/api/relation',
  '/api/progression',
  '/api/skills/activations',
  '/api/trace',
  '/api/events',
  '/api/config',
  '/api/permissions',
  '/api/reasoning',
  '/api/contract-requests',
  '/api/jobs',
  '/api/jobs/unbekannt',
  '/api/missions',
  '/api/missions/unbekannt',
  '/api/releases',
  '/api/releases/config',
  '/api/releases/unbekannt',
  '/api/patches',
  '/api/compressions/unbekannt',
  '/api/agents',
  '/api/agents/unbekannt/progression',
  '/api/roles',
  '/api/board',
  '/api/identities',
  '/api/identities/unbekannt/pool',
  '/api/github/status',
  '/api/github/repos',
  '/api/github/repos/unbekannt/overview',
  '/api/github/repos/unbekannt/integration/latest',
  '/api/github/integration/unbekannt',
  '/api/github/worktrees/unbekannt',
  '/api/github/issues?repo=route/repo',
  '/api/github/issues/7?repo=route/repo',
]

// Oeffentlich per Regel, nicht per Zufall: Healthcheck und OAuth-Callback.
const PUBLIC_ROUTES = ['/api/health', '/api/github/oauth/callback']

const env = {
  ...process.env,
  FACTORY_PORT: '',
  FACTORY_DB: `${TMP}/factory.db`,
  FACTORY_DATA_DIR: TMP,
  FACTORY_PROVIDER: 'agnes',
  FACTORY_RPM_LIMIT: '100',
  FACTORY_WORKERS: '1',
  FACTORY_HOST: '0.0.0.0',
  FACTORY_TOKEN: TOKEN,
  AGENT_KEYS: '',
  AGENT_KEYS_FILE: '',
  AGNES_API_KEY: '',
  AGNES_API_KEYS: '',
}
delete env.FACTORY_MODEL
delete env.FACTORY_BASE_URL
delete env.FACTORY_API_KEY
delete env.FACTORY_ROUTE_STRATEGY
delete env.FACTORY_ALLOW_INSECURE_BIND
delete env.FACTORY_TOKEN_REQUIRED

await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })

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

try {
  let up = false
  for (let i = 0; i < 150; i += 1) {
    const { status } = await call(`${base}/api/health`, {}, 800)
    if (status === 200) { up = true; break }
    await sleep(100)
  }
  ok('read.daemon_health', up, `port ${PORT}`)
  if (!up) throw new Error(`Daemon startet nicht:\n${log.slice(-1200)}`)

  // Health bleibt frei - sonst gibt es keinen Healthcheck und kein Start-Warten.
  for (const route of PUBLIC_ROUTES) {
    const { status } = await call(`${base}${route}`)
    ok(`read.public${route}`, status !== 401 && status !== 403, `status=${status}`)
  }

  // Die Wand steht vor dem Routing: ein unbekannter /api-Pfad braucht den Token.
  const unknownAnon = await call(`${base}/api/gibt-es-nicht`)
  const unknownAuthed = await call(`${base}/api/gibt-es-nicht`, { Authorization: `Bearer ${TOKEN}` })
  ok('read.unknown_api_path_requires_token', refusedByGate(unknownAnon) && unknownAuthed.status === 404,
    `anon=${unknownAnon.status}/${unknownAnon.code} authed=${unknownAuthed.status}`)

  // Jede registrierte GET-Route: ohne Token zu, mit Token durch.
  const openAnon = []
  const closedAuthed = []
  for (const route of GET_ROUTES) {
    const anon = await call(`${base}${route}`)
    const authed = await call(`${base}${route}`, { Authorization: `Bearer ${TOKEN}` })
    const anonClosed = refusedByGate(anon) || anon.status === 401
    const authedOpen = !refusedByGate(authed)
    if (!anonClosed) openAnon.push(`${route}=${anon.status}`)
    if (!authedOpen) closedAuthed.push(`${route}=${authed.status}/${authed.code}`)
  }
  ok('read.routes_require_token', openAnon.length === 0,
    openAnon.length ? `ohne Token offen: ${openAnon.join(', ')}` : `${GET_ROUTES.length} Routen zu`)
  ok('read.routes_open_with_token', closedAuthed.length === 0,
    closedAuthed.length ? `mit Token zu: ${closedAuthed.join(', ')}` : `${GET_ROUTES.length} Routen auf`)

  // Die zwei im Auftrag genannten Routen einzeln, damit ein Fehler einen Namen hat.
  ok('read.jobs_detail', refusedByGate(await call(`${base}/api/jobs/unbekannt`)), 'ohne Token zu')
  ok('read.session_report', refusedByGate(await call(`${base}/api/sessions/unbekannt/report`)), 'ohne Token zu')

  ok('read.token_not_logged', !log.includes(TOKEN), 'Token steht nicht im Log')
} catch (error) {
  failed += 1
  console.log(`FAIL  read.setup — ${error.message}`)
} finally {
  daemon.kill('SIGKILL')
  await sleep(200)
  await rm(TMP, { recursive: true, force: true })
}

if (failed) {
  console.log(`Leserecht-Pruefungen rot: ${failed}`)
  process.exit(1)
}
console.log(`Leserecht-Pruefungen gruen (${GET_ROUTES.length} GET-Routen, 2 Ausnahmen)`)
