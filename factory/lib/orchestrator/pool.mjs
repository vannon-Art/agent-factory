// Worker-Pool: eine Welle, Kapazitaet aus drei Quellen, ein Claim pro Job.
// Die Scheduler-Regeln liegen in scheduler.mjs, das Start-Gate in
// queue-guard.mjs, der Job-Lebenszyklus in turn/. Hier wird nur gestartet.
import os from 'node:os'
import { config, nowIso } from '../store.mjs'
import { all, get, mapStores, withWorkspace } from '../db.mjs'
import { trace } from '../trace.mjs'
import { emitStage } from '../events/emit.mjs'
import { appendSessionReport } from '../context-compression.mjs'
import { providerCapacity, rpmLimitFor } from '../router.mjs'
import { recordJobOutcome } from '../model-router.mjs'
import { jobFromRow } from '../records.mjs'
import { statusForJobError } from '../agent-state.mjs'
import { advanceReleases } from '../release-service.mjs'
import { JOB_EXIT, exitForError } from '../job-exit.mjs'
import { planContextRecovery } from '../context-recovery.mjs'
import { transition } from '../domain/transitions.mjs'
import { clearWait } from './prompt.mjs'
import {
  acquireWorkspaceLock, candidateProblem, capacityWorkers, nextCandidate, releaseWorkspaceLock,
} from './scheduler.mjs'
import { LEASE_MS, claimLease, releaseLease } from './recovery.mjs'
import { dispatchOutbox } from './heartbeat.mjs'
import { blockQueuedJob, blockWhitelisted, jobRunnableProblem } from './queue-guard.mjs'
import { state, work } from './state.mjs'

// Die Welle darf den Daemon nicht mitreissen: `pump` wird aus Timern,
// `setImmediate` und dem Job-Ende ohne await aufgerufen. Wirft eine Transaktion
// darin (z. B. `database is locked` unter Last), waere das eine unbehandelte
// Ablehnung ausserhalb jedes Jobs — und Node beendet den Prozess dafuer. Der
// Fehler gehoert in den Trace, die naechste Welle kommt vom naechsten Takt.
export async function pump() {
  try {
    await pumpOnce()
  } catch (error) {
    await trace('queue.pump_error', { fehler: error.message }).catch(() => {})
  }
}

async function pumpOnce() {
  if (state.shuttingDown) return
  // Kapazitaet aus drei Quellen: Konfiguration, gemessene freie Provider-Slots
  // und CPU-Last. Eine Welle, die nur warten muesste, bleibt queued — sie wird
  // nicht mit Exit 3 abgefertigt.
  // Das RPM-Fenster muss dasselbe sein, mit dem die Route arbeitet. Der
  // Default 40 ist ein Fallback, kein Limit: mit FACTORY_RPM_LIMIT=1000 und
  // vollem 40er-Fenster hat der Pump sich sonst selbst auf einen Worker
  // gedrosselt, obwohl noch Slots frei waren.
  const capacity = providerCapacity(undefined, rpmLimitFor())
  const maxWorkers = capacityWorkers({
    configured: config.workers ?? 3,
    freeSlots: capacity.freeSlots,
    keyCount: capacity.keyCount,
    load: config.workerLoadCap === false ? 0 : os.loadavg()[0],
    cpus: os.cpus().length,
  })
  const whitelist = Array.isArray(config.workerRoles) && config.workerRoles.length ? config.workerRoles : null
  while (work.active < maxWorkers) {
    // Kandidatenliste statt Einzelzeile: ein wartender oder gesperrter Job
    // darf die naechsten nicht blockieren. Reihenfolge und Kandidatenmenge
    // stehen in scheduler.mjs — hier wird nicht zum zweiten Mal sortiert.
    const rows = nextCandidate({ whitelist, limit: 50 })
    if (!rows.length) {
      await blockWhitelisted(whitelist)
      break
    }
    if (!(await startCandidate(rows, maxWorkers))) break
  }
}

