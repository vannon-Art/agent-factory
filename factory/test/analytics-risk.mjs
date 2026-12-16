// Abnahme der Risikokennzahlen: CVaR (schlechtester Tail der Qualitaet) und
// Wilson-Untergrenze (plausible Erfolgsquote) aus echten Zeilen. Dazu der
// Nachweis, dass die gewichtete Summe in `rankGuild` beide Werte nicht liest.
import path from 'node:path'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import os from 'node:os'

const TMP = mkdtempSync(path.join(os.tmpdir(), 'factory-risk-'))
process.env.FACTORY_DATA_DIR = TMP
process.env.FACTORY_DB = path.join(TMP, 'risk.db')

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
  WILSON_Z,
  CVAR_STABILITY_MIN_SAMPLES,
  cvarLowerTail,
  cvarStability,
  wilsonLower,
  riskFromScores,
  agentRisk,
} = await import('../lib/analytics/risk.mjs')
const { run, closeDb } = await import('../lib/db.mjs')
const { blankMetric, rankGuild } = await import('../lib/guild/ranking.mjs')
const { CVAR_SAMPLE_CASES, cvarSampleJob } = await import('../lib/analytics/cvar-sample.mjs')
const { recordAgentWorkTelemetry } = await import('../lib/skill-telemetry.mjs')

