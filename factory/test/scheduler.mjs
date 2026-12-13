// Scheduler (B7): Batches sind Adressen, Abhaengigkeiten sind Warten statt
// Scheitern, Workspace-Locks sind Leases, Kapazitaet ist gemessen. Der Test
// ruft die echten Scheduler-Funktionen und den echten enqueueBatch-Pfad.
import path from 'node:path'
import { mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.scheduler-test')
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.FACTORY_WORKERS = '0'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}
const at = (seconds) => new Date(Date.UTC(2026, 11, 7, 10, 0, seconds)).toISOString()

try {
  const { closeDb, get, all, run, enterWorkspaceStore, registerStoreIds, closeStore } = await import('../lib/db.mjs')
  const {
    nextCandidate, dependencyState, candidateProblem,
    acquireWorkspaceLock, releaseWorkspaceLock, capacityWorkers,
  } = await import('../lib/orchestrator/scheduler.mjs')
  const { enqueueBatch } = await import('../lib/job-queue.mjs')

  const job = (id, { state = 'queued', priority = 0, created = 0, depends = [], workspace = '', role = 'editor', parent = null } = {}) => {
    run(
      `INSERT INTO jobs(id, role, task, state, priority, created_at, depends_on, workspace, parent_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, role, `Auftrag ${id}`, state, priority, at(created), JSON.stringify(depends), workspace, parent,
    )
    return get('SELECT * FROM jobs WHERE id = ?', id)
  }

  // 1. Reihenfolge: Prioritaet vor Alter, stabil bei Gleichstand.
  job('job-low', { priority: 1, created: 0 })
  job('job-high', { priority: 9, created: 5 })
  job('job-tie-a', { priority: 5, created: 1 })
  job('job-tie-b', { priority: 5, created: 1 })
  const order = nextCandidate({ limit: 10 }).map((row) => row.id)
  ok('scheduler.priority_order',
    order[0] === 'job-high' && order.indexOf('job-tie-a') < order.indexOf('job-tie-b'),
    order.join(','))

  // Kandidat aus einem Workspace-Store traegt dessen ID auf der Zeile:
  // ohne den Stempel lief der Turn im globalen Store, und die Delegation
  // fand ihren Parent-Job dort nicht ("Parent-Job unbekannt").
  enterWorkspaceStore('schedws')
  registerStoreIds(['schedws'])
  job('job-ws-store', { created: 9 })
  enterWorkspaceStore('')
  const wsRow = nextCandidate({ limit: 50 }).find((row) => row.id === 'job-ws-store')
  ok('scheduler.candidate_carries_store', Boolean(wsRow) && wsRow.workspace === 'schedws',
    wsRow ? `workspace=${wsRow.workspace}` : 'kein Kandidat')
  closeStore('schedws')

  // 2. Abhaengigkeit: laufender Vorgaenger = warten, gescheiterter = blocken.
  job('dep-run', { state: 'running', created: 2 })
  job('dep-fail', { state: 'failed', created: 2 })
  job('child-wait', { depends: ['dep-run'], created: 3 })
  job('child-fail', { depends: ['dep-fail'], created: 3 })
  job('child-missing', { depends: ['gibtsnicht'], created: 3 })
  job('child-ready', { depends: ['dep-done'], created: 4 })
  job('dep-done', { state: 'complete', created: 4 })
  ok('scheduler.dep_wait', dependencyState(get('SELECT * FROM jobs WHERE id = ?', 'child-wait')) === 'wait')
  ok('scheduler.dep_failed',
    dependencyState(get('SELECT * FROM jobs WHERE id = ?', 'child-fail')) === 'failed:dep-fail'
      && candidateProblem(get('SELECT * FROM jobs WHERE id = ?', 'child-fail'))?.block === 'dependency_failed:dep-fail')
  ok('scheduler.dep_missing_waits',
    dependencyState(get('SELECT * FROM jobs WHERE id = ?', 'child-missing')) === 'wait')
  ok('scheduler.dep_ready', dependencyState(get('SELECT * FROM jobs WHERE id = ?', 'child-ready')) === 'ready')
  ok('scheduler.wait_is_not_block',
    candidateProblem(get('SELECT * FROM jobs WHERE id = ?', 'child-wait'))?.wait === true)

  // 3. Workspace-Exklusivitaet: genau ein Schreiber, Leser frei, Release frei.
  const first = job('edit-a', { workspace: 'proj-a', created: 6 })
  const second = job('edit-b', { workspace: 'proj-a', created: 7 })
  const reader = job('read-a', { workspace: 'proj-a', role: 'code-searcher', created: 8 })
  ok('scheduler.lock_first', acquireWorkspaceLock(first, { ttlMs: 60000 }) === true)
  ok('scheduler.lock_second_denied', acquireWorkspaceLock(second, { ttlMs: 60000 }) === false)
  ok('scheduler.lock_reader_free', acquireWorkspaceLock(reader, { ttlMs: 60000 }) === true)
  ok('scheduler.lock_owner_renews', acquireWorkspaceLock(first, { ttlMs: 60000 }) === true)
  run(`UPDATE workspace_locks SET lease_until = ? WHERE workspace = 'proj-a'`, Date.now() - 1)
  ok('scheduler.lock_expired_reclaimed', acquireWorkspaceLock(second, { ttlMs: 60000 }) === true)
  releaseWorkspaceLock(second.id)
  ok('scheduler.lock_released', !get(`SELECT 1 AS x FROM workspace_locks WHERE workspace = 'proj-a'`))

  // 4. Kapazitaet: Konfiguration ist Obergrenze, Messung kann nur senken.
  ok('scheduler.capacity_config', capacityWorkers({ configured: 3, keyCount: 0, cpus: 16 }) === 3)
  ok('scheduler.capacity_free_slots', capacityWorkers({ configured: 4, keyCount: 2, freeSlots: 2, cpus: 16 }) === 2)
  ok('scheduler.capacity_cpu',
    capacityWorkers({ configured: 8, keyCount: 1, freeSlots: 8, load: 16, cpus: 8 }) === 4)
  ok('scheduler.capacity_cpu_light_load',
    capacityWorkers({ configured: 4, keyCount: 1, freeSlots: 100, load: 1.2, cpus: 8 }) === 4)
  ok('scheduler.capacity_keyless_ignores_host_load',
    capacityWorkers({ configured: 4, keyCount: 0, load: 99, cpus: 2 }) === 4)
  ok('scheduler.capacity_zero', capacityWorkers({ configured: 0 }) === 0)
  ok('scheduler.capacity_never_zero', capacityWorkers({ configured: 2, keyCount: 1, freeSlots: 0 }) === 1)

  // 5. Batch: eine Zeile pro Welle, alle Jobs tragen dieselbe ID.
  const batch = await enqueueBatch([
    { role: 'editor', task: 'A' },
    { role: 'editor', task: 'B' },
  ])
  const batchIds = new Set(batch.map((row) => get('SELECT batch_id FROM jobs WHERE id = ?', row.id)?.batch_id))
  const batchRow = get('SELECT * FROM batches WHERE id = ?', [...batchIds][0])
  ok('scheduler.batch_single', batchIds.size === 1 && Boolean(batchRow), [...batchIds].join(','))
  ok('scheduler.batch_open', batchRow?.state === 'open' && Boolean(batchRow?.created_at))
  const secondBatch = await enqueueBatch([{ role: 'editor', task: 'C' }])
  ok('scheduler.batch_distinct',
    get('SELECT batch_id FROM jobs WHERE id = ?', secondBatch[0].id)?.batch_id !== [...batchIds][0])
  ok('scheduler.batch_count', Number(get('SELECT COUNT(*) AS n FROM batches')?.n) === 2)

  // 6. Prioritaet schlaegt Alter in der echten Kandidatenliste.
  job('late-important', { priority: 100, created: 20 })
  ok('scheduler.candidate_priority_first', nextCandidate({ limit: 1 })[0]?.id === 'late-important', nextCandidate({ limit: 1 })[0]?.id)

  // 7. Prioritaet setzen (Audit): Einreihen mit Feld, Umstellen im PATCH-Pfad.
  const { setJobPriority } = await import('../lib/orchestrator.mjs')
  const [prioJob] = await enqueueBatch([{ role: 'editor', task: 'Prioritaetsprobe', priority: 7 }])
  ok('scheduler.enqueue_priority',
    Number(get('SELECT priority FROM jobs WHERE id = ?', prioJob.id)?.priority) === 7,
    prioJob.id)
  const changed = setJobPriority('job-low', 50)
  const reordered = nextCandidate({ limit: 10 }).map((row) => row.id)
  ok('scheduler.set_priority_reorders',
    changed.previous === 1 && changed.priority === 50
      && reordered.indexOf('job-low') < reordered.indexOf('job-high'),
    `${JSON.stringify(changed)} · ${reordered.join(',')}`)
  let rangeError = null
  try { setJobPriority('job-low', 999) } catch (error) { rangeError = error }
  ok('scheduler.set_priority_range',
    rangeError?.code === 'bad_request' && rangeError?.feld === 'priority',
    rangeError?.message || 'kein Fehler')
  let runningError = null
  try { setJobPriority('dep-run', 3) } catch (error) { runningError = error }
  ok('scheduler.set_priority_running_refused',
    runningError?.code === 'conflict',
    runningError?.message || 'kein Fehler')
  let terminalError = null
  try { setJobPriority('dep-done', 3) } catch (error) { terminalError = error }
  ok('scheduler.set_priority_terminal_refused',
    terminalError?.code === 'conflict',
    terminalError?.message || 'kein Fehler')

  ok('scheduler.no_second_queue',
    all(`SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '%queue%'`).length === 0)
} finally {
  // Testaufbau: Fehler absichtlich ignoriert
  try { (await import('../lib/db.mjs')).closeDb() } catch {}
  await rm(TMP, { recursive: true, force: true })
}

console.log(failed === 0 ? '\nScheduler-Pruefungen gruen' : `\nScheduler: ${failed} rot`)
process.exit(failed === 0 ? 0 : 1)
