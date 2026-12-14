// Die eine Gewichtsdefinition dieser Runtime. Vorher lagen fuenf Skalen
// unabhaengig voneinander im Code: Routing-Vektor, Pool-Gewicht 0-10,
// Session-Notizgewicht, Byte-Budget und Contract-Retries. Niemand konnte
// sagen, ob 0.5 dasselbe bedeutet wie 5. Dieses Modul ist die Antwort:
// jede Skala hat Einheit, Bereich, Neutralwert, Besitzer und Verbraucher.
// Deterministische Funktionen; ihre Tuningwerte kommen aus dem zentralen Profil.
// Kein DB-Zugriff, kein Netz, kein Secret und keine Importkante
// zur Routing-Politik (die importiert naemlich dieses Modul).

import rawConfig from '../config.json' with { type: 'json' }

// Dieselbe Profil-Aufloesung wie `store.mjs` (dort mit Validierung): aktives
// Profil aus der Umgebung, sonst aus der Datei. Im Browser gibt es kein
// `process`; dort gilt die Datei.
const profileId = String(
  (typeof process !== 'undefined' && process.env && process.env.FACTORY_OPTIMIZATION_PROFILE)
  || rawConfig.optimization?.activeProfile
  || 'baseline',
)
const profile = rawConfig.optimization?.profiles?.[profileId] || {}
const config = { ...rawConfig, optimization: profile }
export const WEIGHT_SCALES = Object.freeze([
  {
    id: 'vector',
    area: 'routing',
    owner: 'model_scores.vector',
    unit: 'rating',
    min: 0,
    max: 1,
    neutral: 0.5,
    consumer: 'vectorScore()',
    meaning: 'Gelernter Qualitaetsvektor je Aufgabe, Provider und Modell; 0.5 ist Unwissen, nicht Mittelmaß.',
  },
  {
    id: 'pool',
    area: 'routing',
    owner: 'provider_models.weight',
    unit: 'preference',
    min: 0,
    max: 10,
    neutral: 1,
    consumer: 'preferenceBonus()',
    meaning: 'Nutzer-Praeferenz. 0 pausiert, 1 ist neutral, 10 ist maximal +0.27 auf einen Score von 0..~1.3.',
  },
  {
    id: 'note',
    area: 'context',
    owner: 'session_notes.weight',
    unit: 'trust',
    min: 0,
    max: 1,
    neutral: 0.5,
    consumer: 'noteScore()',
    meaning: 'Persistente Notiz. Der Digest rankt nach Gewicht, Rezenz und Evidenz statt nur nach Status.',
  },
  {
    id: 'promptTier',
    area: 'prompt',
    owner: 'promptPlan()',
    unit: 'share',
    min: 0,
    max: 1,
    neutral: 0,
    consumer: 'promptPlan()',
    meaning: 'Budgetanteil je Systemprompt-Ebene: P0 Mission/Contract, P1 Rolle, P2 Skills. Board und Session-Kontext laufen nicht ueber promptPlan, sondern ueber sessionDigest-Bytes.',
  },
  {
    id: 'typography',
    area: 'ui',
    owner: 'theme.css',
    unit: 'step',
    min: 400,
    max: 600,
    neutral: 400,
    consumer: '--fw-1..3',
    meaning: 'Schriftschnitt-Stufe. 400 traegt Daten, 500 traegt Labels, 600 traegt Titel; keine Ad-hoc-Werte.',
  },
])

export function clamp(value, min, max, fallback = min) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.max(min, Math.min(max, number))
}

// Die eine Fassung. `routing-policy` importiert und re-exportiert sie, die drei
// Analytics-Module (risk, context-gamma, gamma-calibration) importieren sie
// ebenfalls; vorher stand sie fuenfmal im Baum. Nur `NaN` ist 0 — unendliche
// Werte werden geklemmt, weil genau das `Math.min`/`Math.max` bedeuten. Die
// frueheren lokalen Kopien lasen `Number(value) || 0` und lieferten fuer
// `Infinity` eine 1, die zwei Exporte eine 0. Der Unterschied war unsichtbar,
// weil ihn niemand aufschrieb; jetzt ist er eine Pruefung.
export function clamp01(value) {
  const number = Number(value)
  if (Number.isNaN(number)) return 0
  return Math.max(0, Math.min(1, number))
}

// Einheitliche Pool-Praeferenz. Gleiche Formel wie bisher in routing-policy,
// hier aber die einzige Definition. Maximal +0.27, minimal -0.03: ein
// "10x" gibt es nicht, und die UI darf es auch nicht behaupten.
export function preferenceBonus(weight) {
  const normalized = clamp(weight, 0, 10, 1)
  return Number(((normalized - 1) * 0.03).toFixed(4))
}

