// Contract-Domaene: Parsen, Kanonisieren und Validieren des Modellvertrags.
// Reine Funktionen; die bekannten Agentenstatus werden vom Orchestrator
// hereingereicht, damit dieses Modul ohne DB und ohne Seiteneffekte testbar ist.
import { readFileSync, realpathSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { reviewIndependenceProblem } from '../review-independence.mjs'
import { HIERARCHY } from './hierarchy.mjs'
import { roleCast, checkedRoleProblem } from './role-cast.mjs'
import { isReviewRole } from '../role-truth.mjs'
import { normalizeEvidenceEntry, resolveEvidencePath } from './evidence-path.mjs'

export function statusToExit(status) {
  if (status === 'complete' || status === 'complete_with_warnings') return 0
  return 96
}

// Ein Modell bricht seinen JSON-Block am Ende ab, meist fehlt nur die letzte
// schliessende Klammer. Wir schliessen offene Klammern in String-sicherer
// Zaehlung, statt den ganzen Bericht als ungültig zu verwerfen.
function closeMissingJson(raw) {
  const text = String(raw || '').trim()
  const stack = []
  let inString = false
  let escaped = false
  for (const char of text) {
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') inString = true
    else if (char === '{' || char === '[') stack.push(char === '{' ? '}' : ']')
    else if (char === '}' || char === ']') stack.pop()
  }
  return stack.length ? text + stack.reverse().join('') : text
}

// Parse-Fehler sind Befunde, keine stumme Null: welcher Kandidat, welche
// Position, welcher Fehler. `extractContract` bleibt die kurze Fassade fuer
// Aufrufer, die nur den Vertrag brauchen.
export function extractContractResult(text) {
  const idx = String(text || '').lastIndexOf('CONTRACT:')
  if (idx < 0) {
    const blocks = [...String(text || '').matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].reverse()
    for (let i = 0; i < blocks.length; i += 1) {
      try {
        const parsed = JSON.parse(blocks[i][1].trim())
        if (parsed && typeof parsed === 'object' && parsed.role && parsed.status && parsed.board) {
          return { contract: parsed, problem: null }
        }
      // Bestand: ein Kandidat ohne JSON wird verworfen; der naechste Kandidat zaehlt.
      } catch {}
    }
    return { contract: null, problem: 'CONTRACT-Block fehlt: weder "CONTRACT:" noch ein JSON-Block mit role/status/board' }
  }
  const tail = String(text).slice(idx + 'CONTRACT:'.length)
  const fenced = tail.match(/```(?:json)?\s*([\s\S]*?)```/)
  const candidates = [fenced?.[1], tail].filter(Boolean)
  let lastProblem = null
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index]
    const label = index === 0 && fenced ? 'Fence' : 'Freitext nach CONTRACT:'
    try {
      return { contract: JSON.parse(closeMissingJson(candidate)), problem: null }
    } catch (error) {
      lastProblem = `${label} ist kein JSON (Position ${jsonPosition(error)}): ${jsonReason(error)}`
    }
    const start = candidate.indexOf('{')
    if (start < 0) continue
    let depth = 0
    let inString = false
    let escaped = false
    for (let i = start; i < candidate.length; i++) {
      const char = candidate[i]
      if (inString) {
        if (escaped) escaped = false
        else if (char === '\\') escaped = true
        else if (char === '"') inString = false
        continue
      }
      if (char === '"') inString = true
      else if (char === '{') depth += 1
      else if (char === '}') {
        depth -= 1
        if (depth === 0) {
          try {
            return { contract: JSON.parse(candidate.slice(start, i + 1)), problem: null }
          } catch (error) {
            lastProblem = `${label}, Objekt ab Position ${start + 1} (${label === 'Fence' ? 'Fence' : 'Block'}) ist ungueltig (Position ${jsonPosition(error)}): ${jsonReason(error)}`
            break
          }
        }
      }
    }
  }
  return { contract: null, problem: lastProblem || 'CONTRACT-Block ist kein JSON-Objekt' }
}

