// Laufdauer-UI-Helfer: normalisiert echte Effort-Daten aus Snapshot/API,
// formatiert Profile ehrlich und speichert die Einstellung ueber die API.
// Keine erfundenen Werte, keine Keys, keine DOM-Abhaengigkeit.
const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const intOrNull = (value) => (Number.isInteger(value) ? value : null)

export const EFFORT_MODE_FALLBACK = Object.freeze({
  auto: 'Auto', quick: 'Schnell', balanced: 'Ausgewogen', thorough: 'Gruendlich',
})

const SOURCE_LABELS = Object.freeze({
  settings: 'Eigene Einstellung', env: 'Umgebung', config: 'Konfiguration', default: 'Standard',
})

export function normalizeEffort(source) {
  if (!isRecord(source)) return null
  const mode = cleanText(source.mode)
  if (!mode) return null
  const modes = (Array.isArray(source.modes) ? source.modes : [])
    .map((entry) => {
      if (!isRecord(entry)) return null
      const id = cleanText(entry.id)
      if (!id) return null
      return { id, label: cleanText(entry.label) || EFFORT_MODE_FALLBACK[id] || id, auto: Boolean(entry.auto) }
    })
    .filter(Boolean)
  const profiles = {}
  if (isRecord(source.profiles)) {
    for (const [id, raw] of Object.entries(source.profiles)) {
      if (!isRecord(raw)) continue
      profiles[id] = {
        id,
        label: cleanText(raw.label) || EFFORT_MODE_FALLBACK[id] || id,
        profile: cleanText(raw.profile) || id,
        maxSteps: intOrNull(raw.maxSteps),
        maxGenerations: intOrNull(raw.maxGenerations),
        chainSteps: intOrNull(raw.chainSteps),
        timeoutMs: intOrNull(raw.timeoutMs),
      }
    }
  }
  const autoRaw = isRecord(source.auto) ? source.auto : {}
  const thresholds = isRecord(autoRaw.thresholds)
    ? { smallMax: intOrNull(autoRaw.thresholds.smallMax), mediumMax: intOrNull(autoRaw.thresholds.mediumMax) }
    : null
  const sizes = (Array.isArray(autoRaw.sizes) ? autoRaw.sizes : [])
    .map((entry) => {
      if (!isRecord(entry)) return null
      const id = cleanText(entry.id)
      if (!id) return null
      return { id, label: cleanText(entry.label) || id, profile: cleanText(entry.profile) }
    })
    .filter(Boolean)
  return {
    mode,
    source: cleanText(source.source) || 'default',
    modes,
    profiles,
    auto: { thresholds, sizes },
  }
}

export function effortModeLabel(mode, effort = null) {
  const id = cleanText(mode)
  if (!id) return 'unbekannt'
  const found = Array.isArray(effort?.modes) ? effort.modes.find((entry) => entry.id === id) : null
  return found?.label || EFFORT_MODE_FALLBACK[id] || id
}

export function effortSourceLabel(source) {
  const key = cleanText(source)
  return SOURCE_LABELS[key] || key || 'unbekannt'
}

export function formatTimeout(ms) {
  if (!Number.isInteger(ms) || ms <= 0) return 'unbekannt'
  if (ms % 60000 === 0) return `${ms / 60000} min`
  return `${Math.round(ms / 1000)} s`
}

export function effortProfile(effort, profileId = null) {
  if (!effort || !isRecord(effort.profiles)) return null
  const id = cleanText(profileId) || (effort.mode === 'auto' ? '' : cleanText(effort.mode))
  if (!id) return null
  return effort.profiles[id] || null
}

export function effortProfileRows(profile) {
  if (!profile) return []
  return [
    { label: 'Schritte je Lauf', value: profile.maxSteps },
    { label: 'Generationen', value: profile.maxGenerations },
    { label: 'Schrittbudget Kette', value: profile.chainSteps },
    { label: 'Zeitlimit', value: formatTimeout(profile.timeoutMs) },
  ].filter((row) => row.value !== null && row.value !== undefined)
}

export function validateEffortMode(mode, effort) {
  const id = cleanText(mode)
  if (!id) return 'Modus fehlt.'
  const allowed = Array.isArray(effort?.modes) && effort.modes.length > 0
    ? effort.modes.map((entry) => entry.id)
    : Object.keys(EFFORT_MODE_FALLBACK)
  if (!allowed.includes(id)) return `Modus unbekannt: ${id}`
  return null
}

export function effortErrorMessage(error) {
  const message = cleanText(error?.message)
  return message ? `Laufdauer nicht gespeichert: ${message}` : 'Laufdauer nicht gespeichert: unerwarteter Fehler.'
}

export async function saveEffort(api, { mode, workspace } = {}) {
  const cleanMode = cleanText(mode)
  if (!cleanMode) return { ok: false, error: 'Laufdauer nicht gespeichert: Modus fehlt.' }
  if (!api || typeof api.setEffort !== 'function') {
    return { ok: false, error: 'Laufdauer nicht gespeichert: API fehlt.' }
  }
  try {
    const out = await api.setEffort({ mode: cleanMode, workspace })
    const effort = normalizeEffort(out?.effort)
    if (!effort) return { ok: false, error: 'Laufdauer nicht gespeichert: Antwort ohne gueltige Effort-Daten.' }
    return { ok: true, effort, message: `Laufdauer auf ${effortModeLabel(effort.mode, effort)} gesetzt.` }
  } catch (error) {
    return { ok: false, error: effortErrorMessage(error) }
  }
}
