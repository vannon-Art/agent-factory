// Klassifikation von Nutzereingaben. Die Klasse ist Zustand, keine Prompt-
// Konvention: sie entscheidet, ob der Nutzer gefragt wird (Entscheidung,
// Freigabe) oder ob der Lauf weiterlaeuft (Information, Korrektur, Prioritaet,
// Scope). Eine unklare Eingabe bekommt bewusst KEINE Klasse — sie wird als
// Eskalation sichtbar statt still als "Scope-Korrektur" verbogen.
export const KINDS = new Set(['info', 'correction', 'priority', 'scope', 'approval', 'decision'])

// Reihenfolge zaehlt: "Entscheidung" schlaegt "Freigabe", "Scope" schlaegt
// "Korrektur". Die Muster sind konservativ; was nicht passt, bleibt unklar.
const MARKERS = [
  ['decision', /\b(entscheid\w*|ja oder nein|blockier\w* bis|wich entscheidest du)\b/i],
  ['approval', /\b(freigab\w*|freigeben|genehmig\w*|approve\w*)\b/i],
  ['scope', /\b(scope|umfang|zielbild|neuer auftrag|anderer auftrag)\b/i],
  ['correction', /\b(korrigier\w*|korrektur|falsch|stattdessen|nicht so|bitte anders)\b/i],
  ['priority', /\b(priorit\w*|zuerst|dringend|schneller|vordringlich)\b/i],
]

export function inboxProblem({ kind, body, source } = {}) {
  if (!String(body || '').trim()) return 'body'
  if (!String(source || '').trim()) return 'source'
  if (!KINDS.has(String(kind || ''))) return 'kind'
  return null
}

// Explizit gelieferte, gueltige Klasse gewinnt. Sonst heuristisch; ohne
// eindeutigen Marker `null` — der Aufrufer muss eskalieren.
export function classifyInput({ body = '', kind = '' } = {}) {
  const explicit = String(kind || '').trim()
  if (KINDS.has(explicit)) return explicit
  const text = String(body || '')
  if (!text.trim()) return null
  for (const [name, pattern] of MARKERS) {
    if (pattern.test(text)) return name
  }
  return null
}

// Eine zweite Ableitung des Eingangs-Kinds stand hier (`inputKind`) und hatte
// keinen Leser; `classifyInput` oben ist die Regel — sie heuristisch, wenn
// nichts geliefert wird, statt still 'info' zu erfinden.
