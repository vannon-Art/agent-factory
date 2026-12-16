// Abnahme: CVaR als Qualitaetskomponente im Ranking, gegen zwei ehrliche
// Baselines. Derselbe Datensatz, drei Rechnungen:
//   - Mittel ueber alle Episoden
//   - Mittel nur ueber die Erfolge (die Strohmann-Basis aus dem Dokument)
//   - CVaR (unterer Tail, alpha 0.10)
// Die drei Zahlen muessen sich unterscheiden. Zusaetzlich ein Fall, in dem
// CVaR und Mittel dieselbe Rangfolge ergeben: das Risikomass darf keine
// kuenstlichen Unterschiede erzeugen.
import path from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'

const TMP = mkdtempSync(path.join(os.tmpdir(), 'factory-quality-risk-'))
process.env.FACTORY_DATA_DIR = TMP
process.env.FACTORY_DB = path.join(TMP, 'quality-risk.db')

let checks = 0
let failed = 0
const ok = (name, condition, detail = '') => {
  checks += 1
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const {
  CVAR_ALPHA,
  CVAR_MIN_SAMPLES,
  meanOfSuccesses,
  meanScore,
  qualityRisk,
} = await import('../lib/analytics/risk.mjs')
const { rankGuild } = await import('../lib/guild/ranking.mjs')
const { closeDb } = await import('../lib/db.mjs')

const SUCCESS = 0.95
const FAILURE = 0.06
// A: 28 saubere, 12 schlechte Laeufe. B: 40 gleichmaessige Laeufe.
const A = [...Array(28).fill(SUCCESS), ...Array(12).fill(FAILURE)]
const B = Array(40).fill(0.72)

const meanA = meanScore(A)
const successA = meanOfSuccesses(A)
const cvarA = qualityRisk(A)
const meanB = meanScore(B)
const successB = meanOfSuccesses(B)
const cvarB = qualityRisk(B)

const baseline = (name) => ({
  key: name,
  id: name,
  xp: 100,
  stats: { completed: 10, jobs: 10, lastAt: new Date().toISOString() },
  router: { score: 0.5, attempts: 10, reliability: 0.5 },
  competence: { samples: 40, composite: 0.5, quality: 0.5, efficiency: 0.5, domains: {} },
  relation: { confirmed: 0 },
  cost: { perJob: 3000, samples: 0, adjustedPerJob: 3000 },
  role: 'editor',
})

const withQuality = (name, value) => ({
  ...baseline(name),
  competence: { ...baseline(name).competence, quality: value },
})

const withRisk = (name, risk) => ({
  ...baseline(name),
  risk: {
    cvar: risk.cvar,
    mean: risk.mean,
    quality: risk.value,
    qualitySamples: risk.n,
    qualityBasis: risk.basis,
    cvarSamples: risk.n,
  },
})

try {
  // Der Zweig schrieb hier 36. main hat am 11.12. auf 37 gezogen, weil die
  // Stichprobe sich nicht selbst als Voraussetzung messen darf
  // (Messung der CVaR-Stichprobe). 37 ist die gueltige Zusage.
  ok('baseline.alpha_and_min', CVAR_ALPHA === 0.10 && CVAR_MIN_SAMPLES === 37,
    `alpha=${CVAR_ALPHA}, min=${CVAR_MIN_SAMPLES}`)
  ok('baseline.three_numbers_differ',
    new Set([meanA.value, successA.value, cvarA.value]).size === 3,
    `Mittel alle=${meanA.value} · Mittel Erfolge=${successA.value} · CVaR=${cvarA.value}`)
  ok('baseline.mean_all_uses_failures', meanA.n === 40 && successA.n === 28 && meanA.value < successA.value,
    `n=${meanA.n}, Erfolge n=${successA.n}`)
  ok('baseline.cvar_is_lower_tail', cvarA.value === FAILURE && cvarA.tail === 4 && cvarA.basis === 'cvar',
    `CVaR=${cvarA.value}, Tail=${cvarA.tail}`)

  const byCvar = rankGuild([withRisk('a', cvarA), withRisk('b', cvarB)])
  const byMeanAll = rankGuild([withQuality('a', meanA.value), withQuality('b', meanB.value)])
  const bySuccess = rankGuild([withQuality('a', successA.value), withQuality('b', successB.value)])
  ok('rank.cvar_order', byCvar.map((entry) => entry.key).join(',') === 'b,a',
    `CVaR ${byCvar.map((entry) => `${entry.key}:${entry.score}`).join(' ')}`)
  ok('rank.mean_all_same_order', byMeanAll.map((entry) => entry.key).join(',') === 'b,a',
    `Mittel ${byMeanAll.map((entry) => `${entry.key}:${entry.score}`).join(' ')}`)
  ok('rank.mean_success_flips_order', bySuccess.map((entry) => entry.key).join(',') === 'a,b',
    `Erfolge ${bySuccess.map((entry) => `${entry.key}:${entry.score}`).join(' ')}`)
  ok('rank.cvar_and_mean_agree', byCvar[0].key === byMeanAll[0].key,
    'gleiche Rangfolge bei CVaR und Mittel ueber alle Episoden')

  const short = [...Array(9).fill(0.9), 0.1]
  const shortRisk = qualityRisk(short)
  ok('small.n_uses_mean', shortRisk.value === meanScore(short).value && shortRisk.basis === 'mean_all' &&
    /< 37/.test(shortRisk.reason || '') && shortRisk.cvar === null,
    `basis=${shortRisk.basis}, wert=${shortRisk.value}, grund=${shortRisk.reason}`)
  const shortRank = rankGuild([withRisk('a', shortRisk), withRisk('b', qualityRisk(B.slice(0, 10)))])
  ok('small.ranking_names_fallback', shortRank.every((entry) => entry.scoreParts.qualityBasis === 'mean_all'),
    shortRank.map((entry) => `${entry.key}:${entry.scoreParts.qualityBasis}`).join(','))

  console.log(`QUALITY-RISK  A: Mittel ${meanA.value} | Erfolge ${successA.value} | CVaR ${cvarA.value}`)
  console.log(`QUALITY-RISK  B: Mittel ${meanB.value} | Erfolge ${successB.value} | CVaR ${cvarB.value}`)
} finally {
  closeDb()
  // Aufraeumen: der Temp-Ordner dieser Suite hat nach dem Lauf keinen Wert;
  // ein Fehler beim Loeschen darf den Befund nicht verdecken.
  try { rmSync(TMP, { recursive: true, force: true }) } catch {}
}

console.log(`ranking-quality-risk: ${checks} Pruefungen, ${failed} Fehler`)
process.exitCode = failed ? 1 : 0
