// Recovery & Reconciliation (B6) am echten Pfad: Lease setzen/erneuern/freigeben,
// abgelaufene Lease requeuen statt failed, verwaistes Kind stoppen, stale Wait
// aufraeumen, Release-Versuche ueberleben einen Neustart, Resume startet nicht
// doppelt. Jede Aktion muss eine `recoveries`-Zeile haben — ohne Protokoll ist
// ein Sweep nur ein Neustart mit Selbstvertrauen.
import path from 'node:path'
import { mkdir, rm } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.recovery-test')
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
const dbFile = path.join(TMP, 'factory.db')
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, dbFile)
process.env.FACTORY_WORKERS = '0'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}
const at = new Date().toISOString()
const insertJob = (run, id, { state = 'running', parent = null, lease = null } = {}) => run(
  `INSERT INTO jobs(id, role, task, state, parent_id, lease_until, created_at)
   VALUES (?, 'orchestrator', ?, ?, ?, ?, ?)`,
  id, `Auftrag ${id}`, state, parent, lease, at,
)

try {
  const { closeDb, get, run, all } = await import('../lib/db.mjs')
  const { LEASE_MS, claimLease, renewLease, releaseLease, reconcile } = await import('../lib/orchestrator/recovery.mjs')
  const { noteReleaseAttempt, clearReleaseAttempts } = await import('../lib/mission/advance.mjs')
  const { resumeReleaseBackground } = await import('../lib/release/background.mjs')
  const { createSession } = await import('../lib/session-repo.mjs')
  const releaseSession = createSession({ name: 'Release-Kontext', project: 'factory' })

  // 1. Lease: Claim setzt eine Frist, Renewal verlaengert, Release loescht sie.
  insertJob(run, 'job-lease', { state: 'running' })
  claimLease('job-lease')
  const first = Number(get('SELECT lease_until FROM jobs WHERE id = ?', 'job-lease')?.lease_until || 0)
  ok('recovery.lease_claim', first > Date.now() && first <= Date.now() + LEASE_MS + 1000, String(first - Date.now()))
  run('UPDATE jobs SET lease_until = 1 WHERE id = ?', 'job-lease')
  renewLease('job-lease')
  const renewed = Number(get('SELECT lease_until FROM jobs WHERE id = ?', 'job-lease')?.lease_until || 0)
  ok('recovery.lease_renew', renewed > Date.now(), String(renewed - Date.now()))
  releaseLease('job-lease')
  ok('recovery.lease_release', get('SELECT lease_until FROM jobs WHERE id = ?', 'job-lease')?.lease_until === null)

  // 2. Abgelaufene Lease: requeue + Protokoll, nicht failed.
  insertJob(run, 'job-expired', { state: 'running', lease: Date.now() - 1000 })
  const sweep = await reconcile()
  const expiredRow = get('SELECT state, lease_until, exit FROM jobs WHERE id = ?', 'job-expired')
  ok('recovery.expired_requeued',
    expiredRow?.state === 'queued' && expiredRow.lease_until === null && expiredRow.exit === null,
    `${expiredRow?.state}/${expiredRow?.lease_until}/${expiredRow?.exit}`)
  ok('recovery.expired_logged', Boolean(get(
    `SELECT id FROM recoveries WHERE kind = 'lease_expired' AND ref_id = 'job-expired' AND action = 'requeue'`,
  )), JSON.stringify(sweep))

  // 3. Zweiter Ablauf desselben Jobs: sichtbar blocken, nicht endlos requeuen.
  run(`UPDATE jobs SET state = 'running', lease_until = ? WHERE id = 'job-expired'`, Date.now() - 1000)
  await reconcile()
  const blockedRow = get('SELECT state, exit, error FROM jobs WHERE id = ?', 'job-expired')
  ok('recovery.second_expiry_blocks',
    blockedRow?.state === 'blocked' && Number(blockedRow.exit) === 92,
    `${blockedRow?.state}/${blockedRow?.exit}/${blockedRow?.error}`)
  ok('recovery.block_logged', Boolean(get(
    `SELECT id FROM recoveries WHERE kind = 'lease_expired' AND ref_id = 'job-expired' AND action = 'block'`,
  )))

  // 4. Running-Kind eines terminalen Parents wird gestoppt und protokolliert.
  insertJob(run, 'job-parent', { state: 'complete', lease: null })
  insertJob(run, 'job-child', { state: 'running', parent: 'job-parent', lease: Date.now() + LEASE_MS })
  await reconcile()
  const child = get('SELECT state, exit, error FROM jobs WHERE id = ?', 'job-child')
  ok('recovery.orphan_child_blocked',
    child?.state === 'blocked' && Number(child.exit) === 92 && /Parent/.test(String(child.error)),
    `${child?.state}/${child?.exit}`)
  ok('recovery.orphan_logged', Boolean(get(
    `SELECT id FROM recoveries WHERE kind = 'orphan_child' AND ref_id = 'job-child'`,
  )))

  // 5. Stale Wait eines terminalen Jobs wird entfernt.
  run(`INSERT INTO job_waits(job_id, rounds, waiting_at, updated_at) VALUES ('job-parent', 1, ?, ?)`, at, at)
  await reconcile()
  ok('recovery.stale_wait_removed', !get(`SELECT 1 AS x FROM job_waits WHERE job_id = 'job-parent'`))

  // 6. Ein Sweep ohne neuen Befund schreibt keine zweite Protokollzeile.
  const before = Number(get('SELECT COUNT(*) AS n FROM recoveries')?.n || 0)
  await reconcile()
  await reconcile()
  const after = Number(get('SELECT COUNT(*) AS n FROM recoveries')?.n || 0)
  ok('recovery.log_idempotent', after === before, `${before} -> ${after}`)

  // 7. Release-Versuche sind Zustand, nicht Prozessgedaechtnis.
  run(`INSERT INTO missions(id, session_id, goal, state, stage, created_at, updated_at)
       VALUES ('mission-rel', 'session-x', 'Ziel', 'running', 'push', ?, ?)`, at, at)
  ok('recovery.release_attempt_one', noteReleaseAttempt('mission-rel') === 1)
  ok('recovery.release_attempt_two', noteReleaseAttempt('mission-rel') === 2)
  const childScript = `
    import { get, closeDb } from ${JSON.stringify(new URL('../lib/db.mjs', import.meta.url).href)}
    console.log(JSON.stringify(get("SELECT release_attempts FROM missions WHERE id = 'mission-rel'")))
    closeDb()
  `
  const restarted = spawnSync(process.execPath, ['--input-type=module', '-e', childScript], {
    env: { ...process.env, FACTORY_DB: dbFile, FACTORY_WORKERS: '0' },
    encoding: 'utf8',
  })
  let persisted = null
  // Testaufbau: Fehler absichtlich ignoriert
  try { persisted = JSON.parse(String(restarted.stdout || '').trim().split('\n').pop()) } catch {}
  ok('recovery.release_attempt_persisted',
    restarted.status === 0 && Number(persisted?.release_attempts) === 2,
    `${restarted.status} ${JSON.stringify(persisted)}`)
  clearReleaseAttempts('mission-rel')
  ok('recovery.release_attempt_reset',
    Number(get(`SELECT release_attempts FROM missions WHERE id = 'mission-rel'`)?.release_attempts) === 0)

  // 8. Resume startet denselben Release nicht doppelt (Prozess-Set).
  run(`INSERT INTO releases(id, scope_type, scope_id, session_id, state, mode, tone, created_at, updated_at)
       VALUES ('release-dedupe', 'mission', 'mission-rel', ?, 'complete', 'auto', 'sachlich', ?, ?)`, releaseSession.id, at, at)
  run(`UPDATE releases SET background = ? WHERE id = 'release-dedupe'`, JSON.stringify({ state: 'running', trigger: 'test', startedAt: at }))
  const firstResume = await resumeReleaseBackground()
  const secondResume = await resumeReleaseBackground()
  ok('recovery.resume_deduped', firstResume === 1 && secondResume === 0, `${firstResume}/${secondResume}`)
  await new Promise((resolve) => setTimeout(resolve, 600))

  // Crash-Restart: derselbe Release steht wieder auf "running", der Prozess
  // hat sein Set verloren. Die Notiz darf trotzdem nicht doppelt entstehen.
  const notesBefore = Number(get(
    `SELECT COUNT(*) AS n FROM session_notes WHERE source = 'release:release-dedupe' AND role = 'distill'`,
  )?.n || 0)
  run(`UPDATE releases SET background = ? WHERE id = 'release-dedupe'`, JSON.stringify({ state: 'running', trigger: 'resume', startedAt: at }))
  await resumeReleaseBackground()
  await new Promise((resolve) => setTimeout(resolve, 600))
  const notesAfter = Number(get(
    `SELECT COUNT(*) AS n FROM session_notes WHERE source = 'release:release-dedupe' AND role = 'distill'`,
  )?.n || 0)
  ok('recovery.resume_no_double_note', notesBefore === 1 && notesAfter === 1, `${notesBefore} -> ${notesAfter}`)

  ok('recovery.recoveries_have_cause',
    all('SELECT cause, action, result FROM recoveries').every((row) => row.cause && row.action && row.result))
} finally {
  // Testaufbau: Fehler absichtlich ignoriert
  try { (await import('../lib/db.mjs')).closeDb() } catch {}
  await rm(TMP, { recursive: true, force: true })
}

console.log(failed === 0 ? '\nRecovery-Pruefungen gruen' : `\nRecovery: ${failed} rot`)
process.exit(failed === 0 ? 0 : 1)
