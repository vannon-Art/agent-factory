// Der letzte Lauf ist eine Faehigkeit, keine Prompt-Zeile: Route, Werkzeug und
// Startkontext lesen dieselbe Quelle. Erwartungen vorher: ein abgebrochener
// Lauf liefert Versuche, Klasse und Dateien; ein fehlender Lauf liefert einen
// Grund statt einer Annahme; ein halb geschriebener Lauf ist unlesbar, nicht
// "erfolgreich"; der eigene fortgesetzte Lauf ist der vorherige Versuch.
import path from 'node:path'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createRunner } from './harness.mjs'
import { removeTree } from './lib/tmp-cleanup.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.last-run-test')
const DB = path.join(TMP, 'factory.db')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

await removeTree(TMP)
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, DB)
process.env.FACTORY_WORKERS = '0'

const { ok, done } = createRunner()
const at = new Date().toISOString()
const older = new Date(Date.now() - 60000).toISOString()

function seed(run, id, fields = {}) {
  run(
    `INSERT INTO jobs(id, role, task, state, status, exit, error, created_at, finished_at, started_at, contract, result_preview, replaces_job_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    fields.role || 'editor',
    fields.task || 'Auftrag',
    fields.state || 'failed',
    fields.status || fields.state || 'failed',
    fields.exit === undefined ? 99 : fields.exit,
    fields.error || null,
    fields.created_at || at,
    fields.finished_at === undefined ? at : fields.finished_at,
    fields.started_at === undefined ? at : fields.started_at,
    fields.contract || null,
    fields.result_preview || '',
    fields.replaces_job_id || null,
  )
}

let daemon = null
async function freePort() {
  const probe = net.createServer()
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const port = probe.address().port
  await new Promise((resolve) => probe.close(resolve))
  return port
}

try {
  const { run } = await import('../lib/db.mjs')
  const { lastRunForJob, lastRunNote, filesFromContract } = await import('../lib/last-run.mjs')

  // 1. Abgebrochener Lauf: Versuche, Klasse, Dateien und Ergebnis.
  seed(run, 'job-old', {
    task: 'Dieselbe Aufgabe',
    state: 'failed',
    exit: 93,
    error: 'Kontextbudget kann nicht eingehalten werden',
    contract: JSON.stringify({
      status: 'failed',
      summary: 'Halb gebaut, dann am Budget gestorben.',
      evidence: ['factory/lib/a.mjs:12', 'factory/lib/b.mjs:3', 'factory/lib/a.mjs:40'],
    }),
  })
  seed(run, 'job-new', { task: 'Dieselbe Aufgabe', state: 'queued', exit: null })
  const found = lastRunForJob('job-new')
  ok('lastrun.available', found.available === true && found.previousJobId === 'job-old', JSON.stringify({ available: found.available, previous: found.previousJobId }))
  ok('lastrun.attempts', found.attempts === 1, String(found.attempts))
  ok(
    'lastrun.failure_class',
    found.failure?.class === 'context_overflow' && found.failure?.code === 93 && /Kontextbudget/.test(found.text),
    JSON.stringify(found.failure),
  )
  ok(
    'lastrun.files_deduped',
    JSON.stringify(found.files) === JSON.stringify(['factory/lib/a.mjs', 'factory/lib/b.mjs']),
    JSON.stringify(found.files),
  )
  ok('lastrun.result_summary', /Halb gebaut/.test(found.result), found.result.slice(0, 60))

  // 2. Kein vorheriger Lauf: Grund nennen, nicht raten.
  seed(run, 'job-fresh', { task: 'Nie gelaufen', state: 'queued', exit: null, started_at: null, finished_at: null })
  const fresh = lastRunForJob('job-fresh')
  const freshNote = lastRunNote({ id: 'job-fresh' })
  ok(
    'lastrun.no_previous_run',
    fresh.available === false && fresh.reason === 'no_previous_run' && /ohne Annahmen/.test(freshNote.text),
    `${fresh.reason} · ${fresh.text.split('\n')[1]}`,
  )

  // 3. Halb geschrieben: terminal ohne Endzeit ist unlesbar, nicht erfolgreich.
  seed(run, 'job-half', { role: 'crosscheck', task: 'Halb geschrieben', state: 'failed', exit: 97, finished_at: null })
  seed(run, 'job-half-next', { role: 'crosscheck', task: 'Halb geschrieben', state: 'queued', exit: null })
  const half = lastRunForJob('job-half-next')
  ok(
    'lastrun.unreadable',
    half.available === false && half.reason === 'last_run_unreadable' && half.problems.includes('finished_at fehlt'),
    JSON.stringify({ reason: half.reason, problems: half.problems }),
  )

  // 4. `replaces_job_id` ist der Vorgaenger, wenn er der juengste Beleg ist.
  seed(run, 'job-replaced', { role: 'test-agent', task: 'Reparatur', state: 'failed', exit: 95, finished_at: at })
  seed(run, 'job-repair', { role: 'test-agent', task: 'Reparatur', state: 'queued', exit: null, replaces_job_id: 'job-replaced' })
  const repair = lastRunForJob('job-repair')
  ok('lastrun.replaces_source', repair.available === true && repair.source === 'replaces' && repair.failure?.code === 95, `${repair.source}/${repair.failure?.code}`)

  // 5. Ein fortgesetzter Job ist sein eigener vorheriger Lauf.
  seed(run, 'job-own', {
    role: 'editor',
    task: 'Fortgesetzt',
    state: 'queued',
    exit: null,
    started_at: older,
    finished_at: null,
  })
  run(
    'INSERT INTO recoveries(id, kind, ref_id, cause, action, result, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    'recovery-own', 'restart_resume', 'job-own', 'Neustart: running in Phase exchange', 'resume:exchange', 'Versuch 1', at,
  )
  const own = lastRunForJob('job-own')
  ok(
    'lastrun.own_attempt',
    own.available === true && own.source === 'own_attempt' && own.attempts >= 1 && own.resumeRuns.length === 1,
    JSON.stringify({ source: own.source, attempts: own.attempts, resumes: own.resumeRuns.length }),
  )

  // 6. Unbekannter Job ist ein eigener Grund, kein leerer Bericht.
  ok('lastrun.job_missing', lastRunForJob('gibt-es-nicht').reason === 'job_missing')
  ok('lastrun.files_from_contract', filesFromContract({ evidence: ['x.mjs:1'] })[0] === 'x.mjs')

  // 7. Die Route liefert genau dieselbe Quelle.
  const port = await freePort()
  const env = {
    ...process.env,
    FACTORY_PORT: String(port),
    FACTORY_DB: DB,
    FACTORY_DATA_DIR: TMP,
    FACTORY_WORKERS: '0',
    AGENT_KEYS: '',
    AGENT_KEYS_FILE: '',
    AGNES_API_KEY: '',
    AGNES_API_KEYS: '',
  }
  daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], { cwd: ROOT, env, stdio: 'ignore' })
  const base = `http://127.0.0.1:${port}`
  let up = false
  for (let index = 0; index < 100 && !up; index += 1) {
    try { up = (await fetch(`${base}/api/health`)).ok } catch { await sleep(100) }
  }
  const route = await fetch(`${base}/api/jobs/job-new/last-run`).then(async (response) => ({ status: response.status, body: await response.json() }))
  const gone = await fetch(`${base}/api/jobs/fehlt/last-run`).then(async (response) => ({ status: response.status, body: await response.json() }))
  ok(
    'lastrun.route_same_source',
    up && route.status === 200 && route.body.previousJobId === 'job-old' && route.body.failure?.code === 93,
    `status=${route.status} previous=${route.body?.previousJobId}`,
  )
  ok('lastrun.route_unknown_404', gone.status === 404 && /Job unbekannt/.test(String(gone.body?.error)), `status=${gone.status}`)
} catch (error) {
  ok('lastrun.crash', false, String(error?.stack || error).slice(0, 400))
} finally {
  if (daemon) {
    daemon.kill()
    await sleep(200)
  }
}

process.exit(done('last-run') ? 0 : 1)
