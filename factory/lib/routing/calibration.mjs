// Per-Key-RPM-Kalibrierung. Vier Wahrheiten, keine erfundene Zahl dazwischen:
// 1. Der Bremspunkt (brakeRpm) ist die einzige gemessene Obergrenze: ein
//    429-Typ `requests` mit beobachteter Last im Fenster. Ohne Bremspunkt
//    gibt es keine feste Grenze — der Key faehrt sich per Erfolg hoch und
//    der Provider meldet die echte Grenze erst als 429.
// 2. Ein einzelner 429 ist ein Verdacht, kein Urteil. Die Bremse gilt erst,
//    wenn zwei 429 innerhalb von BRAKE_CONFIRM_MS denselben Deckel zeigen.
//    Grund: `observedRpm` ist die eigene Zaehlung (`s.rpm.length`). Ein
//    geteilter Key oder ein zweiter Client erzeugt einen einzelnen 429 bei
//    niedriger eigener Last; vorher fror der Bremspunkt dort dauerhaft ein
//    (learnedLimit = 2 nach 10.000 Erfolgen, persistiert in SQLite, Ausweg
//    nur `reloadKeys()`).
// 3. Die Bremse verfaellt wieder. Nach BRAKE_DECAY_MS ohne 429 rueckt der
//    Bremspunkt eine Stufe die halbe Reststrecke zum Deckel hoch. Hebt der
//    Provider sein Limit an (Deckel waechst), folgt der Key; ohne Deckel
//    waechst er um die Haelfte, und der naechste bestaetigte 429 misst neu.
// 4. Peak-Probe: sobald Budget frei ist, tastet sich der Key ueber das Ziel
//    hinaus vor, bis ein 429 den Bremspunkt neu misst. Geprobt wird mit dem
//    naechsten freien Slot, nicht per Timer; `nextProbeAt` ist die fruehste
//    Zeit fuer den naechsten Schritt und wird in `onSuccess` gelesen.
//
// Deckel: `limit` ist die Obergrenze der Provider-Konfiguration
// (`factory/providers/index.json`, `rpmLimit` 20-120, gelesen ueber
// `rpmLimitFor` in `lib/router.mjs`) — kein globaler 40er-Fallback.
// `clampLimit` setzt ihn durch. Die Rampe ohne Bremspunkt waechst hoechstens
// RAMP_LOAD_HEADROOM ueber die beobachtete Last: ein Schritt pro Erfolg ohne
// Lastbezug trieb einen Key bei 1 RPM Last nach 34 Erfolgen auf 103, und der
// erste Burst kassierte die 429-Kaskade.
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

// Zwei 429 in diesem Fenster sind ein Deckel. Ein einzelner 429 bleibt ein
// Verdacht: eigener Zaehler, geteilter Key, zweiter Client.
export const BRAKE_CONFIRM_MS = 30 * 1000
// Nach dieser ruhigen Phase ohne 429 rueckt der Bremspunkt eine Stufe hoch.
// Zehn Minuten, weil ein Provider-Limit sich in diesem Zeitrahmen aendert und
// ein einzelner Peak dazwischen kein neuer Deckel ist.
export const BRAKE_DECAY_MS = 10 * 60 * 1000
// Die Rampe ohne Bremspunkt darf hoechstens 25 Prozent ueber der beobachteten
// Last im Fenster liegen. Ein Limit ohne Lastbezug ist eine Behauptung.
export const RAMP_LOAD_HEADROOM = 1.25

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

