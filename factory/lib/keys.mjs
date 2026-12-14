// Eine Wahrheit fuer kommagetrennte Key-Listen. Keine Werte nach aussen.
// Der Cap gilt providerweit ueber alle Key-Slots: mehr als zehn Keys sind
// Rauschen, kein Sicherheitsnetz.
export const MAX_PROVIDER_KEYS = 10

export function keyParts(value, minLength = 1) {
  if (value === undefined || value === null) return []
  const out = []
  for (const part of String(value).split(',')) {
    const key = part.trim()
    if (key.length >= minLength) out.push(key)
  }
  return [...new Set(out)]
}

export function firstKey(value) {
  return keyParts(value)[0] || null
}
