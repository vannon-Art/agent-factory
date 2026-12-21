// Das RPM-Fenster als reine Funktionen. `now` kommt von aussen, nie aus
// `Date.now()` in diesem Modul: sonst haengt jede Aussage ueber Wartezeiten an
// der Uhr des Rechners, und ein Testlauf wird flaky, wenn der Host unter Last
// steht. Der Router liest die Uhr genau einmal je Entscheidung und reicht den
// Zeitpunkt hierher; ein Test setzt ihn selbst und schiebt ihn vor.
export const DEFAULT_WINDOW_MS = 60000

// Keine Wartezeit ohne Grenze: mindestens ein kurzer Versatz (kein Busy-Loop),
// hoechstens ein volles Fenster (laenger kann kein Slot frei werden).
export const MIN_WAIT_MS = 250

const DEFAULT_WARN = (message) => console.error(message)

export function resolveWindowMs(env = process.env, { production = false, warn = DEFAULT_WARN } = {}) {
  const raw = Number(env.FACTORY_RPM_WINDOW_MS)
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_WINDOW_MS
  const testMode = !production && (env.FACTORY_TEST_MODE === '1' || env.NODE_ENV === 'test')
  if (!testMode && raw < DEFAULT_WINDOW_MS) {
    warn('FACTORY_RPM_WINDOW_MS ' + raw + ' ignoriert: Testmodus fehlt, Fenster bleibt ' + DEFAULT_WINDOW_MS)
    return DEFAULT_WINDOW_MS
  }
  return Math.max(1000, raw)
}

export function pruneRpm(list = [], now = 0, windowMs = DEFAULT_WINDOW_MS) {
  const cutoff = now - windowMs
  return list.filter((stamp) => stamp > cutoff)
}

// Wann ist dieser Schluessel wieder frei? `busy: true` allein hilft dem Aufrufer
// nicht: nach 5 s ist derselbe Slot in einem 60-s-Fenster immer noch belegt, und
// der Job stirbt, obwohl der Key kurz danach freigegeben wird.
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

// Wartezeit aus einem Freigabezeitpunkt, begrenzt auf das Fenster.
export function waitFrom(freeAt = 0, now = 0, windowMs = DEFAULT_WINDOW_MS) {
  return Math.max(MIN_WAIT_MS, Math.min(windowMs, freeAt - now))
}

// TPM-Fenster: je Aufruf ein Eintrag { at, tokens }. prune laesst nur die
// Eintraege im offenen Fenster stehen; tokenTotal summiert das verbrauchte
// Budget. Der Router meldet die echten usage-Zahlen nach dem Aufruf nach.
export function pruneTokens(list = [], now = 0, windowMs = DEFAULT_WINDOW_MS) {
  const cutoff = now - windowMs
  return (Array.isArray(list) ? list : []).filter((entry) => entry && Number(entry.at) > cutoff)
}

export function tokenTotal(list = []) {
  let sum = 0
  for (const entry of Array.isArray(list) ? list : []) {
    const tokens = Number(entry?.tokens)
    if (Number.isFinite(tokens) && tokens > 0) sum += tokens
  }
  return sum
}

// Wann ist wieder TPM-Budget frei? Die aeltesten Eintraege fallen zuerst aus
// dem Fenster; frei ist der Key, sobald die Summe unter dem Deckel liegt.
// Ohne Deckel oder bei freiem Budget ist er sofort frei.
export function tokenFreeAt(state = {}, cap = 0, now = 0, windowMs = DEFAULT_WINDOW_MS) {
  const limit = Math.max(0, Number(cap) || 0)
  const entries = pruneTokens(state.tokens || [], now, windowMs)
    .slice().sort((a, b) => Number(a.at) - Number(b.at))
  let total = tokenTotal(entries)
  if (limit === 0 || total < limit) return now
  let index = 0
  while (index < entries.length && total >= limit) {
    const tokens = Number(entries[index].tokens)
    total -= Number.isFinite(tokens) && tokens > 0 ? tokens : 0
    index += 1
  }
  const last = entries[index - 1]
  return (last ? Number(last.at) : now) + windowMs
}

// Die ganze Entscheidung in einem Schritt: wann der Slot frei wird, wie lange
// gewartet werden darf und ob der Deckel vorher greift (dann ist Aufgeben mit
// Grund richtig, nicht Haengen).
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
