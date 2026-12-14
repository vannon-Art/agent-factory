// Wiederaufnahme nach einem Neustart: was beim Absturz lief, wird fortgesetzt,
// nicht neu erfunden. Begrenzt (Versuche je Auftrag), fail-closed (unlesbarer
// Zustand blockt) und durch eine Sperre in der Datenbank gegen zwei startende
// Daemons geschuetzt. Jobs laufen durch den Guard, Missionen durch
// `blockMission`; jede Aktion bekommt eine Zeile in `recoveries`.
import { all, get, mapStores, run, tx, withWorkspace } from '../db.mjs'
import { newId, nowIso } from '../store.mjs'
import { trace } from '../trace.mjs'
import { emitEvent } from '../events/emit.mjs'
import { TERMINAL_JOB_STATES, transition } from '../domain/transitions.mjs'
import { JOB_EXIT } from '../job-exit.mjs'
import { getWorkspace } from '../workspaces.mjs'
import { blockMission } from '../mission/markers.mjs'
import { activeChildren } from './prompt.mjs'
import { rowsInStores } from './scheduler.mjs'

export const RESUME_LOCK_KEY = 'restart.resume.lock'
export const RESUME_KIND = 'restart_resume'
// N: derselbe Auftrag wird hoechstens dreimal fortgesetzt. Danach blockt er
// mit Grund, statt in einer Endlosschleife denselben halben Lauf zu wiederholen.
export const RESUME_MAX_ATTEMPTS = 3
const LOCK_TTL_MS = 120000
const LIMIT = 200

const TERMINAL = TERMINAL_JOB_STATES
const BUSY = new Set(['queued', 'running', 'waiting'])

function parseHolder(value) {
  try {
    const parsed = JSON.parse(String(value || 'null'))
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    // Eine unlesbare Sperrzeile ist keine Sperre: der naechste Start darf sie
    // uebernehmen, sonst blockiert ein halb geschriebener Wert den Betrieb.
    return {}
  }
}

