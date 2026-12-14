// evidence.mjs — aus relation.mjs gezogen (Basis 4776aa5).
// Bloecke sind zeilengleich verschoben; nur Importe und Exportliste sind neu.

import { all, get, run, tx } from '../db.mjs'
import { emitEvent } from '../events/emit.mjs'
import { newId, nowIso } from '../store.mjs'
import { DEFAULT_THRESHOLD, ERROR_CLASSES, REVIEW_ROLES, actorName, actorRole, classifyFindingError, clean, digest, findingLocation, hasEvidenceLocation, isRejectedFinding, resolveMakerActor, severityOf } from './base.mjs'
import { ensureContextState, escalationForFocus, refreshObserverFocus, updateAgentContextState } from './focus.mjs'

function statsRow(observerId, targetId, errorClass) {
  return get(
    'SELECT * FROM agent_relation_stats WHERE observer_id = ? AND target_id = ? AND error_class = ?',
    observerId, targetId, errorClass,
  )
}

function bumpStats({ observerId, targetId, errorClass, role, severity, confirmed, rejected = false, jobId = '' }) {
  const at = nowIso()
  const lastJobId = String(jobId || '').trim() || null
  run(
    `INSERT INTO agent_relation_stats
     (observer_id, target_id, error_class, role, reported, confirmed, false_alarms, severity_sum, last_job_id, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
     ON CONFLICT(observer_id, target_id, error_class) DO UPDATE SET
       role = excluded.role,
       reported = agent_relation_stats.reported + 1,
       confirmed = agent_relation_stats.confirmed + excluded.confirmed,
       false_alarms = agent_relation_stats.false_alarms + excluded.false_alarms,
       severity_sum = agent_relation_stats.severity_sum + excluded.severity_sum,
       last_job_id = excluded.last_job_id,
       updated_at = excluded.updated_at`,
    observerId, targetId, errorClass, clean(role, 40),
    confirmed ? 1 : 0,
    rejected ? 1 : 0,
    Math.round(severity),
    lastJobId,
    at,
  )
}

/**
 * Ein Reviewer-/Prueferlauf ist Evidenz, kein Urteil. Jeder Befund wird mit
 * Fehlerklasse, Schwere, Ziel und Belegbarkeit gespeichert; nur belegbare
 * Befunde zaehlen als bestaetigt. Ein Reviewer, der Phantomfehler meldet,
 * erhoeht damit seinen eigenen Fokus nicht.
 */
