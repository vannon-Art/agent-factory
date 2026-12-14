// Absichten im Chat erkennen: rein musterhaft, ohne Modellaufruf.
//
// Der Chat ist der Ort, an dem der Mensch schreibt. "ja", "ok", "los", "nein",
// "spaeter" sind dort eine Entscheidung — und keine Plauderei. Diese Datei
// normalisiert den Text (Typografie, Emojis, Tippfehler, Fuellwoerter) und
// liefert die Grundabsicht. Welche Absicht welche Freigabe ausloest, entscheidet
// das Werkzeug: die Muster je Freigabe stehen dort, wo die Freigabe erteilt
// wird, nicht in einem Sammelort.
//
// Die Reihenfolge ist die Sicherheit: Ablehnung vor Aufschub vor Zustimmung.
// "ja sicher nicht" ist ein Nein, kein Ja.

// Tippfehler und Kurzformen, die in echten Chats vorkommen. Absichtlich klein:
// die Liste kennt nur Formen, die eindeutig sind. Alles andere bleibt Text.
const TYPO = new Map([
  ['jap', 'ja'], ['jo', 'ja'], ['joa', 'ja'], ['jup', 'ja'], ['jep', 'ja'],
  ['jaa', 'ja'], ['jaaa', 'ja'], ['yep', 'ja'], ['yip', 'ja'],
  ['okey', 'ok'], ['oki', 'ok'], ['oke', 'ok'], ['okidoki', 'ok'], ['okay', 'ok'], ['kk', 'ok'],
  ['ne', 'nein'], ['nee', 'nein'], ['nö', 'nein'], ['noe', 'nein'], ['nope', 'nein'],
  ['stop', 'stopp'], ['stoppt', 'stopp'], ['abbrechen', 'abbrechen'],
  ['machi', 'mach'], ['machs', 'mach'], ['machst', 'mach'],
  ['spater', 'spaeter'], ['spaeter', 'spaeter'], ['spaeder', 'spaeter'], ['später', 'spaeter'],
  ['beginn', 'beginn'], ['beginne', 'beginn'], ['anfangen', 'beginn'],
  ['implementier', 'implementiere'], ['implementiern', 'implementiere'],
  ['editier', 'editier'], ['editiere', 'editier'], ['editiern', 'editier'],
  ['pruf', 'pruefe'], ['prüf', 'pruefe'], ['pruef', 'pruefe'], ['prüfe', 'pruefe'],
])

// Fuellwoerter aendern keine Absicht. "ja bitte gerne" bleibt ein Ja.
const FILLER = new Set(['bitte', 'mal', 'doch', 'gerne', 'gern', 'denn', 'also', 'eben', 'kurz', 'schon', 'ruhig'])

// Emojis tragen dieselbe Absicht wie das Wort. Sie werden vor dem Entfernen
// der Sonderzeichen in Text uebersetzt, sonst bleibt vom "👍" nur Leere.
const EMOJI = [
  [/[\u{1F44D}\u{2705}\u{2714}\u{1F44C}\u{1F197}\u{1F642}\u{1F60A}\u{1F44F}]/gu, ' ok '],
  [/[\u{1F44E}\u{274C}\u{1F6AB}\u{26D4}\u{1F6D1}\u{1F44A}]/gu, ' nein '],
  [/[\u{23F8}\u{1F550}\u{1F551}]/gu, ' spaeter '],
]

