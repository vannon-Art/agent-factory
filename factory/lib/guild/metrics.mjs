// metrics.mjs — Messwerte je Persona aus `jobs`, `progression_ledger` und
// `skill_telemetry`. Aus `ranking.mjs` gezogen: Sammeln und Ranken sind zwei
// Zustaendigkeiten, und beide Dateien bleiben unter der Zeilengrenze.

import { all, get, mapStores, withGlobal, withWorkspace } from '../db.mjs'
import { CVAR_MIN_SAMPLES, cvarLowerTail, qualityRisk, wilsonLower } from '../analytics/risk.mjs'
import { COST_CV_LAMBDA_K, COST_MIN_SAMPLES, costScoreFrom, spreadAdjustedCost } from '../analytics/cost-risk.mjs'
import { CUSUM_H, CUSUM_K, CUSUM_MU0, cusumQuality, qualityEscalationLevel } from '../analytics/cusum.mjs'
import { modelScores } from '../model-router.mjs'
import { LEVEL_THRESHOLDS_BASE, levelForXp } from '../progression.mjs'
import { TEAM_SIZE, parseJson } from './base.mjs'
import { identityKey, profileFor } from './cast.mjs'

function blankMetric() {
  return {
    jobs: 0,
    completed: 0,
    failed: 0,
    tokens: 0,
    lastAt: null,
    roles: {},
    xp: 0,
    cleanJobs: 0,
    warnJobs: 0,
    // Zeilen ohne `guild_identity_id`, die ueber den Sitz-1-Fallback ihres
    // Modells gebucht wurden (Audit: Legacy fail-open). Der Fallback bleibt
    // (Altbestand ohne Bindung), ist aber als Zahl sichtbar statt still.
    legacyAttributed: 0,
    router: { attempts: 0, valid: 0, failures: 0, contractRejects: 0, score: 0, reliability: 0 },
    competence: { samples: 0, quality: 0, efficiency: 0, composite: 0, domains: {} },
    relation: { reported: 0, confirmed: 0, unconfirmed: 0, falseAlarms: 0, lastAt: null },
    // Kosten je Job und je Versuch. `perJob` bleibt der alte Quotient aus
    // Gesamttokens und Jobzahl; `adjustedPerJob` traegt die Streuung der
    // Telemetrie-Tokens, wenn mindestens zwei Messungen vorliegen.
    cost: {
      tokens: 0, perJob: 0, samples: 0, meanPerJob: 0, cv: 0,
      lambdaK: COST_CV_LAMBDA_K, adjustedPerJob: 0, score: 0.5,
      source: 'none', reason: 'keine Messläufe',
    },
    // Risiko aus echten Zeilen: schlechtester Tail der Qualitaet (CVaR) und
    // Wilson-Untergrenze der Erfolgsquote. `quality` ist die Komponente, die
    // das Ranking liest; unter der Mindeststichprobe ist sie der Mittelwert
    // ueber alle Episoden (`qualityBasis = mean_all`).
    risk: {
      cvar: null, cvarReason: 'keine Messläufe', cvarSamples: 0, cvarTail: 0,
      cvarAlpha: 0.10, cvarMinSamples: CVAR_MIN_SAMPLES,
      mean: null, quality: null, qualityBasis: 'none', qualityReason: 'keine Messläufe',
      qualitySamples: 0,
      wilsonLower: null, wilsonReason: 'keine abgeschlossenen oder fehlgeschlagenen Jobs',
      wilsonSamples: 0, successRate: null,
    },
    // CUSUM ueber dieselbe Qualitaetsreihe. Der Level kommt aus derselben
    // `ESCALATION`-Skala wie Contract- und Budgetmetriken; er straft den Score
    // noch nicht, er macht den Abfall sichtbar und benannt.
    qualityControl: {
      level: 'unknown', state: 'no_data', s: 0, peakS: 0, h: CUSUM_H,
      mu0: CUSUM_MU0, k: CUSUM_K, alarms: 0, alarmAt: null,
      deescalationAt: null, samples: 0, reason: 'keine Messläufe',
    },
    // Gemessene Kontextguete. Sie wird gelesen und angezeigt, aber nicht
    // gewichtet: ohne echte Atomdaten und providerfeste Kalibrierung waere
    // eine Gewichtung eine Strafe nach einer erfundenen Konstante.
    context: { gamma: null, samples: 0, atoms: 0 },
  }
}

