// Status ist ein Befund, keine Stimmung. `partial` braucht einen benannten,
// maschinell pruefbaren fehlenden Eingang; eine Frage im Freitext ist keiner.
// `complete` einer Erkundungsrolle braucht ein pruefbares Ergebnis: Diff,
// gemessene Zahl oder Evidenz, die es wirklich gibt.
//
// Reine Regeln: Dateien, Umgebung und Lookups kommen herein. Der Aufrufer
// (`orchestrator/turn/exchange.mjs`) zieht die Trace-Zahlen und die DB; hier
// steht nur, was daraus folgt. Kein Modell, kein Netz, keine zweite Wahrheit.
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import path from 'node:path'
import { evidenceProblem } from './contract.mjs'

export const MISSING_INPUT_KINDS = Object.freeze(['secret', 'permission', 'decision', 'artifact'])

// Rollen, die erkunden statt zu schreiben. Ihr `complete` ohne jedes pruefbare
// Ergebnis ist keines. Diese Rollen duerfen nicht schreiben (nur `editor` hat
// Schreibrecht), also ist ein Diff von ihnen nicht zu erwarten: ihr Ergebnis
// ist ein benannter Fund mit datei:zeile. Die Behauptung ohne Beleg faellt,
// die belegte Aussage bleibt stehen. Andere Rollen liefern einen Plan, ein
// Urteil oder einen Bericht; das prueft der Contract bereits.
export const EXPLORATION_ROLES = new Set([
  'code-researcher', 'code-searcher', 'static-analyst', 'git-scout', 'file-picker',
  'distill', 'harvest', 'export-mapper', 'function-mapper',
])

// Die einzige Rolle mit Schreibrecht (`domain/hierarchy.mjs`). Nur in einem
// gebundenen Fabrik-Arbeitsbaum ist ein Diff ueberhaupt moeglich; ohne ihn
// bleibt der Editor ein Bericht und wird hier nicht bestraft.
export const RESULT_WRITE_ROLES = new Set(['editor'])

const CHECK_SCHEME = Object.freeze({
  secret: 'env',
  permission: 'permission',
  decision: 'decision',
  artifact: 'file',
})

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.:/-]{1,119}$/
const SOURCE_PATTERN = /^([^:\s][^:]*):(\d+)$/

