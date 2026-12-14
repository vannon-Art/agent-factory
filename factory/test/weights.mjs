// Gewichtsabnahme ohne Provider, DB oder Netz: Skalen, Normalisierung,
// Notiz-Rang, Prompt-Budget, Eskalationsschwellen und Kennzahlen rechnen
// deterministisch. Ein Fehler hier ist ein Fehler im System, nicht im Modell.
import {
  WEIGHT_SCALES, preferenceBonus, preferenceLabel, noteScore, clamp01,
  PROMPT_TIERS, promptPlan, estimateTokens, ESCALATION, escalationLevel, weightCoverage,
} from '../lib/weighting.mjs'
import {
  routeRegret, contractRejectRate, contextLossRate, tokensPerJob, weightImpact,
} from '../lib/metrics.mjs'
import { readFileSync } from 'node:fs'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const ids = WEIGHT_SCALES.map((scale) => scale.id)
ok('weights.scales_present', ids.length === 5, ids.join(','))
ok('weights.scales_unique', new Set(ids).size === ids.length, ids.join(','))
ok('weights.scales_ranges', WEIGHT_SCALES.every((scale) => Number.isFinite(scale.min) && Number.isFinite(scale.max) && scale.min < scale.max))

// --- clamp01: eine Fassung, ein Randverhalten ---------------------------
// Vorher stand die Funktion fuenfmal im Baum: zweimal exportiert
// (weighting, routing-policy) und dreimal lokal in `lib/analytics/`. Die
// Identitaetspruefung macht aus der Kopie einen Fehler, nicht aus dem Ergebnis.
const policyModule = await import('../lib/routing-policy.mjs')
ok('weights.clamp01_one_definition', policyModule.clamp01 === clamp01,
  policyModule.clamp01 === clamp01 ? 'eine Funktion' : 'zwei Funktionen')
// Der Unterschied, den niemand aufgeschrieben hatte: die lokalen Kopien lasen
// `Number(value) || 0` und gaben fuer `Infinity` eine 1, die zwei Exporte 0.
ok('weights.clamp01_edges',
  clamp01(Infinity) === 1 && clamp01(-Infinity) === 0 && clamp01(NaN) === 0 &&
  clamp01(2) === 1 && clamp01(-1) === 0 && clamp01('x') === 0,
  `${clamp01(Infinity)}/${clamp01(-Infinity)}/${clamp01(NaN)}`)
const analyticsFiles = ['analytics/risk.mjs', 'analytics/context-gamma.mjs', 'analytics/gamma-calibration.mjs']
const ownCopies = analyticsFiles.filter((rel) => /const clamp01\s*=/.test(readFileSync(new URL(`../lib/${rel}`, import.meta.url), 'utf8')))
ok('weights.clamp01_no_local_copy', ownCopies.length === 0, ownCopies.join(', ') || 'keine Kopie')

ok('weights.preference_neutral', preferenceBonus(1) === 0, String(preferenceBonus(1)))
ok('weights.preference_max', preferenceBonus(10) === 0.27, String(preferenceBonus(10)))
ok('weights.preference_negative', preferenceBonus(0.5) === -0.015, String(preferenceBonus(0.5)))
ok('weights.preference_clamped', preferenceBonus(99) === 0.27, String(preferenceBonus(99)))

ok('weights.label_neutral', preferenceLabel(1).label === '1 · neutral', preferenceLabel(1).label)
ok('weights.label_positive', preferenceLabel(5).label === '5 · +0.12', preferenceLabel(5).label)
ok('weights.label_negative', preferenceLabel(0.5).label === '0.5 · −0.01', preferenceLabel(0.5).label)
ok('weights.label_off', preferenceLabel(0).off === true && preferenceLabel(0).label === 'aus', preferenceLabel(0).label)

const old = noteScore({ weight: 0.8, ageMs: 30 * 24 * 60 * 60 * 1000, hasEvidence: false })
const freshWeak = noteScore({ weight: 0.8, ageMs: 0, hasEvidence: false })
ok('weights.note_weight_dominates', noteScore({ weight: 1, ageMs: 0, hasEvidence: true }) > noteScore({ weight: 0.1, ageMs: 0, hasEvidence: true }))
ok('weights.note_recency', freshWeak > old, `${freshWeak} > ${old}`)
ok('weights.note_evidence', noteScore({ weight: 0.5, ageMs: 0, hasEvidence: true }) > noteScore({ weight: 0.5, ageMs: 0, hasEvidence: false }))
ok('weights.note_bounded', [0, 0.5, 1].every((weight) => {
  const score = noteScore({ weight, ageMs: 0, hasEvidence: true })
  return score >= 0 && score <= 1
}))

