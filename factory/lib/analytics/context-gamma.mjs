// Kontextguete Gamma. Bisher war die Guete eines Prompts nicht messbar: die
// Telemetrie kannte weder die Position eines kritischen Abschnitts noch eine
// Formatveraenderung. Dieses Modul macht beides zu Zahlen.
//
// Modell (eine Setzung, ausdruecklich keine Kalibrierung):
//   Gamma = exp(-sum(prioritaet * rho(position_x) * tau(format_flags)))
//   rho(x) = rho_max * 4x(1-x)          U-Kurve: Mitte ist teuer, Raender billig
//   tau(f) = 1 + 0.5 * whitespace + 0.25 * casing
//
// `rho_max` ist konfigurierbar (Default 0.03). Ein Wert je Provider ist
// vorgesehen, aber NICHT erfunden: `GAMMA_PROVIDER_RHO_MAX` ist leer. Ein
// Modell-Override kommt erst hinein, wenn ein Kalibrierlauf ihn gemessen hat —
// bis dahin ist das eine offene Kalibrierung, kein Wissen.
import { createHash } from 'node:crypto'
// Keine eigene Kopie: `clamp01` hat eine Fassung in `weighting.mjs`.
import { clamp01 } from '../weighting.mjs'

/** Default von rho_max. Setzung, keine Messung. */
export const GAMMA_RHO_MAX = 0.03

/**
 * Override je Provider. Leer aus Absicht: es gibt keinen Kalibrierlauf, also
 * keinen belegten providerspezifischen Wert. Eintragen nur mit Messung.
 */
export const GAMMA_PROVIDER_RHO_MAX = Object.freeze({})

/** Zuschlag auf tau je Formatabweichung. 1.0 = unveraendert uebernommen. */
export const GAMMA_FORMAT_PENALTY = Object.freeze({ whitespace: 0.5, casing: 0.25 })

/** Hoechstzahl kritischer Abschnitte je Prompt. Mehr wird nicht vermessen. */
export const GAMMA_MAX_ATOMS = 8

/** Abschnitte unter dieser Laenge tragen keine pruefbare Aussage. */
export const GAMMA_MIN_ATOM_CHARS = 8

/** Prioritaet je Herkunft des Abschnitts. Auftrag vor Ziel vor Abnahme. */
export const GAMMA_ATOM_PRIORITY = Object.freeze({ task: 1, goal: 0.8, acceptance: 0.6 })

const round6 = (value) => Number(Number(value).toFixed(6))

/** rho_max fuer einen Provider: gemessener Override, sonst Default. */
export function rhoMaxForProvider(provider, overrides = GAMMA_PROVIDER_RHO_MAX) {
  const key = String(provider || '').toLowerCase()
  const table = overrides && typeof overrides === 'object' ? overrides : {}
  const override = key ? Number(table[key]) : NaN
  return Number.isFinite(override) && override >= 0 ? override : GAMMA_RHO_MAX
}

/** Positionsgewicht: 0 an den Raendern, rho_max in der Mitte. */
export function rho(positionX, rhoMax = GAMMA_RHO_MAX) {
  const x = clamp01(positionX)
  return Number(((Number(rhoMax) || 0) * 4 * x * (1 - x)).toFixed(8))
}

/** Formatfaktor aus den Flags. Unveraendert uebernommen = 1. */
export function tau(formatFlags = {}) {
  let value = 1
  if (formatFlags?.whitespace && formatFlags.whitespace !== 'none') value += GAMMA_FORMAT_PENALTY.whitespace
  if (formatFlags?.casing && formatFlags.casing !== 'none') value += GAMMA_FORMAT_PENALTY.casing
  return Number(value.toFixed(4))
}

/**
 * Gamma aus vermessenen Abschnitten. Nicht gefundene Abschnitte tragen nicht
 * bei (sie sind nicht im Prompt) und werden im Grund gezaehlt; ohne einen
 * einzigen gefundenen Abschnitt ist Gamma null, nicht 1.
 */