function medianOf(values) {
  const list = values.map((value) => Number(value) || 0).sort((a, b) => a - b)
  if (!list.length) return 0
  const middle = Math.floor(list.length / 2)
  return list.length % 2 ? list[middle] : (list[middle - 1] + list[middle]) / 2
}

/**
 * Messwerte je Persona. Die Bindung laeuft ueber `jobs.guild_identity_id`;
 * Altbestand ohne Bindung faellt auf Sitz 1 seines Modells zurueck. Die
 * Modell-Router-Scores bleiben die des Modells — sie werden nicht in eine
 * zweite Routing-Wahrheit umgerechnet.
 */
function metricsForIdentities(rows = []) {
  const out = new Map()
  const legacyByBase = new Map()
  for (const row of rows) {
    out.set(row.id, blankMetric())
    if ((Number(row.seat) || 1) === 1) legacyByBase.set(identityKey(row.provider, row.model), row.id)
  }
  const metricFor = (row) => {
    if (row.guild_identity_id) return out.get(row.guild_identity_id) || null
    const fallbackId = legacyByBase.get(identityKey(row.provider, row.model))
    const metric = fallbackId ? out.get(fallbackId) || null : null
    if (metric) metric.legacyAttributed += 1
    return metric
  }
  const composites = new Map()
  const qualities = new Map()
  const efficiencies = new Map()
  const tokenCosts = new Map()
  const gammaValues = new Map()
  const atomTotals = new Map()
  const push = (map, key, value) => {
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(value)
  }

  // Jobs liegen je Workspace im eigenen Store; der Snapshot läuft global.
  // Ein JOIN über die Schichtgrenze (Ledger/Telemetrie global, jobs im
  // Workspace) lieferte deshalb still 0 Zeilen. Stattdessen: jobs je Store
  // lesen und die globalen Zeilen per Job-Kennung im Speicher verbinden.
  const jobs = mapStores(() => all(
    `SELECT id, provider, model, guild_identity_id, role, state, status, exit, usage, finished_at, contract_error
     FROM jobs
     WHERE provider IS NOT NULL AND model IS NOT NULL
       AND COALESCE(job_kind, 'work') != 'skill_outjob'`,
  )).flatMap((hit) => Array.isArray(hit.value) ? hit.value : [])
  const jobById = new Map(jobs.map((job) => [job.id, job]))
  for (const job of jobs) {
    const metric = metricFor(job)
    if (!metric) continue
    metric.jobs += 1
    if (job.state === 'complete' && Number(job.exit) === 0 && !job.contract_error) metric.completed += 1
    if (job.state === 'failed' || job.state === 'cancelled' || job.state === 'blocked' ||
      (job.state === 'complete' && (Number(job.exit) !== 0 || job.contract_error))) metric.failed += 1
    const usage = parseJson(job.usage, {})
    metric.tokens += Number(usage.prompt_tokens || 0) + Number(usage.completion_tokens || 0)
    if (job.finished_at && (!metric.lastAt || String(job.finished_at) > metric.lastAt)) metric.lastAt = String(job.finished_at)
    if (job.role) metric.roles[job.role] = (metric.roles[job.role] || 0) + 1
  }

  const xpLedger = withGlobal(() => all(
    `SELECT ref_id, role, category, xp_delta
     FROM progression_ledger
     WHERE xp_delta > 0 AND category IN ('job_success', 'job_warn')`,
  ))
  const xpRows = xpLedger.flatMap((entry) => {
    const job = jobById.get(entry.ref_id)
    if (!job || entry.role !== job.role) return []
    return [{ provider: job.provider, model: job.model, guild_identity_id: job.guild_identity_id, category: entry.category, xp_delta: entry.xp_delta }]
  })
  for (const row of xpRows) {
    const metric = metricFor(row)
    if (!metric) continue
    metric.xp += Number(row.xp_delta) || 0
    if (row.category === 'job_success') metric.cleanJobs += 1
    if (row.category === 'job_warn') metric.warnJobs += 1
  }

  const telemetryRows = withGlobal(() => all(
    `SELECT job_id, composite_score, quality_score, efficiency_score, task_domain, tokens,
            context_atoms, context_gamma
     FROM agent_work_telemetry`,
  ))
  const telemetry = telemetryRows.flatMap((entry) => {
    const job = jobById.get(entry.job_id)
    if (!job) return []
    return [{ ...entry, provider: job.provider, model: job.model, guild_identity_id: job.guild_identity_id }]
  })
  for (const row of telemetry) {
    const metric = metricFor(row)
    if (!metric) continue
    const key = row.guild_identity_id || legacyByBase.get(identityKey(row.provider, row.model))
    metric.competence.samples += 1
    push(composites, key, row.composite_score)
    push(qualities, key, row.quality_score)
    push(efficiencies, key, row.efficiency_score)
    // 0 Tokens ist keine gemessene Null, sondern eine fehlende Messung. Eine
    // 0 in die Streuung zu nehmen wuerde einen kuenstlichen Ausreisser bauen.
    if (row.tokens !== null && row.tokens !== undefined && Number(row.tokens) > 0) {
      push(tokenCosts, key, Number(row.tokens))
    }
    if (row.context_gamma !== null && row.context_gamma !== undefined && Number.isFinite(Number(row.context_gamma))) {
      push(gammaValues, key, Number(row.context_gamma))
    }
    const atomCount = Array.isArray(parseJson(row.context_atoms, [])) ? parseJson(row.context_atoms, []).length : 0
    if (atomCount) atomTotals.set(key, (atomTotals.get(key) || 0) + atomCount)
    if (row.task_domain) metric.competence.domains[row.task_domain] = (metric.competence.domains[row.task_domain] || 0) + 1
  }

  const relations = all(
    `SELECT target_id, SUM(reported) AS reported, SUM(confirmed) AS confirmed,
            SUM(false_alarms) AS false_alarms, MAX(updated_at) AS last_at
     FROM agent_relation_stats GROUP BY target_id`,
  )
  for (const row of relations) {
    const metric = out.get(row.target_id)
    if (!metric) continue
    metric.relation.reported = Number(row.reported) || 0
    metric.relation.confirmed = Number(row.confirmed) || 0
    metric.relation.unconfirmed = Math.max(0, metric.relation.reported - metric.relation.confirmed)
    metric.relation.falseAlarms = Number(row.false_alarms) || 0
    metric.relation.lastAt = row.last_at || null
  }

  for (const score of modelScores()) {
    for (const row of rows) {
      if (row.provider !== score.provider || row.model !== score.model) continue
      const metric = out.get(row.id)
      if (!metric) continue
      const attempts = Number(score.attempts) || 0
      metric.router.attempts += attempts
      metric.router.valid += Number(score.valid) || 0
      metric.router.failures += Number(score.failures) || 0
      metric.router.contractRejects += Number(score.contractRejects) || 0
      metric.router.score += (Number(score.score) || 0) * attempts
    }
  }
  for (const [id, metric] of out) {
    const attempts = metric.router.attempts
    metric.router.score = attempts ? Number((metric.router.score / attempts).toFixed(4)) : 0
    metric.router.reliability = attempts ? Number((metric.router.valid / attempts).toFixed(4)) : 0
    metric.competence.composite = Number(medianOf(composites.get(id) || []).toFixed(4))
    metric.competence.quality = Number(medianOf(qualities.get(id) || []).toFixed(4))
    metric.competence.efficiency = Number(medianOf(efficiencies.get(id) || []).toFixed(4))
    metric.cost.tokens = metric.tokens
    metric.cost.perJob = metric.jobs ? Math.round(metric.tokens / metric.jobs) : 0
    // Kosten je Versuch aus der Telemetrie (tokens je Job), nicht nur der
    // Quotient aus Gesamttokens und Jobzahl. Ohne mindestens zwei Messungen
    // bleibt der alte perJob-Wert; `source` und `reason` nennen den Fallback.
    const costSpread = spreadAdjustedCost(tokenCosts.get(id) || [])
    const useSpread = costSpread.samples >= COST_MIN_SAMPLES
    const adjustedCost = useSpread ? costSpread.adjusted : metric.cost.perJob
    metric.cost.samples = costSpread.samples
    metric.cost.meanPerJob = metric.jobs ? Math.round(costSpread.mean) : 0
    metric.cost.cv = useSpread ? costSpread.cv : 0
    metric.cost.lambdaK = COST_CV_LAMBDA_K
    metric.cost.adjustedPerJob = Math.round(adjustedCost)
    metric.cost.score = metric.jobs ? costScoreFrom(adjustedCost) : 0.5
    metric.cost.source = useSpread ? 'telemetry' : (metric.jobs ? 'perJob' : 'none')
    metric.cost.reason = useSpread ? null : (costSpread.reason || 'keine Telemetrie je Versuch')
    // Qualitaet: unterer Tail ueber der Mindeststichprobe, darunter der
    // Mittelwert ueber alle Episoden. Der Composite-Median bleibt daneben
    // stehen, ist aber nicht mehr die Komponente der gewichteten Summe.
    const qrisk = qualityRisk(qualities.get(id) || [])
    const cvar = cvarLowerTail(qualities.get(id) || [])
    const wilson = wilsonLower(metric.completed, metric.failed)
    const control = cusumQuality(qualities.get(id) || [])
    metric.risk = {
      cvar: cvar.value,
      cvarReason: cvar.reason,
      cvarSamples: cvar.n,
      cvarTail: cvar.tail,
      cvarAlpha: cvar.alpha,
      // Die Mindeststichprobe steht in der Antwort, damit die Oberflaeche
      // "n/36" schreiben kann, ohne die Zahl aus einem Grundtext zu raten.
      cvarMinSamples: CVAR_MIN_SAMPLES,
      mean: qrisk.mean,
      quality: qrisk.value,
      qualityBasis: qrisk.basis,
      qualityReason: qrisk.reason,
      qualitySamples: qrisk.n,
      wilsonLower: wilson.value,
      wilsonReason: wilson.reason,
      wilsonSamples: wilson.n,
      successRate: wilson.rate,
    }
    const gammas = gammaValues.get(id) || []
    metric.context = {
      gamma: gammas.length ? Number(medianOf(gammas).toFixed(4)) : null,
      samples: gammas.length,
      atoms: atomTotals.get(id) || 0,
    }
    metric.qualityControl = {
      level: qualityEscalationLevel(control),
      state: control.state,
      s: control.s,
      peakS: control.peakS,
      h: control.h,
      mu0: control.mu0,
      k: control.k,
      alarms: control.alarms,
      alarmAt: control.alarmAt,
      deescalationAt: control.deescalationAt,
      samples: control.n,
      reason: control.reason,
    }
  }
  return out
}


function measureIdentities(rows, metrics) {
  return rows.map((row) => {
    const metric = metrics.get(row.id) || blankMetric()
    const lvl = levelForXp(metric.xp, LEVEL_THRESHOLDS_BASE)
    return {
      id: row.id,
      key: row.identity_key,
      provider: row.provider,
      model: row.model,
      seat: Number(row.seat) || 1,
      name: row.name,
      role: row.role,
      roleLabel: profileFor(row.role).label,
      xp: metric.xp,
      level: lvl.level,
      stats: {
        jobs: metric.jobs,
        completed: metric.completed,
        failed: metric.failed,
        tokens: metric.tokens,
        lastAt: metric.lastAt,
        roles: metric.roles,
      },
      router: metric.router,
      competence: metric.competence,
      relation: metric.relation,
      cost: metric.cost,
      risk: metric.risk,
      qualityControl: metric.qualityControl,
      context: metric.context,
      reason: '',
      active: true,
    }
  })
}

export { blankMetric, metricsForIdentities, measureIdentities }
