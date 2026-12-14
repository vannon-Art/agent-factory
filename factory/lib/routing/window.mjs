// Das RPM-Fenster als reine Funktionen. `now` kommt von aussen, nie aus
// `Date.now()` in diesem Modul: sonst haengt jede Aussage ueber Wartezeiten an
// der Uhr des Rechners, und ein Testlauf wird flaky, wenn der Host unter Last
// steht. Der Router liest die Uhr genau einmal pro Entscheidung und reicht den
// Zeitpunkt hierher; ein Test setzt ihn selbst und schiebt ihn vor.
export const DEFAULT_WINDOW_MS = 60000

// Keine Wartezeit ohne Grenze: mindestens ein kurzer Versatz (kein Busy-Loop),
// hoechstens ein volles Fenster (laenger kann kein Slot frei werden).
export const MIN_WAIT_MS = 250

/**
 * Fensterbreite aus der Umgebung. Nur im Testmodus darf sie verkuerzt werden:
 * eine falsch gesetzte Env im Betrieb wuerde die Provider-Limits real verletzen
 * (zu viele Aufrufe -> 429). Deshalb keine stille Uebernahme, sondern 60 s plus
 * laute Warnung. Produktion schaltet den Haken ab; kein Throw, weil ein
 * laufender Daemon nicht an einem Tippfehler in der Env sterben darf.
 */
export function resolveWindowMs(env = process.env, { production = false, warn = console.error } = {}) {
  const raw = Number(env.FACTORY_RPM_WINDOW_MS)
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_WINDOW_MS
  const testMode = !production && (env.FACTORY_TEST_MODE === '1' || env.NODE_ENV === 'test')
  if (!testMode && raw < DEFAULT_WINDOW_MS) {
    warn(`[routing] FACTORY_RPM_WINDOW_MS=${raw} ignoriert: Testmodus fehlt (FACTORY_TEST_MODE=1), RPM-Fenster bleibt ${DEFAULT_WINDOW_MS} ms`)
    return DEFAULT_WINDOW_MS
  }
  return Math.max(1000, raw)
}

/** Zeitstempel, die noch im Fenster liegen. `now` ist die einzige Zeitquelle. */
export function pruneRpm(list = [], now = 0, windowMs = DEFAULT_WINDOW_MS) {
  const cutoff = now - windowMs
  return list.filter((stamp) => stamp > cutoff)
}

/**
 * Wann ist dieser Schluessel wieder frei? `busy: true` allein hilft dem Aufrufer
 * nicht: nach 5 s ist derselbe Slot in einem 60-s-Fenster immer noch belegt, und
 * der Job stirbt mit Exit 3, obwohl der Key nach 12 s freigegeben wird.
 */
export function keyFreeAt(state = {}, cap = 1, now = 0, windowMs = DEFAULT_WINDOW_MS) {
  const rpm = Array.isArray(state.rpm) ? state.rpm : []
  const limit = Math.max(1, Number(cap) || 1)
  if ((state.inflight || 0) > 0 && rpm.length < limit) {
    // Laufender Aufruf belegt den Slot; er endet oder laeuft in den Timeout.
    return now + 1000
  }
  if (rpm.length < limit) return now
  const sorted = rpm.slice().sort((a, b) => a - b)
  const overflow = Math.max(1, rpm.length - limit + 1)
  const oldest = sorted[Math.min(overflow, sorted.length) - 1]
  return (oldest || now) + windowMs
}

/** Wartezeit aus einem Freigabezeitpunkt, begrenzt auf das Fenster. */
export function waitFrom(freeAt = 0, now = 0, windowMs = DEFAULT_WINDOW_MS) {
  return Math.max(MIN_WAIT_MS, Math.min(windowMs, freeAt - now))
}

/**
 * Die ganze Entscheidung in einem Schritt: wann der Slot frei wird, wie lange
 * gewartet werden darf und ob der Deckel vorher greift (dann ist Aufgeben mit
 * Grund richtig, nicht Haengen).
 */
export function rpmPlan({ state = {}, cap = 1, capMs = 0, now = 0, windowMs = DEFAULT_WINDOW_MS } = {}) {
  const freeAt = keyFreeAt(state, cap, now, windowMs)
  const retryAfterMs = Math.max(MIN_WAIT_MS, freeAt - now)
  const limit = Math.max(0, Number(capMs) || 0)
  const waitMs = limit > 0 ? Math.min(retryAfterMs, limit) : retryAfterMs
  return {
    freeAt,
    retryAfterMs,
    waitMs,
    capMs: limit,
    giveUp: limit > 0 && retryAfterMs > limit,
  }
}