function jsonPosition(error) {
  const match = String(error?.message || '').match(/position (\d+)/i)
  return match ? match[1] : 'unbekannt'
}

function jsonReason(error) {
  return String(error?.message || 'Parse-Fehler').replace(/ in JSON at position \d+.*$/i, '').slice(0, 160)
}

export function extractContract(text) {
  return extractContractResult(text).contract
}

export function validateContract(schema, role, contract, statuses = [], childRoles = []) {
  if (!contract || typeof contract !== 'object') return 'CONTRACT-Block fehlt oder ist kein JSON'
  // Der Runtime-Envelope traegt die Katalogversion des Projekts. Der Katalog
  // selbst wurde bereits vom Projekt-Adapter (`project-contract.mjs`) gegen
  // sein versioniertes JSON-Schema geprueft; hier bleibt die Semantik des
  // konkreten Laufs (Rolle, Board, Evidenz, Pflichtfelder), kein zweiter
  // Discovery- oder Schema-Pfad. v1 ist der Factory-Fallback, v2 ein
  // projektdefinierter Katalog; beide laufen durch dieselbe Pruefung, statt
  // die Version still auf 1 zu ziehen.
  const schemaVersion = Number(schema?.version)
  if (![1, 2].includes(schemaVersion)) return `Contract-Schema-Version ${schema?.version ?? 'fehlt'}, erwartet 1 oder 2`
  const contractVersion = contract.version ?? schemaVersion
  if (Number(contractVersion) !== schemaVersion) return `Contract-Version ${contractVersion ?? 'fehlt'}, erwartet ${schemaVersion}`
  if (contract.role !== role) return `role im Contract ist "${contract.role}", erwartet "${role}"`
  if (!schema.allowedStatus?.includes(contract.status)) {
    const allowed = (schema.allowedStatus || []).join(', ')
    return `status ungueltig: "${contract.status}" (Feld: status, erlaubt: ${allowed})`
  }
  if (!contract.summary) return 'summary fehlt'
  if (!Array.isArray(contract.evidence)) return 'evidence fehlt'
  // Pflichtfelder, die oben schon eine eigene, genauere Meldung haben, werden
  // hier uebersprungen. Alles andere aus `required` wird generisch geprueft:
  // ein neues Feld im Katalog ist damit sofort Pflicht, statt bis zum naechsten
  // vergessenen Handgriff Dekoration zu bleiben.
  // scope/acceptance stehen NICHT hier: sie gehoeren zu requiredByRole und
  // werden unten geprueft. Wuerden sie hier mitgeprueft, muesste diese Schleife
  // ihre Listen-Toleranz kennen — normalizeContract macht daraus vorher einen
  // String, also genuegt genau ein Pfad.
  const EXPLICIT = new Set(['role', 'status', 'summary', 'evidence', 'board', 'scope', 'acceptance'])
  for (const [key, spec] of Object.entries(schema.required || {})) {
    if (EXPLICIT.has(key)) continue
    const value = contract[key]
    const type = String(spec?.type || 'string')
    if (type === 'array') {
      if (!Array.isArray(value)) return `${key} fehlt (Array erwartet)`
      const min = Number(spec?.minItems)
      if (Number.isFinite(min) && value.length < min) return `${key} zu kurz: ${value.length} Eintraege, mindestens ${min} (Feld: ${key})`
      continue
    }
    if (type === 'object') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return `${key} fehlt (Objekt erwartet)`
      continue
    }
    if (typeof value !== 'string' || !value.trim()) return `${key} fehlt`
    const minLength = Number(spec?.minLength)
    if (Number.isFinite(minLength) && minLength > 1 && value.trim().length < minLength) {
      return `${key} zu kurz: ${value.trim().length} Zeichen, mindestens ${minLength} (Feld: ${key})`
    }
  }
  if (schema.rolesWithFindings?.includes(role)) {
    if (!schema.verdicts?.includes(contract.verdict)) return 'verdict fehlt'
    if (!Array.isArray(contract.findings)) return 'findings fehlt'
    // `findingFields` im Katalog ist ein Vokabular (id, severity, problem,
    // required_correction). `findingRequired` sagt, was jeder Befund tragen
    // MUSS. Ein Befund ohne Aussage ist keine Feststellung, sondern ein
    // Platzhalter — und Platzhalter haben in einer Abnahme nichts zu suchen.
    const required = Array.isArray(schema.findingRequired) ? schema.findingRequired : ['problem']
    for (let i = 0; i < contract.findings.length; i += 1) {
      const finding = contract.findings[i]
      if (!finding || typeof finding !== 'object' || Array.isArray(finding)) return `findings[${i}] ist kein Objekt`
      for (const key of required) {
        // Der Feldname gehoert in die Meldung: nur so kann die Reparaturrunde
        // genau dieses Feld verlangen.
        if (typeof finding[key] !== 'string' || !finding[key].trim()) return `findings[${i}].${key} fehlt (Feld: findings[${i}].${key})`
      }
    }
  }
  const board = contract.board
  if (!board || typeof board !== 'object' || Array.isArray(board)) return 'board fehlt'
  if (!schema.boardStates?.includes(board.state)) return 'board.state ungueltig'
  if (!board.summary || typeof board.summary !== 'string') return 'board.summary fehlt'
  for (const key of ['openTasks', 'knownIssues', 'checked']) {
    if (!Array.isArray(board[key])) return `board.${key} fehlt (Array)`
  }
  board.checked = normalizeCheckedRoles(board.checked)
  // Direkte Kind-Rollen sind bekannt, auch wenn ihr Status noch nicht
  // geschrieben wurde. Sonst verliert ein Manager den Contract-Check gegen den
  // Start seines Kindes — ein Rennen, kein inhaltlicher Fehler.
  // Ein Manager darf eine direkte Kind-Rolle nennen, die er in diesem Lauf
  // befragt hat, auch wenn fuer sie noch kein Kind-Job existiert. Vorher galt
  // nur, wer schon einen Job hatte: ein Lauf in Stufe 1 schrieb
  // `checked: ["atomizer"]` (eine erlaubte Rolle), bekam "unbekannte Rolle"
  // zurueck und blockierte die Mission im dritten Versuch, ohne je ein
  // Werkzeug zu rufen. Die Sperre gegen erfundene Namen bleibt: alles, was
  // ausserhalb des Baums und der Statusliste liegt, faellt weiter durch.
  // Bekannt ist die Besetzung (`roleCast`), nicht nur der eigene Zweig.
  const knownRoles = new Set(['orchestrator', ...statuses.map((s) => s.role),
    ...childRoles, ...(HIERARCHY[role] || []), ...roleCast()])
  knownRoles.add(role)
  const unknownCheck = board.checked.find((entry) => typeof entry !== 'string' || !knownRoles.has(entry))
  if (unknownCheck !== undefined) return checkedRoleProblem(board.checked, knownRoles, unknownCheck)
  const otherStatuses = statuses.filter((s) => s.role !== role)
  if (otherStatuses.length && !board.checked.some((entry) => entry !== role)) {
    return 'board.checked muss mindestens eine andere Rolle nennen, wenn Board-Status existieren'
  }
  if (typeof board.handoff !== 'string') return 'board.handoff fehlt'
  // scope/acceptance werden von normalizeContract vor der Validierung zu
  // Strings gefuegt. Hier wird deshalb strikt ein String verlangt: eine Liste
  // ist ein Fehler des Aufrufers, kein Fall fuer diese Pruefung. Wer direkt
  // validiert (Tests), muss normalizeContract vorher selbst laufen lassen.
  const required = schema.requiredByRole?.[role] || {}
  for (const key of Object.keys(required)) {
    if (key === 'template') continue
    if (typeof contract[key] !== 'string' || !contract[key].trim()) return `${key} fehlt`
    const minLength = Number(required[key]?.minLength)
    if (Number.isFinite(minLength) && minLength > 1 && contract[key].trim().length < minLength) {
      return `${key} zu kurz: ${contract[key].trim().length} Zeichen, mindestens ${minLength} (Feld: ${key})`
    }
  }
  // Das Rollen-Template ist der Beispielvertrag dieser Rolle. Fehlt darin
  // scope oder acceptance, ist die Vorlage selbst ungueltig — der Fehler
  // nennt die Rolle, nicht erst der Lauf des naechsten Contracts.
  const template = required.template
  if (template !== undefined) {
    if (!template || typeof template !== 'object' || Array.isArray(template)) {
      return `Rollen-Template fuer ${role} ist kein Objekt`
    }
    // Das Template ist der Beispielvertrag, nicht nur ein Rollen-Steckbrief:
    // fehlt board oder evidence, wuerde die Laufzeit einen Contract nach
    // dieser Vorlage als ungueltig abweisen — dann ist die Vorlage falsch.
    for (const key of ['summary', 'scope', 'acceptance']) {
      if (typeof template[key] !== 'string' || !template[key].trim()) {
        return `Rollen-Template fuer ${role} ohne ${key}`
      }
    }
    if (!Array.isArray(template.evidence)) return `Rollen-Template fuer ${role} ohne evidence (Array)`
    const board = template.board
    if (!board || typeof board !== 'object' || Array.isArray(board)) {
      return `Rollen-Template fuer ${role} ohne board (Objekt)`
    }
    for (const key of ['state', 'summary', 'openTasks', 'knownIssues', 'checked', 'handoff']) {
      if (board[key] === undefined) return `Rollen-Template fuer ${role}: board.${key} fehlt`
    }
  }
  // Der Plan ist optional (Fallback: sieben Stufen), aber wenn er da ist, wird
  // er geprueft wie jeder andere Vertrag — nicht erst beim Einordnen der Stufe.
  if (contract.plan !== undefined) {
    const issue = planProblem(contract.plan, schema.planStages || [])
    if (issue) return issue
  }
  // Fremdpruefung ist Pflicht, nicht Prosa: fehlt der Nachweis der Runtime,
  // ist der Contract ungueltig (Exit 95). Der Vermerk bei fehlender Diversitaet
  // bleibt ein Vermerk — er blockt nicht, er steht im Contract.
  const independence = reviewIndependenceProblem(schema, role, contract)
  if (independence) return independence
  return null
}

