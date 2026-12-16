// Board- und Lese-API: Thread-Post, Boardzustand, Lauf- und Aktenansicht,
// Skill-Outjob. Alles hier liest; der einzige Schreibpfad ist das Einreihen.
import { execFileSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { all, get } from '../../db.mjs'
import { trace } from '../../trace.mjs'
import { jobFromRow } from '../../records.mjs'
import { agentStatuses } from '../../agent-state.mjs'
import { boardPostIn, threads } from '../../board-repo.mjs'
import { boardDigest } from '../../board-context.mjs'
import { enqueue } from '../../job-queue.mjs'

export async function boardPost(input) {
  return boardPostIn(input, enqueue)
}

export const runsList = (limit = 20) =>
  all(
    `SELECT r.id, r.source, r.pid, r.started_at, r.ended_at, r.outcome,
       (SELECT COUNT(*) FROM jobs_active j WHERE j.run_id = r.id) AS jobs
     FROM runs r ORDER BY r.started_at DESC LIMIT ?`,
    Math.max(1, Math.min(Number(limit) || 20, 100)),
  ).map((r) => ({
    id: r.id,
    source: r.source,
    pid: r.pid,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    outcome: r.outcome,
    jobs: r.jobs,
  }))

// Die Akte braucht Beziehungen und Auftragsdaten, nicht nur die Jobzeile.
// Additiv: die alten Felder bleiben, alles Neue ist aus vorhandenen Tabellen
// gelesen (jobs, missions, escalations) — keine zweite Wahrheit.
import { findRowStoreId as findJobStoreId, withWorkspace as withJobStore } from '../../db.mjs'

export function jobDetail(id) {
  const ws = findJobStoreId('jobs', 'id', id)
  return ws === null ? jobDetailInStore(id) : withJobStore(ws, () => jobDetailInStore(id))
}

// Schritt-Zeitleiste aus den persistierten Trace-Events (tool.call):
// Lesen/Ändern/Shell je Werkzeugaufruf mit Ziel und Zustand. Die
// Ringpuffer-Historie des Debug-Servers ist die falsche Quelle —
// die Events-Tabelle ueberlebt Neustarts und gehoert zum Job.
function jobStepsAndAttempts(id, replacesJobId) {
  const mapped = all(
    `SELECT at, data FROM events WHERE type = 'tool.call' AND data LIKE ? ORDER BY seq ASC LIMIT 200`,
    `%"jobId":"${id}"%`,
  ).map((row) => {
    let parsed = {}
    try { parsed = JSON.parse(row.data || '{}') } catch { parsed = {} }
    const tool = String(parsed.werkzeug || parsed.tool || '')
    const lower = tool.toLowerCase()
    const kind = /read|search|list|find|grep/.test(lower) ? 'Lesen'
      : /write|replace|patch|edit|create|delete|remove|move|rename/.test(lower) ? 'Ändern'
      : lower === 'shell' ? 'Shell' : tool || 'Werkzeug'
    return { kind, tool, ziel: String(parsed.ziel || ''), ok: parsed.ok === true, at: row.at }
  })
  // Wiederholte gleiche Schritte (Erkundungs-Schleifen lesen dieselbe
  // Datei dutzendfach) falten: die Akte zeigt den Weg, kein Rauschen.
  const steps = []
  for (const step of mapped) {
    const prev = steps[steps.length - 1]
    if (prev && prev.kind === step.kind && prev.tool === step.tool && prev.ziel === step.ziel && prev.ok === step.ok) {
      prev.count += 1
    } else steps.push({ ...step, count: 1 })
  }
  const continuations = Number(
    get('SELECT COUNT(*) AS c FROM jobs WHERE replaces_job_id = ?', id)?.c || 0,
  )
  return { steps, attempts: { replaces: replacesJobId || null, continuations } }
}

// Diff-Sicht fuer repo-gebundene Jobs: was der Arbeitsbaum gegen HEAD
// veraendert hat (Stat + gecappter Text) plus neue, noch ungetrackte
// Dateien als Namen. Nur lesend, nur wenn der Baum existiert — sonst
// ehrlich null statt einer erfundenen Leere.
function jobDiffFor(row) {
  if (!row?.repo_id) return null
  const repo = get('SELECT local_path FROM github_repos WHERE id = ?', row.repo_id)
  const local = repo?.local_path ? path.resolve(repo.local_path) : ''
  if (!local || !existsSync(path.join(local, '.git'))) return null
  const git = (args) => execFileSync('git', ['-C', local, ...args], { encoding: 'utf8', timeout: 5000 }).trim()
  try {
    const stat = git(['diff', '--stat', 'HEAD']) || null
    const text = stat ? git(['diff', 'HEAD']).slice(0, 6000) || null : null
    const untracked = git(['ls-files', '--others', '--exclude-standard'])
      .split('\n').filter(Boolean).slice(0, 20)
      .map((name) => {
        try { return `${name} (${statSync(path.join(local, name)).size} Byte)` } catch { return name }
      })
    if (!stat && !untracked.length) return { stat: null, text: null, untracked: [] }
    return { stat, text, untracked }
  } catch {
    return null
  }
}

function jobDetailInStore(id) {
  const row = get('SELECT * FROM jobs WHERE id = ?', id)
  if (!row) return null
  const base = jobFromRow(row)
  const children = all(
    'SELECT id, role, state, exit FROM jobs WHERE parent_id = ? ORDER BY created_at ASC',
    id,
  ).map((child) => ({ id: child.id, role: child.role, state: child.state, exit: child.exit ?? null }))
  const mission = row.mission_id
    ? get('SELECT id, revision, stage, state FROM missions WHERE id = ?', row.mission_id)
    : null
  const escalation = get(
    `SELECT id, cause, severity, owner, next_action, state FROM escalations
     WHERE job_id = ? AND state != 'resolved' ORDER BY created_at DESC LIMIT 1`,
    id,
  )
  const { steps, attempts } = jobStepsAndAttempts(id, row.replaces_job_id)
  return {
    ...base,
    missionId: row.mission_id || null,
    revision: row.revision ?? null,
    // Abgeleitet, nicht gespeichert: ein Ergebnis unter alter Revision ist
    // sichtbar veraltet, statt geloescht zu werden.
    stale: Boolean(row.mission_id && Number(row.revision ?? 0) < Number(mission?.revision || 0)),
    // Persistiert (B4.3): bleibt sichtbar, auch wenn `stale` nach einem Replan
    // wieder falsch waere. Loeschen waere Ergebnisvernichtung.
    superseded: row.superseded_by !== null && row.superseded_by !== undefined,
    supersededBy: row.superseded_by ?? null,
    acceptance: row.acceptance || '',
    leaseUntil: row.lease_until ?? null,
    steps,
    attempts,
    diff: jobDiffFor(row),
    children,
    mission: mission ? { id: mission.id, revision: mission.revision, stage: mission.stage, state: mission.state } : null,
    escalation: escalation
      ? {
          id: escalation.id,
          cause: escalation.cause,
          severity: escalation.severity,
          owner: escalation.owner,
          nextAction: escalation.next_action,
          state: escalation.state,
        }
      : null,
  }
}

// Alter Name bleibt der Route erhalten; jetzt mit Beziehungen.
export function job(id) {
  return jobDetail(id)
}

export function boardState(sessionId = null) {
  return { threads: threads(sessionId), statuses: agentStatuses(), digest: boardDigest() }
}

export async function scheduleSkillOutjob(sourceJobId, { force = false } = {}) {
  const row = get('SELECT * FROM jobs WHERE id = ?', String(sourceJobId || '').trim())
  if (!row) throw Object.assign(new Error('Job unbekannt'), { code: 'not_found' })
  if (String(row.job_kind || 'work') === 'skill_outjob') {
    throw Object.assign(new Error('Ein Skill-Outjob kann keinen weiteren Outjob ausloesen'), { code: 'bad_request' })
  }
  if (row.state !== 'complete' || Number(row.exit) !== 0 || row.contract_error) {
    throw Object.assign(new Error('Skill-Outjob braucht einen sauber abgeschlossenen Job'), { code: 'bad_request' })
  }
  const existing = get(
    `SELECT * FROM jobs WHERE source_job_id = ? AND job_kind = 'skill_outjob' ORDER BY created_at DESC LIMIT 1`,
    row.id,
  )
  if (existing && (['queued', 'running'].includes(existing.state) || (!force && existing.state === 'complete'))) {
    return { ok: true, alreadyExists: true, outjob: jobFromRow(existing) }
  }
  const outjob = await enqueue({
    role: row.role,
    task: `Skill-Schmiede Outjob fuer ${row.role} (${row.id.slice(-8)})`,
    context: `SQLite-Daten und Aufgaben-Spezifikation von ${row.id} auswerten, Skill erstellen/weiterentwickeln und eigene Aktivierungs-Animation entwerfen.`,
    // Session-Notizen kommen über source_job_id aus der DB. So bleibt der
    // Outjob auch nach Schließen seiner ursprünglichen Session einreihbar.
    sessionId: null,
    workspace: '',
    jobKind: 'skill_outjob',
    sourceJobId: row.id,
    skillOutjob: false,
  })
  await trace('skill.outjob.queued', {
    outjobId: outjob.id,
    sourceJobId: row.id,
    agentId: row.agent_id || null,
    role: row.role,
    trigger: force ? 'manual' : 'api',
  })
  return { ok: true, alreadyExists: false, outjob }
}
