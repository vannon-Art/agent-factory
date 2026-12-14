// Per-Key-RPM-Kalibrierung. Drei Wahrheiten, keine erfundene Zahl dazwischen:
// 1. Der Bremspunkt (brakeRpm) ist die einzige gemessene Obergrenze: ein
//    429-Typ `requests` mit beobachteter Last im Fenster. Ohne Bremspunkt
//    gibt es keine feste Grenze — der Key faehrt sich per Erfolg hoch und
//    der Provider meldet die echte Grenze erst als 429.
// 2. Das Ziel ist eine Auslastung von rund 90 Prozent des Bremspunkts
//    (TARGET_UTILIZATION). Kein absoluter Abstand in RPM mehr: bei 13 RPM
//    sind das 11, bei 1000 RPM sind das 900. Die alte Marge (5/10 fix)
//    skalierte nicht und liess kleine Limits halb leer laufen.
// 3. Peak-Probe: sobald Budget frei ist (erfolgreicher Call, Slot frei im
//    Fenster), tastet sich der Key ueber das Ziel hinaus vor, bis ein 429
//    den Bremspunkt neu misst — sonst waere "90 %" eine Behauptung ohne
//    Messung. Geprobt wird mit dem naechsten freien Slot, nicht per Timer.
//
// Reine Funktionen: kein DB-Zugriff, keine Uhr, kein Provider-Wissen. Der
// Router mutiert, diese Datei sagt nur, was Erfolg/429 fuer Ziel, Probe
// und gelernte Grenze bedeuten.

export const START_RPM = 5
// Klein startet langsam, aber die Rampe waechst mit der Groesse: +1 je
// Erfolg bremst einen 1000er-Key auf hundert Aufrufe aus. Stattdessen
// waechst der Schritt mit dem bereits Gelernten (siehe rampStepFor).
export const TARGET_UTILIZATION = 0.9
// Zehn Prozent Luft bleiben immer zwischen Ziel und Bremspunkt. Darunter
// kein Probe-Schritt mehr ohne einen echten Erfolg als Beleg.
export const PROBE_AFTER_MS = 1000
export const RECALIBRATE_AFTER_MS = PROBE_AFTER_MS

// Ein Tagesbudget ist keine RPM-Aussage: der Key ist bis zum Reset unbrauchbar.
// 15 Minuten sind eine vorsichtige Pause, kein Wissen ueber den Reset-Zeitpunkt.
export const BUDGET_COOLDOWN_MS = 15 * 60 * 1000

// HTTP 429 ist eine Klasse, kein Befund. Nur ein Text, der ausdruecklich die
// ANFRAGEN pro Minute nennt, darf den RPM-Bremspunkt setzen. Ein TPM-Limit sagt
// etwas ueber die Promptgroesse, ein Quota-Text ueber das Budget — beide wuerden
// bei falscher Zuordnung die RPM-Grenze dauerhaft nach unten ziehen.
export const THROTTLE_SCOPES = Object.freeze(['requests', 'tokens', 'budget', 'unknown'])

const BUDGET_PATTERNS = [
  /insufficient[\s_-]?quota/,
  /\bquota\b/,
  /daily\s+(?:limit|quota|budget)/,
  /\bbilling\b/,
  /\bcredits?\b/,
  /free\s+tier/,
  /exceeded\s+your\s+current/,
]
const TOKEN_PATTERNS = [
  /tokens?\s+per\s+(?:min|minute)/,
  /\btpm\b/,
  /token\s+(?:rate|limit|quota)/,
  /request\s+too\s+large/,
  /context\s+(?:length|window)/,
]
const REQUEST_PATTERNS = [
  /requests?\s+per\s+(?:min|minute)/,
  /\brp[mdh]\b/,
  /too\s+many\s+requests/,
  /request\s+(?:rate|quota)/,
  /number\s+of\s+requests/,
]

/**
 * Was sagt ein 429? `requests` ist die einzige Antwort, die den RPM-Bremspunkt
 * bewegen darf. Alles andere ist eine Pause, kein neues Limit. Ein leerer oder
 * unbekannter Text bleibt `unknown`: ohne Beleg wird kein Deckel erfunden.
 */
export function throttleScopeFor(body) {
  const text = String(body || '').toLowerCase()
  if (!text.trim()) return 'unknown'
  if (BUDGET_PATTERNS.some((pattern) => pattern.test(text))) return 'budget'
  if (TOKEN_PATTERNS.some((pattern) => pattern.test(text))) return 'tokens'
  if (REQUEST_PATTERNS.some((pattern) => pattern.test(text))) return 'requests'
  return 'unknown'
}

const asNumber = (value, fallback = 0) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

