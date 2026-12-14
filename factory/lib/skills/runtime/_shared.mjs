// Gemeinsame, reine Helfer fuer die ausfuehrbaren Skill-Skripte.
//
// Kein Modell, kein Netz, keine Uhr, kein fs-Schreiben. Ein Skript prueft die
// Ausgabe einer Rolle gegen den Vertrag, den sein Markdown-Skill beschreibt.
// Was nicht pruefbar ist (Existenz im Arbeitsbaum, Git-Zustand), kommt als
// Funktion oder Fakt im Input; ohne Fakt bleibt es `unverified` statt geraten.

/** Ein Verstoss ist ein Befund, kein Wurf. Die Form ist ueberall gleich. */
export function violation(skill, code, detail = '') {
  return { skill, code, detail: String(detail || '') }
}

/** Rohtext aus `input` holen: String, `{ text }` oder `{ output }`. */
export function asText(input) {
  if (typeof input === 'string') return input
  if (input && typeof input === 'object') {
    const value = input.text ?? input.output ?? input.result ?? ''
    return typeof value === 'string' ? value : JSON.stringify(value)
  }
  return ''
}

/** Erstes JSON-Objekt aus einer Antwort, auch aus einem Codeblock. */
export function parseJsonOutput(text) {
  const raw = String(text || '').trim()
  if (!raw) return { value: null, error: 'leere Antwort' }
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = fenced ? fenced[1] : raw
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start < 0 || end <= start) return { value: null, error: 'kein JSON-Objekt gefunden' }
  try {
    const value = JSON.parse(body.slice(start, end + 1))
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { value: null, error: 'JSON ist kein Objekt' }
    }
    return { value, error: null }
  } catch (error) {
    return { value: null, error: `JSON ungueltig: ${error.message}` }
  }
}

/** `## Ueberschrift` -> Rumpf. Reihenfolge bleibt, Schluessel klein. */
export function sections(text) {
  const map = new Map()
  const lines = String(text || '').split(/\r?\n/)
  let key = null
  let buffer = []
  const flush = () => {
    if (key !== null) map.set(key, buffer.join('\n').trim())
  }
  for (const line of lines) {
    const heading = line.match(/^##\s+(.+?)\s*$/)
    if (heading) {
      flush()
      key = normalizeHeading(heading[1])
      buffer = []
      continue
    }
    if (key !== null) buffer.push(line)
  }
  flush()
  return map
}

export function normalizeHeading(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Ein Abschnitt, tolerant gegenueber Umlauten und Schreibvarianten. */
export function section(sectionsMap, ...names) {
  for (const name of names) {
    const key = normalizeHeading(name)
    if (sectionsMap.has(key)) return sectionsMap.get(key)
    for (const [candidate, body] of sectionsMap) {
      if (candidate.startsWith(key)) return body
    }
  }
  return ''
}

/** Markdown-Tabelle -> Zeilenobjekte. Kopf wird normalisiert. */
export function tableRows(body) {
  const lines = String(body || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const rows = lines.filter((line) => line.startsWith('|'))
  if (rows.length < 2) return []
  const cells = (line) => line.replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())
  const header = cells(rows[0]).map((cell) => normalizeHeading(cell))
  const out = []
  for (const row of rows.slice(1)) {
    if (/^\|[\s:|-]+\|$/.test(row)) continue
    const values = cells(row)
    const entry = {}
    header.forEach((name, index) => { entry[name] = values[index] ?? '' })
    out.push(entry)
  }
  return out
}

/** Ein Pfad ist relativ, wenn er nicht mit `/`, Laufwerk oder `~` beginnt. */
export function isRelativePath(value) {
  const text = String(value || '').trim()
  if (!text) return false
  if (text.startsWith('/') || text.startsWith('~')) return false
  if (/^[a-zA-Z]:[\\/]/.test(text)) return false
  if (text.startsWith('\\\\')) return false
  return true
}

const PLACEHOLDER = /(^|[\\/])(\.\.\.|…|TODO|FIXME|TBD)([\\/]|$)|likely\/|placeholder|<[^>]+>/i

/** Platzhalter statt Pfad: `...`, `TODO`, `likely/path`, `<datei>`. */
export function isPlaceholderPath(value) {
  return PLACEHOLDER.test(String(value || ''))
}

/** `pfad/datei:zeile` oder URL — die minimale Belegform der Skills. */
export function isEvidenceRef(value) {
  const text = String(value || '').trim()
  if (!text) return false
  if (/^https?:\/\/\S+$/i.test(text)) return true
  return /^[\w./@-]+\.\w+(?::\d+)?$/.test(text) && !isPlaceholderPath(text)
}

/** Enthaelt die Zeile irgendwo eine belegfaehige Fundstelle? */
export function containsEvidenceRef(value) {
  const text = String(value || '')
  if (/https?:\/\/\S+/i.test(text)) return true
  return /[\w./@-]+\.\w+(?::\d+)?/.test(text) && !isPlaceholderPath(text)
}

export function isPositiveInt(value) {
  const number = Number(value)
  return Number.isInteger(number) && number > 0
}

export function nonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0
}

export function isStringArray(value) {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string')
}

/**
 * Ein Skriptergebnis: dokumentierte Form plus `ok` und `violations`.
 * Die dokumentierte Form steht vorne, damit ein Aufrufer sie unveraendert
 * weitergeben kann.
 */
export function result(skill, payload, violations = []) {
  return { ...payload, ok: violations.length === 0, violations }
}

export const STATUS_3 = Object.freeze(['complete', 'partial', 'blocked'])
export const CONTRACT_STATUS = Object.freeze([
  'complete', 'complete_with_warnings', 'partial', 'blocked', 'invalid_input', 'invalid_output',
])
