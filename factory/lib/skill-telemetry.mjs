// Evidence-based skill telemetry. This module records terminal work once,
// evaluates actually activated skills, and keeps empirical skill-set history.
// It deliberately does not award XP, subtract XP, delete skills, or mutate the
// existing progression ledger: telemetry is evidence, not a second reward system.
import { all, get, run, tx } from './db.mjs'
import { qualityForJob } from './skill-quality.mjs'
import { gammaForSections, normalizeMeasuredAtoms, takeContextSections } from './analytics/context-gamma.mjs'
import { JOB_EXIT } from './job-exit.mjs'

const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || 0))
const asNumber = (value, fallback = 0) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

function parseJson(value, fallback = null) {
  if (value && typeof value === 'object') return value
  if (typeof value !== 'string' || !value.trim()) return fallback
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

function median(values) {
  const sorted = values.map((value) => asNumber(value)).sort((a, b) => a - b)
  if (!sorted.length) return 0
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2
}

function mean(values) {
  return values.length
    ? values.reduce((sum, value) => sum + asNumber(value), 0) / values.length
    : 0
}

function resolveAgentId(job, preferredId = null) {
  const explicit = String(preferredId || job?.agent_id || job?.agentId || '').trim()
  if (explicit) return explicit
  const role = String(job?.role || '').trim()
  if (!role) return null
  return get(
    "SELECT id FROM agents WHERE role = ? AND state = 'active' ORDER BY created_at ASC LIMIT 1",
    role,
  )?.id || get(
    'SELECT id FROM agents WHERE role = ? ORDER BY created_at ASC LIMIT 1',
    role,
  )?.id || null
}

function collectActivatedSkills(job) {
  const rows = all(
    'SELECT skill_id, skill_key, skill_name FROM skill_activations WHERE job_id = ? ORDER BY created_at ASC',
    String(job.id),
  )
  const source = rows.length
    ? rows
    : (Array.isArray(parseJson(job.activated_skills ?? job.activatedSkills, []))
        ? parseJson(job.activated_skills ?? job.activatedSkills, [])
        : [])
  const byKey = new Map()
  for (const raw of source) {
    const skillId = String(raw.skill_id || raw.skillId || raw.id || '').trim()
    const skillKey = String(raw.skill_key || raw.skillKey || '').trim()
    const skillName = String(raw.skill_name || raw.skillName || skillKey).trim()
    if (!skillKey) continue
    const existing = byKey.get(skillKey)
    if (!existing || (!existing.skillId && skillId)) {
      byKey.set(skillKey, { skillId, skillKey, skillName })
    }
  }
  return [...byKey.values()]
}

function durationFor(job) {
  const started = Date.parse(job.started_at || job.startedAt || '')
  const finished = Date.parse(job.finished_at || job.finishedAt || '')
  return Number.isFinite(started) && Number.isFinite(finished) && finished >= started
    ? Math.round(finished - started)
    : 0
}

function weightedAverage(previous, samples, incoming) {
  const count = Math.max(0, asNumber(samples))
  return count > 0
    ? ((asNumber(previous) * count) + asNumber(incoming)) / (count + 1)
    : asNumber(incoming)
}

/**
 * Record one terminal job. The unique job_id is the replay/idempotency key.
 * qualityScore is an explicit heuristic from terminal state, contract, and
 * available evidence; efficiencyScore uses measured runtime, tokens, and trim.
 * Neither value changes XP. Cancellations and skill-outjobs are not evaluations.
 */
export function recordAgentWorkTelemetry(job, { agentId = null, taskDomain = '', specialization = '', xpDelta = null } = {}) {
  if (!job?.id || String(job.job_kind || job.jobKind || 'work') === 'skill_outjob') return null

  const state = String(job.state || '').toLowerCase()
  const status = String(job.status || '').toLowerCase()
  const exit = job.exit === null || job.exit === undefined ? null : Number(job.exit)
  const daemonAbort = exit === 99 && /daemon abgebrochen/i.test(String(job.error || ''))
  if (state === 'cancelled' || exit === 98 || daemonAbort) return null
  if (!['complete', 'complete_with_errors', 'failed', 'blocked'].includes(state)) return null

  const targetAgentId = resolveAgentId(job, agentId)
  if (!targetAgentId) return null

  return tx(() => {
    const already = get('SELECT * FROM agent_work_telemetry WHERE job_id = ?', String(job.id))
    if (already) return { ...already, inserted: false }

    const usage = parseJson(job.usage, {}) || {}
    const tokens = Math.max(0, asNumber(usage.prompt_tokens)) + Math.max(0, asNumber(usage.completion_tokens))
    const durationMs = durationFor(job)
    const contractError = Boolean(job.contract_error || job.contractError || exit === JOB_EXIT.contractInvalid)
    // Abgestufte Qualitaet statt Eimer: Contract-Gueltigkeit, Contract-Struktur,
    // Anzahl und Art der Evidence, Nachweis zum Auftrag, Warnung und
    // Contract-Fehler sind getrennte Signale (`lib/skill-quality.mjs`). Die
    // Signale werden mitgebucht, damit jeder Wert nachpruefbar bleibt.
    const quality = qualityForJob({ ...job, state, status, exit, contractError })
    const qualityScore = quality.score
    const clean = quality.signals.state === 'clean'

    const durationScore = durationMs > 0
      ? clamp(1 - (durationMs / 90000) * 0.45, 0.2, 1)
      : (clean ? 0.78 : 0.45)
    const tokenScore = tokens > 0
      ? clamp(0.9 - Math.max(0, tokens - 6000) / 24000, 0.25, 0.96)
      : (clean ? 0.74 : 0.35)
    const trimPenalty = Number(job.trimmed || 0) ? 0.18 : 0
    const efficiencyScore = Number(clamp(0.55 * durationScore + 0.45 * tokenScore - trimPenalty, 0.05, 1).toFixed(4))
    const compositeScore = Number(clamp(0.68 * qualityScore + 0.32 * efficiencyScore, 0.02, 1).toFixed(4))

    const ledgerRow = get(
      'SELECT COALESCE(SUM(xp_delta), 0) AS xp FROM progression_ledger WHERE ref_id = ? AND (agent_id = ? OR (agent_id IS NULL AND role = ?))',
      String(job.id), targetAgentId, String(job.role || ''),
    )
    const resolvedXpDelta = xpDelta === null || xpDelta === undefined
      ? asNumber(ledgerRow?.xp)
      : asNumber(xpDelta)

    const activeSkills = collectActivatedSkills(job)
    const skillKeys = [...new Set(activeSkills.map((skill) => skill.skillKey))].sort()
    const skillIds = [...new Set(activeSkills.map((skill) => skill.skillId).filter(Boolean))]
    const skillsetKey = skillKeys.length ? skillKeys.join('+') : 'none'
    const taskDomainValue = String(taskDomain || job.task_domain || job.taskDomain || '').trim()
    const specializationValue = String(specialization || job.specialization || '').trim()
    const priorScores = all(
      'SELECT composite_score FROM agent_work_telemetry WHERE agent_id = ? ORDER BY created_at ASC, id ASC',
      targetAgentId,
    ).map((row) => asNumber(row.composite_score, 0.5))
    const baselineMedian = priorScores.length ? median(priorScores) : 0.62
    const impactDelta = clamp(compositeScore - baselineMedian, -0.5, 0.5)
    const createdAt = job.finished_at || job.finishedAt || job.created_at || job.createdAt || new Date().toISOString()
    // Der Prompt-Bauer hat die Abschnitte im selben Prozess abgelegt. Fehlt die
    // Ablage, bleibt Gamma leer und der Grund nennt warum — keine 1.0 als
    // Ersatz fuer eine Messung, die nie stattfand.
    const contextPayload = job.contextSections || takeContextSections(String(job.id))
    const rawAtoms = Array.isArray(contextPayload?.sections) ? contextPayload.sections : []
    // Nur Atome mit atom_id, position_x (0..1) und format_flags werden gebucht.
    // Ein halber Datensatz ist keine Messung; er wird verworfen und gezaehlt.
    const measured = normalizeMeasuredAtoms(rawAtoms)
    const contextAtoms = measured.atoms
    const recomputedGamma = measured.dropped.length
      ? gammaForSections(contextAtoms, { provider: job.provider })
      : null
    const gammaValue = recomputedGamma ? recomputedGamma.value : contextPayload?.gamma?.value
    const contextGamma = gammaValue === null || gammaValue === undefined || !Number.isFinite(Number(gammaValue))
      ? null
      : Number(gammaValue)
    const baseReason = String((recomputedGamma || contextPayload?.gamma)?.reason || 'kein Prompt-Bau fuer diesen Job')
    const droppedReason = measured.dropped.length
      ? `; ${measured.dropped.length} Atom(e) ohne atom_id/position_x/format_flags verworfen`
      : ''
    const contextGammaReason = contextGamma === null
      ? `${baseReason}${droppedReason}`
      : droppedReason.slice(2)

    const insert = run(
      `INSERT OR IGNORE INTO agent_work_telemetry
       (job_id, agent_id, role, specialization, task_domain, skillset_key, skill_ids,
        quality_score, quality_signals, efficiency_score, composite_score, xp_delta, tokens, duration_ms,
        context_atoms, context_gamma, context_gamma_reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      String(job.id),
      targetAgentId,
      String(job.role || ''),
      specializationValue,
      taskDomainValue,
      skillsetKey,
      JSON.stringify(skillIds),
      qualityScore,
      JSON.stringify(quality.signals),
      efficiencyScore,
      compositeScore,
      resolvedXpDelta,
      tokens,
      durationMs,
      JSON.stringify(contextAtoms),
      contextGamma,
      contextGammaReason,
      createdAt,
    )
    if (!insert.changes) {
      const row = get('SELECT * FROM agent_work_telemetry WHERE job_id = ?', String(job.id))
      return row ? { ...row, inserted: false } : null
    }

    for (const activation of activeSkills) {
      const skill = activation.skillId
        ? get('SELECT * FROM agent_skills WHERE id = ? AND agent_id = ?', activation.skillId, targetAgentId)
        : get('SELECT * FROM agent_skills WHERE agent_id = ? AND skill_key = ?', targetAgentId, activation.skillKey)
      if (!skill) continue

      const oldSamples = Math.max(0, asNumber(skill.eval_samples))
      const nextSamples = oldSamples + 1
      const nextAvgQuality = Number(weightedAverage(skill.avg_quality, oldSamples, qualityScore).toFixed(4))
      const nextAvgEfficiency = Number(weightedAverage(skill.avg_efficiency, oldSamples, efficiencyScore).toFixed(4))
      const activationRate = Math.min(1, asNumber(skill.activation_count || 1) / 6)
      const nextUtility = Number(clamp(
        0.58 * nextAvgQuality + 0.30 * nextAvgEfficiency + 0.12 * activationRate,
        0.05,
        1,
      ).toFixed(4))
      // Bounded movement and a two-sample gate in the selector prevent one
      // lucky or unlucky run from dominating future skill selection.
      const nextWeight = Number(clamp(
        asNumber(skill.impact_weight, 1) + impactDelta * 0.35,
        0.5,
        1.5,
      ).toFixed(3))
      run(
        `UPDATE agent_skills
         SET avg_quality = ?, avg_efficiency = ?, eval_samples = ?,
             utility_score = ?, impact_weight = ?, updated_at = ?
         WHERE id = ?`,
        nextAvgQuality,
        nextAvgEfficiency,
        nextSamples,
        nextUtility,
        nextWeight,
        createdAt,
        skill.id,
      )
    }

    if (skillKeys.length) {
      const combo = get(
        'SELECT * FROM skill_combo_stats WHERE agent_id = ? AND combo_key = ?',
        targetAgentId,
        skillsetKey,
      )
      const samples = Math.max(0, asNumber(combo?.samples))
      const nextSamples = samples + 1
      const nextQuality = Number(weightedAverage(combo?.avg_quality, samples, qualityScore).toFixed(4))
      const nextEfficiency = Number(weightedAverage(combo?.avg_efficiency, samples, efficiencyScore).toFixed(4))
      const nextComposite = Number(weightedAverage(combo?.avg_composite, samples, compositeScore).toFixed(4))
      const nextXp = Number(weightedAverage(combo?.avg_xp_delta, samples, resolvedXpDelta).toFixed(2))
      const comboWeight = Number(clamp(0.5 + nextComposite * 1.5, 0.25, 2).toFixed(3))
      run(
        `INSERT INTO skill_combo_stats
         (agent_id, role, combo_key, skill_names, samples, avg_quality, avg_efficiency,
          avg_composite, avg_xp_delta, combo_weight, last_job_id, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(agent_id, combo_key) DO UPDATE SET
           role = excluded.role,
           skill_names = excluded.skill_names,
           samples = excluded.samples,
           avg_quality = excluded.avg_quality,
           avg_efficiency = excluded.avg_efficiency,
           avg_composite = excluded.avg_composite,
           avg_xp_delta = excluded.avg_xp_delta,
           combo_weight = excluded.combo_weight,
           last_job_id = excluded.last_job_id,
           updated_at = excluded.updated_at`,
        targetAgentId,
        String(job.role || ''),
        skillsetKey,
        JSON.stringify(activeSkills.map((skill) => skill.skillName || skill.skillKey)),
        nextSamples,
        nextQuality,
        nextEfficiency,
        nextComposite,
        nextXp,
        comboWeight,
        String(job.id),
        createdAt,
      )
    }

    const row = get('SELECT * FROM agent_work_telemetry WHERE job_id = ?', String(job.id))
    return row ? { ...row, inserted: true } : null
  })
}

export function computeAgentWorkMetrics(agentId, role = '') {
  const rows = all(
    'SELECT * FROM agent_work_telemetry WHERE agent_id = ? ORDER BY created_at ASC, id ASC',
    String(agentId || ''),
  )
  const quality = rows.map((row) => asNumber(row.quality_score, 0.5))
  const efficiency = rows.map((row) => asNumber(row.efficiency_score, 0.5))
  const composites = rows.map((row) => asNumber(row.composite_score, 0.5))
  const trackedRuns = rows.length
  const medianQuality = Number((trackedRuns ? median(quality) : 0.5).toFixed(3))
  const medianEfficiency = Number((trackedRuns ? median(efficiency) : 0.5).toFixed(3))
  const medianComposite = Number((trackedRuns ? median(composites) : 0.5).toFixed(3))
  let recentAvgComposite = medianComposite
  let trendDelta = 0
  let trendState = 'neutral'

  if (trackedRuns === 1) {
    recentAvgComposite = composites[0]
  } else if (trackedRuns >= 2) {
    const windowSize = Math.min(3, Math.ceil(trackedRuns / 2))
    const recent = composites.slice(-windowSize)
    const previous = composites.slice(0, trackedRuns - windowSize)
    recentAvgComposite = Number(mean(recent).toFixed(3))
    const previousAverage = previous.length ? mean(previous) : composites[0]
    trendDelta = Number((recentAvgComposite - previousAverage).toFixed(4))
    trendState = trendDelta > 0.03 ? 'rising' : trendDelta < -0.03 ? 'declining' : 'flat'
  }

  const lastRow = rows.at(-1)
  const specialization = String(lastRow?.specialization || '')
  const stagnating = trackedRuns >= 2 && (
    trendState === 'declining' || (trendState === 'flat' && medianComposite < 0.5)
  )
  const skillFrequencyBoost = stagnating
    ? Number((1 + Math.min(0.5, Math.abs(Math.min(0, trendDelta)) * 2)).toFixed(2))
    : 1

  return {
    agentId: String(agentId || ''),
    role: String(role || ''),
    trackedRuns,
    medianQuality,
    medianEfficiency,
    medianComposite,
    recentAvgComposite,
    trendDelta,
    trendState,
    stagnating,
    skillFrequencyBoost,
    specialization,
    lastJobId: lastRow?.job_id || null,
    lastUpdatedAt: lastRow?.created_at || null,
  }
}

export function listAgentComboStats(agentId, limit = 8) {
  return all(
    `SELECT * FROM skill_combo_stats
     WHERE agent_id = ?
     ORDER BY combo_weight DESC, samples DESC, updated_at DESC
     LIMIT ?`,
    String(agentId || ''),
    Math.max(1, Math.min(20, Number(limit) || 8)),
  ).map((row) => {
    let skillNames = parseJson(row.skill_names, [])
    if (!Array.isArray(skillNames)) skillNames = []
    return {
      comboKey: row.combo_key,
      skillNames,
      samples: asNumber(row.samples),
      avgQuality: asNumber(row.avg_quality, 0.5),
      avgEfficiency: asNumber(row.avg_efficiency, 0.5),
      avgComposite: asNumber(row.avg_composite, 0.5),
      avgXpDelta: asNumber(row.avg_xp_delta),
      comboWeight: asNumber(row.combo_weight, 1),
      lastJobId: row.last_job_id || null,
      updatedAt: row.updated_at,
    }
  })
}
