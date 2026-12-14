// Datenintegritaet: eine Form fuer Hash und Kanonisierung. Reine Funktionen,
// keine DB, keine Uhr. Wer einen Payload hasht, hasht ihn hier — sonst gibt es
// zwei Sortierungen und zwei Hashes fuer denselben Datensatz.
//
// SHA-256, volle 64 Hex-Zeichen. Der SHA1-20-Hex-Hash aus `events/emit.mjs`
// bleibt, was er ist: ein Dedupe-Schluessel. Er ist keine Integritaetsaussage
// und wird hier bewusst nicht wiederverwendet.
import { createHash } from 'node:crypto'

export const INTEGRITY_VERSION = 1

// Kanonisches JSON: Objektschluessel sortiert, Arrays in ihrer Reihenfolge.
// Damit ist derselbe Datensatz byte-gleich, egal aus welchem Modul er kommt.
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null)
  if (Array.isArray(value)) return `[${value.map((entry) => canonicalJson(entry)).join(',')}]`
  const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort()
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
}

export function sha256Hex(value) {
  const text = typeof value === 'string' ? value : canonicalJson(value)
  return createHash('sha256').update(text).digest('hex')
}

// Ein Hash ohne Vergleich ist Dekoration. Diese Pruefung ist die eine Regel:
// fehlt der Erwartungswert, ist die Aussage `false` — nicht "wahrscheinlich ok".
export function hashMatches(value, expected) {
  const want = String(expected || '').trim().toLowerCase()
  if (!want) return false
  return sha256Hex(value) === want
}