// limit ist nur noch ein Not-Deckel fuer den allerersten Start (fehlendes
// Provider-Profil). Ist er gesetzt, startet der Key klein und faehrt sich
// hoch; der eigentliche Deckel ist der gemessene Bremspunkt.
export function startRpm(limit) {
  const cap = asNumber(limit, 0)
  const start = Math.min(START_RPM, cap > 0 ? cap : START_RPM)
  return Math.max(1, Math.floor(start) || 1)
}

export function attemptsFor(state = {}) {
  return Math.max(0, asNumber(state.ok) + asNumber(state.err))
}

export function errorRateFor(state = {}) {
  const attempts = attemptsFor(state)
  return attempts ? Math.max(0, asNumber(state.err)) / attempts : 1
}

// Ziel: rund 90 Prozent des Bremspunkts. Ohne Bremspunkt gibt es kein
// Ziel — dann zaehlt nur die Rampe (rampStepFor). Ein Key am Ziel ist
// nicht "gedrosselt", er ist voll ausgelastet mit zehn Prozent Luft.
export function targetRpmFor(brakeRpm) {
  const brake = asNumber(brakeRpm)
  if (brake <= 0) return 0
  return Math.max(1, Math.floor(brake * TARGET_UTILIZATION))
}

// Abgeloest: die alte feste Marge (5 stabil / 10 sonst) wird nur noch als
// Anzeige-Wert (Abstand zum Bremspunkt) gefuehrt. Routing entscheidet
// ueber targetRpmFor. Behalten, weil Snapshot/UI den Abstand zeigen.
export function marginFor(state = {}) {
  const brake = Math.floor(asNumber(state.brakeRpm))
  if (brake <= 0) return 0
  const safe = Math.floor(asNumber(state.safeRpm))
  if (safe > 0) return Math.max(0, brake - safe)
  return Math.max(0, brake - targetRpmFor(brake))
}

export function safeRpmFor(brakeRpm) {
  return targetRpmFor(brakeRpm)
}

// Rampenschritt: klein langsam (+1), gross schneller (10 % des Gelernten,
// mindestens 1). Ein frischer Key mit Deckel 40 erreicht ihn in ~10
// Erfolgen statt in 35; ein 1000er-Key in ~30 statt in 995.
export function rampStepFor(current) {
  const value = Math.max(1, Math.floor(asNumber(current, 1)) || 1)
  return Math.max(1, Math.floor(value * 0.1))
}

// Probe-Schritt ueber das Ziel hinaus: wie die Rampe, aber nie ueber den
// Bremspunkt. Die Probe ist der naechste freie Slot — sie kostet einen
// Call, den der Router ohnehin macht, keinen Extra-Call.
export function probeStepFor(current, brakeRpm) {
  const brake = Math.floor(asNumber(brakeRpm))
  if (brake <= 0) return rampStepFor(current)
  const value = Math.max(1, Math.floor(asNumber(current, 1)) || 1)
  return Math.max(1, Math.min(brake - value, rampStepFor(value)))
}

export function phaseFor(state = {}, now = Date.now()) {
  if (state.authRejected) return 'blocked'
  if (asNumber(state.cooldownUntil) > now) return 'throttled'
  if (asNumber(state.samples) === 0) return 'reserve'
  return 'active'
}

// Konfidenz ist eine Aussage ueber die Messung, nicht ueber den Provider:
// viele Samples und ein frischer Befund ergeben mehr als eine alte Zahl.
export function confidenceFor(state = {}, now = Date.now()) {
  const samples = Math.max(0, asNumber(state.samples))
  const sampleScore = Math.min(1, samples / 20)
  const last = Number(state.lastObservedAt)
  if (!Number.isFinite(last) || last <= 0) return 0
  const age = Math.max(0, now - last)
  const recency = Math.max(0.25, 1 - age / (60 * 60 * 1000))
  return Number((sampleScore * recency).toFixed(3))
}

function clampLimit(value, limit) {
  const cap = asNumber(limit, 0)
  const floored = Math.max(1, Math.floor(asNumber(value, 1)) || 1)
  return cap > 0 ? Math.max(1, Math.min(cap, floored)) : floored
}

