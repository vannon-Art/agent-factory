// Recovery & Reconciliation (B6): Lease und Sweep fuer Jobs, deren Besitzer
// verschwunden ist. Kein zweiter Zustandsschreiber: jede Aenderung laeuft durch
// den Transition-Guard, jede Reparatur bekommt eine Zeile in `recoveries`.
import { all, get, run } from '../db.mjs'
import { newId, nowIso } from '../store.mjs'
import { trace } from '../trace.mjs'
import { TERMINAL_JOB_STATES, transition } from '../domain/transitions.mjs'
import { JOB_EXIT } from '../job-exit.mjs'

// Eine Lease ist eine Frist, kein Versprechen: der Job-Loop erneuert sie bei
// jedem Hop. Bleibt sie liegen, ist der Besitzer weg — dann entscheidet der
// Reconciler, nicht ein blindes `failed`.
export const LEASE_MS = 120000

export function claimLease(jobId) {
  return run(
    `UPDATE jobs SET lease_until = ? WHERE id = ? AND state = 'running'`,
    Date.now() + LEASE_MS,
    jobId,
  )
}

export function renewLease(jobId) {
  return run(
    `UPDATE jobs SET lease_until = ? WHERE id = ? AND state = 'running'`,
    Date.now() + LEASE_MS,
    jobId,
  )
}

// Freigabe auch nach einem terminalen Zustand: die Frist ist dann gegenstandslos.
export function releaseLease(jobId) {
  return run('UPDATE jobs SET lease_until = NULL WHERE id = ?', jobId)
}

function hasRecovery(kind, refId, action) {
  return Boolean(get(
    'SELECT id FROM recoveries WHERE kind = ? AND ref_id = ? AND action = ? LIMIT 1',
    kind,
    refId,
    action,
  ))
}

function recordRecovery(kind, refId, cause, action, result) {
  if (hasRecovery(kind, refId, action)) return false
  run(
    'INSERT INTO recoveries(id, kind, ref_id, cause, action, result, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    newId('recovery'),
    kind,
    refId,
    String(cause).slice(0, 500),
    action,
    String(result).slice(0, 500),
    nowIso(),
  )
  return true
}

const TERMINAL_PARENTS = [...TERMINAL_JOB_STATES]

// Ein Sweep, vier Regeln. Jede Aktion ist bounded und idempotent: derselbe
// Befund erzeugt keine zweite Protokollzeile, aber die Reparatur laeuft weiter.
export async function reconcile({ limit = 20 } = {}) {
  const budget = Math.max(0, Number(limit) || 0)
  const now = Date.now()
  const out = { leases: 0, requeued: 0, blocked: 0, orphaned: 0, waits: 0, locks: 0, actions: 0 }
  if (!budget) return out
  await sweepExpiredLeases(out, now, budget)
  await sweepOrphanChildren(out, budget)
  await sweepStaleWaits(out, budget)
  await sweepStaleLocks(out, now, budget)
  if (out.actions) await trace('recovery.sweep', out)
  return out
}

// 1. Abgelaufene Lease: erst neu einordnen, beim zweiten Mal sichtbar blocken.
function sweepExpiredLeases(out, now, budget) {
  const expired = all(
    `SELECT id FROM jobs_active
      WHERE state = 'running' AND lease_until IS NOT NULL AND lease_until < ?
      ORDER BY lease_until ASC LIMIT ?`,
    now,
    budget,
  )
  for (const row of expired) {
    if (out.actions >= budget) break
    const prior = hasRecovery('lease_expired', row.id, 'requeue')
    if (!prior) {
      releaseLease(row.id)
      const moved = transition(row.id, 'requeue', { error: 'Lease abgelaufen; Job neu eingeordnet' })
      if (!moved.changed) continue
      recordRecovery('lease_expired', row.id, `lease_until < ${new Date(now).toISOString()}`, 'requeue', 'queued')
      out.requeued += 1
    } else {
      releaseLease(row.id)
      const blocked = transition(row.id, 'block', {
        exit: JOB_EXIT.blockedBeforeStart,
        error: 'Lease zweimal abgelaufen; Besitzer meldet sich nicht',
        finished_at: nowIso(),
      })
      if (!blocked.changed) continue
      recordRecovery('lease_expired', row.id, 'Lease nach Requeue erneut abgelaufen', 'block', 'blocked')
      out.blocked += 1
    }
    out.leases += 1
    out.actions += 1
  }
}

