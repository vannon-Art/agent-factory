// Pool- und Verbrauchssicht der UI: reine Funktionen. Was die API nicht
// liefert, bleibt leer oder "unbekannt" - die Anzeige erfindet nichts.
const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const count = (value) => (Number.isFinite(Number(value)) && Number(value) >= 0 ? Math.round(Number(value)) : 0)
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

// Modellname ohne doppeltes Anbieterpraefix: "nvidia" + "nvidia/x" bleibt
// "nvidia/x", "nvidia" + "x" wird "nvidia/x".
export function modelLabel(providerId, model) {
  const provider = clean(providerId)
  const name = clean(model)
  if (!name) return provider || 'kein Modell'
  if (!provider) return name
  return name.toLowerCase().startsWith(`${provider.toLowerCase()}/`) ? name : `${provider}/${name}`
}

export function formatTokens(value) {
  const tokens = count(value)
  if (tokens === 0) return '0'
  if (tokens < 1000) return String(tokens)
  if (tokens < 1000000) return `${(tokens / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return `${(tokens / 1000000).toFixed(1).replace(/\.0$/, '')}M`
}

export function formatDuration(value) {
  const ms = count(value)
  if (ms < 1000) return `${ms} ms`
  const seconds = ms / 1000
  if (seconds < 60) return `${Math.round(seconds)} s`
  const minutes = Math.floor(seconds / 60)
  const rest = Math.round(seconds % 60)
  return `${minutes} min ${rest} s`
}

// Bringt die Antwort von GET /api/pool in eine feste Form: Anbieter mit
// Keys, Limit und Live-Zaehlern, dazu der Verbrauch je Anbieter/Modell.
export function normalizePool(payload) {
  const pool = Array.isArray(payload?.pool) ? payload.pool : []
  const live = Array.isArray(payload?.live) ? payload.live : []
  const usage = Array.isArray(payload?.usage) ? payload.usage : []
  const liveById = new Map(live.filter(isRecord).map((entry) => [clean(entry.providerId), entry]))
  const providers = pool.filter(isRecord).map((entry) => {
    const id = clean(entry.id)
    const counters = liveById.get(id) || {}
    const rpm = Number(entry.rpmLimit)
    return {
      id,
      name: clean(entry.name) || id,
      free: entry.free === true,
      available: entry.available === true,
      totalKeys: count(entry.totalKeys),
      rpmLimit: Number.isFinite(rpm) && rpm > 0 ? Math.round(rpm) : null,
      busy: count(counters.busy),
      waiting: count(counters.waiting),
      slots: Array.isArray(counters.slots) ? counters.slots.length : 0,
    }
  })
  const models = usage.filter(isRecord).map((entry) => ({
    providerId: clean(entry.providerId) || 'unbekannt',
    model: clean(entry.model) || 'unbekannt',
    label: modelLabel(entry.providerId || 'unbekannt', entry.model || 'unbekannt'),
    jobs: count(entry.jobs),
    ok: count(entry.ok),
    failed: count(entry.failed),
    tokens: count(entry.tokens),
    durationMs: count(entry.durationMs),
  }))
  return { providers, models }
}