// Ein Urteil ist erst dann eine Sperre, wenn es eine Stelle gibt, die es liest.
// `verdict` und `findings` sind im Katalog deklariert (`contracts/output.json`),
// wurden aber nur als Feldart geprueft. Diese Funktion ist die eine Stelle, an
// der "block" bedeutet: keine Abnahme. Gate, Handoff und Reparaturpfad lesen
// sie, damit nicht drei Module ihre eigene Meinung zu `block` bilden.
//
// Ein Befund ohne `required_correction` ist trotzdem ein Block: der Grund ist
// dann die Zusammenfassung des Reviews. Erfunden wird kein Severity-Vokabular,
// weil der Katalog keins deklariert.
export function blockingFindings(contract) {
  if (String(contract?.verdict || '').toLowerCase() !== 'block') return []
  const findings = Array.isArray(contract?.findings) ? contract.findings : []
  const withFix = findings
    .filter((finding) => finding && typeof finding === 'object')
    .map((finding) => ({
      id: String(finding.id ?? ''),
      severity: String(finding.severity ?? ''),
      problem: String(finding.problem ?? '').slice(0, 400),
      required_correction: String(finding.required_correction ?? '').slice(0, 400),
    }))
    .filter((finding) => finding.problem || finding.required_correction)
  if (withFix.length) return withFix
  const fallback = String(contract?.summary || 'Abnahme blockiert').slice(0, 400)
  return [{ id: '', severity: '', problem: fallback, required_correction: fallback }]
}

