// Reine Routing-Politik: Klassifikation und Rangfolge ohne DB, Netz oder Secrets.
// Die ausfuehrende Schicht (model-router.mjs) liefert Kandidaten, Kapazitaet und
// gelernte Vektoren; hier bleibt die Entscheidung deterministisch und testbar.
// Die Pool-Praeferenz und `clamp01` kommen aus weighting.mjs: eine Definition,
// keine Kopie.
import { clamp01, preferenceBonus } from './weighting.mjs'

// Re-Export: `job-ledger.mjs:6` importiert `clamp01` von hier. Der Import bleibt
// damit gueltig, die Definition steht aber nur noch an einer Stelle.
export { clamp01 }

// `contractValidity` ist die S4-Dimension: 1 - Anteil Jobs ohne gueltigen
// Contract. Sie heisst bewusst nicht `contractRejectRate`, weil jede Dimension
// dieses Vektors "hoeher ist besser" bedeutet; die Rate steht in modelScores().
export const VECTOR_DIMENSIONS = ['quality', 'reliability', 'speed', 'efficiency', 'availability', 'contractValidity']

export const DEFAULT_VECTOR = Object.freeze({
  quality: 0.5,
  reliability: 0.5,
  speed: 0.5,
  efficiency: 0.5,
  availability: 0.5,
  contractValidity: 0.5,
})

export const DEFAULT_WEIGHTS = Object.freeze({
  quality: 0.36,
  reliability: 0.198,
  speed: 0.108,
  efficiency: 0.072,
  availability: 0.162,
  contractValidity: 0.1,
})

// Gewichtung je Aufgabenklasse. Die Summe bleibt 1, damit vectorScore
// zwischen Scopes vergleichbar bleibt. Persistierte Overrides (meta
// routing_weights) schlagen diese Defaults, nicht umgekehrt.
// S4: `contractValidity` bekommt in jedem Scope Gewicht; die bisherigen
// Dimensionen werden dafuer gleichmaessig auf die verbleibende Masse skaliert,
// damit die Summe 1 bleibt und kein Scope still umpriorisiert wird.
export const SCOPE_WEIGHTS = Object.freeze({
  orchestration: { quality: 0.2408, reliability: 0.2064, speed: 0.2236, efficiency: 0.086, availability: 0.1032, contractValidity: 0.14 },
  coding: { quality: 0.288, reliability: 0.162, speed: 0.216, efficiency: 0.126, availability: 0.108, contractValidity: 0.1 },
  research: { quality: 0.4324, reliability: 0.188, speed: 0.094, efficiency: 0.0752, availability: 0.1504, contractValidity: 0.06 },
  review: { quality: 0.3872, reliability: 0.2288, speed: 0.0704, efficiency: 0.0528, availability: 0.1408, contractValidity: 0.12 },
  test: { quality: 0.2576, reliability: 0.276, speed: 0.1656, efficiency: 0.0736, availability: 0.1472, contractValidity: 0.08 },
  planning: { quality: 0.3864, reliability: 0.2208, speed: 0.1104, efficiency: 0.0552, availability: 0.1472, contractValidity: 0.08 },
  general: { quality: 0.368, reliability: 0.2024, speed: 0.1104, efficiency: 0.0736, availability: 0.1656, contractValidity: 0.08 },
  publish: { quality: 0.3312, reliability: 0.2576, speed: 0.1104, efficiency: 0.0736, availability: 0.1472, contractValidity: 0.08 },
})

// Persistierte Overrides sind ein Zusatz, keine Kopie des Codes: fehlt ein
// Scope in der Zeile, gilt der Code-Default und bleibt damit aenderbar.
export function resolveWeights(scope, stored = null) {
  const weights = { ...DEFAULT_WEIGHTS, ...(SCOPE_WEIGHTS[scope] || {}) }
  const apply = (source) => {
    if (!source || typeof source !== 'object' || Array.isArray(source)) return
    for (const key of VECTOR_DIMENSIONS) {
      const n = Number(source[key])
      if (Number.isFinite(n)) weights[key] = Math.max(0, Math.min(1, n))
    }
  }
  if (stored && typeof stored === 'object') {
    apply(stored.base)
    apply(stored.scopes?.[scope])
  }
  return weights
}