export function gammaForSections(sections = [], { provider = '', rhoMax = null } = {}) {
  const list = Array.isArray(sections) ? sections : []
  const located = list.filter((section) => section && section.found !== false && Number.isFinite(Number(section.position_x)))
  const missing = list.length - located.length
  if (!located.length) {
    return {
      value: null,
      atoms: list.length,
      located: 0,
      missing,
      rhoMax: rhoMax === null ? rhoMaxForProvider(provider) : Number(rhoMax),
      reason: list.length ? 'kein Abschnitt im Prompt gefunden' : 'keine kritischen Abschnitte',
    }
  }
  const limit = rhoMax === null ? rhoMaxForProvider(provider) : Number(rhoMax)
  let sum = 0
  for (const section of located) {
    const priority = Number.isFinite(Number(section.priority)) ? Number(section.priority) : 1
    sum += priority * rho(section.position_x, limit) * tau(section.format_flags)
  }
  return {
    value: round6(Math.exp(-sum)),
    atoms: list.length,
    located: located.length,
    missing,
    rhoMax: limit,
    reason: missing ? `${missing} Abschnitt(e) nicht im Prompt gefunden` : null,
  }
}

function cleanText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim()
}

function segmentsOf(text) {
  const raw = String(text || '')
  let parts = raw.split(/\r?\n+/).map((part) => part.trim()).filter((part) => part.length >= GAMMA_MIN_ATOM_CHARS)
  if (parts.length < 2) {
    // Ein Absatz: Satzgrenzen sind die naechste mechanische Grenze.
    parts = raw.split(/(?<=[.!?:])\s+/).map((part) => part.trim()).filter((part) => part.length >= GAMMA_MIN_ATOM_CHARS)
  }
  return parts.length ? parts : (cleanText(raw).length >= GAMMA_MIN_ATOM_CHARS ? [cleanText(raw)] : [])
}

/**
 * Kritische Abschnitte aus Auftrag, Ziel und Abnahme. Rein mechanisch: keine
 * Modellwahl, gleiche Eingabe -> gleiche IDs und gleiche Reihenfolge.
 */
export function extractCriticalSections({ task = '', goal = '', acceptance = '' } = {}, { maxAtoms = GAMMA_MAX_ATOMS } = {}) {
  const limit = Math.max(1, Math.min(GAMMA_MAX_ATOMS, Number(maxAtoms) || GAMMA_MAX_ATOMS))
  const seen = new Set()
  const atoms = []
  for (const [source, text] of [['task', task], ['goal', goal], ['acceptance', acceptance]]) {
    for (const part of segmentsOf(text)) {
      const clean = cleanText(part)
      if (clean.length < GAMMA_MIN_ATOM_CHARS) continue
      const key = clean.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      atoms.push({
        atomId: `a${createHash('sha1').update(key).digest('hex').slice(0, 10)}`,
        // Der Text bleibt woertlich (nur aussen getrimmt): nur so laesst sich
        // spaeter ehrlich sagen, ob der Prompt ihn unveraendert enthaelt.
        text: String(part).trim(),
        source,
        priority: GAMMA_ATOM_PRIORITY[source] ?? 1,
      })
      if (atoms.length >= limit) return atoms
    }
  }
  return atoms
}

/** Normalisierte Sicht auf einen Text mit Rueckweg auf die Originalposition. */
function normalizedView(text) {
  const chars = []
  const map = []
  let lastWasSpace = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (/\s/.test(char)) {
      if (!lastWasSpace) {
        chars.push(' ')
        map.push(index)
      }
      lastWasSpace = true
      continue
    }
    lastWasSpace = false
    chars.push(char)
    map.push(index)
  }
  return { text: chars.join(''), map }
}

/**
 * Wo steht jeder Abschnitt im Prompt? `position_x` ist 0..1 relativ zur
 * Promptlaenge. Formatflags sagen, ob der Abschnitt woertlich uebernommen
 * wurde, nur mit zusammengezogenem Whitespace oder zusaetzlich mit anderem
 * Casing.
 */
