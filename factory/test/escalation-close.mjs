// Eskalationen: entstehen, lesbar, schliessbar, idempotent. Der Fall lief
// vorher nur durch `resolveEscalation` im Test; im Betrieb gab es keinen
// Aufrufer. Hier laeuft der echte Daemon auf einer eigenen DB und eigenen Port.
import net from 'node:net'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.escalation-close-test')
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
const DB = path.join(TMP, 'factory.db')
process.env.FACTORY_DATA_DIR = TMP
process.env.FACTORY_DB = DB

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// 1. Der Fall entsteht ueber den einzigen Schreiber, bevor der Daemon startet.
// So teilen sich Test und Server keine offene Verbindung.
const { escalate } = await import('../lib/escalations.mjs')
const { get, closeDb } = await import('../lib/db.mjs')
const created = escalate({
  missionId: 'mission-escalation-close',
  jobId: 'job-escalation-close',
  cause: 'escalation_close_probe',
  evidence: JSON.stringify({ probe: 'close' }),
  severity: 'high',
  owner: 'orchestrator',
  nextAction: 'Fall pruefen und schliessen',
})
const caseId = created.escalation?.id
const openRow = get('SELECT state, created_at, resolved_at FROM escalations WHERE id = ?', caseId)
ok('escalation.created',
  created.created === true && openRow?.state === 'open' && openRow?.resolved_at === null,
  `${caseId}/${openRow?.state}`)
closeDb()

// 2. Daemon auf freiem Port, eigene DB.
const freePort = async () => {
  const probe = net.createServer()
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const port = probe.address().port
  await new Promise((resolve) => probe.close(resolve))
  return port
}
const port = await freePort()
const base = `http://127.0.0.1:${port}`
const serverEnv = {
  ...process.env,
  FACTORY_PORT: String(port),
  FACTORY_DB: DB,
  FACTORY_DATA_DIR: TMP,
  FACTORY_PROVIDER: 'agnes',
  FACTORY_WORKERS: '0',
  AGENT_KEYS: '',
  AGENT_KEYS_FILE: '',
  AGNES_API_KEY: '',
  AGNES_API_KEYS: '',
}
for (const key of ['FACTORY_MODEL', 'FACTORY_BASE_URL', 'FACTORY_API_KEY', 'FACTORY_TOKEN']) delete serverEnv[key]
const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
  cwd: ROOT,
  env: serverEnv,
  stdio: ['ignore', 'pipe', 'pipe'],
})
let log = ''
daemon.stdout.on('data', (chunk) => (log += chunk))
daemon.stderr.on('data', (chunk) => (log += chunk))

const call = async (url, options = {}) => {
  const response = await fetch(base + url, options)
  const text = await response.text()
  let body = {}
  // Testaufbau: Fehler absichtlich ignoriert
  try { body = JSON.parse(text) } catch {}
  return { status: response.status, body, text }
}
const post = (url, body) => call(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: base },
  body: JSON.stringify(body || {}),
})

try {
  let up = false
  for (let i = 0; i < 100; i += 1) {
    // Testaufbau: Fehler absichtlich ignoriert
    try { if ((await fetch(`${base}/api/health`)).ok) { up = true; break } } catch {}
    await sleep(100)
  }
  if (!up) console.log('SERVERLOG\n' + log.slice(-2000))
  ok('escalation.server_up', up, up ? `port ${port}` : log.slice(-400))

  const open = await call('/api/escalations?state=open')
  ok('escalation.read_reachable',
    open.status === 200 && open.body.escalations?.some((row) => row.id === caseId),
    `status=${open.status} n=${open.body.escalations?.length ?? '?'}`)

  const first = await post(`/api/escalations/${encodeURIComponent(caseId)}/resolve`, { resolvedBy: 'test' })
  ok('escalation.closed_by_route',
    first.status === 200 && first.body.changed === true &&
    first.body.escalation?.state === 'resolved' && Boolean(first.body.escalation?.resolvedAt),
    JSON.stringify({ status: first.status, changed: first.body.changed, state: first.body.escalation?.state, resolvedAt: first.body.escalation?.resolvedAt }))
  ok('escalation.timestamps_stable',
    first.body.escalation?.createdAt === created.escalation?.createdAt &&
    Date.parse(first.body.escalation?.resolvedAt || '') >= Date.parse(created.escalation?.createdAt || ''),
    JSON.stringify({ created: first.body.escalation?.createdAt, resolved: first.body.escalation?.resolvedAt }))

  const again = await post(`/api/escalations/${encodeURIComponent(caseId)}/resolve`, { resolvedBy: 'test' })
  ok('escalation.close_idempotent',
    again.status === 200 && again.body.changed === false &&
    again.body.escalation?.state === 'resolved' &&
    again.body.escalation?.resolvedAt === first.body.escalation?.resolvedAt,
    JSON.stringify({ changed: again.body.changed, resolvedAt: again.body.escalation?.resolvedAt }))

  const stillOpen = await call('/api/escalations?state=open')
  const all = await call('/api/escalations?state=all')
  ok('escalation.leaves_open_list',
    stillOpen.status === 200 && !stillOpen.body.escalations?.some((row) => row.id === caseId) &&
    all.body.escalations?.some((row) => row.id === caseId && row.state === 'resolved'),
    `offen=${stillOpen.body.escalations?.length ?? '?'} alle=${all.body.escalations?.length ?? '?'}`)

  const unknown = await post('/api/escalations/esc-gibt-es-nicht/resolve', {})
  ok('escalation.unknown_404', unknown.status === 404, `status=${unknown.status}`)

  // Eine fremde Origin darf den Fall nicht schliessen. Ohne Origin-Header ist
  // die lokale UI erlaubt (requireSameOrigin ist dann ein No-op).
  const foreign = await call(`/api/escalations/${encodeURIComponent(caseId)}/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://evil.example' },
    body: '{}',
  })
  ok('escalation.write_needs_same_origin', foreign.status === 403, `status=${foreign.status}`)
} finally {
  daemon.kill()
  await sleep(300)
}

console.log(`\nEskalationen schliessen: ${failed ? failed + ' FAIL' : 'gruen'}`)
await rm(TMP, { recursive: true, force: true })
process.exit(failed ? 1 : 0)