// Rollenklasse je Rolle. Der Drift-Test prueft, dass jeder Schluessel eine
// Rollendatei besitzt; ein Phantom-Schluessel faellt dort auf.
export const ROLE_CLASSES = {
  thinker: 'planning',
  atomizer: 'planning',
  reason: 'planning',
  harvest: 'research',
  'file-picker': 'research',
  'function-mapper': 'research',
  'export-mapper': 'research',
  'code-searcher': 'research',
  'code-researcher': 'research',
  compress: 'research',
  distill: 'research',
  kontext: 'research',
  editor: 'coding',
  harden: 'coding',
  basher: 'coding',
  // `test` war ein Schluessel ohne Rollendatei. Die Rolle heisst `test-agent`;
  // ein Phantom-Schluessel faellt im Drift-Test auf und ist hier entfernt.
  'test-agent': 'test',
  preflight: 'test',
  gate: 'review',
  crosscheck: 'review',
  'red-team': 'review',
  'static-analyst': 'review',
  'evil-twin': 'review',
  publish: 'publish',
  'post-commit': 'publish',
  // Manager sind kein Nebenprodukt der Research-Klasse: ihr kritischer Pfad
  // ist Geschwindigkeit plus Verlaesslichkeit, nicht Quellenbreite.
  orchestrator: 'orchestration',
  'department-manager': 'orchestration',
  'team-lead': 'orchestration',
}

const KEYWORDS = [
  ['test', /\b(test|tests|pruef|prüf|assert|fixture|exit-code)\b/i],
  ['coding', /\b(code|datei|patch|diff|implement|schreib|fix|repair|refactor)\b/i],
  ['review', /\b(review|pruef|prüf|gate|crosscheck|risiko|widerspruch|abnahme)\b/i],
  ['planning', /\b(plan|scope|architektur|entscheid|zerleg|strategie)\b/i],
  ['research', /\b(suche|recherche|lies|lesen|finde|quelle|beleg|kontext)\b/i],
]

export function classifyTask(role, task = '') {
  const byRole = ROLE_CLASSES[String(role || '').trim().toLowerCase()]
  if (byRole) return byRole
  const text = String(task || '')
  for (const [name, re] of KEYWORDS) if (re.test(text)) return name
  return 'general'
}

export function normalizeVector(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  return Object.fromEntries(VECTOR_DIMENSIONS.map((key) => [key, clamp01(source[key] ?? DEFAULT_VECTOR[key])]))
}

export function vectorScore(vector, weights = DEFAULT_WEIGHTS) {
  const v = normalizeVector(vector)
  let total = 0
  let mass = 0
  for (const key of VECTOR_DIMENSIONS) {
    const weight = Number(weights[key] || 0)
    total += v[key] * weight
    mass += weight
  }
  // Persistierte Overrides sind nicht auf Summe 1 verpflichtet. Ohne diese
  // Normierung waere derselbe Vektor mit "Summe 2" doppelt so wertvoll und
  // Rangfolgen kippten allein durch Skalierung. Geteilt wird durch die
  // tatsaechliche Gewichtsmasse, nicht durch eine angenommene 1.
  return mass > 0 ? total / mass : 0
}

export function scoreKey(scope, providerId, modelId) {
  return `${scope}|${providerId}|${modelId}`
}