function formatWeight(weight) {
  return Number.isInteger(weight) ? String(weight) : String(Number(weight.toFixed(2)))
}

export function preferenceLabel(weight) {
  const normalized = clamp(weight, 0, 10, 1)
  const bonus = preferenceBonus(normalized)
  if (normalized <= 0) return { weight: normalized, bonus, label: 'aus', neutral: false, off: true }
  const sign = bonus > 0 ? `+${bonus.toFixed(2)}` : bonus < 0 ? `−${Math.abs(bonus).toFixed(2)}` : 'neutral'
  return {
    weight: normalized,
    bonus,
    label: `${formatWeight(normalized)} · ${sign}`,
    neutral: bonus === 0,
    off: false,
  }
}

// ---------------- Session-Notizen -----------------------------------------

export const NOTE_WEIGHTS = Object.freeze({ ...config.optimization.scoring.noteWeights })
export const NOTE_HALF_LIFE_MS = Number(config.optimization.scoring.noteHalfLifeMs)

// Eine Notiz ist nicht nur ihr Status. Ohne Rezenz verliert eine alte
// tragende Entscheidung gegen eine neue Notiz mit gleichem Gewicht; ohne
// Evidenz gewinnt eine schwache Behauptung gegen einen belegten Befund.
export function noteScore({ weight = 0.5, ageMs = 0, hasEvidence = false, halfLifeMs = NOTE_HALF_LIFE_MS } = {}) {
  const outcome = clamp01(weight)
  const age = Math.max(0, Number(ageMs) || 0)
  const halfLife = Math.max(1, Number(halfLifeMs) || NOTE_HALF_LIFE_MS)
  const recency = Math.pow(0.5, age / halfLife)
  const evidence = hasEvidence ? 1 : 0
  return Number((
    outcome * NOTE_WEIGHTS.outcome +
    recency * NOTE_WEIGHTS.recency +
    evidence * NOTE_WEIGHTS.evidence
  ).toFixed(4))
}

// ---------------- Prompt-Budget ------------------------------------------

// Drei Ebenen, nicht vier: Board-/Session-Kontext ist kein Teil des
// Systemprompts, sondern des User-Prompts und wird dort in Bytes gegen das
// Modell-Input-Budget gekappt (sessionDigest + capabilityInputBytes). Eine
// P3-Tier waere ein zweites Budget fuer dieselbe Groesse — deklariert, aber
// nie verdrahtet. Deshalb gestrichen statt scheinbar benutzt.
const PROMPT_TIER_MEANINGS = {
  P0: 'Mission, Scope, Abnahme, Contract',
  P1: 'Rollenauftrag',
  P2: 'Skills',
}
export const PROMPT_TIERS = Object.freeze(['P0','P1','P2'].map((id)=>Object.freeze({
  id, share:Number(config.optimization.prompt.tierShares[id]), meaning:PROMPT_TIER_MEANINGS[id],
})))

// Bytes/4 ist eine Schaetzung, kein Tokenizer. Sie ist absichtlich an einer
// Stelle definiert, damit Report und Budget dieselbe Zahl benutzen.
export function estimateTokens(bytes) {
  const number = Number(bytes)
  if (!Number.isFinite(number) || number <= 0) return 0
  return Math.ceil(number / 4)
}