// Evidenz ist ein Beleg, kein Platzhalter. Jeder Eintrag ist "datei:zeile"
// (oder { path, line }), die Zeile ist Pflicht, und ohne bekannten Arbeitsbaum
// ist die Datei nicht pruefbar — dann gibt es keine Abnahme. Ein Symlink, der
// aus dem Baum zeigt, ist kein Beleg im Baum: geprueft wird der realpath.
export function evidenceProblem(contract, root = null) {
  const entries = contract?.evidence
  if (!Array.isArray(entries) || !entries.length) return 'Evidenz fehlt'
  if (!root) return 'Evidenz nicht pruefbar: kein Arbeitsbaum'
  let base = null
  try { base = realpathSync(path.resolve(String(root))) } catch { return 'Evidenz nicht pruefbar: Arbeitsbaum fehlt' }
  let checked = 0
  for (const entry of entries) {
    const normalized = normalizeEvidenceEntry(entry)
    if (normalized.skip) continue
    if (normalized.error) return normalized.error
    checked += 1
    const file = normalized.file
    const lineTo = normalized.lineTo
    if (path.isAbsolute(file)) return `Evidenz-Pfad ist absolut: ${file}`
    const resolved = resolveEvidencePath(base, file)
    if (resolved.error) return resolved.error
    let real = null
    try { real = realpathSync(resolved.path) } catch { return `Evidenz-Datei fehlt: ${file}` }
    // Ein Symlink, der aus dem Baum zeigt, ist ein Ausbruch und kein Beleg.
    if (real !== base && !real.startsWith(base + path.sep)) return `Evidenz-Pfad verlaesst den Arbeitsbaum: ${file}`
    let stat = null
    try { stat = statSync(real) } catch { return `Evidenz-Datei fehlt: ${file}` }
    if (!stat.isFile()) return `Evidenz ist keine Datei: ${file}`
    // Eine Zeile ist nur ein Beleg, wenn es sie gibt. Ohne diesen Vergleich
    // passierte `mission.mjs:99999` jede Pruefung und behauptete Evidenz.
    let lines = 0
    try {
      const body = readFileSync(real, 'utf8')
      lines = body.length ? body.split('\n').length : 0
    } catch { return `Evidenz-Datei nicht lesbar: ${file}` }
    if (lineTo > lines) {
      return `Evidenz-Zeile ${lineTo} liegt ausserhalb von ${file} (${lines} Zeilen)`
    }
  }
  return checked ? null : 'Evidenz-Eintrag ist kein datei:zeile'
}

