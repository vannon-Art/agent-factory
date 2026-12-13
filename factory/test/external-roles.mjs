// Externe Rollen: erreichbar als Auftrag, nie als Kind-Job.
//
// `gate`, `preflight`, `post-commit` und `publish` brauchen ein externes
// Protokoll und stehen nicht im Baum (`EXTERNAL_ROLES`). Bisher war das eine
// Aussage in einer Doku. Diese Suite belegt beide Haelften:
//
//   - `factory_enqueue` (MCP) und `POST /api/jobs` (dieselbe Tuer) nehmen die
//     Rolle an: sie existiert als Rollendatei.
//   - `dispatch_job` weist sie als Kind ab: der Manager darf sie nicht rufen.
//   - Eine Rolle ohne Datei wird oben abgewiesen, sonst waere "extern heisst
//     kein Kind-Job" nicht von "jede Zeichenkette ist eine Rolle" zu trennen.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const DATA = mkdtempSync(path.join(os.tmpdir(), 'factory-external-'))
process.env.FACTORY_DATA_DIR = DATA
process.env.FACTORY_DB = path.join(DATA, 'factory.db')

const { readdirSync } = await import('node:fs')
const { EXTERNAL_ROLES, HIERARCHY } = await import('../lib/domain/hierarchy.mjs')
const { dispatchJobs } = await import('../lib/dispatch.mjs')
const { startDaemon } = await import('./daemon-fixture.mjs')
// `dispatch.mjs` zieht `lib/db.mjs` und damit die eigene Verbindung auf
// `FACTORY_DB` in diesem Temp-Baum. Windows laesst ein Verzeichnis mit offener
// Datei nicht loeschen; ohne `closeDb()` endet die Suite nach 9 gruenen
// Pruefungen mit EPERM im Aufraeumen (auf POSIX faellt das nicht auf).
const { closeDb } = await import('../lib/db.mjs')

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const roleFiles = readdirSync(path.join(ROOT, 'factory', 'roles'))
  .filter((name) => name.endsWith('.txt'))
  .map((name) => name.slice(0, -4))
const reachable = new Set([...Object.keys(HIERARCHY), ...Object.values(HIERARCHY).flat()])
const external = Object.keys(EXTERNAL_ROLES)

ok('external.roles_have_files',
  external.length === 4 && external.every((role) => roleFiles.includes(role)),
  `${external.length}: ${external.join(', ')}`)

ok('external.no_manager',
  external.every((role) => !reachable.has(role)),
  `im Baum: ${external.filter((role) => reachable.has(role)).join(', ') || 'keine'}`)

// Der Kind-Pfad ist rein: `dispatchJobs` validiert vor jeder DB-Operation.
for (const role of external) {
  let message = ''
  try {
    await dispatchJobs({ role: 'team-lead', jobId: 'parent-x' }, { role, task: 'Gate laufen', acceptance: 'Gate-Protokoll liegt vor' })
  } catch (error) {
    message = String(error?.message || '')
  }
  ok(`external.child_refused.${role}`,
    message.includes(`darf nicht an ${role} delegieren`),
    message || 'Delegation passierte')
}

// Jetzt die echte Tuer. Der Daemon laeuft auf einem freien Port mit eigener DB.
const daemon = await startDaemon({ root: ROOT, dataDir: DATA, name: 'external' })
const post = async (route, body) => {
  const res = await fetch(`${daemon.base}${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  })
  return { status: res.status, body: await res.json().catch(() => ({})) }
}

// `factory_enqueue` ist ein MCP-Werkzeug und postet genau auf `/api/jobs`.
async function mcpCall(name, args) {
  const child = spawn(process.execPath, [path.join(ROOT, 'factory', 'mcp.mjs')], {
    cwd: ROOT,
    env: {
      ...process.env,
      FACTORY_PORT: String(daemon.port),
      FACTORY_HOST: '127.0.0.1',
      FACTORY_NO_AUTOSTART: '1',
      FACTORY_TOKEN: '',
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  let buffer = ''
  const out = []
  child.stdout.on('data', (chunk) => {
    buffer += String(chunk)
    let idx = buffer.indexOf('\n')
    while (idx !== -1) {
      const line = buffer.slice(0, idx).trim()
      buffer = buffer.slice(idx + 1)
      if (line) out.push(line)
      idx = buffer.indexOf('\n')
    }
  })
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {} } })}\n`)
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } })}\n`)
  const deadline = Date.now() + 20000
  while (out.length < 2 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 25))
  child.kill('SIGTERM')
  await new Promise((resolve) => child.once('exit', resolve))
  const reply = out.map((line) => { try { return JSON.parse(line) } catch { return null } }).find((msg) => msg?.id === 2)
  const text = reply?.result?.content?.[0]?.text
  let parsed = null
  // Testaufbau: Fehler absichtlich ignoriert
  try { parsed = JSON.parse(text) } catch {}
  return { raw: text || '', parsed, isError: Boolean(reply?.result?.isError) }
}

try {
  await daemon.ready()

  const httpGate = await post('/api/jobs', { role: 'gate', task: 'Endabnahme gegen externes Gate-Protokoll' })
  const gateJob = httpGate.body?.job || httpGate.body
  ok('external.enqueue_http_top_level',
    httpGate.status === 202 && gateJob?.role === 'gate',
    `HTTP ${httpGate.status} · role=${gateJob?.role}`)

  const mcp = await mcpCall('factory_enqueue', { role: 'preflight', task: 'Rechte-Preflight mit externem Rechtemodell' })
  const mcpJob = mcp.parsed?.job || mcp.parsed
  ok('external.enqueue_mcp_top_level',
    !mcp.isError && mcpJob?.role === 'preflight',
    `isError=${mcp.isError} · role=${mcpJob?.role} · ${String(mcp.raw).slice(0, 120)}`)

  const ghost = await post('/api/jobs', { role: 'ghost', task: 'Rolle ohne Datei' })
  ok('external.enqueue_refuses_unknown_role',
    ghost.status === 400 && ghost.body?.feld === 'role' && String(ghost.body?.error || '').includes('ghost'),
    `HTTP ${ghost.status} · ${JSON.stringify(ghost.body).slice(0, 160)}`)
} finally {
  await daemon.stop()
  closeDb()
  // Restliche Griffe des beendeten Daemons gibt Windows verzoegert frei; die
  // Wiederholung ist derselbe Griff wie in `session-lifecycle.mjs`.
  rmSync(DATA, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}

if (failed) {
  console.error(`${failed} Pruefung(en) zu externen Rollen rot`)
  process.exit(1)
}
console.log('Externe Rollen: als Auftrag erreichbar, als Kind-Job abgewiesen')
