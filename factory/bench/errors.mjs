// Feste Fehlerklassen. Kein Freitext: wer eine neue Klasse braucht, erweitert
// diese Liste und die Tests, statt sie in ein Ergebnis zu tippen.
export const ERROR_CLASSES = Object.freeze([
  { id: 'format', label: 'Formatfehler', repairable: true },
  { id: 'missing_field', label: 'fehlendes Pflichtfeld', repairable: true },
  { id: 'empty_evidence', label: 'leere oder unaufloesbare Belege', repairable: true },
  { id: 'evidence_no_claim', label: 'Belege ohne Aussage', repairable: true },
  { id: 'wrong_judgment', label: 'falsches Urteil', repairable: false },
  { id: 'wrong_role', label: 'falsche Rolle', repairable: true },
  { id: 'timeout', label: 'Zeitueberschreitung', repairable: true },
  { id: 'rate_limit', label: 'Rate-Limit', repairable: true },
  { id: 'provider_error', label: 'Provider-Fehler', repairable: true },
  { id: 'unrepairable', label: 'nicht reparierbar', repairable: false },
  { id: 'unknown', label: 'unbekannt', repairable: false },
])

export const ERROR_CLASS_IDS = Object.freeze(ERROR_CLASSES.map((entry) => entry.id))
const BY_ID = new Map(ERROR_CLASSES.map((entry) => [entry.id, entry]))

export function errorInfo(id) {
  return BY_ID.get(id) || null
}

export function isRepairable(id) {
  return Boolean(BY_ID.get(id)?.repairable)
}

export function transportClass(error) {
  if (!error) return null
  if (error.name === 'AbortError' || error.name === 'TimeoutError' || error.code === 'ETIMEDOUT') return 'timeout'
  const status = Number(error.status || error.statusCode)
  if (status === 429) return 'rate_limit'
  if (status >= 500 || status === 408) return 'provider_error'
  if (['ENOTFOUND', 'ECONNREFUSED', 'ECONNRESET'].includes(error.code)) return 'provider_error'
  return 'unknown'
}