// Die Sperre ist eine Zeile in `meta`, kein Dateipfad: pro Datenbank, mit Frist.
export function acquireResumeLock(owner, { ttlMs = LOCK_TTL_MS, now = Date.now() } = {}) {
  const wanted = String(owner || '').slice(0, 120)
  if (!wanted) return null
  return tx(() => {
    const holder = parseHolder(get('SELECT value FROM meta WHERE key = ?', RESUME_LOCK_KEY)?.value)
    if (holder.owner && holder.owner !== wanted && Number(holder.until) > now) return null
    run(
      `INSERT INTO meta(key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      RESUME_LOCK_KEY,
      JSON.stringify({ owner: wanted, until: now + Math.max(1000, Number(ttlMs) || LOCK_TTL_MS), at: nowIso() }),
    )
    const written = parseHolder(get('SELECT value FROM meta WHERE key = ?', RESUME_LOCK_KEY)?.value)
    return written.owner === wanted ? wanted : null
  })
}

export function releaseResumeLock(owner) {
  const holder = parseHolder(get('SELECT value FROM meta WHERE key = ?', RESUME_LOCK_KEY)?.value)
  if (!owner || holder.owner !== String(owner)) return false
  run('DELETE FROM meta WHERE key = ?', RESUME_LOCK_KEY)
  return true
}

// Der Zaehler kommt aus dem Ledger, nicht aus dem Speicher: ein Neustart macht
// das Limit sonst nach jedem Absturz wieder frei.
export function resumeAttempts(refId) {
  return Number(get(
    `SELECT COUNT(*) AS n FROM recoveries
      WHERE kind = ? AND ref_id = ? AND action LIKE 'resume%'`,
    RESUME_KIND,
    refId,
  )?.n || 0)
}

function recordResume(refId, action, cause, result) {
  run(
    'INSERT INTO recoveries(id, kind, ref_id, cause, action, result, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    newId('recovery'),
    RESUME_KIND,
    refId,
    String(cause).slice(0, 500),
    action,
    String(result).slice(0, 500),
    nowIso(),
  )
}

function parseJsonArray(value) {
  try {
    const parsed = JSON.parse(String(value ?? '[]'))
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

// Setup = geclaimt, aber kein Provider-Aufruf; Exchange = Aufruf begonnen.
export function jobPhase(row) {
  return row?.started_at || row?.provider || row?.model ? 'exchange' : 'setup'
}

function missionProblem(row) {
  if (!row.mission_id) return null
  const mission = get('SELECT id, state, revision FROM missions WHERE id = ?', row.mission_id)
  if (!mission) return 'mission_missing'
  if (mission.state !== 'running') return `mission_${mission.state}`
  const wanted = Number(row.revision)
  if (wanted > 0 && wanted !== Number(mission.revision || 1)) return 'stale_revision'
  return null
}

// Jede Bedingung ist ein Grund, nicht fortzusetzen. Ein Nutzerabbruch schlaegt
// alles, ein kaputter Vertrag schlaegt jedes Zeitlimit.
function jobBlockReason(row, attempts, maxAttempts) {
  if (Number(row.cancel_requested || 0) === 1) return 'cancel_requested'
  if (!parseJsonArray(row.approvals)) return 'approvals_unreadable'
  if (row.parent_id) {
    const parent = get('SELECT id, state FROM jobs WHERE id = ?', row.parent_id)
    if (!parent) return 'parent_missing'
    if (TERMINAL.has(parent.state)) return 'parent_terminal'
  }
  const mission = missionProblem(row)
  if (mission) return mission
  if (row.workspace) {
    try { getWorkspace(row.workspace) } catch { return 'workspace_missing' }
  }
  if (attempts >= maxAttempts) return 'resume_limit_reached'
  return null
}

export function planJobResume(row, { maxAttempts = RESUME_MAX_ATTEMPTS } = {}) {
  const attempts = resumeAttempts(row.id)
  const phase = jobPhase(row)
  const block = jobBlockReason(row, attempts, maxAttempts)
  return { resume: !block, block, attempts, phase }
}

function releaseResources(jobId) {
  run('UPDATE jobs SET lease_until = NULL WHERE id = ?', jobId)
  run('DELETE FROM workspace_locks WHERE job_id = ?', jobId)
}

function requeueJob(row, plan) {
  run('UPDATE jobs SET lease_until = NULL WHERE id = ?', row.id)
  run('DELETE FROM workspace_locks WHERE job_id = ?', row.id)
  const moved = transition(row.id, 'requeue', { error: null }, { expectState: 'running' })
  if (!moved.changed) return false
  recordResume(row.id, `resume:${plan.phase}`, `Neustart: running in Phase ${plan.phase}`, `Versuch ${plan.attempts + 1}`)
  return true
}

function blockJob(row, plan) {
  releaseResources(row.id)
  run('DELETE FROM job_waits WHERE job_id = ?', row.id)
  const blocked = transition(row.id, 'block', {
    exit: JOB_EXIT.blockedBeforeStart, error: `Wiederaufnahme verweigert: ${plan.block}`, finished_at: nowIso(),
  }, { expectState: row.state })
  if (!blocked.changed) return false
  recordResume(row.id, 'block', plan.block, `blocked (${JOB_EXIT.blockedBeforeStart})`)
  return true
}

function resumeRunningJobs(out, maxAttempts, limit) {
  const rows = rowsInStores(`SELECT * FROM jobs_active WHERE state = 'running' ORDER BY created_at ASC LIMIT ?`, limit)
  for (const row of rows) {
    withWorkspace(row._store || '', () => {
      const plan = planJobResume(row, { maxAttempts })
      if (!plan.resume) {
        if (blockJob(row, plan)) out.blocked.push({ jobId: row.id, reason: plan.block })
        return
      }
      if (requeueJob(row, plan)) out.resumed.push({ jobId: row.id, phase: plan.phase, attempt: plan.attempts + 1 })
    })
  }
}

function resumeWaitingJobs(out, maxAttempts, limit) {
  const rows = rowsInStores(`SELECT * FROM jobs_active WHERE state = 'waiting' ORDER BY created_at ASC LIMIT ?`, limit)
  for (const row of rows) withWorkspace(row._store || '', () => resumeWaitingRow(out, row, maxAttempts))
}

function resumeWaitingRow(out, row, maxAttempts) {
  if (!get('SELECT job_id FROM job_waits WHERE job_id = ?', row.id)) {
    const plan = { attempts: resumeAttempts(row.id), phase: jobPhase(row), block: 'waiting_without_wait_row' }
    if (blockJob(row, plan)) out.blocked.push({ jobId: row.id, reason: plan.block })
    return
  }
  // Lebende Kinder sind kein Befund: der Wake-Pfad gehoert ihnen, nicht dem
  // Neustart. Nur ein Warten ohne Kind ist ein haengender Manager.
  if (activeChildren(row.id).length) return
  const attempts = resumeAttempts(row.id)
  if (attempts >= maxAttempts) {
    const plan = { attempts, phase: jobPhase(row), block: 'resume_limit_reached' }
    if (blockJob(row, plan)) out.blocked.push({ jobId: row.id, reason: plan.block })
    return
  }
  const moved = transition(row.id, 'resume', {}, { expectState: 'waiting' })
  if (!moved.changed) return
  recordResume(row.id, 'resume:waiting', 'Neustart: Warten ohne aktives Kind', `Versuch ${attempts + 1}`)
  out.resumed.push({ jobId: row.id, phase: 'waiting', attempt: attempts + 1 })
}

// Eine Mission wird nur fortgesetzt, wenn ihre Stufe einen deutbaren Job hat.
// Alles andere blockt mit Namen statt zu raten; danach schiebt der Advance.
function missionProblemOf(mission) {
  const stage = get(
    'SELECT * FROM mission_stages WHERE mission_id = ? AND stage = ?',
    mission.id,
    mission.stage,
  )
  if (!stage) return 'stage_row_missing'
  if (!stage.job_id) return 'stage_without_job'
  const job = get('SELECT id, state FROM jobs WHERE id = ?', stage.job_id)
  if (!job) return 'stage_job_missing'
  if (!TERMINAL.has(job.state) && !BUSY.has(job.state)) return `stage_job_state_unknown:${job.state}`
  return null
}

async function resumeMissions(out) {
  // Missionen liegen in ihren Workspace-Stores: je Store lesen und jede
  // betroffene Mission in ihrem eigenen Store blocken.
  for (const { storeId, value } of mapStores(() => all(`SELECT * FROM missions WHERE state = 'running' ORDER BY created_at ASC`))) {
    for (const mission of value) {
      await withWorkspace(storeId, async () => {
        const problem = missionProblemOf(mission)
        if (!problem) return
        const applied = await blockMission(mission, mission.stage, `Wiederaufnahme verweigert: ${problem}`)
        recordResume(mission.id, 'mission_block', problem, applied ? 'Mission blockiert' : 'Marker abgelehnt')
        if (applied) out.missions.push({ missionId: mission.id, reason: problem })
      })
    }
  }
}

function closeUnfinishedRuns() {
  return Number(run(`UPDATE runs SET ended_at = ?, outcome = 'crash' WHERE ended_at IS NULL`, nowIso())?.changes || 0)
}

// Ein abgebrochener Lauf darf keine "working"-Zeile auf dem Board hinterlassen.
function resetWorkingStatuses() {
  return Number(run(
    `UPDATE agent_status SET state = 'idle', summary = ?, updated_at = ? WHERE state = 'working'`,
    'Daemon neu gestartet; vorheriger Lauf wird wieder aufgenommen.',
    nowIso(),
  )?.changes || 0)
}

function announce(out) {
  const jobs = out.resumed.length + out.blocked.length
  if (jobs) {
    // Eigener Schluessel mit Zeitstempel: der zweite Neustart ist ein eigener
    // Vorgang, kein Duplikat des ersten.
    emitEvent('daemon.recover', {
      jobs,
      resumed: out.resumed.length,
      blocked: out.blocked.length,
      missions: out.missions.length,
    }, { dedupeKey: `evt:daemon.recover:${nowIso()}`, correlationId: 'system' })
  }
  if (out.statuses) {
    emitEvent('daemon.recover_status', { statuses: out.statuses }, {
      dedupeKey: `evt:daemon.recover_status:${nowIso()}`,
      correlationId: 'system',
    })
  }
}

export async function resumeAfterRestart({ owner, maxAttempts = RESUME_MAX_ATTEMPTS, limit = LIMIT } = {}) {
  const who = String(owner || `pid:${process.pid}`)
  const out = {
    locked: false, owner: who, runs: 0, statuses: 0,
    resumed: [], blocked: [], missions: [],
  }
  if (!acquireResumeLock(who)) {
    out.locked = true
    await trace('recovery.restart_skipped', { owner: who, grund: 'lock_held' })
    return out
  }
  try {
    out.runs = closeUnfinishedRuns()
    out.statuses = resetWorkingStatuses()
    const budget = Math.max(1, Number(limit) || LIMIT)
    resumeRunningJobs(out, maxAttempts, budget)
    resumeWaitingJobs(out, maxAttempts, budget)
    await resumeMissions(out)
    announce(out)
    await trace('recovery.restart', {
      owner: who,
      runs: out.runs,
      statuses: out.statuses,
      resumed: out.resumed.length,
      blocked: out.blocked.length,
      missions: out.missions.length,
      maxAttempts,
    })
    return out
  } finally {
    releaseResumeLock(who)
  }
}
