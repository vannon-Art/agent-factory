// Per-Key-RPM-Kalibrierung. Reine Funktionen: kein DB-Zugriff, keine Uhr.
// Der Router mutiert den Key-Zustand, diese Datei sagt nur, was ein Erfolg,
// ein 429 oder ein Fehler fuer Grenze, Sicherheitsabstand und Konfidenz
// bedeuten. Ein Test kann jeden Schritt ohne Netz und ohne Warten pruefen.

export const START_RPM = 5
export const MIN_MARGIN = 5
export const MAX_MARGIN = 10
export const RECALIBRATE_AFTER_MS = 15 * 60 * 1000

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

export function startRpm(limit) {
  return Math.max(1, Math.min(Math.max(1, asNumber(limit, 1)), START_RPM))
}

export function attemptsFor(state = {}) {
  return Math.max(0, asNumber(state.ok) + asNumber(state.err))
}

export function errorRateFor(state = {}) {
  const attempts = attemptsFor(state)
  return attempts ? Math.max(0, asNumber(state.err)) / attempts : 1
}

// Ein Key ist erst dann "stabil", wenn er genug echte Calls gesehen hat und
// die Fehlerquote niedrig ist. Vorher ist der breite Abstand kein Pessimismus,
// sondern der einzige belastbare Wert.
export function stabilityFor(state = {}) {
  const samples = Math.max(0, asNumber(state.samples))
  const errorRate = errorRateFor(state)
  return {
    samples,
    errorRate,
    stable: samples >= 12 && errorRate <= 0.05,
  }
}

export function marginFor(state = {}) {
  return stabilityFor(state).stable ? MIN_MARGIN : MAX_MARGIN
}

export function safeRpmFor(brakeRpm, state = {}) {
  const brake = asNumber(brakeRpm)
  if (brake <= 0) return 0
  return Math.max(0, Math.floor(brake) - marginFor(state))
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
  const cap = Math.max(1, asNumber(limit, 1))
  return Math.max(1, Math.min(cap, Math.floor(asNumber(value, 1))))
}

// Erfolg: ohne bekannten Bremspunkt steigt die Grenze langsam um eine Stufe.
// Mit Bremspunkt bleibt der Sicherheitsabstand bestehen. Nach einer langen
// ruhigen Phase ist genau eine vorsichtige Probe erlaubt, nicht ein Sprung.
export function onSuccess(state = {}, { limit = 40, now = Date.now(), observedRpm = null } = {}) {
  state.samples = Math.max(0, asNumber(state.samples)) + 1
  state.peakRpm = Math.max(asNumber(state.peakRpm), asNumber(observedRpm, state.rpm?.length || 0))
  state.lastObservedAt = now
  state.lastStatus = 200
  const cap = Math.max(1, asNumber(limit, 1))
  if (state.brakeRpm) {
    state.margin = marginFor(state)
    state.safeRpm = safeRpmFor(state.brakeRpm, state)
    const ceiling = clampLimit(asNumber(state.brakeRpm) - MIN_MARGIN, cap)
    const due = asNumber(state.nextProbeAt) > 0 && now >= asNumber(state.nextProbeAt)
    if (due && asNumber(state.learnedLimit) < ceiling) {
      state.learnedLimit = clampLimit(asNumber(state.learnedLimit) + 1, cap)
      state.safeRpm = state.learnedLimit
      state.nextProbeAt = now + RECALIBRATE_AFTER_MS
    } else {
      state.learnedLimit = clampLimit(state.safeRpm || 1, cap)
    }
  } else {
    state.margin = marginFor(state)
    state.learnedLimit = clampLimit(asNumber(state.learnedLimit, startRpm(cap)) + 1, cap)
    state.safeRpm = state.learnedLimit
  }
  return state
}

// 429: Der beobachtete RPM-Stand ist der Bremspunkt. Ein bereits bekannter
// niedrigerer Bremspunkt bleibt stehen; ein hoeherer war offenbar kein echter
// Deckel. Der sichere Wert folgt exakt der Formel, der Router faehrt aber
// mindestens einen Slot, damit ein Key nach dem Abkuehlen wieder messbar ist.
export function onBrake(state = {}, { limit = 40, now = Date.now(), observedRpm = null } = {}) {
  state.samples = Math.max(0, asNumber(state.samples)) + 1
  const observed = Math.max(1, asNumber(observedRpm, state.rpm?.length || state.learnedLimit || 1))
  state.peakRpm = Math.max(asNumber(state.peakRpm), observed)
  state.lastObservedAt = now
  state.lastStatus = 429
  state.brakeRpm = state.brakeRpm ? Math.min(asNumber(state.brakeRpm), observed) : observed
  state.margin = marginFor(state)
  state.safeRpm = safeRpmFor(state.brakeRpm, state)
  state.learnedLimit = clampLimit(state.safeRpm || 1, limit)
  state.calibrations = Math.max(0, asNumber(state.calibrations)) + 1
  state.lastBrakeAt = now
  state.nextProbeAt = now + RECALIBRATE_AFTER_MS
  return state
}

export function onError(state = {}, { now = Date.now(), status = 0 } = {}) {
  state.samples = Math.max(0, asNumber(state.samples)) + 1
  state.lastObservedAt = now
  state.lastStatus = Number(status) || 0
  return state
}

export function snapshotFor(state = {}, { limit = 40, now = Date.now() } = {}) {
  const phase = phaseFor(state, now)
  return {
    brakeRpm: state.brakeRpm ? Math.floor(asNumber(state.brakeRpm)) : null,
    safeRpm: state.safeRpm === undefined || state.safeRpm === null
      ? clampLimit(state.learnedLimit, limit)
      : Math.max(0, Math.floor(asNumber(state.safeRpm))),
    margin: Math.max(MIN_MARGIN, Math.min(MAX_MARGIN, asNumber(state.margin, MAX_MARGIN))),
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