// Erfolg: ohne Bremspunkt Rampe mit wachsendem Schritt bis zum (optionalen)
// Not-Deckel. Mit Bremspunkt: Ziel ist 90 Prozent des Bremspunkts; ist das
// Ziel erreicht und Budget frei (Slot im Fenster frei, siehe observedRpm
// gegen learnedLimit), tastet eine Probe um einen Schritt Richtung
// Bremspunkt. Der naechste 429 misst den Bremspunkt neu — dann faellt das
// Ziel auf 90 Prozent des neuen Werts.
export function onSuccess(state = {}, { limit = 0, now = Date.now(), observedRpm = null } = {}) {
  state.samples = Math.max(0, asNumber(state.samples)) + 1
  state.peakRpm = Math.max(asNumber(state.peakRpm), asNumber(observedRpm, state.rpm?.length || 0))
  state.lastObservedAt = now
  state.lastStatus = 200
  const cap = Math.max(0, asNumber(limit, 0))
  if (state.brakeRpm) {
    const target = targetRpmFor(state.brakeRpm)
    state.safeRpm = target
    state.margin = marginFor(state)
    const current = Math.max(1, Math.floor(asNumber(state.learnedLimit, target)) || target)
    const observed = asNumber(observedRpm, state.rpm?.length || 0)
    const budgetFree = observed < current
    if (current < target) {
      state.learnedLimit = clampLimit(current + rampStepFor(current), cap)
      state.safeRpm = state.learnedLimit
    } else if (budgetFree && current < Math.floor(asNumber(state.brakeRpm))) {
      // Peak-Probe: ein Schritt Richtung Bremspunkt, sobald ein Slot frei
      // ist. Kein Timer-Gate mehr — Budget frei ist der Beleg.
      state.learnedLimit = clampLimit(current + probeStepFor(current, state.brakeRpm), cap)
      state.safeRpm = state.learnedLimit
      state.nextProbeAt = now + PROBE_AFTER_MS
    } else {
      state.learnedLimit = clampLimit(current, cap)
    }
  } else {
    const current = Math.max(1, Math.floor(asNumber(state.learnedLimit, startRpm(cap))) || startRpm(cap))
    state.learnedLimit = clampLimit(current + rampStepFor(current), cap)
    state.safeRpm = state.learnedLimit
    state.margin = marginFor(state)
  }
  return state
}

// 429: Der beobachtete RPM-Stand ist der Bremspunkt. Ein bereits bekannter
// niedrigerer Bremspunkt bleibt stehen; ein hoeherer war offenbar kein echter
// Deckel. Das Ziel folgt mit 90 Prozent; der Router faehrt aber mindestens
// einen Slot, damit ein Key nach dem Abkuehlen wieder messbar ist.
export function onBrake(state = {}, { limit = 0, now = Date.now(), observedRpm = null } = {}) {
  state.samples = Math.max(0, asNumber(state.samples)) + 1
  const observed = Math.max(1, asNumber(observedRpm, state.rpm?.length || state.learnedLimit || 1))
  state.peakRpm = Math.max(asNumber(state.peakRpm), observed)
  state.lastObservedAt = now
  state.lastStatus = 429
  state.brakeRpm = state.brakeRpm ? Math.min(asNumber(state.brakeRpm), observed) : observed
  state.margin = marginFor({ ...state, safeRpm: targetRpmFor(state.brakeRpm) })
  state.safeRpm = targetRpmFor(state.brakeRpm)
  state.learnedLimit = clampLimit(state.safeRpm || 1, limit)
  state.calibrations = Math.max(0, asNumber(state.calibrations)) + 1
  state.lastBrakeAt = now
  state.nextProbeAt = now + PROBE_AFTER_MS
  return state
}

export function onError(state = {}, { now = Date.now(), status = 0 } = {}) {
  state.samples = Math.max(0, asNumber(state.samples)) + 1
  state.lastObservedAt = now
  state.lastStatus = Number(status) || 0
  return state
}

export function snapshotFor(state = {}, { limit = 0, now = Date.now() } = {}) {
  const phase = phaseFor(state, now)
  const brake = state.brakeRpm ? Math.floor(asNumber(state.brakeRpm)) : null
  const safe = state.safeRpm === undefined || state.safeRpm === null
    ? clampLimit(state.learnedLimit, limit)
    : Math.max(0, Math.floor(asNumber(state.safeRpm)))
  return {
    brakeRpm: brake,
    safeRpm: safe,
    // Anzeige-Abstand zum Bremspunkt (kein Routing-Wert mehr).
    margin: brake ? Math.max(0, brake - safe) : 0,
    targetRpm: brake ? targetRpmFor(brake) : null,
    peakRpm: Math.max(0, Math.floor(asNumber(state.peakRpm))),
    samples: Math.max(0, asNumber(state.samples)),
    calibrations: Math.max(0, asNumber(state.calibrations)),
    confidence: confidenceFor(state, now),
    phase,
    lastStatus: state.lastStatus === null || state.lastStatus === undefined ? null : Number(state.lastStatus),
    lastObservedAt: state.lastObservedAt || null,
    nextProbeAt: state.nextProbeAt || null,
  }
}