// Deterministische Auswahl: erst Tier, dann Prioritaet, dann Reihenfolge.
// Jede Tier hat einen Anteil am Gesamtbudget; ein P0-Block, der nicht in
// seinen Anteil passt, wird gemeldet, nicht still abgeschnitten.
export function promptPlan(items = [], { budgetTokens = 0 } = {}) {
  const budget = Math.max(0, Number(budgetTokens) || 0)
  const order = PROMPT_TIERS.map((tier) => tier.id)
  const shares = Object.fromEntries(PROMPT_TIERS.map((tier) => [tier.id, tier.share]))
  const sorted = [...(items || [])]
    .map((item, index) => ({
      id: String(item?.id || `item-${index}`),
      tier: order.includes(item?.tier) ? item.tier : 'P2',
      tokens: Math.max(0, Number(item?.tokens) || 0),
      priority: Number(item?.priority) || 0,
      index,
    }))
    .sort((a, b) => order.indexOf(a.tier) - order.indexOf(b.tier) || b.priority - a.priority || a.index - b.index)
  const included = []
  const dropped = []
  const tierUsed = Object.fromEntries(order.map((id) => [id, 0]))
  let used = 0
  for (const item of sorted) {
    // P1 (Rolle) darf den Rest des Budgets nutzen, wenn der Contract (P0) in
    // seinem Anteil Platz hatte. Sonst waere "Skills fallen zuerst" nicht
    // erreichbar: die Rolle braucht mehr als 35 %, und P0 blockiert dann den
    // Rest. Ist der Contract nicht enthalten (erzwungen), bleibt es beim
    // harten P1-Anteil, damit der Contract nicht durch die Rolle verdraengt wird.
    const shareCap = Math.floor(budget * shares[item.tier])
    const cap = item.tier === 'P1' && included.some((entry) => entry.id === 'contract')
      ? Math.max(shareCap, budget - used)
      : shareCap
    if (used + item.tokens <= budget && tierUsed[item.tier] + item.tokens <= cap) {
      included.push(item)
      used += item.tokens
      tierUsed[item.tier] += item.tokens
    } else {
      dropped.push({ ...item, reason: 'budget' })
    }
  }
  return { budget, used, included, dropped, tierUsed }
}

// ---------------- Eskalation ---------------------------------------------

// Eine Schwelle ohne Verbraucher ist Doku. Deshalb traegt jeder Eintrag seinen
// echten Verbraucher — oder ausdruecklich `null`. Der 5xx-Pfad in llm.mjs
// eskaliert NICHT nach dieser Regel: er schaltet bei jedem 5xx weiter, ohne
// Schwelle. Wer hier `null` liest, hat eine offene Zahl, keine stille.
export const ESCALATION = Object.freeze({
  contractRejectRate: { warn: 0.05, escalate: 0.15, fail: 0.3, consumer: 'report-weights + job-ledger (contractValidity)', meaning: 'Anteil Versuche ohne gueltigen Contract (rejected / attempts)' },
  routeRegret: { warn: 0.05, escalate: 0.15, fail: 0.3, consumer: 'report-weights', meaning: '1 - gewaehlter Score / bester Score' },
  contextLossRate: { warn: 0.2, escalate: 0.4, fail: 0.6, consumer: 'report-weights (session.digest)', meaning: 'Verworfene Notizen / alle Notizen im Digest' },
  noteDropHigh: { warn: 1, escalate: 3, fail: 10, consumer: 'report-weights', meaning: 'Verworfene Notizen mit Gewicht >= 0.8' },
  errorPressure: { warn: 0.35, escalate: 0.6, fail: 0.8, consumer: null, meaning: 'Fehlversuche / Versuche eines Modells' },
  contractRetries: { warn: 1, escalate: 2, fail: 3, consumer: null, meaning: 'Format-Korrekturversuche pro Job' },
  promptBudgetUse: { warn: 0.8, escalate: 0.95, fail: 1.01, consumer: 'report-weights', meaning: 'Benutzte Tokens / Budget' },
  // CUSUM-Stand S geteilt durch die Alarmgrenze h. 1.0 ist der Alarm selbst;
  // `fail` liegt darueber, weil ein einzelner Alarm noch kein Totalausfall ist.
  qualityDrop: { warn: 0.5, escalate: 0.9, fail: 1.5, consumer: 'analytics/cusum.mjs -> guild/ranking.mjs (qualityControl)', meaning: 'CUSUM S/h nach Qualitaetsabfall' },
})

export function escalationLevel(metric, value) {
  const spec = ESCALATION[metric]
  if (!spec) return 'unknown'
  const number = Number(value)
  if (!Number.isFinite(number)) return 'unknown'
  if (number >= spec.fail) return 'fail'
  if (number >= spec.escalate) return 'escalate'
  if (number >= spec.warn) return 'warn'
  return 'ok'
}

