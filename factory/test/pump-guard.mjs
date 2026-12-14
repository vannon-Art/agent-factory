// Pump-Guard (B2.3): der reale Pump blockt veraltete Arbeit.
//
// Der Unit-Test in `job-contract.mjs` prueft die exportierte Regel. Hier wird
// die Verdrahtung geprueft: dieselbe temporaere SQLite-Datei, `init()` startet
// den echten Pump, und danach muss die Job-Zeile blocked/92 sein (System-Stopp,
// nicht 98 = Nutzerabbruch) und
// `queue.blocked_unsafe` im Trace stehen. Kein Netz, kein Provider.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const dir = mkdtempSync(path.join(tmpdir(), 'factory-pump-guard-'))
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_DB = path.join(dir, 'test.db')
process.env.FACTORY_WORKERS = '1'
process.env.FACTORY_HEARTBEAT_MS = '60000'
// Keine Schluessel aus einer Entwickler-.env oder /run/secrets: der gesunde
// Job darf keinen Provider anfassen, sonst haengt der Lauf an einem echten Call.
process.env.FACTORY_ENV_FILE = path.join(dir, 'keine.env')
process.env.FACTORY_SECRETS_DIR = path.join(dir, 'keine-secrets')

const { run, get, all, closeDb } = await import('../lib/db.mjs')
const { init, shutdown } = await import('../lib/orchestrator.mjs')

const results = []
const check = (name, faults, detail = '') => results.push({ name, ok: faults.length === 0, faults, detail })

const T0 = '2026-01-01T00:00:00.000Z'
const at = (second) => `2026-01-01T00:00:0${second}.000Z`

function mission(id, revision, acceptance = 'abnahme-der-mission') {
  run(
    `INSERT INTO missions(id, session_id, goal, state, stage, stage_index, scope, acceptance, revision, created_at, updated_at)
     VALUES (?, 'session-pump', 'Ziel', 'running', 'plan', 0, 'scope', ?, ?, ?, ?)`,
    id, acceptance, revision, T0, T0,
  )
}

function job(id, role, { parent = null, state = 'queued', exit = null, createdAt, missionId = null, revision = null, model = null, supersededBy = null } = {}) {
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, exit, parent_id, mission_id, revision, model, superseded_by)
     VALUES (?, ?, 'task', ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, role, state, createdAt, exit, parent, missionId, revision, model, supersededBy,
  )
}

const jobRow = (id) => get('SELECT * FROM jobs WHERE id = ?', id)
const traces = (type) => all('SELECT data FROM events WHERE type = ?', type).map((row) => {
  try { return JSON.parse(row.data) } catch { return {} }
})
const tracesFor = (type, jobId) => traces(type).filter((data) => data.jobId === jobId)

async function waitFor(predicate, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return true
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  return predicate()
}

// --- Fixtures: alle Jobs liegen VOR dem Pump in der Queue -------------------
mission('mission-stale', 1)
mission('mission-ok', 1)

job('job-stale', 'orchestrator', { createdAt: at(1), missionId: 'mission-stale', revision: 1 })
// Die Revision steigt nach dem Enqueue: genau der Fall, den der Pump fangen muss.
run("UPDATE missions SET revision = 2 WHERE id = 'mission-stale'")

job('job-dead-parent', 'department-manager', { state: 'failed', exit: 97, createdAt: at(1) })
job('job-orphan', 'editor', { parent: 'job-dead-parent', createdAt: at(2) })

// Gueltiger Job: Mission und Revision stimmen. Das Modell liegt nicht im Pool,
// damit der Lauf ohne Netz schnell endet — geclaimt werden muss er trotzdem.
job('job-healthy', 'editor', { createdAt: at(3), missionId: 'mission-ok', revision: 1, model: 'nicht-im-pool' })

// Persistiert invalidiert (B4.3): Revision passt, aber die Arbeit wurde durch
// eine Scope-Revision ersetzt. Der Pump darf sie nicht starten.
job('job-superseded', 'editor', { createdAt: at(4), missionId: 'mission-ok', revision: 1, supersededBy: 2 })

await init()

const settled = await waitFor(() =>
  jobRow('job-stale').state !== 'queued' &&
  jobRow('job-orphan').state !== 'queued' &&
  jobRow('job-healthy').state !== 'queued' &&
  jobRow('job-superseded').state !== 'queued')

// --- 1. Stale Revision: Pump blockt, statt zu claimen ----------------------
{
  const row = jobRow('job-stale')
  const trace = tracesFor('queue.blocked_unsafe', 'job-stale')
  check('pump.stale_blocked', [
    ...(settled ? [] : ['Zustand nach 5 s nicht erreicht']),
    ...(row.state === 'blocked' ? [] : [`state=${row.state}`]),
    ...(Number(row.exit) === 92 ? [] : [`exit=${row.exit}`]),
    ...(row.started_at ? ['Job wurde geclaimt statt geblockt'] : []),
    ...(trace.some((entry) => entry.reason === 'stale_revision') ? [] : [`trace=${JSON.stringify(trace)}`]),
    ...(String(row.error || '').includes('stale_revision') ? [] : [`error=${row.error}`]),
    ...(tracesFor('queue.whitelist_blocked', 'job-stale').length === 0 ? [] : ['falscher Pfad: whitelist_blocked']),
    ...(Number(row.state_version) > 1 ? [] : [`state_version=${row.state_version} (Guard nicht geschrieben?)`]),
  ], `state=${row.state} exit=${row.exit}`)
}