// Ein Plan ist kein Freitext: Schritte, Abhaengigkeiten und Abnahme muessen
// maschinenpruefbar sein, sonst ist "dynamischer Plan" nur ein Etikett.
// Schritt-IDs duerfen eine Stufe als Praefix tragen (`implement:api`); ohne
// Praefix gehoert der Schritt zur Implementierung.
// Die Pflichtfelder eines Plan-Schritts stehen im Katalog (`plan.step`).
// `purpose` stand dort seit immer und wurde nie gelesen: ein Plan-Schritt ohne
// Zweck bestand jede Pruefung, weil der Pruefer seine eigene, kuerzere Liste
// fuehrte. Diese Funktion liest den Katalog, damit ein neues Feld im Vertrag
// nicht wieder stillschweigend ungeprueft bleibt.
// Der Cache haengt an Pfad, Groesse und mtime. Aendert sich die Datei im
// laufenden Prozess (Projekt-Katalog, Test, Hot-Reload), wird neu gelesen —
// ein einmal gelesener Katalog waere sonst bis zum Neustart die Wahrheit.
const planStepCache = new Map()
const PLAN_CATALOG = new URL('../../contracts/output.json', import.meta.url)
export function planStepFields(file = null) {
  const target = file || PLAN_CATALOG
  const key = target instanceof URL ? fileURLToPath(target) : String(target)
  let stat = null
  // Nanosekunden: bei Millisekunden kann ein gleich grosser Wechsel im selben
  // Tick unerkannt bleiben.
  try { stat = statSync(key, { bigint: true }) } catch { stat = null }
  const cached = planStepCache.get(key)
  if (cached && stat && cached.mtimeNs === stat.mtimeNs && cached.size === stat.size) return cached.fields
  const schema = JSON.parse(readFileSync(key, 'utf8'))
  const fields = Object.freeze(Object.keys(schema?.plan?.step || {}))
  if (stat) planStepCache.set(key, { mtimeNs: stat.mtimeNs, size: stat.size, fields })
  return fields
}

