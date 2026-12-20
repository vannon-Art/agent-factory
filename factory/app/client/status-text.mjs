// Rohmeldungen aus Vertrag und Runtime in klare Status-Texte uebersetzen:
// keine Code-Token, keine Entwickler-Saetze auf Karten, Chips und Knoepfen.
const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const CODE_TOKEN = /^[a-z][a-z0-9_]*$/
const PHRASES = Object.freeze([
  [/blocked braucht blockedreason/gi, 'braucht einen Grund fuer den Stopp'],
  [/partial braucht missinginput/gi, 'braucht noch eine Eingabe'],
  [/(?:invalid_input|invalid_output) braucht reason/gi, 'braucht eine Begruendung'],
  [/braucht reason/gi, 'braucht eine Begruendung'],
])

export function humanStatusText(value, fallback = 'Der Lauf ist nicht durchgekommen.') {
  const parts = clean(value).split('·').map((entry) => entry.trim()).filter(Boolean)
  const kept = parts.filter((part) => !CODE_TOKEN.test(part))
  let text = kept.join(' · ')
  for (const [pattern, replacement] of PHRASES) text = text.replace(pattern, replacement)
  text = text.replace(/\s+/g, ' ').trim()
  return text || fallback
}
