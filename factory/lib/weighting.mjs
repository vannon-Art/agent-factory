// Die eine Gewichtsdefinition dieser Runtime. Vorher lagen fuenf Skalen
// unabhaengig voneinander im Code: Routing-Vektor, Pool-Gewicht 0-10,
// Session-Notizgewicht, Byte-Budget und Contract-Retries. Niemand konnte
// sagen, ob 0.5 dasselbe bedeutet wie 5. Dieses Modul ist die Antwort:
// jede Skala hat Einheit, Bereich, Neutralwert, Besitzer und Verbraucher.
// Deterministische Funktionen; ihre Tuningwerte kommen aus dem zentralen Profil.
// Kein DB-Zugriff, kein Netz, kein Secret und keine Importkante
// zur Routing-Politik (die importiert naemlich dieses Modul).

import { config } from './store.mjs'
// Die reine Haelfte (Skalen, Clamp, Praeferenz, Eskalationsschwellen) steht in
// `weighting-core.mjs` und ist ohne Node ladbar. Der Leitstand bekommt genau
// diese Datei als `/ui/weights.js`; ein Import von `store.mjs` im Bundle hat L4
// vorher beim Start getoetet. Ein Modul, zwei Leser, eine Definition.
export {
  WEIGHT_SCALES, clamp, clamp01, preferenceBonus, preferenceLabel, ESCALATION, escalationLevel,
} from './weighting-core.mjs'
import { clamp, clamp01 } from './weighting-core.mjs'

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