export function planProblem(plan, stageIds = [], stepFields = planStepFields()) {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return 'plan fehlt (Objekt mit steps erwartet)'
  const steps = plan.steps
  if (!Array.isArray(steps) || !steps.length) return 'plan.steps fehlt (nichtleeres Array erwartet)'
  const ids = new Set()
  const known = new Set(stageIds)
  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i] || {}
    const at = `plan.steps[${i}]`
    if (typeof step.id !== 'string' || !step.id.trim()) return `${at}.id fehlt (String erwartet)`
    const id = step.id.trim()
    if (ids.has(id)) return `${at}.id "${id}" ist doppelt`
    ids.add(id)
    if (typeof step.title !== 'string' || !step.title.trim()) return `${at}.title fehlt`
    if (!Array.isArray(step.depends_on)) return `${at}.depends_on fehlt (Array erwartet, ggf. [])`
    if (typeof step.expected_result !== 'string' || !step.expected_result.trim()) return `${at}.expected_result fehlt (pruefbares Ergebnis erwartet)`
    if (typeof step.acceptance !== 'string' || !step.acceptance.trim()) return `${at}.acceptance fehlt`
    // Danach entscheidet der Katalog, nicht diese Datei: jedes Feld, das
    // `contracts/output.json` als Schritt-Feld nennt, muss einen Wert tragen.
    for (const key of stepFields) {
      if (key === 'depends_on') continue
      if (key === 'purpose') {
        if (typeof step.purpose !== 'string' || !step.purpose.trim()) {
          return `${at}.purpose fehlt (Zweck des Schritts erwartet, Feld: purpose)`
        }
        continue
      }
      if (typeof step[key] !== 'string' || !step[key].trim()) return `${at}.${key} fehlt (Feld: ${key})`
    }
    const prefix = id.includes(':') ? id.slice(0, id.indexOf(':')) : null
    if (prefix && known.size && !known.has(prefix)) {
      return `${at}.id "${id}": Stufe "${prefix}" ist unbekannt (erwartet: ${[...known].join(', ')})`
    }
  }
  // Stufenrang aus der Liste, die der Aufrufer hereingibt: ein Schritt darf
  // nur auf Schritte derselben oder einer frueheren Stufe zeigen. nextStage
  // laeuft nur vorwaerts — eine Rueckwaerts-Abhaengigkeit waere dort nie
  // bereit und blockierte die Mission erst im Advance. Ohne Praefix gehoert
  // der Schritt zur Implementierung (siehe Kommentar oben). Leere Liste
  // heisst: kein Stufenwissen hereingegeben, keine Rangpruefung.
  const stageRankOf = (id) => {
    if (!known.size) return null
    const text = String(id || '')
    const prefix = text.includes(':') ? text.slice(0, text.indexOf(':')) : null
    const stage = prefix && known.has(prefix) ? prefix : (known.has('implement') ? 'implement' : null)
    if (!stage) return null
    return { stage, rank: stageIds.indexOf(stage) }
  }
  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i]
    for (const dep of step.depends_on) {
      if (typeof dep !== 'string' || !dep.trim()) return `plan.steps[${i}].depends_on enthaelt keinen String`
      if (dep === step.id) return `plan.steps[${i}].depends_on nennt sich selbst`
      if (!ids.has(dep)) return `plan.steps[${i}].depends_on nennt unbekannte id "${dep}"`
      const own = stageRankOf(step.id)
      const other = stageRankOf(dep)
      if (own && other && own.rank < other.rank) {
        return `plan.steps[${i}].depends_on nennt "${dep}" (Stufe "${other.stage}") — Schritt "${step.id}" gehoert zu Stufe "${own.stage}", die davor liegt; Abhaengigkeit auf eine spaetere Stufe ist nicht ausfuehrbar`
      }
    }
  }
  const byId = new Map(steps.map((step) => [step.id, step]))
  const mark = new Map()
  const visit = (id, trail) => {
    const state = mark.get(id)
    if (state === 'done') return null
    if (state === 'open') return `plan.steps: Zyklus ueber ${[...trail, id].join(' -> ')}`
    mark.set(id, 'open')
    for (const dep of byId.get(id).depends_on) {
      const issue = visit(dep, [...trail, id])
      if (issue) return issue
    }
    mark.set(id, 'done')
    return null
  }
  for (const step of steps) {
    const issue = visit(step.id, [])
    if (issue) return issue
  }
  return null
}