export function normalizeIntentText(text) {
  let value = String(text ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
  for (const [pattern, replacement] of EMOJI) value = value.replace(pattern, replacement)
  value = value
    .replace(/[\u2018\u2019\u201A\u201B\u2032`´]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033«»]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/[^\p{L}\p{N}\s?'-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const tokens = value.split(' ').filter(Boolean).map((token) => TYPO.get(token) || token)
  return tokens.filter((token) => !FILLER.has(token)).join(' ')
}

// Grundabsichten. Eine Zustimmung ist ein kurzer Satz, kein Aufsatz: ein
// langer Text mit "ja" irgendwo drin ist eine Nachricht, keine Freigabe.
export const BASE_INTENTS = Object.freeze({
  deny: /\b(nein|no|nope|stopp|halt|abbrechen|abgelehnt|kein|keine|verweigert)\b/,
  defer: /\b(spaeter|spaeterhin|spater|nachher|warte|pausiere|pause|moment|morgen|nicht jetzt)\b/,
  revoke: /\b(widerruf\w*|widerrufe|zuruecknehmen|nimm\w* .* zurueck|entzieh\w*)\b/,
  approve: /\b(ja|jawohl|genau|stimmt|einverstanden|erlaubt|genehmigt|freigabe|freigegeben|ok|yes|passt)\b/,
  start: /\b(mach|los|starte|start|beginn|baue?|implementiere|editier|pruefe|teste|ran|weiter)\b/,
})

const INTENT_ORDER = ['deny', 'defer', 'revoke', 'always', 'approve', 'start']
const MAX_WORDS = 10

/**
 * Erkennt die Grundabsicht eines Chattexts.
 *
 * @param {string} text
 * @param {{maxWords?: number, allowQuestion?: boolean}} [options]
 * @returns {{kind: null|'deny'|'defer'|'revoke'|'approve'|'start', matched: string|null, normalized: string, reason: string}}
 */
export function baseIntent(text, { maxWords = MAX_WORDS, allowQuestion = false } = {}) {
  const normalized = normalizeIntentText(text)
  const empty = { kind: null, matched: null, normalized, reason: 'leer' }
  if (!normalized) return empty
  const words = normalized.split(' ').filter(Boolean)
  if (words.length > maxWords) return { ...empty, reason: `zu lang (${words.length} Woerter)` }
  if (!allowQuestion && normalized.endsWith('?')) return { ...empty, reason: 'Frage' }
  for (const kind of INTENT_ORDER) {
    const pattern = BASE_INTENTS[kind]
    // 'always' gibt es nur bei Werkzeugen mit Dauerfreigabe. Ohne diesen
    // Guard matcht `String.match(undefined)` auf die leere Zeichenkette — und
    // jedes Wort waere eine Dauerfreigabe.
    if (!pattern) continue
    const match = normalized.match(pattern)
    if (match) return { kind, matched: match[0], normalized, reason: 'muster' }
  }
  return { ...empty, reason: 'kein Muster' }
}

/**
 * Erkennt eine Absicht mit zusaetzlichen Mustern des aufrufenden Werkzeugs.
 * Die eigenen Muster werden zuerst geprueft: "nur lesen" ist bei einer
 * Schreibfreigabe ein Nein, nicht ein Ja.
 *
 * @param {string} text
 * @param {Record<string, RegExp>} [extra] eigene Muster je Absicht
 * @param {{maxWords?: number}} [options]
 */
export function matchIntent(text, extra = {}, options = {}) {
  const normalized = normalizeIntentText(text)
  if (!normalized) return { kind: null, matched: null, normalized, reason: 'leer' }
  const words = normalized.split(' ').filter(Boolean)
  const maxWords = options.maxWords ?? MAX_WORDS
  if (words.length > maxWords) return { kind: null, matched: null, normalized, reason: `zu lang (${words.length} Woerter)` }
  if (normalized.endsWith('?') && !(extra.deny?.test(normalized))) {
    return { kind: null, matched: null, normalized, reason: 'Frage' }
  }
  for (const kind of INTENT_ORDER) {
    const pattern = extra[kind] || BASE_INTENTS[kind]
    // 'always' gibt es nur bei Werkzeugen, die eine Dauerfreigabe kennen.
    if (!pattern) continue
    const match = normalized.match(pattern)
    if (match) return { kind, matched: match[0], normalized, reason: extra[kind] ? 'werkzeug-muster' : 'muster' }
  }
  return { kind: null, matched: null, normalized, reason: 'kein Muster' }
}