// Kandidaten muessen bereits alle harten Filter bestanden haben (Key vorhanden,
// Kontext passt, Modell erlaubt). Diese Funktion gewichtet nur noch.
// Latenz ist bewusst kein Term dieser Rangfolge: gemessen wird sie je Key, und
// `pickKey` (router.mjs) nutzt sie nur als Tiebreaker nach dem RPM-Fenster.
// Ein Modell-Latenzterm waere eine zweite, ungemessene Zahl. Bekannte Grenze.
export function rankCandidates(candidates, { scope, scores = {}, assigned = {}, weights = DEFAULT_WEIGHTS, health = {}, now = Date.now() } = {}) {
  const out = []
  // Warmstart je Provider und Scope: ein neues Modell erbt den gelernten
  // Vektor seiner Geschwister, statt bei jedem Kaltstart mit 0.5 zu beginnen.
  // Das ersetzt keine eigene Messung; es verhindert nur, dass Erfahrung, die
  // fuer den Provider bereits vorliegt, bei jedem neuen Modell wegfaellt.
  const priors = {}
  for (const [key, value] of Object.entries(scores || {})) {
    const [scoreScope, providerId] = String(key).split('|')
    if (scoreScope !== scope || !providerId) continue
    const attempts = Number(value?.attempts || 0)
    if (attempts < 2) continue
    const vector = normalizeVector(value?.vector)
    const entry = priors[providerId] || { n: 0, total: Object.fromEntries(VECTOR_DIMENSIONS.map((dimension) => [dimension, 0])) }
    entry.n += 1
    for (const dimension of VECTOR_DIMENSIONS) entry.total[dimension] += vector[dimension]
    priors[providerId] = entry
  }
  for (const entry of Object.values(priors)) {
    const n = Math.max(1, entry.n)
    for (const dimension of VECTOR_DIMENSIONS) entry.total[dimension] /= n
  }
  for (const candidate of candidates || []) {
    if (!candidate?.providerId || !candidate?.model?.id) continue
    const key = scoreKey(scope, candidate.providerId, candidate.model.id)
    const learned = scores[key] || null
    const attempts = Number(learned?.attempts || 0)
    const prior = attempts === 0 ? priors[candidate.providerId] : null
    const vector = normalizeVector(prior ? prior.total : learned?.vector)
    const quality = vectorScore(vector, weights)
    const warmStart = Boolean(prior && prior.n > 0)
    const exploration = attempts === 0 ? (warmStart ? 0.02 : 0.06) : 0
    const freeSlots = Math.max(0, Number(candidate.freeSlots) || 0)
    const keyCount = Math.max(1, Number(candidate.keyCount) || 1)
    const capacity = freeSlots / (freeSlots + 1)
    const routeKey = `${candidate.providerId}:${candidate.model.id}`
    const load = Math.max(0, Number(assigned[routeKey]) || Number(assigned[candidate.providerId]) || 0)
    const loadPenalty = (load / keyCount) * 0.18
    const contextBonus = Math.min(1, (Number(candidate.model.contextWindow) || 0) / 262144) * 0.04
    const freeBonus = candidate.model.free || candidate.model.modelFree ? 0.02 : 0
    // Gewicht ist die direkte Nutzer-Praeferenz: 1 = neutral, 10 = +0.27,
    // 0 = nicht routbar (der Aufrufer filtert solche Modelle bereits aus).
    const rawWeight = Number(candidate.model.weight)
    const weight = Number.isFinite(rawWeight) ? Math.max(0, Math.min(10, rawWeight)) : 1
    const weightBonus = preferenceBonus(weight)
    const preferredBonus = candidate.preferred ? 0.04 : 0
    // Token-Hot-Peak und Fehlerdruck wirken auf den NAECHSTEN Turn, nicht erst
    // im Dashboard: hohe Durchschnittslast und viele Fehlschlaege senken den Score.
    const avgTokens = attempts ? (Number(learned?.totalTokens) || 0) / attempts : 0
    const peakTokens = Number(learned?.peakTokens) || 0
    const hotPeak = clamp01(Math.max(avgTokens, peakTokens) / 24000)
    const errorPressure = attempts ? clamp01((Number(learned?.failures) || 0) / attempts) : 0
    const hotPenalty = hotPeak * 0.08
    const errorPenalty = errorPressure * 0.10
    // Aufruf-Gesundheit: ein Modell, das echte Aufrufe mit 5xx beantwortet,
    // ist kein Kandidat fuer den naechsten Turn, solange ein gesundes da ist.
    // Der Abzug ist gross genug, um jede gesunde Route zu schlagen, und klein
    // genug, um bei leerem Feld waehlbar zu bleiben: kein Job ohne Route.
    const healthEntry = health[`${candidate.providerId}:${candidate.model.id}`] || null
    const parked = Boolean(healthEntry && (Number(healthEntry.parkUntil) || 0) > now)
    const parkPenalty = parked ? 0.6 : 0
    const score = quality + capacity * 0.18 - loadPenalty - hotPenalty - errorPenalty - parkPenalty + contextBonus + freeBonus + weightBonus + exploration + preferredBonus
    out.push({
      ...candidate,
      score: Number(score.toFixed(6)),
      quality: Number(quality.toFixed(6)),
      attempts,
      reasons: {
        vector,
        capacity: Number(capacity.toFixed(4)),
        load,
        loadPenalty: Number(loadPenalty.toFixed(4)),
        hotPeak: Number(hotPeak.toFixed(4)),
        hotPenalty: Number(hotPenalty.toFixed(4)),
        errorPressure: Number(errorPressure.toFixed(4)),
        errorPenalty: Number(errorPenalty.toFixed(4)),
        contextBonus: Number(contextBonus.toFixed(4)),
        freeBonus,
        weight,
        weightBonus,
        exploration,
        warmStart,
        priorSamples: prior?.n || 0,
        preferredBonus,
        parked,
        parkPenalty,
        healthFails: Number(healthEntry?.fails) || 0,
      },
    })
  }
  out.sort((a, b) => b.score - a.score || String(a.providerId).localeCompare(String(b.providerId)))
  return out
}