// Ein Kandidat aus der Welle: Gate, Abhaengigkeit, Workspace-Lock, Claim.
// Rueckgabe true heisst gestartet; false heisst, die Welle ist zu Ende.
async function startCandidate(rows, maxWorkers) {
  for (const row of rows) {
    if (work.active >= maxWorkers) break
    // Jeder Kandidat laeuft in seinem eigenen Store: Gate, Lock, Claim und
    // der ganze Turn gehoeren zu genau einer Datei.
    if (await withWorkspace(row.workspace || '', () => attemptCandidate(row))) return true
  }
  return false
}

async function attemptCandidate(row) {
  // Veraltete Arbeit wird nicht ausgefuehrt. Der Grund steht im Trace, der
  // Job endet blocked — sichtbar, nicht still verschwunden.
  const unsafe = jobRunnableProblem(row)
  if (unsafe) {
    await blockQueuedJob(row, unsafe, 'queue.blocked_unsafe')
    return false
  }
  // Abhaengigkeiten: warten heisst warten, nicht scheitern. Eine kaputte
  // Kette (fehlender oder gescheiterter Vorgaenger) blockt sichtbar.
  const problem = candidateProblem(row)
  if (problem?.wait) return false
  if (problem?.block) {
    await blockQueuedJob(row, problem.block, 'queue.dependency_blocked')
    return false
  }
  // Genau ein Schreiber pro Workspace. Wer den Lock nicht bekommt, bleibt
  // queued und kommt im naechsten Takt dran — kein Exit 3.
  if (!acquireWorkspaceLock(row, { ttlMs: LEASE_MS })) return false
  if (!claimCandidate(row)) return false
  return true
}

// Zwei pump()-Aufrufe duerfen denselben Job nicht doppelt starten.
function claimCandidate(row) {
  const queuedAt = Date.parse(row.queued_at || row.created_at || '')
  if (Number.isFinite(queuedAt)) {
    emitStage('queue_wait', Date.now() - queuedAt, { jobId: row.id, sessionId: row.session_id, extra: { role: row.role } })
  }
  const claimed = transition(row.id, 'claim', { started_at: nowIso() }, { expectState: 'queued' })
  if (!claimed.changed) { releaseWorkspaceLock(row.id); return false }
  // Die Frist beginnt mit dem Claim, nicht mit dem ersten Modellaufruf: ein
  // Job, der zwischen Claim und Loop stirbt, ist sonst unsichtbar.
  claimLease(row.id)
  startJob(row)
  return true
}

// Der Job laeuft ausserhalb der Schleife, damit die Welle weiter startet.
function startJob(row) {
  const job = jobFromRow(row)
  job.state = 'running'
  work.active += 1
  // Der ganze Turn laeuft im Store des Jobs: Session, Job, Mission und
  // Locks desselben Workspace bleiben in einer Datei beisammen.
  withWorkspace(job.workspace || '', async () => {
    try {
      // Lazy: der Turn-Pfad importiert den Pump nicht, aber er soll nicht
      // schon beim Werkzeugstart geladen werden.
      const { runJob } = await import('./turn/run.mjs')
      await runJob(job)
    } catch (error) {
      await recoverOrFail(job, error)
    } finally {
      // Egal wie der Lauf endet: die Frist und der Workspace-Lock gehoeren
      // nicht mehr diesem Prozess.
      releaseLease(job.id)
      releaseWorkspaceLock(job.id)
      work.active -= 1
      // Der Weckruf eines wartenden Managers liegt als `job.end` in der
      // Outbox (handlers.mjs). Zugestellt wurde sie bisher nur beim Init,
      // beim Wechsel eines Managers nach `waiting` und im Heartbeat — also
      // im 30-Sekunden-Takt. Damit stieg eine Delegationskette nur eine
      // Stufe pro Takt: vier Ebenen waren zwei Minuten Wartezeit. Jetzt
      // wird die Outbox direkt nach dem Job-Ende geleert; der Heartbeat
      // bleibt das Sicherheitsnetz fuer verpasste Zustaellungen.
      void dispatchOutbox().catch((error) => trace('event.dispatch_error', { fehler: error.message }).catch(() => {}))
      // Ein freier Slot startet sofort den naechsten Job. Ohne diesen Anstoss
      // wartete die Kette bis zum Heartbeat-Takt (mit `active > 0` laenger),
      // obwohl die Arbeit bereit lag — die Delegationskette zahlte pro Hop
      // bis zu einem vollen Takt Wartezeit.
      void pump()
      // Der letzte Job eines Sessions-Loops soll die Freigabe sofort
      // vorbereiten, nicht erst beim naechsten 30s-Heartbeat.
      void advanceReleases().catch((error) => trace('release.advance_error', { error: error.message }).catch(() => {}))
      // Der Rest der Welle laeuft im naechsten Takt weiter, wenn selbst das
      // Nachsehen fehlschlaegt — ein Fehler im finally darf den Job nicht
      // nachtraeglich als unbehandelte Ablehnung aus dem Prozess werfen.
      try {
        if (!state.shuttingDown && mapStores(() => get(`SELECT 1 AS x FROM jobs_active WHERE state = 'queued' LIMIT 1`)).some((hit) => hit.value)) setImmediate(pump)
      } catch (error) {
        void trace('queue.pump_error', { fehler: error.message }).catch(() => {})
      }
    }
  })
}