const mixed = [
  0.06, 0.10, 0.12, 0.18, 0.20, 0.22, 0.28, 0.30, 0.34, 0.40,
  0.45, 0.50, 0.55, 0.60, 0.62, 0.65, 0.70, 0.72, 0.75, 0.78,
  0.80, 0.82, 0.85, 0.88, 0.90, 0.91, 0.92, 0.93, 0.94, 0.95,
  0.96, 0.97, 0.97, 0.98, 0.99, 1.00, 1.00, 1.00, 1.00, 1.00,
]
const sorted = [...mixed].sort((a, b) => a - b)
const tailCount = Math.ceil(mixed.length * CVAR_ALPHA)
const expectedCvar = Number((sorted.slice(0, tailCount).reduce((sum, value) => sum + value, 0) / tailCount).toFixed(4))
const median = (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2

try {
  // --- 1. CVaR ------------------------------------------------------------
  ok('risk.cvar_constants', CVAR_ALPHA === 0.10 && CVAR_MIN_SAMPLES === 37 && WILSON_Z === 1.96,
    `alpha=${CVAR_ALPHA}, min=${CVAR_MIN_SAMPLES}`)
  const cvar = cvarLowerTail(mixed)
  ok('risk.cvar_lower_tail', cvar.value === expectedCvar && cvar.tail === tailCount && cvar.n === mixed.length && cvar.reason === null,
    `wert=${cvar.value}, tail=${cvar.tail}, n=${cvar.n}`)
  ok('risk.cvar_below_median', cvar.value < median - 0.2, `${cvar.value} < Median ${median}`)
  const small = cvarLowerTail(mixed.slice(0, 5))
  ok('risk.cvar_min_samples_null', small.value === null && /n=5/.test(small.reason || ''), small.reason || 'ohne Grund')
  ok('risk.cvar_reason_names_min', /37/.test(small.reason || ''), small.reason || 'ohne Grund')
  const dirty = cvarLowerTail([...mixed, null, 'x', Number.NaN])
  ok('risk.cvar_ignores_noise', dirty.value === expectedCvar && dirty.n === mixed.length, `n=${dirty.n}`)
  ok('risk.cvar_empty', cvarLowerTail([]).value === null && cvarLowerTail([]).reason === 'n=0 < 37')
  // Die Schwelle prueft ihren Grund, nicht nur die Zahl: bei n=36 gibt es
  // keinen Wert, bei n=37 einen. Waere 36 die Schwelle, lieferten beide n
  // einen Wert; waere 38 die Schwelle, beide null.
  const at36 = cvarLowerTail(mixed.slice(0, 36))
  const at37 = cvarLowerTail(mixed.slice(0, 37))
  ok('risk.cvar_threshold_36_vs_37',
    CVAR_MIN_SAMPLES >= 37 && at36.value === null && at37.value !== null && at36.value !== at37.value,
    `min=${CVAR_MIN_SAMPLES}, n=36 -> ${at36.value}, n=37 -> ${at37.value}`)

  // --- 1b. Stabilitaet wird ohne die Schwelle gemessen --------------------
  // Zehn fallende Werte, dann der zweite kleine Wert, danach nur grosse: die
  // Aenderung in n=11 betraegt 0.025, ab n=12 steht der Tail still.
  const settle = [...Array.from({ length: 10 }, (_, i) => 0.90 - 0.05 * i), 0.40, ...Array(9).fill(0.99)]
  const settleStability = cvarStability(settle)
  ok('risk.stability_measures_independently',
    settleStability.minSamples === CVAR_STABILITY_MIN_SAMPLES &&
    settleStability.minSamples < CVAR_MIN_SAMPLES &&
    settleStability.measured.length === settle.length,
    `min=${settleStability.minSamples}, gemessen=${settleStability.measured.length}/${settle.length}`)
  ok('risk.stability_reports_12', settleStability.stableFrom === 12, `stabil ab ${settleStability.stableFrom}`)
  // Code und Beleg muessen dieselbe Zahl nennen. Die 40 Zeilen entstehen mit
  // derselben Fixture wie im Werkzeug; der Sollwert kommt aus der Audit-Datei,
  // nicht aus einer zweiten getippten Zahl.
  run("INSERT INTO agents (id, role, owner, state, jobs, tokens, created_at) VALUES ('ag-cvar', 'editor', 'abnahme', 'active', 0, 0, ?)", new Date().toISOString())
  const sampleNow = new Date().toISOString()
  const sampleScores = []
  for (let index = 1; index <= CVAR_SAMPLE_CASES; index += 1) {
    const booked = recordAgentWorkTelemetry(cvarSampleJob(index, sampleNow), { agentId: 'ag-cvar' })
    sampleScores.push(Number(booked.quality_score))
  }
  const sampleStability = cvarStability(sampleScores)
  ok('risk.stability_from_37',
    sampleStability.stableFrom === 37,
    `${sampleScores.length} Zeilen, stabil ab ${sampleStability.stableFrom}`)
  const swinging = Array.from({ length: 20 }, (_, i) => 1.00 - 0.03 * i)
  ok('risk.stability_null_when_swinging', cvarStability(swinging).stableFrom === null,
    `stabil ab ${cvarStability(swinging).stableFrom}`)
  const twelve = cvarLowerTail(mixed.slice(0, 12), { minSamples: 12 })
  ok('risk.cvar_below_min_with_own_minimum',
    twelve.value !== null && twelve.n === 12 && cvarLowerTail(mixed.slice(0, 12)).value === null,
    `minSamples=12 -> ${twelve.value}, Standard -> null`)

  // --- 2. Wilson ---------------------------------------------------------
  const solid = wilsonLower(10, 0)
  ok('risk.wilson_bounds', solid.value !== null && solid.value > 0.5 && solid.value < 1 && solid.n === 10 && solid.rate === 1, `wert=${solid.value}`)
  const thin = wilsonLower(8, 2)
  ok('risk.wilson_below_rate', thin.value < thin.rate && thin.rate === 0.8, `${thin.value} < ${thin.rate}`)
  ok('risk.wilson_more_success_higher', wilsonLower(9, 2).value > thin.value, `${wilsonLower(9, 2).value} > ${thin.value}`)
  const none = wilsonLower(0, 0)
  ok('risk.wilson_empty_null', none.value === null && Boolean(none.reason), none.reason || 'ohne Grund')
  const bundle = riskFromScores({ scores: mixed, completed: 8, failed: 2 })
  ok('risk.bundle', bundle.cvar.value === expectedCvar && bundle.wilson.value === thin.value)

  // --- 3. Schnittstelle: blankMetric und Rangfolge ------------------------
  const blank = blankMetric()
  ok('risk.blank_metric_exposes_null', blank.risk.cvar === null && blank.risk.wilsonLower === null &&
    blank.risk.cvarMinSamples === CVAR_MIN_SAMPLES &&
    /Messl/.test(blank.risk.cvarReason) && Boolean(blank.risk.wilsonReason), blank.risk.wilsonReason)

  const entries = [
    { key: 'a', id: 'a', xp: 100, stats: { completed: 10, jobs: 10 }, router: { score: 0.8, attempts: 10, reliability: 0.9 }, competence: { samples: 20, composite: 0.8, efficiency: 0.7 }, relation: { confirmed: 0 }, cost: { perJob: 1000 }, role: 'editor' },
    { key: 'b', id: 'b', xp: 100, stats: { completed: 10, jobs: 10 }, router: { score: 0.8, attempts: 10, reliability: 0.9 }, competence: { samples: 20, composite: 0.8, efficiency: 0.7 }, relation: { confirmed: 0 }, cost: { perJob: 1000 }, role: 'editor' },
  ]
  const withRisk = rankGuild(entries.map((entry) => ({
    ...entry,
    risk: { cvar: 0.1, quality: 0.1, qualitySamples: 40, qualityBasis: 'cvar', mean: 0.8, wilsonLower: 0.9 },
  })))
  const withoutRisk = rankGuild(entries)
  ok('risk.rank_exposes', withRisk.every((entry) => entry.risk && entry.risk.cvar === 0.1))
  // Die gewichtete Summe liest die Qualitaetskomponente. Ein CVaR von 0.1 muss
  // den Score senken; der alte Composite-Median (0.8) ist nicht mehr die Basis.
  ok('risk.ranking_reads_quality',
    withRisk.every((entry, index) =>
      entry.score < withoutRisk[index].score &&
      entry.scoreParts.competence === 0.1 &&
      entry.scoreParts.qualityBasis === 'cvar' &&
      withoutRisk[index].scoreParts.qualityBasis === 'composite_fallback'),
    `mit=${withRisk.map((entry) => entry.score).join(',')} ohne=${withoutRisk.map((entry) => entry.score).join(',')}`)

  // --- 4. Echte Zeilen je agent_id ---------------------------------------
  const now = new Date().toISOString()
  run("INSERT INTO agents (id, role, owner, state, jobs, tokens, created_at) VALUES ('ag-risk', 'editor', 'test', 'active', 0, 0, ?)", now)
  run("INSERT INTO guild_identities (id, identity_key, agent_id, provider, model, name, icon, role, seat, created_at, updated_at) VALUES ('gid-risk', 'k-risk', 'ag-risk', 'test', 'm1', 'Testa', '*', 'editor', 1, ?, ?)", now, now)
  for (let index = 0; index < mixed.length; index += 1) {
    run("INSERT INTO agent_work_telemetry (job_id, agent_id, role, quality_score, created_at) VALUES (?, 'ag-risk', 'editor', ?, ?)", `job-r-${index}`, mixed[index], now)
  }
  for (let index = 0; index < 8; index += 1) {
    run("INSERT INTO jobs (id, role, task, provider, model, guild_identity_id, state, status, exit, created_at) VALUES (?, 'editor', 'auftrag', 'test', 'm1', 'gid-risk', 'complete', 'complete', 0, ?)", `job-ok-${index}`, now)
  }
  for (let index = 0; index < 2; index += 1) {
    run("INSERT INTO jobs (id, role, task, provider, model, guild_identity_id, state, status, exit, created_at) VALUES (?, 'editor', 'auftrag', 'test', 'm1', 'gid-risk', 'failed', 'failed', 1, ?)", `job-bad-${index}`, now)
  }
  const real = agentRisk('ag-risk')
  ok('risk.agent_from_rows', real.cvar.value === expectedCvar && real.wilson.value === thin.value && real.completed === 8 && real.failed === 2,
    `cvar=${real.cvar.value}, wilson=${real.wilson.value}, ${real.completed}/${real.failed}`)
  const empty = agentRisk('ag-unknown')
  ok('risk.agent_unknown_null', empty.cvar.value === null && empty.wilson.value === null)
} finally {
  closeDb()
  // Testaufbau: Fehler absichtlich ignoriert
  try { rmSync(TMP, { recursive: true, force: true }) } catch {}
}

console.log(`analytics-risk: ${checks} Pruefungen, ${failed} Fehler`)
process.exitCode = failed ? 1 : 0
