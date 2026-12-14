// Werkzeug -> Rechteklasse, Rangfolge der Entscheidung, Pfadbereich. Reine
// Daten und reine Funktionen, keine DB, kein Modell.
//
// Warum eigene Datei: der Prompt-Block (`mission/rights.mjs`) und die
// Werkzeug-Guards (`lib/hooks.mjs`) muessen dieselbe Frage gleich beantworten.
// Zwei Rangfolgen oder zwei Werkzeuglisten waeren zwei Wahrheiten — genau der
// Fehler, den #107 auf der Prompt-Seite beendet hat und der auf der
// Guard-Seite noch offen war.
import { RIGHT_TOOL_NAMES } from './preflight.mjs'

const TOOL_CLASS = new Map()
for (const [right, tools] of Object.entries(RIGHT_TOOL_NAMES)) {
  // Erste Klasse gewinnt: `read_job_result` steht in `read` und in `delegate`;
  // Lesen ist die schwaechere Deutung und damit die sichere.
  for (const tool of tools) if (!TOOL_CLASS.has(tool)) TOOL_CLASS.set(tool, right)
}
// `factory_tool` traegt im Preflight eine eigene Sperre ohne Eintrag in
// `RIGHT_TOOL_NAMES`. Ohne diese Zeile waere sie fuer ein Modell mit
// Rechteblock unsichtbar und damit wieder verhandelbar.
TOOL_CLASS.set('factory_tool', 'factory_tool')

// Klassen mit Pfadbereich. `read` gehoert bewusst nicht dazu: der Bereich im
// Leserecht beschreibt die Arbeitsflaeche des Auftrags, keine Lesezaun. Der
// Lesezaun bleibt `PROTECTED_PATHS` in `paths.mjs`. Ein Leseverbot ausserhalb
// der Arbeitsflaeche wuerde jeden Auftrag zwingen, fuer die eigene Umgebung
// (package.json, README) eine Rueckfrage zu stellen — das ist die Diskussion,
// die der Preflight beenden soll.
export const PATH_SCOPED_RIGHTS = Object.freeze(new Set(['write', 'test', 'artifact']))

// Rangfolge: ein Widerruf schlaegt eine alte Freigabe, eine Freigabe eine
// Sperre. Widerruf steht oben, weil er die spaetere Entscheidung des Nutzers
// gegen eine Heuristik ist und nicht durch einen neuen Preflight verschwinden
// darf.
export const RIGHT_PRIORITY = Object.freeze({ revoked: 4, granted: 3, pending: 2, denied: 1 })

export function rightClassOf(tool) {
  return TOOL_CLASS.get(String(tool || '')) || ''
}

/** Pfade einer Zeile: JSON-String, Array oder leer. */
export function parseRightPaths(value) {
  if (Array.isArray(value)) return value.map((entry) => String(entry || '').trim()).filter(Boolean)
  try {
    const parsed = JSON.parse(String(value || '[]'))
    return Array.isArray(parsed) ? parsed.map((entry) => String(entry || '').trim()).filter(Boolean) : []
  } catch {
    return []
  }
}

/**
 * Die gueltige Entscheidung einer Rechteklasse: hoechste Prioritaet, bei
 * Gleichstand die spaetere Zeile. Gibt die Rohzeile zurueck, damit Aufrufer
 * Pfad, Quelle und Grund unveraendert weitergeben.
 */
export function decisiveRight(rows = [], tool = '') {
  let best = null
  let bestRank = -1
  let bestAt = ''
  for (const row of rows) {
    if (!row || row.tool !== tool) continue
    const rank = RIGHT_PRIORITY[row.status] || 0
    const at = String(row.updated_at || row.updatedAt || row.created_at || '')
    if (rank > bestRank || (rank === bestRank && at >= bestAt)) {
      best = row
      bestRank = rank
      bestAt = at
    }
  }
  return best
}

function normalizeArea(value) {
  return String(value || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '').trim()
}

function globToRegExp(area) {
  const escaped = area
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0000/g, '.*')
  return new RegExp(`^${escaped}$`)
}

/**
 * Liegt `rel` im Bereich? Ein Bereich ist ein Verzeichnis (`factory/lib`) und
 * deckt den Baum darunter, ein `*`/`**`-Muster, oder eine konkrete Datei.
 */
export function pathInAreas(rel, areas = []) {
  const target = normalizeArea(rel)
  if (!target) return false
  for (const raw of Array.isArray(areas) ? areas : []) {
    const area = normalizeArea(raw)
    if (!area) continue
    if (area === '**' || area === '*') return true
    if (target === area) return true
    if (target.startsWith(`${area}/`)) return true
    if (/[*?]/.test(area) && globToRegExp(area).test(target)) return true
  }
  return false
}
