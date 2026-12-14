// Gemeinsame Helfer des Skill-Pakets. Bewusst ohne DB-Zugriff, damit jedes
// Untermodul sie nutzen kann, ohne den Barrel zu importieren (kein Zyklus).
export function cleanPlainText(value, maxLen = 64) {
  return String(value ?? '')
    .replace(/[<>"'&]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
}

// Ein Schlagwort trifft nur ein ganzes Wort. `includes` traf Buchstabenfolgen
// mitten im Wort: "Ergebnisse" enthielt `sse`, "Projekt" enthielt `pr`,
// "digitale" enthielt `git`. Kurze Kuerzel (bis drei Zeichen) treffen deshalb
// nur als eigenes Wort oder in Grossschreibung im Originaltext. Ab vier Zeichen
// ist ein Treffer am Wortanfang erlaubt, weil deutsche Stammformen sonst nicht
// greifen ("pruef" muss "Pruefung" treffen); mitten im Wort trifft nichts.
const KEYWORD_BOUNDARY = '\\p{L}\\p{N}_'
const KEYWORD_PATTERNS = new Map()

function keywordPattern(keyword, { exact = false, ignoreCase = true } = {}) {
  const cacheKey = `${ignoreCase ? 'i' : 's'}:${exact ? 'exact' : 'start'}:${keyword}`
  const cached = KEYWORD_PATTERNS.get(cacheKey)
  if (cached) return cached
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const source = exact
    ? `(?<![${KEYWORD_BOUNDARY}])${escaped}(?![${KEYWORD_BOUNDARY}])`
    : `(?<![${KEYWORD_BOUNDARY}])${escaped}`
  const pattern = new RegExp(source, ignoreCase ? 'iu' : 'u')
  KEYWORD_PATTERNS.set(cacheKey, pattern)
  return pattern
}

/** Trifft `keyword` als Wort (kurz: nur als eigenes Wort) in `text`? */
export function matchesKeyword(text, keyword) {
  const haystack = String(text ?? '')
  const key = String(keyword ?? '').trim()
  if (!haystack.trim() || !key) return false
  const short = key.length < 4
  if (keywordPattern(key, { exact: short }).test(haystack)) return true
  // Kurze Kuerzel zusaetzlich in Grossschreibung im Originaltext (SSE, PR).
  return short && keywordPattern(key.toUpperCase(), { exact: true, ignoreCase: false }).test(haystack)
}

// JSON aus einer Textspalte lesen, bei jedem Fehler derselbe Fallback. Diese
// Fassung ist die einzige im Baum: `progression/rules.mjs` und
// `forum/scribe.mjs` importieren sie, statt eine zweite zu fuehren. Sie steht
// hier und nicht in einem eigenen Modul, weil jede neue Datei unter
// `factory/lib/**` die Modulzahl im Architektur-Anker verschiebt — ein Umbau
// der Ablage ist kein Grund, ein Gate nachzuziehen. Der Fallback ist ein
// Parameter, kein festes `{}`: eine Stelle, die `null` erwartet, bekommt
// `null` und nicht stillschweigend ein leeres Objekt.
export function safeParse(raw, fallback = {}) {
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : fallback
  } catch {
    return fallback
  }
}