function present(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function inside(root, full) {
  const rel = path.relative(root, full)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

// Ein Eingang ist nur dann ein Eingang, wenn seine Abwesenheit pruefbar ist.
// `secret` -> Umgebungsvariable, `artifact` -> Datei im Arbeitsbaum,
// `permission`/`decision` -> Nachschlag in der Runtime. Jeder Traeger nennt
// `kind`, `id` und `check`; `check` muss zum `kind` passen.
export function missingInputProblem(contract, {
  env = process.env, exists = existsSync, root = null,
  permissionKnown = () => false, decisionKnown = () => false,
} = {}) {
  if (String(contract?.status || '') !== 'partial') return null
  const input = contract?.missing_input
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return 'status partial ohne Eingang: missing_input {kind, id, check} fehlt — eine Freitextfrage ist kein Eingang'
  }
  const kind = String(input.kind || '').trim()
  if (!MISSING_INPUT_KINDS.includes(kind)) {
    return `missing_input.kind "${kind}" ist kein Eingang (erlaubt: ${MISSING_INPUT_KINDS.join(', ')})`
  }
  const id = String(input.id || '').trim()
  if (!ID_PATTERN.test(id)) return 'missing_input.id fehlt oder ist kein Bezeichner'
  const check = String(input.check || '').trim()
  const at = check.indexOf(':')
  const scheme = at > 0 ? check.slice(0, at) : ''
  const ref = at > 0 ? check.slice(at + 1).trim() : ''
  if (!ref || scheme !== CHECK_SCHEME[kind]) {
    return `missing_input.check "${check}" passt nicht zu kind "${kind}" (erwartet ${CHECK_SCHEME[kind]}:...)`
  }
  // Liegt der Eingang vor, ist partial eine Behauptung. Geprueft wird gegen
  // die echte Umgebung, den echten Baum oder die Runtime-Nachschlage.
  if (scheme === 'env' && present(env[ref])) return `Eingang ${ref} ist vorhanden; partial ist unbegruendet`
  if (scheme === 'file') {
    const target = path.isAbsolute(ref) ? ref : path.resolve(String(root || '.'), ref)
    if (exists(target)) return `Eingang ${ref} ist vorhanden; partial ist unbegruendet`
  }
  if (scheme === 'permission' && permissionKnown(ref)) return `Berechtigung ${ref} liegt vor; partial ist unbegruendet`
  if (scheme === 'decision' && decisionKnown(ref)) return `Entscheidung ${ref} liegt vor; partial ist unbegruendet`
  return null
}

// Eine Messung ist eine Zahl mit Einheit und einer Zeile, in der sie steht.
// `value: 42, source: "datei:7"` ist pruefbar; `"laeuft gut"` ist es nicht.
export function measurementProblem(measurement, root = null) {
  if (!measurement || typeof measurement !== 'object' || Array.isArray(measurement)) {
    return 'measurement fehlt: value, unit und source (datei:zeile) sind Pflicht'
  }
  const value = Number(measurement.value)
  if (!Number.isFinite(value)) return 'measurement.value ist keine Zahl'
  if (!present(String(measurement.unit || ''))) return 'measurement.unit fehlt'
  const source = String(measurement.source || '').trim()
  const match = SOURCE_PATTERN.exec(source)
  if (!match) return `measurement.source "${source}" ist kein datei:zeile`
  if (!root) return 'measurement nicht pruefbar: kein Arbeitsbaum'
  let base = null
  try { base = realpathSync(path.resolve(String(root))) } catch { return 'measurement nicht pruefbar: Arbeitsbaum fehlt' }
  const resolved = path.resolve(base, match[1])
  if (!inside(base, resolved)) return `measurement.source verlaesst den Arbeitsbaum: ${match[1]}`
  let real = null
  try { real = realpathSync(resolved) } catch { return `measurement.source fehlt: ${match[1]}` }
  if (!inside(base, real)) return `measurement.source verlaesst den Arbeitsbaum: ${match[1]}`
  let stat = null
  try { stat = statSync(real) } catch { return `measurement.source fehlt: ${match[1]}` }
  if (!stat.isFile()) return `measurement.source ist keine Datei: ${match[1]}`
  const line = Number(match[2])
  let body = ''
  try { body = readFileSync(real, 'utf8') } catch { return `measurement.source nicht lesbar: ${match[1]}` }
  const lines = body.split(/\r?\n/)
  if (line < 1 || line > lines.length) return `measurement.source Zeile ${line} liegt ausserhalb von ${match[1]}`
  // `String(value)` ist die Schreibweise, die der Vertrag traegt. 42.0 wird zu
  // "42"; die Zeile muss die Zahl enthalten, nicht nur eine Behauptung.
  if (!lines[line - 1].includes(String(value))) {
    return `measurement.source ${match[1]}:${line} enthaelt ${value} nicht`
  }
  return null
}

// Das Ergebnis eines Jobs: Delegation, Diff oder gemessene Zahl. Ein
// `complete` ohne eines davon ist bei Erkundungs- und Schreibrollen ein
// Fehlschlag. Fuer Rollen mit Plan, Urteil oder Bericht entscheidet der
// Contract; hier wird keine vierte Statuswahrheit erfunden.
export function resultEvidenceProblem(contract, {
  role = '', writes = 0, children = 0, root = null, writable = false,
} = {}) {
  const status = String(contract?.status || '')
  if (!['complete', 'complete_with_warnings'].includes(status)) return null
  if (Number(children) > 0) return null
  if (Number(writes) > 0) return null
  const exploration = EXPLORATION_ROLES.has(String(role || '').toLowerCase())
  const writeRole = RESULT_WRITE_ROLES.has(String(role || '').toLowerCase()) && writable === true
  if (!exploration && !writeRole) return null
  // Eine genannte Messung muss stimmen. Eine falsche Zahl ist schlimmer als
  // keine: sie sieht pruefbar aus und ist es nicht.
  const measured = measurementProblem(contract?.measurement, root)
  if (measured === null) return null
  // Ein Editor im gebundenen Arbeitsbaum liefert einen Diff; ein Bericht ist
  // dort kein Ergebnis.
  if (writeRole) {
    return `${role} meldet ${status}, aber es gibt keinen Diff (${measured}) — Schreibrolle ohne Schreibaufruf ist ein Fehlschlag`
  }
  // Erkundung: der Fund selbst ist das Ergebnis. Er muss als datei:zeile
  // nachpruefbar sein — eine Zeile, die es gibt, in einer Datei, die es gibt.
  const evidence = evidenceProblem(contract, root)
  if (evidence === null) return null
  if (!contract?.measurement) {
    return `${role} meldet ${status}, aber es gibt kein pruefbares Ergebnis (${evidence}) — Erkundung ohne Beleg ist ein Fehlschlag`
  }
  return `${role} meldet ${status}, aber es gibt keinen Diff und keine gueltige Messung (Evidenz: ${evidence}; Messung: ${measured}) — Erkundung ohne Ergebnis ist ein Fehlschlag`
}