export function locateSections(promptText, atoms = []) {
  const prompt = String(promptText || '')
  const list = Array.isArray(atoms) ? atoms : []
  if (!prompt.length || !list.length) {
    return list.map((atom) => ({
      atom_id: atom.atomId,
      position_x: null,
      format_flags: { whitespace: 'none', casing: 'none' },
      priority: atom.priority,
      found: false,
    }))
  }
  const view = normalizedView(prompt)
  return list.map((atom) => {
    const text = String(atom.text || '')
    const raw = text ? prompt.indexOf(text) : -1
    if (raw >= 0) {
      return {
        atom_id: atom.atomId,
        position_x: round6(Math.min(1, raw / prompt.length)),
        format_flags: { whitespace: 'none', casing: 'none' },
        priority: atom.priority,
        found: true,
      }
    }
    const normalizedAtom = normalizedView(text).text
    const collapsed = normalizedView(text).text !== text
    let at = normalizedAtom ? view.text.indexOf(normalizedAtom) : -1
    let casing = 'none'
    if (at < 0 && normalizedAtom) {
      at = view.text.toLowerCase().indexOf(normalizedAtom.toLowerCase())
      if (at >= 0) casing = 'changed'
    }
    if (at < 0) {
      return {
        atom_id: atom.atomId,
        position_x: null,
        format_flags: { whitespace: collapsed ? 'collapsed' : 'none', casing: 'none' },
        priority: atom.priority,
        found: false,
      }
    }
    const original = view.map[at] ?? 0
    return {
      atom_id: atom.atomId,
      position_x: round6(Math.min(1, original / prompt.length)),
      format_flags: { whitespace: collapsed ? 'collapsed' : 'none', casing },
      priority: atom.priority,
      found: true,
    }
  })
}

/**
 * Nur vollstaendig vermessene Atome behalten. Ein Atom ohne `atom_id`, ohne
 * endliche `position_x` in 0..1 oder ohne `format_flags`-Objekt ist keine
 * Messung und wird verworfen, nicht mit Defaults aufgefuellt. `dropped` nennt
 * den Grund je Atom, damit die Telemetrie ihn buchen kann.
 */
export function normalizeMeasuredAtoms(atoms = []) {
  const list = Array.isArray(atoms) ? atoms : []
  const kept = []
  const dropped = []
  for (const atom of list) {
    const atomId = String(atom?.atom_id ?? atom?.atomId ?? '').trim()
    const rawPosition = atom?.position_x
    // `Number(null)` ist 0. Eine fehlende Position darf nicht als Randposition
    // durchgehen, deshalb wird null/undefined/'' vorher ausgeschlossen.
    const position = rawPosition === null || rawPosition === undefined || rawPosition === ''
      ? Number.NaN
      : Number(rawPosition)
    const flags = atom?.format_flags
    const validFlags = flags && typeof flags === 'object' && !Array.isArray(flags)
    const inRange = Number.isFinite(position) && position >= 0 && position <= 1
    if (!atomId || !inRange || !validFlags) {
      dropped.push({
        atomId,
        reason: !atomId ? 'atom_id' : !Number.isFinite(position) ? 'position_x' : !inRange ? 'position_range' : 'format_flags',
      })
      continue
    }
    kept.push({
      atom_id: atomId,
      position_x: Number(position.toFixed(6)),
      format_flags: {
        whitespace: String(flags.whitespace || 'none'),
        casing: String(flags.casing || 'none'),
      },
      priority: Number.isFinite(Number(atom.priority)) ? Number(atom.priority) : 1,
      found: atom.found !== false,
    })
  }
  return { atoms: kept, dropped }
}

/**
 * Ein Schritt fuer den Prompt-Bauer: Abschnitte aus dem Auftrag ableiten, im
 * fertigen Prompt verorten, Gamma rechnen. Nichts wird gespeichert.
 */
export function contextSectionsForPrompt({ task = '', goal = '', acceptance = '', promptText = '', provider = '' } = {}) {
  const atoms = extractCriticalSections({ task, goal, acceptance })
  const located = locateSections(promptText, atoms)
  const measured = normalizeMeasuredAtoms(located)
  const gamma = gammaForSections(measured.atoms, { provider })
  return { sections: measured.atoms, gamma, dropped: measured.dropped.length }
}

// Der Prompt-Bauer und die Telemetrie sind zwei Aufrufe im selben Prozess, aber
// nicht im selben Modul. Diese Ablage schliesst die Luecke ohne zweite Tabelle:
// sie lebt im Prozess, wird beim Buchen genau einmal gelesen und ist begrenzt.
const PENDING_LIMIT = 512
const pendingSections = new Map()

export function recordContextSections(jobId, payload) {
  const key = String(jobId || '')
  if (!key || !payload) return null
  pendingSections.set(key, payload)
  while (pendingSections.size > PENDING_LIMIT) {
    const oldest = pendingSections.keys().next().value
    pendingSections.delete(oldest)
  }
  return payload
}

export function takeContextSections(jobId) {
  const key = String(jobId || '')
  if (!key) return null
  const payload = pendingSections.get(key) || null
  pendingSections.delete(key)
  return payload
}

export function pendingContextJobs() {
  return pendingSections.size
}