// --- 2. Terminaler Parent: dasselbe ueber den Guard -----------------------
{
  const row = jobRow('job-orphan')
  const trace = tracesFor('queue.blocked_unsafe', 'job-orphan')
  check('pump.parent_terminal_blocked', [
    ...(settled ? [] : ['Zustand nach 5 s nicht erreicht']),
    ...(row.state === 'blocked' ? [] : [`state=${row.state}`]),
    ...(Number(row.exit) === 92 ? [] : [`exit=${row.exit}`]),
    ...(row.started_at ? ['Kind wurde geclaimt statt geblockt'] : []),
    ...(trace.some((entry) => entry.reason === 'parent_terminal') ? [] : [`trace=${JSON.stringify(trace)}`]),
    ...(tracesFor('queue.whitelist_blocked', 'job-orphan').length === 0 ? [] : ['falscher Pfad: whitelist_blocked']),
    ...(Number(row.state_version) > 1 ? [] : [`state_version=${row.state_version} (Guard nicht geschrieben?)`]),
  ], `state=${row.state} exit=${row.exit}`)
}

// --- 3. Gegenfall: gueltiger Job wird nicht pauschal geblockt -------------
{
  const row = jobRow('job-healthy')
  const wrongPath = tracesFor('queue.blocked_unsafe', 'job-healthy')
  check('pump.healthy_not_blocked', [
    ...(settled ? [] : ['Zustand nach 5 s nicht erreicht']),
    ...(row.state === 'blocked' ? ['gueltiger Job wurde geblockt'] : []),
    ...(row.started_at ? [] : ['gueltiger Job wurde nicht geclaimt']),
    ...([92, 98].includes(Number(row.exit)) ? [`gueltiger Job endete mit ${row.exit}`] : []),
    ...(wrongPath.length === 0 ? [] : ['queue.blocked_unsafe fuer gueltigen Job']),
  ], `state=${row.state} exit=${row.exit}`)
}

// --- 3b. Persistiert invalidiert: blocked/92 mit Grund superseded ----------
{
  const row = jobRow('job-superseded')
  const trace = tracesFor('queue.blocked_unsafe', 'job-superseded')
  check('pump.superseded_blocked', [
    ...(settled ? [] : ['Zustand nach 5 s nicht erreicht']),
    ...(row.state === 'blocked' ? [] : [`state=${row.state}`]),
    ...(Number(row.exit) === 92 ? [] : [`exit=${row.exit}`]),
    ...(row.started_at ? ['invalider Job wurde geclaimt'] : []),
    ...(trace.some((entry) => entry.reason === 'superseded') ? [] : [`trace=${JSON.stringify(trace)}`]),
    ...(String(row.error || '').includes('superseded') ? [] : [`error=${row.error}`]),
  ], `state=${row.state} exit=${row.exit}`)
}

// --- 4. Ein Guard-Block ist ein Eskalationsfall, kein blosser Trace --------
{
  const escFor = (jobId) => get(`SELECT * FROM escalations WHERE job_id = ? AND state = 'open'`, jobId)
  const stale = escFor('job-stale')
  const orphan = escFor('job-orphan')
  check('pump.block_escalation', [
    ...(stale ? [] : ['kein Fall fuer job-stale']),
    ...(String(stale?.cause || '').endsWith(':stale_revision') ? [] : [`cause=${stale?.cause}`]),
    ...(orphan ? [] : ['kein Fall fuer job-orphan']),
    ...(String(orphan?.cause || '').endsWith(':parent_terminal') ? [] : [`cause=${orphan?.cause}`]),
    ...(stale?.owner === 'orchestrator' && String(stale?.next_action || '').trim() ? [] : ['Owner/Aktion fehlt']),
    ...(String(stale?.evidence || '').includes('stale_revision') ? [] : [`evidence=${stale?.evidence}`]),
  ], stale ? `${stale.cause}/${stale.owner}` : 'kein Fall')
}

// --- 5. Ein zweiter Pump-Lauf erzeugt keinen zweiten offenen Fall ----------
{
  const { enqueue } = await import('../lib/job-queue.mjs')
  const openCount = () => Number(get(
    `SELECT COUNT(*) AS n FROM escalations WHERE job_id = 'job-stale' AND state = 'open'`,
  ).n)
  const before = openCount()
  const trigger = await enqueue({ role: 'editor', task: 'zweiter Pump-Lauf', model: 'nicht-im-pool' })
  await waitFor(() => jobRow(trigger.id).state !== 'queued')
  check('pump.block_escalation_once', [
    ...(before === 1 ? [] : [`vorher=${before}`]),
    ...(openCount() === 1 ? [] : [`nachher=${openCount()}`]),
  ], `offen=${openCount()}`)
}

await shutdown()

let failed = 0
for (const result of results) {
  if (result.ok) console.log(`PASS  ${result.name}${result.detail ? ` — ${result.detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${result.name}`)
    for (const fault of result.faults) console.log(`      ${fault}`)
  }
}
console.log(`\nPump-Guard: ${results.length - failed}/${results.length} PASS`)

// Testaufbau: Fehler absichtlich ignoriert
try { closeDb() } catch {}
// Testaufbau: Fehler absichtlich ignoriert
try { rmSync(dir, { recursive: true, force: true }) } catch {}
process.exit(failed === 0 ? 0 : 1)
