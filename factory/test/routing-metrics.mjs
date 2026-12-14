// Die drei P0-Kennzahlen muessen dort stehen, wo die Routing-Entscheidung
// passiert: in /api/routing und in der UI. Geprueft wird die ehrliche Kette:
// ohne Datenbank `null` + `samples: 0` + Level `unknown`, mit Daten ein echter
// Wert aus derselben Rechnung wie report-weights (Regret, Reject-Rate,
// Kontextverlust aus den Digest-Events).
import path from 'node:path'
import net from 'node:net'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.routing-metrics')
const DB = `${TMP}/factory.db`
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
  FACTORY_DB: DB,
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
  ok('metrics.daemon_health', healthy, `port ${PORT}`)
  if (!healthy) throw new Error(`Daemon startet nicht:\n${log.slice(-1200)}`)

  const empty = await json(`${base}/api/routing`)
  const emptyMetrics = empty.metrics || {}
  ok('metrics.fields', ['routeRegret', 'contractRejectRate', 'contextLossRate'].every((key) => emptyMetrics[key]),
    Object.keys(emptyMetrics).join(', '))
  ok('metrics.empty_null',
    emptyMetrics.routeRegret?.value === null &&
      emptyMetrics.contractRejectRate?.value === null &&
      emptyMetrics.contextLossRate?.value === null,
    JSON.stringify({ regret: emptyMetrics.routeRegret?.value, reject: emptyMetrics.contractRejectRate?.value, loss: emptyMetrics.contextLossRate?.value }))
  ok('metrics.empty_samples',
    emptyMetrics.routeRegret?.samples === 0 &&
      emptyMetrics.contractRejectRate?.samples === 0 &&
      emptyMetrics.contextLossRate?.samples === 0 &&
      emptyMetrics.contextLossRate?.level === 'unknown',
    JSON.stringify(emptyMetrics.contextLossRate))

  // Direkt in die Test-DB: Jobs mit Contract-Reject, ein Routing-Event mit
  // halbem Score liegen lassen, zwei Digests mit 6 Notizen und 4 Verdraengten.
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(DB)
  const stamp = new Date().toISOString()
  db.exec('PRAGMA busy_timeout = 5000')
  const insertJob = db.prepare('INSERT INTO jobs (id, role, task, state, status, exit, error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  insertJob.run('job-metric-1', 'thinker', 'a', 'failed', 'invalid_contract', 95, 'CONTRACT-Block fehlt', stamp)
  insertJob.run('job-metric-2', 'thinker', 'b', 'failed', 'invalid_contract', 95, 'CONTRACT-Block fehlt', stamp)
  insertJob.run('job-metric-3', 'thinker', 'c', 'complete', 'complete', 0, null, stamp)
  const insertEvent = db.prepare('INSERT INTO events (at, type, data) VALUES (?, ?, ?)')
  insertEvent.run(stamp, 'routing.model', JSON.stringify({ provider: 'agnes', model: 'stub', score: 1, alternatives: [{ score: 2 }], jobId: 'job-metric-3' }))
  insertEvent.run(stamp, 'session.digest', JSON.stringify({ sessionId: 's1', jobId: 'job-metric-1', notes: 6, dropped: 4, droppedHigh: 2, bytes: 100, budget: 512 }))
  insertEvent.run(stamp, 'session.digest', JSON.stringify({ sessionId: 's1', jobId: 'job-metric-2', notes: 0, dropped: 0, droppedHigh: 0, bytes: 10, budget: 512 }))
  db.close()

  // Der Snapshot cached 3 s; warten ist ehrlicher als den Cache zu umgehen.
  await sleep(3300)
  const filled = await json(`${base}/api/routing`)
  const m = filled.metrics || {}
  ok('metrics.regret', m.routeRegret?.value === 0.5 && m.routeRegret?.samples === 1 && m.routeRegret?.level === 'fail',
    JSON.stringify(m.routeRegret))
  ok('metrics.rejects', m.contractRejectRate?.value === 0.6667 && m.contractRejectRate?.samples === 3 && m.contractRejectRate?.level === 'fail',
    JSON.stringify(m.contractRejectRate))
  ok('metrics.context_loss', m.contextLossRate?.value === 0.4 && m.contextLossRate?.samples === 2 && m.contextLossRate?.level === 'escalate',
    JSON.stringify(m.contextLossRate))
  ok('metrics.window', m.window?.jobs >= 3 && m.window?.digests === 2, JSON.stringify(m.window))

  // Der Nenner darf nur entschiedene Jobs zaehlen. Fuenf terminale Jobs mit zwei
  // Rejects plus zehn queued/running ergeben 2/5 — nicht 2/15 und nicht 0/15.
  const db2 = new DatabaseSync(DB)
  db2.exec('PRAGMA busy_timeout = 5000')
  const moreJob = db2.prepare('INSERT INTO jobs (id, role, task, state, status, exit, error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  moreJob.run('job-metric-4', 'thinker', 'd', 'complete', 'complete', 0, null, stamp)
  moreJob.run('job-metric-5', 'thinker', 'e', 'complete', 'complete', 0, null, stamp)
  for (let i = 0; i < 10; i++) {
    moreJob.run(`job-open-${i}`, 'thinker', 'offen', i < 5 ? 'queued' : 'running', i < 5 ? 'queued' : 'running', null, null, stamp)
  }
  db2.close()
  await sleep(3300)
  const counted = await json(`${base}/api/routing`)
  const c = counted.metrics || {}
  ok('metrics.rejects_terminal_only',
    c.contractRejectRate?.value === 0.4 && c.contractRejectRate?.samples === 5 && c.window?.jobs === 5,
    JSON.stringify({ reject: c.contractRejectRate, window: c.window }))

  // Die UI muss die Zahlen zeigen, nicht nur der Endpunkt. Die Panel-Quelle ist
  // nach der React-Migration `web/RoutesPanel.jsx`; `ui/index.html` und
  // `ui/panels.js` gibt es nicht mehr, der Test zeigte ins Leere und starb am
  // Import. Geprueft wird die ausgelieferte Quelle, nicht ein Nachbau.
  const panel = await readFile(path.join(ROOT, 'factory', 'web', 'RoutesPanel.jsx'), 'utf8')
  ok('metrics.ui_container', /id="metrics"/.test(panel) && /metrics\[key\]/.test(panel),
    'Container und Zugriff im RoutesPanel')
  ok('metrics.ui_labels', ['Regret', 'Contract-Rejects', 'Kontextverlust'].every((label) => panel.includes(label)) && panel.includes("'n/a'"),
    'Labels + n/a im Routing-Panel')
  // Die alte Pruefung verglich den `declared`-Zweig der geloeschten Buehne. Ihre
  // Aussage bleibt, nur an der neuen Quelle: die UI erfindet keinen Wert und
  // keine Stufe. Ohne Spur steht `n/a`, die Stufe kommt aus `/api/routing`.
  ok('metrics.ui_no_fake_level',
    /if \(!samples \|\| value === null \|\| value === undefined\) return 'n\/a'/.test(panel) &&
    /metric\.level \|\| 'unknown'/.test(panel) &&
    !/level\s*=\s*(?:value|Number\(value\))\s*[<>]/.test(panel),
    'n/a ohne Spur, Stufe aus dem Server')
} finally {
  daemon.kill('SIGTERM')
  await sleep(300)
}

console.log(failed ? `Routing-Metriken: ${failed} Pruefung(en) rot` : 'Routing-Metriken gruen (API + UI, ohne Daten n/a)')
process.exit(failed ? 1 : 0)