// 2. Verwaistes Kind: der Parent ist terminal, das Kind laeuft weiter. Das ist
// kein Fortschritt, sondern ein Baum, der seinen Auftrag verloren hat.
// `queued` bleibt Sache des Pump-Guards: der schreibt Trace und Eskalation,
// ein zweiter Blocker hier waere eine zweite Wahrheit fuer denselben Befund.
function sweepOrphanChildren(out, budget) {
  const orphans = all(
    `SELECT j.id, j.parent_id, p.state AS parent_state
       FROM jobs_active j JOIN jobs p ON p.id = j.parent_id
      WHERE j.state = 'running'
        AND p.state IN (${TERMINAL_PARENTS.map(() => '?').join(',')})
      ORDER BY j.created_at ASC LIMIT ?`,
    ...TERMINAL_PARENTS,
    Math.max(1, budget - out.actions),
  )
  for (const row of orphans) {
    if (out.actions >= budget) break
    releaseLease(row.id)
    const blocked = transition(row.id, 'block', {
      exit: JOB_EXIT.blockedBeforeStart,
      error: `Parent ${row.parent_id} ist ${row.parent_state}; Kind wurde gestoppt`,
      finished_at: nowIso(),
    })
    if (!blocked.changed) continue
    recordRecovery('orphan_child', row.id, `Parent ${row.parent_id} ist ${row.parent_state}`, 'block', 'blocked')
    out.orphaned += 1
    out.actions += 1
  }
}

// 3. Stale Wait: eine Wartemarke auf einem terminalen Job ist eine Zeile,
// die den naechsten Wake falsch adressiert. Auf queued/running bleibt sie
// stehen: der Wake setzt den Manager auf queued und der gestartete Resume-Turn
// liest Runden und Handoff erst danach aus `job_waits`. Ein Sweep in diesem
// Fenster wuerde den Rundenstand loeschen und den Manager wie Runde 1 starten.
function sweepStaleWaits(out, budget) {
  const staleWaits = all(
    `SELECT w.job_id FROM job_waits w JOIN jobs_active j ON j.id = w.job_id
      WHERE j.state IN (${TERMINAL_PARENTS.map(() => '?').join(',')}) LIMIT ?`,
    ...TERMINAL_PARENTS,
    Math.max(1, budget - out.actions),
  )
  for (const row of staleWaits) {
    if (out.actions >= budget) break
    run('DELETE FROM job_waits WHERE job_id = ?', row.job_id)
    recordRecovery('stale_wait', row.job_id, 'Job ist terminal', 'delete', 'wait entfernt')
    out.waits += 1
    out.actions += 1
  }
}

// 4. Stale Workspace-Lock: der Halter ist tot oder nicht mehr running. Ein
// Lock ohne lebenden Halter sperrt sonst einen Workspace fuer immer.
function sweepStaleLocks(out, now, budget) {
  const staleLocks = all(
    `SELECT w.workspace, w.job_id, j.state AS job_state
       FROM workspace_locks w LEFT JOIN jobs_active j ON j.id = w.job_id
      WHERE w.lease_until < ? OR j.id IS NULL OR j.state <> 'running'
      ORDER BY w.lease_until ASC LIMIT ?`,
    now,
    Math.max(1, budget - out.actions),
  )
  for (const row of staleLocks) {
    if (out.actions >= budget) break
    run('DELETE FROM workspace_locks WHERE workspace = ? AND job_id = ?', row.workspace, row.job_id)
    recordRecovery(
      'stale_workspace_lock',
      row.job_id,
      row.job_state ? `Job ist ${row.job_state}` : 'Halter-Job existiert nicht',
      'delete',
      `Workspace ${row.workspace} freigegeben`,
    )
    out.locks += 1
    out.actions += 1
  }
}