// Obergrenze der Rampe aus der beobachteten Last: hoechstens
// RAMP_LOAD_HEADROOM ueber dem, was im Fenster wirklich lief. Kein
// beobachteter Verkehr heisst kein Schritt — die Grenze bleibt stehen.
export function loadCeilingFor(current, observedRpm) {
  const value = Math.max(1, Math.floor(asNumber(current, 1)) || 1)
  const load = Math.max(1, Math.floor(asNumber(observedRpm, 0)) || 1)
  return Math.max(value, Math.ceil(load * RAMP_LOAD_HEADROOM))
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

// Eine Stufe Bremse verfaellt: halbe Reststrecke zum Deckel. Ohne Deckel
// waechst der Bremspunkt um die Haelfte; der naechste bestaetigte 429 misst
// wieder nach unten.
export function brakeDecayStep(brakeRpm, limit = 0) {
  const brake = Math.max(1, Math.floor(asNumber(brakeRpm, 1)) || 1)
  const cap = Math.max(0, Math.floor(asNumber(limit, 0)))
  if (cap > 0 && brake >= cap) return cap
  if (cap > brake) return Math.min(cap, brake + Math.max(1, Math.ceil((cap - brake) / 2)))
  return brake + Math.max(1, Math.ceil(brake / 2))
}

// Regel ohne 429: eine Stufe je BRAKE_DECAY_MS, gemessen ab dem letzten
// 429 (`lastBrakeAt`). `lastObservedAt` zaehlt hier nicht — sonst wuerde
// jeder Erfolg das Fenster neu starten und die Bremse bliebe fuer immer.
export function decayBrake(state = {}, { limit = 0, now = Date.now() } = {}) {
  const brake = Math.floor(asNumber(state.brakeRpm))
  if (brake <= 0) return state
  const last = asNumber(state.lastBrakeAt)
  if (last <= 0 || now - last < BRAKE_DECAY_MS) return state
  state.brakeRpm = brakeDecayStep(brake, limit)
  state.safeRpm = targetRpmFor(state.brakeRpm)
  state.margin = marginFor({ ...state, safeRpm: state.safeRpm })
  // Genau eine Stufe je Fenster: der Zeitstempel wandert mit.
  state.lastBrakeAt = now
  return state
}

// Erfolg: erst die verfallene Bremse nachziehen, dann ohne Bremspunkt die
// Rampe mit wachsendem Schritt — nie weiter als RAMP_LOAD_HEADROOM ueber der
// beobachteten Last und nie ueber den Provider-Deckel. Mit Bremspunkt ist das
// Ziel 90 Prozent; ist es erreicht und Budget frei (Slot im Fenster frei,
// siehe observedRpm gegen learnedLimit), tastet eine Probe um einen Schritt
// Richtung Bremspunkt, aber nicht vor `nextProbeAt`.
export function onSuccess(state = {}, { limit = 0, now = Date.now(), observedRpm = null } = {}) {
  decayBrake(state, { limit, now })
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
    } else if (budgetFree && current < Math.floor(asNumber(state.brakeRpm)) && asNumber(state.nextProbeAt) <= now) {
      // Peak-Probe: ein Schritt Richtung Bremspunkt, sobald ein Slot frei
      // ist und die Pause aus `nextProbeAt` abgelaufen ist.
      state.learnedLimit = clampLimit(current + probeStepFor(current, state.brakeRpm), cap)
      state.safeRpm = state.learnedLimit
      state.nextProbeAt = now + PROBE_AFTER_MS
    } else {
      state.learnedLimit = clampLimit(current, cap)
    }
  } else {
    const current = Math.max(1, Math.floor(asNumber(state.learnedLimit, startRpm(cap))) || startRpm(cap))
    const step = Math.min(current + rampStepFor(current), loadCeilingFor(current, observedRpm))
    state.learnedLimit = clampLimit(step, cap)
    state.safeRpm = state.learnedLimit
    state.margin = marginFor(state)
  }
  return state
}

// 429: Der beobachtete RPM-Stand ist ein Verdacht. Erst der zweite 429 im
// Fenster `BRAKE_CONFIRM_MS` macht daraus einen Deckel — ein einzelner 429
// bei niedriger eigener Zaehlung darf den Key nicht dauerhaft einfrieren.
// Bis zur Bestaetigung wird der Key sofort gedrosselt (learnedLimit nicht
// ueber die beobachtete Last), aber brakeRpm bleibt stehen.
// Ein bestaetigter 429 senkt einen bekannten Bremspunkt sofort; ein hoeherer
// war offenbar kein echter Deckel. Das Ziel folgt mit 90 Prozent.
export function onBrake(state = {}, { limit = 0, now = Date.now(), observedRpm = null } = {}) {
  state.samples = Math.max(0, asNumber(state.samples)) + 1
  const observed = Math.max(1, asNumber(observedRpm, state.rpm?.length || state.learnedLimit || 1))
  state.peakRpm = Math.max(asNumber(state.peakRpm), observed)
  state.lastObservedAt = now
  state.lastStatus = 429
  const pendingAt = asNumber(state.brakePendingAt)
  const pendingRpm = asNumber(state.brakePendingRpm)
  const confirmed = pendingAt > 0 && now - pendingAt <= BRAKE_CONFIRM_MS
  state.lastBrakeAt = now
  if (!confirmed) {
    // Erster 429 im Fenster: Verdacht. Sofort drosseln, aber keinen
    // dauerhaften Bremspunkt setzen.
    state.brakeStreak = 1
    state.brakePendingAt = now
    state.brakePendingRpm = observed
    const current = Math.max(1, Math.floor(asNumber(state.learnedLimit, observed)) || observed)
    state.learnedLimit = clampLimit(Math.min(current, observed), limit)
    return state
  }
  const measured = Math.min(pendingRpm > 0 ? pendingRpm : observed, observed)
  state.brakeStreak = 0
  state.brakePendingAt = null
  state.brakePendingRpm = null
  state.brakeRpm = state.brakeRpm ? Math.min(asNumber(state.brakeRpm), measured) : measured
  state.margin = marginFor({ ...state, safeRpm: targetRpmFor(state.brakeRpm) })
  state.safeRpm = targetRpmFor(state.brakeRpm)
  state.learnedLimit = clampLimit(state.safeRpm || 1, limit)
  state.calibrations = Math.max(0, asNumber(state.calibrations)) + 1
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
