// Abnahme: streuungsadjustierte Kosten. Zwei Personen mit demselben
// Kostenmittel, aber verschiedener Form. Die alte Formel sieht beide gleich;
// die neue bestraft den Ausreisser. Die Rangfolge muss kippen.
import path from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'

const TMP = mkdtempSync(path.join(os.tmpdir(), 'factory-cost-risk-'))
process.env.FACTORY_DATA_DIR = TMP
process.env.FACTORY_DB = path.join(TMP, 'cost-risk.db')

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
  COST_CV_LAMBDA_K,
  COST_MIN_SAMPLES,
  COST_NORM_TOKENS,
  coefficientOfVariation,
  costScoreFrom,
  spreadAdjustedCost,
} = await import('../lib/analytics/cost-risk.mjs')
const { rankGuild } = await import('../lib/guild/ranking.mjs')
const { closeDb } = await import('../lib/db.mjs')

const STABLE = Array(10).fill(6000)
const SPIKY = [...Array(5).fill(1000), ...Array(5).fill(11000)]
const stable = spreadAdjustedCost(STABLE)
const spiky = spreadAdjustedCost(SPIKY)
const cvStable = coefficientOfVariation(STABLE)
const cvSpiky = coefficientOfVariation(SPIKY)

const entry = (name, cost) => ({
  key: name,
  id: name,
  xp: 100,
  stats: { completed: 10, jobs: 10, lastAt: new Date().toISOString() },
  router: { score: 0.5, attempts: 10, reliability: 0.5 },
  competence: { samples: 40, composite: 0.7, quality: 0.7, efficiency: 0.7, domains: {} },
  relation: { confirmed: 0 },
  cost,
  role: 'editor',
})

try {
  ok('cost.same_mean', stable.mean === spiky.mean && stable.mean === 6000,
    `stabil=${stable.mean}, spiky=${spiky.mean}`)
  ok('cost.spiky_has_spread', cvStable.value === 0 && cvSpiky.value > 0.8,
    `CV stabil=${cvStable.value}, spiky=${cvSpiky.value}`)
  ok('cost.adjusted', stable.adjusted === 6000 && spiky.adjusted > 8000,
    `stabil=${stable.adjusted}, spiky=${spiky.adjusted}`)
  ok('cost.lambda_named', COST_CV_LAMBDA_K === 0.5 && spiky.lambdaK === 0.5,
    `lambda_K=${COST_CV_LAMBDA_K}`)
  ok('cost.score_uses_adjusted', costScoreFrom(spiky.adjusted) < costScoreFrom(stable.adjusted),
    `stabil=${costScoreFrom(stable.adjusted)}, spiky=${costScoreFrom(spiky.adjusted)}`)

  // Alte Formel: nur perJob, keine Streuung. Beide sind gleich; der
  // Tie-Break ist der Key, deshalb steht `a-spiky` zuerst.
  const oldOrder = rankGuild([
    entry('a-spiky', { perJob: 6000, samples: 0 }),
    entry('z-stable', { perJob: 6000, samples: 0 }),
  ])
  ok('cost.old_formula_ties', oldOrder[0].score === oldOrder[1].score,
    oldOrder.map((row) => `${row.key}:${row.score}`).join(' '))

  // Neue Formel: derselbe perJob, aber adjustedPerJob aus der Telemetrie.
  const newOrder = rankGuild([
    entry('a-spiky', { perJob: 6000, samples: spiky.samples, adjustedPerJob: spiky.adjusted, cv: spiky.cv }),
    entry('z-stable', { perJob: 6000, samples: stable.samples, adjustedPerJob: stable.adjusted, cv: stable.cv }),
  ])
  ok('cost.rank_flips', newOrder[0].key === 'z-stable' && newOrder[0].score > newOrder[1].score,
    newOrder.map((row) => `${row.key}:${row.score}`).join(' '))
  ok('cost.score_parts_named', newOrder[0].scoreParts.costSource === 'telemetry' &&
    newOrder[0].scoreParts.costAdjusted === stable.adjusted,
    JSON.stringify(newOrder[0].scoreParts))

  const thin = spreadAdjustedCost([6000])
  ok('cost.min_samples_fallback', thin.samples < COST_MIN_SAMPLES && thin.basis === 'mean_no_spread' &&
    thin.adjusted === 6000 && /< 2/.test(thin.reason || ''),
    `basis=${thin.basis}, grund=${thin.reason}`)
  const none = spreadAdjustedCost([])
  ok('cost.no_data_null', none.samples === 0 && none.basis === 'none' && none.adjusted === 0,
    `basis=${none.basis}, grund=${none.reason}`)
  ok('cost.norm_unchanged', COST_NORM_TOKENS === 12000)
} finally {
  closeDb()
  // Aufraeumen: der Temp-Ordner dieser Suite hat nach dem Lauf keinen Wert;
  // ein Fehler beim Loeschen darf den Befund nicht verdecken.
  try { rmSync(TMP, { recursive: true, force: true }) } catch {}
}

console.log(`ranking-cost-risk: ${checks} Pruefungen, ${failed} Fehler`)
process.exitCode = failed ? 1 : 0