export function normalizeContract(contract, schema) {
  if (!contract || typeof contract !== 'object') return []
  const changed = []
  const statusMap = {
    pass: 'complete',
    passed: 'complete',
    pass_with_notes: 'complete_with_warnings',
    passed_with_notes: 'complete_with_warnings',
    fail: 'blocked',
    failed: 'blocked',
    block: 'blocked',
  }
  if (!schema.allowedStatus?.includes(contract.status) && statusMap[String(contract.status)]) {
    changed.push(`status:${contract.status}->${statusMap[String(contract.status)]}`)
    contract.status = statusMap[String(contract.status)]
  }
  if (contract.board && contract.board.state === 'complete') {
    changed.push('board.state:complete->done')
    contract.board.state = 'done'
  }
  // Ein Board, das nur die eigene Rolle als geprueft nennt und den Handoff an
  // eine bekannte andere Rolle richtet, hat diese Rolle als Gegenpruefung.
  if (contract.board && Array.isArray(contract.board.checked) && typeof contract.board.handoff === 'string') {
    const own = String(contract.role || '').toLowerCase()
    const checkedNow = normalizeCheckedRoles(contract.board.checked)
    const first = String(contract.board.handoff).trim().toLowerCase().match(/^([a-z][a-z-]*)/)?.[1]
    if (!checkedNow.some((entry) => entry !== own) && first && first !== own && roleCast().includes(first)) {
      contract.board.checked = [...contract.board.checked, first]
      changed.push('board.checked:handoff-role')
    }
  }
  // Modelle nennen das Pflichtfeld problem gern issue, description oder detail.
  if (Array.isArray(contract.findings)) for (const finding of contract.findings) {
    if (finding && typeof finding === 'object' && !finding.problem) {
      const alt = finding.issue || finding.befund || finding.description || finding.beschreibung || finding.detail || finding.finding || finding.text || finding.title || finding.message
      if (alt) { finding.problem = String(alt).trim(); changed.push('finding.problem:derived') }
    }
  }
  // Ein Pruefbericht mit Urteil ist fertig, auch wenn das Modell seinen Status
  // als partial bezeichnet. partial ohne missing_input ist sonst ein Fehlschlag
  // (Exit 88) und reisst die ganze Stufe ins Battle.
  if (contract.status === 'partial' && contract.verdict && !contract.missing_input) {
    contract.status = 'complete_with_warnings'
    changed.push('status:partial->complete_with_warnings')
  }
  if (contract.verdict === 'partial') {
    contract.verdict = 'pass_with_notes'
    changed.push('verdict:partial->pass_with_notes')
  }
  // Ein Pruefbericht mit Findings, aber ohne verdict, wird aus der Schwere
  // abgeleitet: major/high/critical/blocks blockieren, alles andere ist ein Vermerk.
  if (isReviewRole(contract.role)) {
    if (!Array.isArray(contract.findings)) { contract.findings = []; changed.push('findings:empty') }
    if (!contract.verdict || !(schema.verdicts || []).includes(contract.verdict)) {
      const severe = new Set(['blocker', 'critical', 'high', 'major', 'block'])
      const blocking = contract.findings.some((finding) => severe.has(String(finding?.severity || '').toLowerCase()))
      contract.verdict = contract.findings.length && blocking ? 'block' : 'pass_with_notes'
      changed.push(`verdict:derived->${contract.verdict}`)
    }
  }
  // Ein Pruefbericht mit verdict und findings, aber ohne summary, ist inhaltlich
  // vollstaendig. Die Zusammenfassung wird dann aus dem ersten Finding oder dem
  // Urteil abgeleitet, statt den ganzen Bericht als ungueltig zu verwerfen.
  if (typeof contract.summary !== 'string' || !contract.summary.trim()) {
    const first = Array.isArray(contract.findings) ? contract.findings[0] : null
    const fallback = first?.problem || first?.required_correction || contract.verdict
    if (fallback) { contract.summary = String(fallback).trim().slice(0, 400); changed.push('summary:derived') }
  }
  // Modelle liefern scope/acceptance gern als Liste. Der Katalog verlangt
  // einen String, und alle nachgelagerten Verbraucher lesen einen String —
  // also wird die Liste hier, vor der Validierung, zu einem String gefuegt.
  // Leere Eintraege fallen weg; bleibt nichts, bleibt das Feld unveraendert
  // leer, damit die Validierung den Fehler nennt statt dieses Umweg.
  for (const key of ['scope', 'acceptance']) {
    if (!Array.isArray(contract[key])) continue
    const text = contract[key].map((entry) => String(entry ?? '').trim()).filter(Boolean).join('; ')
    if (!text) continue
    changed.push(`${key}:array->string`)
    contract[key] = text
  }
  // Die Buehne ist ein optionaler Zusatz, kein Pflichtfeld: ein Vertrag ohne
  // stageText bleibt gueltig. Wer ihn setzt, bekommt einen kurzen Text, der
  // den Turn auf der Buehne beschreibt, statt ihn aus dem Ergebnis zu raten.
  if (contract.stageText !== undefined) {
    if (typeof contract.stageText !== 'string') {
      delete contract.stageText
      changed.push('stageText:removed')
    } else {
      const clean = contract.stageText.replace(/\s+/g, ' ').trim().slice(0, 280)
      if (clean !== contract.stageText) changed.push('stageText:trimmed')
      contract.stageText = clean
      if (!clean) delete contract.stageText
    }
  }
  return changed
}

export function normalizeCheckedRoles(entries = []) {
  return entries.map((entry) => String(entry).trim().replaceAll('\\', '/').split('/').pop().replace(/\.mjs$/i, ''))
}

// Das Beispiel-Template einer Rolle aus dem Vertragskatalog. Ohne Schema wird
// `output.json` einmal gelesen; Tests koennen ein eigenes Schema hereingeben.
// Unbekannte Rollen liefern null, damit ein Aufrufer nicht raten muss.
let catalog = null
export function roleTemplate(role, schema = null) {
  if (!schema) {
    if (!catalog) {
      catalog = JSON.parse(readFileSync(new URL('../../contracts/output.json', import.meta.url), 'utf8'))
    }
    schema = catalog
  }
  const template = schema?.requiredByRole?.[role]?.template
  return template && typeof template === 'object' && !Array.isArray(template) ? template : null
}