export function recordRelationEvidence({ job = {}, agent = null, contract = null } = {}) {
  const role = String(job.role || agent?.role || '')
  if (!REVIEW_ROLES.has(role)) return { recorded: [], focus: 0, escalation: 0 }
  const reviewerId = job.guildIdentityId || job.guild_identity_id || job.agent_id || agent?.id || null
  const findings = Array.isArray(contract?.findings) ? contract.findings : []
  if (!reviewerId || !findings.length) return { recorded: [], focus: 0, escalation: 0 }

  const recorded = []
  for (const [index, finding] of findings.slice(0, 25).entries()) {
    const errorClass = classifyFindingError(finding)
    const severity = severityOf(finding)
    const makerId = resolveMakerActor(job, finding)
    const rejected = isRejectedFinding(finding)
    const explicitConfirmed = finding.confirmed === true ||
      String(finding.status || '').toLowerCase() === 'confirmed'
    // Schwere allein ist kein Beleg. Ein „blockiert“ ohne Datei/Zeile bleibt
    // schwer, aber unbestätigt und darf die Quote nicht heben.
    const confirmed = !rejected && (explicitConfirmed || hasEvidenceLocation(finding))
    const seriousUnconfirmed = severity >= 4 && !confirmed && !rejected
    const file = findingLocation(finding)
    const dedupe = digest(`${job.id}\u0000${index}\u0000${errorClass}\u0000${makerId || ''}\u0000${file}`)
    // Evidenz und Aggregat sind eine Einheit. Ein Crash dazwischen wuerde eine
    // Evidenzzeile ohne Statistik hinterlassen, die ein Replay nie nachholt.
    const outcome = tx(() => {
      const inserted = run(
        `INSERT OR IGNORE INTO relation_evidence
         (id, dedupe_key, job_id, reviewer_id, reviewer_role, maker_id, maker_role, error_class, severity, confirmed, rejected, file, evidence, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        newId('rel'), dedupe, String(job.id), reviewerId, role, makerId,
        makerId ? actorRole(makerId) : null,
        errorClass, Math.round(severity), confirmed ? 1 : 0, rejected ? 1 : 0,
        file, JSON.stringify(Array.isArray(finding.evidence) ? finding.evidence.slice(0, 6) : []),
        nowIso(),
      )
      if (!inserted.changes) return null
      if (makerId) {
        bumpStats({
          observerId: reviewerId, targetId: makerId, errorClass, role,
          severity, confirmed, rejected, jobId: job.id,
        })
        const makerState = ensureContextState(makerId, actorRole(makerId))
        updateAgentContextState(makerId, {
          role: actorRole(makerId),
          makerTicks: Number(makerState.maker_ticks || 0) + 1,
          markers: Number(makerState.markers || 0) + (confirmed ? 1 : 0),
          lesson: confirmed
            ? `${ERROR_CLASSES[errorClass].label}: von ${actorName(reviewerId)} bestätigt (${clean(finding.problem || finding.title || finding.message || finding.type || 'Befund', 90)})`
            : '',
        })
      }
      return { errorClass, severity, makerId, confirmed, seriousUnconfirmed, rejected, file }
    })
    if (!outcome) continue
    recorded.push(outcome)
  }

  // Nur neue Beobachtungen bewegen den Fokus. Ein Lauf, der ausschliesslich
  // Duplikate liefert, hat nichts gemessen — er darf die Schwelle nicht
  // nachziehen. Vorher lief der Refresh vor dieser Pruefung, und ein reiner
  // Wiederholungslauf drehte den Fokus nach oben.
  if (!recorded.length) {
    const stored = get('SELECT focus, threshold FROM agent_context_state WHERE actor_id = ?', reviewerId)
    const storedFocus = Number(stored?.focus) || 0
    return {
      recorded,
      focus: storedFocus,
      threshold: Number(stored?.threshold) || DEFAULT_THRESHOLD,
      escalation: escalationForFocus(storedFocus),
    }
  }

  const focus = refreshObserverFocus(reviewerId, role)
  const state = get('SELECT * FROM agent_context_state WHERE actor_id = ?', reviewerId)
  updateAgentContextState(reviewerId, {
    role,
    tickerTicks: Number(state?.ticker_ticks || 0) + 1,
  })
  emitEvent('relation.evidence', {
    jobId: String(job.id),
    reviewerId,
    reviewerRole: role,
    findings: recorded.length,
    confirmed: recorded.filter((entry) => entry.confirmed).length,
    focus: focus.focus,
    escalation: focus.escalation,
  }, {
    dedupeKey: `evt:relation.evidence:${String(job.id)}`,
    correlationId: `relation:${reviewerId}`,
  })
  return { recorded, ...focus }
}

export function relationStatsFor(actorId, { asObserver = true, limit = 8 } = {}) {
  const column = asObserver ? 'observer_id' : 'target_id'
  return all(
    `SELECT s.*, COALESCE(g.name, a.role, s.${column}) AS name
     FROM agent_relation_stats s
     LEFT JOIN guild_identities g ON g.id = s.${asObserver ? 'target_id' : 'observer_id'}
     LEFT JOIN agents a ON a.id = s.${asObserver ? 'target_id' : 'observer_id'}
     WHERE s.${column} = ?
     ORDER BY s.confirmed DESC, s.reported DESC
     LIMIT ?`,
    String(actorId || ''), Math.max(1, Math.min(30, Number(limit) || 8)),
  ).map((row) => ({
    errorClass: row.error_class,
    errorLabel: ERROR_CLASSES[row.error_class]?.label || row.error_class,
    observerId: row.observer_id,
    targetId: row.target_id,
    name: row.name,
    reported: Number(row.reported || 0),
    confirmed: Number(row.confirmed || 0),
    falseAlarms: Number(row.false_alarms || 0),
    severityAvg: Number(row.reported ? row.severity_sum / row.reported : 0),
    rate: Number(row.reported ? row.confirmed / row.reported : 0),
    lastJobId: row.last_job_id || null,
    updatedAt: row.updated_at,
  }))
}