ok('weights.tiers_sum', PROMPT_TIERS.reduce((sum, tier) => sum + tier.share, 0) === 1, PROMPT_TIERS.map((tier) => tier.share).join('+'))
const items = [
  { id: 'p3', tier: 'P3', tokens: 10 },
  { id: 'p0', tier: 'P0', tokens: 10 },
  { id: 'p1', tier: 'P1', tokens: 10 },
  { id: 'p2', tier: 'P2', tokens: 10 },
]
const plan = promptPlan(items, { budgetTokens: 200 })
ok('weights.plan_includes', plan.included.length === 4 && plan.dropped.length === 0, JSON.stringify(plan.tierUsed))
ok('weights.plan_order', plan.included[0].id === 'p0', plan.included.map((item) => item.id).join(','))
// P3 ist gestrichen (B5.3): Kontext wird in Bytes ueber den Session-Digest
// begrenzt, nicht als vierte Prompt-Tier. Ein unbekannter Tier-Wert faellt auf
// P2 und wird dort gegen den P2-Anteil gekappt — nicht still durchgelassen.
const tight = promptPlan([{ id: 'alt', tier: 'P3', tokens: 20 }], { budgetTokens: 40 })
ok('weights.plan_unknown_tier_capped',
  tight.dropped.length === 1 && tight.dropped[0].reason === 'budget' && tight.dropped[0].tier === 'P2',
  JSON.stringify(tight.dropped))
ok('weights.no_p3_tier', PROMPT_TIERS.length === 3 && !PROMPT_TIERS.some((tier) => tier.id === 'P3'),
  PROMPT_TIERS.map((tier) => tier.id).join(','))
ok('weights.plan_used_bound', plan.used <= plan.budget && tight.used <= tight.budget, `${plan.used}/${plan.budget}`)
ok('weights.tokens_estimate', estimateTokens(400) === 100 && estimateTokens(401) === 101 && estimateTokens(-5) === 0, `${estimateTokens(401)}`)

ok('weights.escalation_ok', escalationLevel('routeRegret', 0.01) === 'ok')
ok('weights.escalation_warn', escalationLevel('routeRegret', 0.06) === 'warn')
ok('weights.escalation_escalate', escalationLevel('routeRegret', 0.2) === 'escalate')
ok('weights.escalation_fail', escalationLevel('routeRegret', 0.5) === 'fail')
ok('weights.escalation_unknown', escalationLevel('gibtsnicht', 1) === 'unknown' && Object.keys(ESCALATION).length >= 6)
// noteDropHigh hatte keinen echten Leser: der Report uebergab ein Literal
// `null` und meldete damit immer `unknown`. Die Schwelle warn 1 / escalate 3 /
// fail 10 gilt fuer verworfene Notizen mit Gewicht >= 0.8 aus dem Digest.
ok('weights.escalation_note_drop',
  escalationLevel('noteDropHigh', 0) === 'ok'
  && escalationLevel('noteDropHigh', 4) === 'escalate'
  && escalationLevel('noteDropHigh', 12) === 'fail',
  [0, 4, 12].map((value) => `${value}:${escalationLevel('noteDropHigh', value)}`).join(' '))
const reportSource = readFileSync(new URL('../report-weights.mjs', import.meta.url), 'utf8')
ok('weights.note_drop_has_reader',
  reportSource.includes("escalationLevel('noteDropHigh', noteDropHigh)")
  && reportSource.includes("noteDropHigh === null ? 'unknown'")
  && !reportSource.includes("escalationLevel('noteDropHigh', null)")
  && reportSource.includes('droppedHigh'),
  'report-weights zaehlt droppedHigh und meldet ohne Messung unknown')

const coverage = weightCoverage()
ok('weights.coverage_ids', coverage.length >= 9 && coverage.some((spot) => spot.area === 'measurement') && coverage.every((spot) => spot.state), `${coverage.length} Punkte`)

