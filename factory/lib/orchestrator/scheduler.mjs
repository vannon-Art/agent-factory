// Scheduler-Kern (B7): Batch-Sicht, Abhaengigkeiten, Workspace-Exklusivitaet
// und gemessene Kapazitaet. Reine DB-Leser/Schreiber plus eine reine
// Kapazitaetsformel; der Pump entscheidet, hier liegen nur die Regeln.
//
// Keine zweite Queue: Kandidaten sind `jobs.state = 'queued'`. Batches sind
// eine Adresse (`jobs.batch_id`), kein eigener Zustand.
import { all, get, mapStores, run } from '../db.mjs'
import { WRITE_ROLES, isTerminalState } from '../domain/hierarchy.mjs'

const SUCCESS_STATES = new Set(['complete', 'complete_with_warnings'])

// Kandidaten sind eingeordnete Jobs, sortiert nach der einzigen Prioritaet,
// die der Nutzer setzt; `created_at`/`row_id` machen die Reihenfolge stabil
// (`row_id` = Einfuegereihenfolge aus der Sicht `jobs_active`).
// Rueckgabe ist immer ein Array: der Pump iteriert und ueberspringt blockierte
// Kandidaten, statt beim ersten Hindernis die ganze Welle stehen zu lassen.
export function nextCandidate({ whitelist = null, limit = 50 } = {}) {
  const roles = Array.isArray(whitelist) && whitelist.length ? whitelist : null
  const max = Math.max(1, Number(limit) || 50)
  // Kandidaten aus allen Stores: Jobs liegen in ihrem Workspace-Store, die
  // Welle ist global. Je Store dieselbe begrenzte Auswahl, dann gemischt in
  // derselben Ordnung wie bisher (Prioritaet, Anlagezeit, Einfuegereihenfolge).
  const rows = []
  // Die Store-ID wandert auf der Zeile mit (`workspace`): Pool und Claim
  // wickeln den Turn in genau diesen Store. Ohne den Stempel lief die
  // Welle global — Delegation aus einem Workspace-Store fand ihren
  // Parent-Job dort nicht ("Parent-Job unbekannt").
  for (const { storeId, value } of mapStores(() => (roles
    ? all(
        `SELECT * FROM jobs_active WHERE state = 'queued' AND role IN (${roles.map(() => '?').join(',')})
          ORDER BY priority DESC, created_at ASC, row_id ASC LIMIT ?`,
        ...roles,
        max,
      )
    : all(
        `SELECT * FROM jobs_active WHERE state = 'queued'
          ORDER BY priority DESC, created_at ASC, row_id ASC LIMIT ?`,
        max,
      )))) for (const row of value) rows.push({ ...row, workspace: storeId })
  rows.sort((a, b) =>
    (Number(b.priority || 0) - Number(a.priority || 0))
    || String(a.created_at).localeCompare(String(b.created_at))
    || (Number(a.row_id || 0) - Number(b.row_id || 0)))
  return rows.slice(0, max * 4) // Fenster grosszuegig: beschnitten nach der Mischung faellt ein aelterer Job in einem tiefen Store dauerhaft aus der Welle, obwohl sein Store ihn laengst gemeldet hat
}

function dependencies(job) {
  try {
    const parsed = JSON.parse(String(job?.depends_on || '[]'))
    return Array.isArray(parsed) ? parsed.map((id) => String(id)).filter(Boolean) : []
  } catch {
    return []
  }
}

// `wait` ist kein Fehler: der Vorgaenger laeuft noch. `failed:<id>` ist einer,
// und er wird sichtbar blockiert, statt den Nachfolger ewig warten zu lassen.
export function dependencyState(job) {
  const deps = dependencies(job)
  if (!deps.length) return 'ready'
  for (const id of deps) {
    const row = get('SELECT state FROM jobs WHERE id = ?', id)
    if (!row) return 'wait'
    if (SUCCESS_STATES.has(row.state)) continue
    if (isTerminalState(row.state)) return `failed:${id}`
    return 'wait'
  }
  return 'ready'
}

export function candidateProblem(job) {
  const state = dependencyState(job)
  if (state === 'ready') return null
  if (state === 'wait') return { wait: true }
  return { block: `dependency_failed:${state.slice('failed:'.length)}` }
}

// Genau ein Schreiber pro Workspace. Der Lock ist eine Lease: ein toter Halter
// blockiert nicht ewig, und derselbe Job darf seine Frist erneuern. Leserollen
// und Jobs ohne Workspace brauchen keinen Lock.
export function acquireWorkspaceLock(job, { ttlMs = 120000 } = {}) {
  if (!job?.workspace) return true
  if (!WRITE_ROLES.has(String(job.role || '').toLowerCase())) return true
  const now = Date.now()
  const result = run(
    `INSERT INTO workspace_locks(workspace, job_id, lease_until) VALUES (?, ?, ?)
     ON CONFLICT(workspace) DO UPDATE SET job_id = excluded.job_id, lease_until = excluded.lease_until
     WHERE workspace_locks.job_id = excluded.job_id OR workspace_locks.lease_until < ?`,
    job.workspace,
    job.id,
    now + Math.max(1000, Number(ttlMs) || 120000),
    now,
  )
  return Number(result?.changes || 0) > 0
}

export function releaseWorkspaceLock(jobId) {
  if (!jobId) return 0
  return Number(run('DELETE FROM workspace_locks WHERE job_id = ?', jobId)?.changes || 0)
}

// Kapazitaet ist gemessen, nicht gewuenscht: konfigurierte Worker sind die
// Obergrenze, freie Provider-Slots und CPU-Freiheit koennen sie nur senken.
// Ohne Provider-Keys ist die Zahl nicht messbar (0 Slots) und darf den
// konfigurierten Wert nicht auf 1 druecken.
export function capacityWorkers({ configured, freeSlots = 0, keyCount = 0, load = 0, cpus = 1 } = {}) {
  const wanted = Math.floor(Number(configured) || 0)
  if (wanted <= 0) return 0
  let limit = wanted
  if (Number(keyCount) > 0) {
    limit = Math.min(limit, Math.max(1, Math.floor(Number(freeSlots) || 0)))
    // Die CPU-Last des Hosts ist in Containern/CI geteilt und taugt nur als
    // Deckel, wenn ueberhaupt ein Provider messbar ist. Ohne Keys bleibt die
    // Konfiguration die Wahrheit; sonst drosselt ein fremder Nachbarprozess
    // die eigene Welle auf einen Worker.
    const cores = Math.max(1, Math.floor(Number(cpus) || 1))
    const busy = Math.max(0, Number(load) || 0)
    if (busy >= cores) limit = Math.min(limit, Math.max(1, Math.floor((cores * cores) / busy)))
  }
  return Math.max(1, limit)
}

// Zeilen aus allen Stores in einer Ordnung: die Wiederaufnahme nach einem
// Neustart sieht jeden Store, schreibt aber je Zeile nur in ihrem eigenen.
export function rowsInStores(sql, limit) {
  const rows = []
  for (const { storeId, value } of mapStores(() => all(sql, limit))) {
    for (const row of value) rows.push({ ...row, _store: storeId })
  }
  rows.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
  return rows.slice(0, limit)
}
