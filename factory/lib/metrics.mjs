// Reine Kennzahlen fuer die Gewichtsabnahme. Keine DB, kein Netz, keine
// Secrets: die Zahlen kommen als einfache Objekte herein, damit sie in Tests
// exakt nachrechenbar bleiben.
import { clamp01 } from './weighting.mjs'
// Keine zweite Reject-Regel: `job-rules.mjs` besitzt sie. Der Import laeuft
// nicht ueber den DB-Ledger, damit reine Kennzahlen ohne SQLite bleiben.
import { isContractRejected } from './job-rules.mjs'

// Wie viel Score hat die Entscheidung gegenueber der besten verfuegbaren
// Alternative liegen lassen? 0 = optimal, 0.5 = halber Score verschenkt.
export function routeRegret({ chosen, alternatives = [] } = {}) {
  const picked = Number(chosen)
  if (!Number.isFinite(picked) || picked <= 0) return null
  const scores = [picked, ...(alternatives || []).map(Number)].filter((value) => Number.isFinite(value) && value > 0)
  if (!scores.length) return null
  const best = Math.max(...scores)
  return Number(clamp01(1 - picked / best).toFixed(4))
}

// Nur strukturelle Merkmale zaehlen. Ein gruener Job, dessen Fehlertext das
// Wort "contract" enthaelt, ist kein Contract-Reject. Die Regel selbst steht in
// `job-ledger.mjs` (`isContractRejected`) und wird hier nur gelesen.
export function contractRejectRate(jobs = []) {
  const list = (jobs || []).filter(Boolean)
  if (!list.length) return null
  const rejected = list.filter(isContractRejected).length
  return Number((rejected / list.length).toFixed(4))
}

export function contextLossRate(digests = []) {
  const list = (digests || []).filter(Boolean)
  const kept = list.reduce((sum, entry) => sum + Math.max(0, Number(entry.notes) || 0), 0)
  const dropped = list.reduce((sum, entry) => sum + Math.max(0, Number(entry.dropped) || 0), 0)
  if (kept + dropped <= 0) return null
  return Number((dropped / (kept + dropped)).toFixed(4))
}

function jobTokens(job = {}) {
  const direct = Number(job.tokens)
  if (Number.isFinite(direct) && direct >= 0) return direct
  const usage = typeof job.usage === 'string'
    ? (() => { try { return JSON.parse(job.usage) } catch { return null } })()
    : job.usage
  const total = Number(usage?.total_tokens ?? (Number(usage?.prompt_tokens || 0) + Number(usage?.completion_tokens || 0)))
  return Number.isFinite(total) && total >= 0 ? total : null
}

export function tokensPerJob(jobs = [], { onlySuccess = true } = {}) {
  const list = (jobs || []).filter(Boolean).filter((job) => !onlySuccess || job.status === 'complete' || job.status === 'complete_with_warnings')
  const tokens = list.map(jobTokens).filter((value) => value !== null)
  if (!tokens.length) return null
  return Number((tokens.reduce((sum, value) => sum + value, 0) / tokens.length).toFixed(1))
}

function side(rows = []) {
  const list = (rows || []).filter(Boolean)
  const successes = list.filter((entry) => entry.ok === true).length
  const tokens = list.map((entry) => Number(entry.tokens)).filter((value) => Number.isFinite(value) && value >= 0)
  return {
    n: list.length,
    successRate: list.length ? Number((successes / list.length).toFixed(4)) : null,
    avgTokens: tokens.length ? Number((tokens.reduce((sum, value) => sum + value, 0) / tokens.length).toFixed(1)) : null,
  }
}

// Vorher/Nachher einer Gewichtsaenderung. Ohne Mindeststichprobe gibt es
// kein Urteil; "improved" nach zwei Jobs ist Aberglaube.
export function weightImpact({ before = [], after = [] } = {}, { minSamples = 5 } = {}) {
  const left = side(before)
  const right = side(after)
  const ready = left.n >= minSamples && right.n >= minSamples
  const deltaSuccess = ready && left.successRate !== null && right.successRate !== null
    ? Number((right.successRate - left.successRate).toFixed(4))
    : null
  const deltaTokensPct = ready && left.avgTokens && right.avgTokens
    ? Number((((right.avgTokens - left.avgTokens) / left.avgTokens) * 100).toFixed(1))
    : null
  const verdict = !ready
    ? 'insufficient_samples'
    : deltaSuccess > 0.01 ? 'improved' : deltaSuccess < -0.01 ? 'regressed' : 'unchanged'
  return {
    before: left,
    after: right,
    delta: { successRate: deltaSuccess, tokensPct: deltaTokensPct },
    minSamples,
    minSamplesMet: ready,
    verdict,
  }
}
