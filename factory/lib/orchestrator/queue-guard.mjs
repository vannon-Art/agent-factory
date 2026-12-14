// Start-Gate der Queue: ein Job, der unter altem Auftrag oder unter einem
// terminal gescheiterten Parent laeuft, wird sichtbar blockiert statt
// ausgefuehrt. Die Regeln liegen hier, der Pump ruft sie nur auf.
import { all, get } from '../db.mjs'
import { nowIso } from '../store.mjs'
import { trace } from '../trace.mjs'
import { escalate } from '../escalations.mjs'
import { JOB_EXIT } from '../job-exit.mjs'
import { isFailedJob, isOpenJob } from '../domain/hierarchy.mjs'
import { transition } from '../domain/transitions.mjs'

// Ein Job kann in der Queue veralten: neue Mission-Revision oder ein Parent,
// der inzwischen terminal fehlgeschlagen ist. Der Guard blockt ihn, statt ihn
// unter altem Auftrag zu starten. Exportiert, damit der Test dieselbe Regel
// prueft, die der Pump anwendet.
export function jobRunnableProblem(job = {}) {
  // Persistierte Invalidierung zuerst: sie bleibt wahr, auch wenn die Mission
  // inzwischen wieder eine passende Revision traegt (Replan, Rollback).
  if (job.superseded_by !== null && job.superseded_by !== undefined) return 'superseded'
  if (job.mission_id) {
    const mission = get('SELECT revision FROM missions WHERE id = ?', job.mission_id)
    if (!mission) return 'mission_missing'
    if (Number(job.revision || 0) !== Number(mission.revision || 1)) return 'stale_revision'
  }
  if (job.parent_id) {
    const parent = get('SELECT state, exit FROM jobs WHERE id = ?', job.parent_id)
    if (!parent) return 'parent_missing'
    // Ein Parent mit Exit 96 wartet; er ist kein Startgrund fuer neue Kinder.
    // Die Zustandspruefung bleibt damit so streng wie vorher.
    if (isFailedJob(parent) || isOpenJob(parent)) return 'parent_terminal'
  }
  return null
}

// Ein Job, der wegen Abhaengigkeit oder einer kaputten Vorgaengerkette nicht
// starten darf, wird sichtbar blockiert — mit Protokoll und Eskalation, nicht
// still liegen gelassen.
export async function blockQueuedJob(row, reason, traceType) {
  const blocked = transition(row.id, 'block', {
    exit: JOB_EXIT.blockedBeforeStart,
    error: `nicht gestartet: ${reason}`,
    finished_at: nowIso(),
  })
  if (!blocked.changed) return
  await trace(traceType, {
    jobId: row.id,
    role: row.role,
    reason,
    missionId: row.mission_id || null,
  })
  await raiseBlockedJob(row, reason)
  await trace('job.end', { jobId: row.id, role: row.role, status: 'blocked', exit: JOB_EXIT.blockedBeforeStart })
}

// Ein Job, den der Guard nicht startet, ist ein Fall — kein stiller Exit.
// Idempotent pro (cause, job): ein zweiter Pump-Lauf erzeugt keinen zweiten
// offenen Fall, auch wenn der Job keine Mission hat.
export async function raiseBlockedJob(row, reason) {
  try {
    const cause = `job_blocked_unsafe:${row.id}:${reason}`
    // Derselbe Fall, dieselbe Identitaet: der Schreiber dedupliziert.
    escalate({
      missionId: row.mission_id || null,
      jobId: row.id,
      cause,
      evidence: JSON.stringify({
        reason,
        role: row.role,
        state: row.state,
        revision: row.revision ?? null,
      }),
      owner: 'orchestrator',
      nextAction: `Job ${row.role} (${row.id}) pruefen: ${reason}`,
    })
  } catch (escalationError) {
    await trace('escalation.failed', {
      jobId: row.id,
      fehler: String(escalationError?.message || escalationError).slice(0, 300),
    })
  }
}

// Rollen-Whitelist aus `config.workerRoles`: eine queued Rolle, die nicht in
// der Liste steht, wird blockiert und benannt — nicht still uebersprungen.
export async function blockWhitelisted(whitelist) {
  if (!whitelist) return
  const blocked = all(
    `SELECT id, role, parent_id FROM jobs_active WHERE state = 'queued' AND role NOT IN (${whitelist.map(() => '?').join(',')})`,
    ...whitelist,
  )
  for (const job of blocked) {
    transition(job.id, 'block', { exit: JOB_EXIT.blockedBeforeStart, error: `Rolle ${job.role} ist nicht in config.workerRoles`, finished_at: nowIso() })
    trace('queue.whitelist_blocked', { jobId: job.id, role: job.role })
    await trace('job.end', { jobId: job.id, role: job.role, status: 'blocked', exit: JOB_EXIT.blockedBeforeStart })
  }
}

// Die Regel "ein Manager ohne Kind-Job ist keine Abnahme" steht in
// `mission/gate.mjs` (`DELEGATING_ROLES` plus Kindzahl im `treeState`). Eine
// zweite Fassung stand hier und hatte keinen Aufrufer — ein Kommentar, der
// behauptete, der Guard brauche sie, macht aus toter Kopie keine Regel.