// Auswahl des Systemprompts ueber die Tier-Tabelle oben. Ohne Budget ist das
// Ergebnis die unveraenderte Reihenfolge; ein gesetztes Budget verwirft zuerst
// P2, dann P1 und laesst P0 stehen. Ein Budget, das den Contract wegkuerzt,
// macht den Job blind und wird deshalb nicht ausgefuehrt.
export function selectPromptParts(parts = [], budgetTokens = 0) {
  const requested = Number(budgetTokens) || 0
  const budget = requested > 0 ? requested : Infinity
  const items = (parts || []).map((part, index) => ({
    id: String(part?.id || `part-${index}`),
    tier: part?.tier,
    tokens: Math.max(0, Number(part?.tokens ?? estimateTokens(Buffer.byteLength(part?.text || '', 'utf8')))),
    priority: Number(part?.priority) || 0,
    index,
  }))
  const plan = promptPlan(items, { budgetTokens: budget })
  const kept = new Set(plan.included.map((item) => item.id))
  // Der Contract wird erzwungen, auch wenn sein Tier-Anteil nicht reicht.
  // Dann muss er auch in `used` stehen — sonst zeigt der Report ein Budget,
  // das nie eingehalten wurde, und `promptBudgetUse` schmeichelt sich selbst.
  const forcedContract = plan.included.find((item) => item.id === 'contract') ? 0
    : Number(items.find((item) => item.id === 'contract')?.tokens || 0)
  kept.add('contract')
  return {
    budget,
    requested,
    plan,
    kept,
    dropped: plan.dropped,
    used: plan.used + forcedContract,
    forcedContractTokens: forcedContract,
  }
}

// Baut den Systemprompt: P0 Contract, P1 Rollenauftrag, P2 Skills. `render`
// kommt aus loadRole und ist derselbe Ersetzungsblock wie vorher. Board- und
// Session-Kontext bleiben im User-Prompt: dort begrenzt sie der Digest in
// Bytes (sessionDigest, capabilityInputBytes) — eine Token-Tier hier waere ein
// zweites Budget fuer dieselbe Groesse und ein Zirkel am Restbudget.
export function planSystemPrompt({
  render,
  skillText = '',
  contractText = '',
  taskText = '',
  workspaceRoot = '.',
  workspace = '',
  budgetTokens = 0,
} = {}) {
  const withSkills = render({ taskText, workspaceRoot, workspace, includeSkills: true })
  const withoutSkills = render({ taskText, workspaceRoot, workspace, includeSkills: false })
  const choice = selectPromptParts([
    { id: 'contract', tier: 'P0', text: contractText },
    { id: 'role', tier: 'P1', text: withoutSkills },
    { id: 'skills', tier: 'P2', text: skillText },
  ], budgetTokens)
  const roleText = choice.kept.has('skills') ? withSkills : choice.kept.has('role') ? withoutSkills : ''
  return { ...choice, roleText, text: `${roleText}\n${contractText}` }
}

// ---------------- Abdeckung ----------------------------------------------

// Wo das System tatsaechlich gewichtet und wo es nur so aussieht. Der Report
// druckt diese Liste; damit ist "was wird uebersehen" keine Meinung.
export function weightCoverage() {
  return [
    { id: 'routing.vector', area: 'routing', state: 'connected', proof: 'model_scores + routing-policy Tests' },
    { id: 'routing.pool', area: 'routing', state: 'connected', proof: 'Bonus korrekt; weight_history schreibt jede Aenderung (model-catalog) und der Report liest sie' },
    { id: 'routing.escalation', area: 'routing', state: 'partial', gap: '5xx eskaliert; kein Circuit-Breaker je Modell' },
    // Entschieden, nicht offen: Rezenz/Evidenz wirken im Lese-Rang
    // (noteScore, Halbwertszeit 7 Tage), nie als Schreib-Decay auf der
    // Spalte. Begruendung und Neubewertungsbedingung stehen in der Datei.
    { id: 'context.note', area: 'context', state: 'decided', gap: 'Notizgewicht bleibt stabil; Rezenz/Evidenz nur im Lese-Rang (noteScore), kein Schreib-Decay', decision: 'factory/lib/weighting.mjs' },
    { id: 'context.readback', area: 'context', state: 'missing', gap: 'verworfene Notizen haben keine Lese-API' },
    { id: 'prompt.budget', area: 'prompt', state: 'connected', proof: 'P0/P1/P2 laufen ueber promptPlan (orchestrator.mjs ruft planSystemPrompt); Board/Session-Kontext wird im User-Prompt ueber sessionDigest-Bytes und capabilityInputBytes begrenzt, nicht ueber eine P3-Tier' },
    { id: 'prompt.tokens', area: 'prompt', state: 'connected', proof: 'report-weights zaehlt Bytes/4 je Rolle und Skill' },
    { id: 'ui.typography', area: 'ui', state: 'partial', gap: 'Tokens gesetzt, kein visueller Nachweis in dieser Umgebung' },
    { id: 'measurement.impact', area: 'measurement', state: 'connected', proof: 'metrics + report-weights + weight_history' },
    { id: 'vector.embeddings', area: 'retrieval', state: 'missing', gap: 'Embeddings nur deklariert, keine Vektorsuche' },
  ]
}
