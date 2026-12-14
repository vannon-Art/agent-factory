// ranking.mjs — Rangfolge, Gewichte und Teamwahl. Die Messwerte je Persona
// liegen in `metrics.mjs`; hier wird gelesen und gerechnet, nicht gesammelt.

import { all, get } from '../db.mjs'
import { CVAR_MIN_SAMPLES, cvarLowerTail, qualityRisk, wilsonLower } from '../analytics/risk.mjs'
import { COST_CV_LAMBDA_K, COST_MIN_SAMPLES, costScoreFrom, spreadAdjustedCost } from '../analytics/cost-risk.mjs'
import { CUSUM_H, CUSUM_K, CUSUM_MU0, cusumQuality, qualityEscalationLevel } from '../analytics/cusum.mjs'
import { modelScores } from '../model-router.mjs'
import { LEVEL_THRESHOLDS_BASE, levelForXp } from '../progression.mjs'
import { TEAM_SIZE, parseJson } from './base.mjs'
import { identityKey, profileFor } from './cast.mjs'

function scorePart(value) {
  return Math.max(0, Math.min(1, Number(value) || 0))
}

const RELATION_RISK_HALF_LIFE_DAYS = 30

/**
 * Bestaetigte Fremdbefunde verlieren mit der Zeit an Gewicht. Der Faktor
 * halbiert sich alle 30 Tage; ohne Datum bleibt der alte Wert stehen, statt
 * eine Frische zu erfinden. `confirmed` ist die Anzahl, nicht die Quote.
 */
export function decayedRelationRisk(confirmed, lastAt = null, now = Date.now()) {
  const count = Math.max(0, Number(confirmed) || 0)
  if (!count) return 0
  const updated = lastAt instanceof Date ? lastAt.getTime() : Date.parse(lastAt || '')
  const at = now instanceof Date ? now.getTime()
    : typeof now === 'number' ? now
      : now ? Date.parse(now) : Date.now()
  const ageDays = Number.isFinite(updated) && Number.isFinite(at)
    ? Math.max(0, (at - updated) / 86400000)
    : 0
  const factor = Math.pow(0.5, ageDays / RELATION_RISK_HALF_LIFE_DAYS)
  return Number(Math.max(0, Math.min(1, (count * factor) / 4)).toFixed(4))
}

/**
 * Gewichte der Gilde. Der Router bleibt unveraendert; hier waechst nur der
 * Anteil echter Arbeitsmessung (Kompetenz, Relation) mit der Evidenzmenge.
 * Ohne Messdaten entscheiden XP/Router, mit Messdaten das Ergebnis.
 */
export function guildWeights(identities = []) {
  const list = Array.isArray(identities) ? identities : []
  const samples = list.reduce((sum, entry) => sum + Number(entry.competence?.samples || 0), 0)
  const relationReported = list.reduce((sum, entry) => sum + Number(entry.relation?.reported || 0), 0)
  const competence = Number((0.06 + Math.min(1, samples / 120) * 0.14).toFixed(4))
  const relationRisk = Number((0.01 + Math.min(1, relationReported / 40) * 0.05).toFixed(4))
  const efficiency = 0.04
  const cost = 0.06
  const base = { xp: 0.34, router: 0.22, reliability: 0.14, jobs: 0.08, fresh: 0.04 }
  const scale = (1 - competence - relationRisk - efficiency - cost) / 0.82
  return {
    xp: Number((base.xp * scale).toFixed(4)),
    router: Number((base.router * scale).toFixed(4)),
    reliability: Number((base.reliability * scale).toFixed(4)),
    jobs: Number((base.jobs * scale).toFixed(4)),
    fresh: Number((base.fresh * scale).toFixed(4)),
    competence,
    efficiency,
    cost,
    relationRisk,
    role: 0,
    basis: { samples, relationReported, source: 'Evidenzmenge: Kompetenz/Relation wachsen, Router bleibt unveraendert' },
  }
}

/**
 * Rangfolge ohne DB. Neben XP/Router/Verlaesslichkeit/Frische zaehlen jetzt
 * die gemessene Kompetenz, Effizienz (Kosten je Job) und das Risiko aus
 * bestaetigten Fremdbefunden. `role` gewichtet die Passung fuer eine konkrete
 * Aufgabe, ohne die Basisgewichte zu verfaelschen.
 */