// Exit 93 ist keine Sackgasse: der Kontext wird einmal halbiert und der Job
// erneut eingereiht. Erst wenn kein Budget mehr zu holen ist, endet er als
// failed/93 (`lib/context-recovery.mjs`).
async function recoverOrFail(job, error) {
  if (error.code === 'context_overflow') {
    const recovery = planContextRecovery(job.id, job.context || '')
    if (recovery) {
      transition(job.id, 'requeue', { context: recovery.context })
      await trace('context.recovery', {
        jobId: job.id,
        role: job.role,
        vonBytes: recovery.fromBytes,
        nachBytes: recovery.toBytes,
        budgetBytes: recovery.budgetBytes,
      })
      job.state = 'queued'
      return
    }
  }
  await failRunningJob(job, error)
}

async function failRunningJob(job, error) {
  const finished = nowIso()
  // Die Zuordnung Fehler->Exit liegt in `lib/job-exit.mjs`: Kapazitaet 3,
  // Kontextbudget 93, Route erschoepft 94, alles Unbehandelte 99.
  const exit = exitForError(error)
  transition(job.id, 'finish', { state: 'failed', exit, error: error.message, finished_at: finished })
  clearWait(job.id)
  if (job.jobKind !== 'skill_outjob') statusForJobError(job, error)
  // Skill-Outjobs sind Produktions-Metadaten, keine Agenten- oder Modellleistung.
  await recordOutcomeQuietly(job)
  await trace('job.end', {
    jobId: job.id,
    role: job.role,
    status: 'failed',
    exit,
    fehler: error.message,
  })
  if (job.sessionId && job.jobKind !== 'skill_outjob') {
    try {
      await appendSessionReport({
        sessionId: job.sessionId, job,
        status: 'failed', exit, error: error.message,
      })
    } catch (reportError) {
      await trace('session.report_error', { jobId: job.id, sessionId: job.sessionId, fehler: reportError.message })
    }
  }
  // Der Weckruf laeuft ueber das `job.end`-Event; kein direkter Pfad.
}

// Eine Scoring-Probe ist kein Job-Ergebnis: ein Fehler hier darf den Job nicht
// kippen. Verschwinden darf er trotzdem nicht — er bekommt eine eigene
// Trace-Zeile mit Job, Rolle und Meldung. `record` ist injizierbar, damit der
// Fehlerpfad ohne kaputte Datenbank pruefbar ist; im Betrieb ist es
// `recordJobOutcome`.
export async function recordOutcomeQuietly(job, record = recordJobOutcome) {
  try {
    if (job.jobKind !== 'skill_outjob') record(job.id)
  } catch (error) {
    await trace('job.outcome_error', {
      jobId: job.id,
      role: job.role,
      fehler: error.message,
    }).catch((traceError) => console.error('pool: job.outcome_error nicht schreibbar', traceError.message))
  }
}

export { JOB_EXIT }