ok('weights.regret_zero', routeRegret({ chosen: 1, alternatives: [0.8] }) === 0)
ok('weights.regret_half', routeRegret({ chosen: 0.5, alternatives: [1] }) === 0.5, String(routeRegret({ chosen: 0.5, alternatives: [1] })))
ok('weights.reject_rate', contractRejectRate([{ status: 'complete' }, { status: 'invalid_contract' }, {}, {}]) === 0.25)
ok('weights.context_loss', contextLossRate([{ notes: 3, dropped: 1 }, { notes: 1, dropped: 1 }]) === 0.3333, String(contextLossRate([{ notes: 3, dropped: 1 }, { notes: 1, dropped: 1 }])))
// Die Kennzahl hat seit dem Report-Umbau eine echte Quelle
// (`session.digest`-Events). Ohne Events bleibt sie null, nicht 0 — eine
// fehlende Messung ist keine perfekte Messung.
ok('weights.context_loss_no_events', contextLossRate([]) === null && contextLossRate([{ notes: 0, dropped: 0 }]) === null)
ok('weights.context_loss_event_shape', contextLossRate([
  { notes: 5, dropped: 5 },
  { notes: 5, dropped: 5 },
  { notes: 0, dropped: 0, missing: true },
]) === 0.5, String(contextLossRate([{ notes: 5, dropped: 5 }, { notes: 5, dropped: 5 }])))

// Jede Schwelle traegt ihren Verbraucher oder ausdruecklich null. Die zwei
// ohne Verbraucher stehen nicht mehr als stille Zahl in der Tabelle.
const escalationIds = Object.keys(ESCALATION)
ok('weights.escalation_consumers',
  escalationIds.every((id) => Object.prototype.hasOwnProperty.call(ESCALATION[id], 'consumer'))
  && ESCALATION.errorPressure.consumer === null
  && ESCALATION.contractRetries.consumer === null
  && escalationIds.filter((id) => ESCALATION[id].consumer).length >= 4,
  escalationIds.map((id) => `${id}:${ESCALATION[id].consumer || 'null'}`).join(' '))

// Die Coverage-Zeile behauptete eine Luecke, die es nicht mehr gibt:
// weight_history wird geschrieben und gelesen.
const poolSpot = weightCoverage().find((spot) => spot.id === 'routing.pool')
ok('weights.coverage_pool_history',
  Boolean(poolSpot) && poolSpot.state === 'connected' && /weight_history/.test(poolSpot.proof || '') && !/fehlte/.test(poolSpot.proof || ''),
  poolSpot?.proof || 'fehlt')

// Doku-Wahrheit als Test: weighting.mjs behauptete, llm.mjs eskaliere nach
// derselben Regel. Es importiert ESCALATION nicht einmal.
// Die Schwelle steht seit der Trennung in `weighting-core.mjs` (der Browser
// laedt genau diese Datei). Der Satz muss dort stehen, die falsche Behauptung
// in keiner der beiden Dateien.
const weightingSource = readFileSync(new URL('../lib/weighting.mjs', import.meta.url), 'utf8')
const weightingCore = readFileSync(new URL('../lib/weighting-core.mjs', import.meta.url), 'utf8')
ok('weights.no_false_llm_claim',
  !/llm\.mjs eskaliert nach derselben Regel/.test(weightingSource + weightingCore) && /eskaliert NICHT/.test(weightingCore))
ok('weights.tokens_per_job', tokensPerJob([{ status: 'complete', usage: '{"total_tokens":100}' }, { status: 'complete', tokens: 300 }]) === 200)
ok('weights.impact_insufficient', weightImpact({ before: [{ ok: true }], after: [{ ok: true }] }).verdict === 'insufficient_samples')
const impact = weightImpact({
  before: [{ ok: true, tokens: 100 }, { ok: false, tokens: 100 }],
  after: [{ ok: true, tokens: 90 }, { ok: true, tokens: 110 }],
}, { minSamples: 2 })
ok('weights.impact_delta', impact.minSamplesMet === true && impact.delta.successRate === 0.5 && impact.verdict === 'improved', JSON.stringify(impact.delta))
ok('weights.impact_tokens', impact.delta.tokensPct === 0, String(impact.delta.tokensPct))

if (failed) {
  console.error(`${failed} Gewichts-Pruefung(en) rot`)
  process.exit(1)
}
console.log('Gewichts-Pruefungen gruen')