export function rankGuild(identities, { weights = null, role = '', taskDomain = '' } = {}) {
  const list = Array.isArray(identities) ? identities : []
  const baseWeights = weights || guildWeights(list)
  const use = { ...baseWeights }
  if (role) {
    for (const key of ['xp', 'router', 'reliability', 'jobs', 'fresh', 'competence', 'efficiency', 'cost', 'relationRisk']) {
      use[key] = Number((Number(use[key] || 0) * 0.9).toFixed(4))
    }
    use.role = 0.1
  }
  const maxXp = Math.max(1, ...list.map((entry) => Number(entry.xp) || 0))
  const maxCompleted = Math.max(1, ...list.map((entry) => Number(entry.stats?.completed) || 0))
  const freshCut = Date.now() - 14 * 24 * 60 * 60 * 1000
  return list.map((entry) => {
    const xpNorm = scorePart((Number(entry.xp) || 0) / maxXp)
    const routerNorm = scorePart(entry.router?.score)
    const reliability = scorePart(entry.router?.reliability)
    const jobsNorm = scorePart((Number(entry.stats?.completed) || 0) / maxCompleted)
    const last = Date.parse(entry.stats?.lastAt || '')
    const fresh = Number.isFinite(last) && last >= freshCut ? 1 : 0
    const samples = Number(entry.competence?.samples) || 0
    // Qualitaetskomponente: unterer Tail, nicht der Median des Composites.
    // `qualityBasis` sagt, ob CVaR oder der benannte Mittelwert-Fallback gilt.
    const qualitySamples = Number(entry.risk?.qualitySamples ?? entry.risk?.cvarSamples ?? samples) || 0
    const qualityFromRisk = entry.risk?.quality === null || entry.risk?.quality === undefined
      ? Number.NaN : Number(entry.risk.quality)
    const qualityFromMean = entry.risk?.mean === null || entry.risk?.mean === undefined
      ? Number.NaN : Number(entry.risk.mean)
    let qualityValue = 0
    let qualityBasis = 'none'
    if (qualitySamples > 0) {
      if (Number.isFinite(qualityFromRisk) && qualityFromRisk >= 0) {
        qualityValue = qualityFromRisk
        qualityBasis = String(entry.risk?.qualityBasis || (entry.risk?.cvar !== null ? 'cvar' : 'mean_all'))
      } else if (Number.isFinite(qualityFromMean) && qualityFromMean >= 0) {
        qualityValue = qualityFromMean
        qualityBasis = 'mean_all'
      } else if (Number.isFinite(Number(entry.competence?.quality))) {
        qualityValue = Number(entry.competence.quality)
        qualityBasis = 'mean_all'
      } else if (Number.isFinite(Number(entry.competence?.composite))) {
        qualityValue = Number(entry.competence.composite)
        qualityBasis = 'composite_fallback'
      }
    }
    const competence = samples ? scorePart(qualityValue) : 0
    const efficiency = samples ? scorePart(entry.competence?.efficiency) : 0
    // Kosten: adjustierter Wert aus der Telemetrie, sonst der alte Quotient.
    const costAdjusted = Number(entry.cost?.adjustedPerJob)
    const costHasSpread = Number(entry.cost?.samples) >= COST_MIN_SAMPLES && Number.isFinite(costAdjusted)
    const costValue = costHasSpread ? costAdjusted : (Number(entry.cost?.perJob) || 0)
    const costScore = Number(entry.stats?.jobs) ? costScoreFrom(costValue) : 0.5
    const relationRisk = decayedRelationRisk(entry.relation?.confirmed, entry.relation?.lastAt)
    const roleFit = role ? (entry.role === role ? 1 : 0.35) : 0
    const domainSamples = taskDomain ? Number(entry.competence?.domains?.[taskDomain] || 0) : 0
    const taskBonus = taskDomain ? Math.min(0.06, domainSamples * 0.01) : 0
    const score = Number((
      xpNorm * use.xp +
      routerNorm * use.router +
      reliability * use.reliability +
      jobsNorm * use.jobs +
      fresh * use.fresh +
      competence * use.competence +
      efficiency * use.efficiency +
      costScore * use.cost +
      roleFit * (use.role || 0) +
      taskBonus -
      relationRisk * use.relationRisk
    ).toFixed(4))
    const parts = []
    if (entry.xp > 0) parts.push(`XP ${entry.xp}`)
    if (entry.router?.attempts > 0) parts.push(`Router ${entry.router.valid}/${entry.router.attempts} (${Math.round(reliability * 100)}%)`)
    if (entry.stats?.completed > 0) parts.push(`${entry.stats.completed} sauber`)
    if (samples > 0) parts.push(`${samples} Messläufe · ${Math.round(competence * 100)}% ${qualityBasis === 'cvar' ? 'CVaR' : 'Mittel'}`)
    if (costHasSpread) parts.push(`Kosten ${Math.round(costValue)} · CV ${Math.round((Number(entry.cost?.cv) || 0) * 100)} %`)
    if (entry.relation?.confirmed > 0) parts.push(`${entry.relation.confirmed} bestätigte Befunde`)
    if (role && entry.role === role) parts.push(`Rolle ${role}`)
    if (!parts.length) parts.push('Noch keine Messdaten · Rolle als Tie-Break')
    return {
      ...entry,
      score,
      scoreParts: {
        xp: Number(xpNorm.toFixed(4)),
        router: Number(routerNorm.toFixed(4)),
        reliability,
        jobs: Number(jobsNorm.toFixed(4)),
        fresh,
        competence: Number(competence.toFixed(4)),
        qualityValue: Number(scorePart(qualityValue).toFixed(4)),
        qualityBasis,
        efficiency: Number(efficiency.toFixed(4)),
        cost: Number(costScore.toFixed(4)),
        costAdjusted: Number(costValue.toFixed(4)),
        costCV: Number(Number(entry.cost?.cv) || 0),
        costSource: String(entry.cost?.source || (costHasSpread ? 'telemetry' : 'perJob')),
        relationRisk: Number(relationRisk.toFixed(4)),
        roleFit: Number(roleFit.toFixed(4)),
        taskBonus: Number(taskBonus.toFixed(4)),
      },
      reason: parts.join(' · '),
      weights: use,
    }
  }).sort((a, b) => b.score - a.score || b.xp - a.xp || String(a.key).localeCompare(String(b.key)))
}

/**
 * Room-Mannschaft: erst die Handwahl, dann je Rolle der Beste, dann auffuellen.
 * Maximal TEAM_SIZE (12). Die frueheren sechs Slots waren eine Buehnenregel,
 * keine Kapazitaetsgrenze.
 */
export function selectGuildTeam(ranked, sizeOrOptions = TEAM_SIZE) {
  const options = sizeOrOptions && typeof sizeOrOptions === 'object'
    ? sizeOrOptions
    : { size: sizeOrOptions }
  const size = Math.max(1, Math.min(TEAM_SIZE, Number(options.size) || TEAM_SIZE))
  const pins = options.pins instanceof Map ? options.pins : new Map(Object.entries(options.pins || {}))
  const list = Array.isArray(ranked) ? ranked : []
  const selected = []
  const roles = new Set()
  const add = (entry) => {
    if (!entry || selected.length >= size || selected.includes(entry)) return
    selected.push(entry)
    if (entry.role) roles.add(entry.role)
  }
  for (const identityId of pins.values()) {
    add(list.find((entry) => entry.id === identityId || entry.key === identityId))
  }
  for (const entry of list) {
    if (selected.length >= size) break
    if (!entry.role || roles.has(entry.role)) continue
    add(entry)
  }
  for (const entry of list) {
    if (selected.length >= size) break
    add(entry)
  }
  return selected.slice(0, size).map((entry, index) => ({ ...entry, slot: index + 1 }))
}

/**
 * Leichte Fassung fuer die Auswahl: keine Linien, Skills oder Buehnentexte.
 * Die Auswahl laeuft bei jedem Jobstart; teure UI-Projektion gehoert in den
 * Snapshot, nicht in den heissen Pfad.
 */

export { blankMetric, metricsForIdentities, measureIdentities } from './metrics.mjs'
