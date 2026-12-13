// Fragenkatalog Stufe 0: aus grobem Input wird ein votbarer Katalog.
//
// Die Runtime normalisiert den Text (prefilter + classify), leitet die
// Standardfragen deterministisch ab und laesst danach genau einen
// Thinker-Aufruf zu, der nur fehlende Fragen vorschlaegt. Der Katalog bleibt
// ein Entwurf, bis der Nutzer ihn freigibt. `assertCatalogApproved()` ist das
// Gate: ohne Freigabe geht keine naechste Stufe.
//
// Reine Daten und reine Funktionen. Der Thinker-Aufruf ist der einzige
// Netzpfad und wird ueber `deps` injiziert, damit der Katalog ohne Modell
// pruefbar bleibt.
import { createHash } from 'node:crypto'
import { badRequest, conflict } from '../domain/errors.mjs'
import { classifyLane, classifyMissionShape } from './classify.mjs'
import { prefilter } from './prefilter.mjs'

export const CATALOG_VERSION = 1
export const QUESTION_SOURCES = Object.freeze(['runtime', 'thinker', 'user'])
export const QUESTION_STATUS = Object.freeze(['proposed', 'approved', 'rejected'])
export const ANSWER_KINDS = Object.freeze(['single', 'multi'])
export const MAX_QUESTIONS = 12
export const MAX_OPTIONS = 6
export const MAX_THINKER_QUESTIONS = 4

// Eine maschinenlesbare Schemakurzfassung (`CATALOG_SCHEMA`) stand hier "fuer
// UI und Doku": die UI liest sie nicht, die Doku auch nicht. Die harte Pruefung
// ist `validateCatalog()`, und die ist die Wahrheit.

const FILE_HINT = /(?:[\w.-]+\/)+[\w.-]+\.(?:mjs|js|json|md|ts|tsx|css|html|yml|yaml|sh)|[\w.-]+\.(?:mjs|js|json|md|ts|tsx|css|html|yml|yaml|sh)/g
const READ_INTENT = /\b(lies|lese|lesen|analys|recherch|status|zeig|erkl[äa]r|prüf|pruef|test|review|audit)\b/i
const EDIT_INTENT = /\b(fix|reparier|änder|aender|change|rename|update|anpass|bearbeit|optimier|verbesser|erweiter|aktualisier|setz|ergänz|ergaenz|add|hinzufüg|hinzufueg|entfern|lösch|loesch|schreib|bau|implementier|installier|start|stopp|commit|push|benenn|umbenenn|verschieb|korrigier|mach|beheb|erstell|füg|fueg|öffne|oeffne|schließ|schliess|speicher|lad|send|schick|nimm)\b/i
const RELEASE_INTENT = /\b(push|deploy|release|ver[öo]ffentlich|merge)\b/i
const TEST_INTENT = /\b(test|build|lint|prüf|pruef|verify|abnahme)\b/i

function nowIso() {
  return new Date().toISOString()
}

function clone(value) {
  return structuredClone(value)
}

function clean(value, max = 300) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

function normalized(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

function digest(value) {
  return createHash('sha1').update(String(value)).digest('hex').slice(0, 10)
}

function slug(value, fallback = 'frage') {
  const text = normalized(value).replace(/\s+/g, '-').slice(0, 48)
  return text || fallback
}

function unique(values = []) {
  return [...new Set(values.map((value) => clean(value, 240)).filter(Boolean))]
}

function optionId(label, index, taken = new Set()) {
  const base = `o_${slug(label)}`
  let id = base
  let suffix = index + 1
  while (taken.has(id)) {
    id = `${base}_${suffix}`
    suffix += 1
  }
  taken.add(id)
  return id
}

function normalizeOption(raw, index, source, taken) {
  const entry = typeof raw === 'string' ? { label: raw } : raw
  const label = clean(entry?.label ?? entry?.text, 120)
  if (!label) throw badRequest(`Option ${index + 1} braucht ein Label`)
  return {
    id: optionId(label, index, taken),
    label,
    description: clean(entry?.description, 240),
    source,
  }
}

function normalizeOptions(raw, source = 'runtime') {
  const list = Array.isArray(raw) ? raw : []
  if (list.length < 2) throw badRequest('Eine Frage braucht mindestens zwei Optionen')
  if (list.length > MAX_OPTIONS) throw badRequest(`Eine Frage darf hoechstens ${MAX_OPTIONS} Optionen haben`)
  const taken = new Set()
  return list.map((entry, index) => normalizeOption(entry, index, source, taken))
}

function makeQuestion({ key, text, kind = 'single', required = true, options, source = 'runtime', reason = '' }) {
  const safeKey = clean(key, 60) || `frage:${digest(text)}`
  const safeText = clean(text, 300)
  if (!safeText) throw badRequest('Frage braucht einen Text')
  return {
    id: `q_${slug(safeKey)}_${digest(safeKey).slice(0, 4)}`,
    key: safeKey,
    text: safeText,
    kind: ANSWER_KINDS.includes(kind) ? kind : 'single',
    required: Boolean(required),
    options: normalizeOptions(options, source === 'thinker' ? 'thinker' : source),
    source,
    status: 'proposed',
    answer: [],
    reason: clean(reason, 300),
    edited: false,
  }
}

function fileHints(text) {
  return unique(String(text || '').match(FILE_HINT) || []).slice(0, 4)
}

function goalOptions(text) {
  const list = []
  if (/\b(nur|erst)\b.{0,24}\b(lesen|analys|prüf|pruef|recherch)\b/i.test(text)) {
    list.push({ label: 'Nur analysieren', description: 'Befund und Optionen, keine Aenderung.' })
  }
  if (/\b(entscheid|variante|abwäg|abwaeg|vergleich)\b/i.test(text)) {
    list.push({ label: 'Entscheidung vorbereiten', description: 'Vor- und Nachteile, keine Umsetzung.' })
  }
  list.push({ label: 'Wie beschrieben umsetzen', description: 'Das genannte Ziel direkt angehen.' })
  list.push({ label: 'Nur analysieren', description: 'Erst Befund und Optionen, keine Aenderung.' })
  list.push({ label: 'Entscheidung vorbereiten', description: 'Vor- und Nachteile, keine Umsetzung.' })
  return unique(list.map((entry) => entry.label)).map((label) => list.find((entry) => entry.label === label))
}

function scopeOptions(text, command = null) {
  const hints = fileHints(text)
  const list = hints.map((file) => ({ label: file, description: 'Nur diese Datei.' }))
  if (command) list.push({ label: `Nur den Befehl: ${command}`, description: 'Kein weiterer Scope.' })
  list.push({ label: 'Gesamtes Repo', description: 'Alle Dateien im Workspace.' })
  if (!hints.length) list.push({ label: 'Nur der genannte Bereich', description: 'Scope bleibt eng.' })
  return list
}

function acceptanceOptions(text) {
  const list = []
  if (TEST_INTENT.test(text)) list.push({ label: 'Tests und Build', description: 'Exit-Code und Testausgabe zaehlen.' })
  list.push({ label: 'Review durch Crosscheck', description: 'Unabhaengige Gegenpruefung.' })
  list.push({ label: 'Manuelle Abnahme', description: 'Der Nutzer entscheidet am Ergebnis.' })
  if (!list.some((entry) => entry.label === 'Tests und Build')) {
    list.unshift({ label: 'Tests und Build', description: 'Exit-Code und Testausgabe zaehlen.' })
  }
  return list
}

function permissionOptions(text) {
  const explicitRead = /\b(nur|erst)\b.{0,20}\b(lesen|analys|recherch)\b/i.test(text)
  const edit = EDIT_INTENT.test(text) && !explicitRead
  const read = !edit && (READ_INTENT.test(text) || explicitRead)
  const list = []
  if (read) list.push({ label: 'Nur lesen', description: 'Keine Datei aendern.' })
  list.push({ label: 'Im Workspace schreiben', description: 'Aenderungen im Projekt, kein Release.' })
  list.push({ label: 'Release oder Push', description: 'Nur mit ausdruecklicher Freigabe.' })
  // Lesen bleibt immer waehlbar, aber bei einem Editierauftrag nicht die
  // Voreinstellung. Die Reihenfolge ist ein Hinweis, keine Entscheidung.
  if (!read) list.push({ label: 'Nur lesen', description: 'Keine Datei aendern.' })
  if (RELEASE_INTENT.test(text)) {
    const release = list.find((entry) => entry.label === 'Release oder Push')
    if (release) {
      list.splice(list.indexOf(release), 1)
      list.unshift(release)
    }
  }
  return list
}

function constraintOptions() {
  return [
    { label: 'Keine zusaetzliche Grenze', description: 'Der Standard gilt.' },
    { label: 'Keine neuen Abhaengigkeiten', description: 'Nur vorhandene Bibliotheken.' },
    { label: 'Bestehende APIs nicht brechen', description: 'Vertraeglichkeit geht vor.' },
  ]
}

function priorityOptions() {
  return [
    { label: 'Sofort', description: 'Vor anderer Arbeit.' },
    { label: 'Normal', description: 'Normale Queue-Reihenfolge.' },
    { label: 'Spaeter', description: 'Nicht in dieser Runde.' },
  ]
}

/**
 * Baut den Runtime-Katalog. Deterministisch, ohne Modell.
 *
 * @param {string|{task?:string, context?:string, mode?:string, role?:string}} input
 * @param {{now?: string}} [options]
 * @returns {object} Katalog
 */
export function buildQuestionCatalog(input, { now = null } = {}) {
  const raw = typeof input === 'string' ? { task: input } : (input || {})
  const pre = prefilter(raw.task)
  if (!pre.text) throw badRequest('Eingabe fehlt')
  // classifyLane filtert selbst. Der rohe Text geht hinein, damit ein
  // Git-Kommando nicht ein zweites Mal als Prosa gelesen wird.
  const decision = classifyLane({
    task: raw.task || '',
    context: raw.context || '',
    mode: raw.mode || '',
    role: raw.role || '',
  })
  const normalizedTask = decision.task || pre.text
  const at = now || nowIso()
  const catalog = {
    version: CATALOG_VERSION,
    id: `cat_${digest(normalizedTask)}`,
    input: clean(raw.task, 2000),
    normalized: normalizedTask,
    lane: decision.lane,
    shape: decision.lane === 'mission' ? classifyMissionShape(normalizedTask) : 'small',
    questions: [],
    status: decision.lane === 'chat' ? 'not_required' : 'draft',
    approvedBy: null,
    approvedAt: null,
    createdAt: at,
    edits: [],
  }
  if (decision.lane === 'chat') return catalog

  catalog.questions.push(makeQuestion({
    key: 'goal',
    text: 'Was soll am Ende vorliegen?',
    options: goalOptions(normalizedTask),
    required: true,
    source: 'runtime',
    reason: 'Ohne Ziel ist keine Abnahme moeglich.',
  }))
  catalog.questions.push(makeQuestion({
    key: 'scope',
    text: 'Welcher Bereich ist im Scope?',
    options: scopeOptions(normalizedTask, pre.command),
    required: true,
    source: 'runtime',
    reason: 'Der Scope entscheidet, was die Runtime anfassen darf.',
  }))
  catalog.questions.push(makeQuestion({
    key: 'acceptance',
    text: 'Woran wird die Abnahme gemessen?',
    options: acceptanceOptions(normalizedTask),
    required: true,
    source: 'runtime',
    reason: 'Ein Auftrag ohne Abnahme ist eine Hoffnung.',
  }))
  catalog.questions.push(makeQuestion({
    key: 'permission',
    text: 'Was darf die Runtime ohne Rueckfrage tun?',
    options: permissionOptions(normalizedTask),
    required: true,
    source: 'runtime',
    reason: 'Autonomie ist eine Entscheidung des Nutzers, keine Annahme.',
  }))
  if (decision.lane === 'mission') {
    catalog.questions.push(makeQuestion({
      key: 'constraints',
      text: 'Welche Grenze gilt zusaetzlich?',
      options: constraintOptions(),
      required: false,
      source: 'runtime',
      reason: 'Harte Grenzen muessen vor dem Plan stehen.',
    }))
    catalog.questions.push(makeQuestion({
      key: 'priority',
      text: 'Wie dringend ist der Auftrag?',
      options: priorityOptions(),
      required: false,
      source: 'runtime',
      reason: 'Die Dringlichkeit aendert die Queue-Reihenfolge, nicht den Scope.',
    }))
  }
  return catalog
}

function validateOption(option, path, errors) {
  if (!option || typeof option !== 'object') {
    errors.push({ path, message: 'Option fehlt' })
    return
  }
  if (!clean(option.id, 80)) errors.push({ path: `${path}.id`, message: 'Option-ID fehlt' })
  if (!clean(option.label, 120)) errors.push({ path: `${path}.label`, message: 'Optionslabel fehlt' })
  if (!QUESTION_SOURCES.includes(option.source)) {
    errors.push({ path: `${path}.source`, message: `Quelle muss ${QUESTION_SOURCES.join(', ')} sein` })
  }
}

/**
 * Prueft den Katalog gegen das Schema. Keine Reparatur, keine stille
 * Normalisierung: ein ungueltiger Katalog wird abgelehnt.
 */
export function validateCatalog(catalog) {
  const errors = []
  const push = (path, message) => errors.push({ path, message })
  if (!catalog || typeof catalog !== 'object') {
    return { ok: false, errors: [{ path: 'catalog', message: 'Katalog fehlt' }] }
  }
  if (catalog.version !== CATALOG_VERSION) push('version', `version muss ${CATALOG_VERSION} sein`)
  if (!['draft', 'approved', 'not_required'].includes(catalog.status)) {
    push('status', 'status muss draft, approved oder not_required sein')
  }
  if (!Array.isArray(catalog.questions)) {
    push('questions', 'questions muss ein Array sein')
    return { ok: false, errors }
  }
  if (catalog.questions.length > MAX_QUESTIONS) {
    push('questions', `hoechstens ${MAX_QUESTIONS} Fragen`)
  }
  if (catalog.status !== 'not_required' && catalog.questions.length === 0) {
    push('questions', 'ein Entwurf braucht mindestens eine Frage')
  }
  if (catalog.status === 'not_required' && catalog.lane !== 'chat') {
    push('status', 'not_required ist nur fuer die Chat-Lane erlaubt')
  }
  if (catalog.status === 'not_required' && catalog.questions.length > 0) {
    push('questions', 'not_required darf keine Fragen haben')
  }
  const ids = new Set()
  const keys = new Set()
  catalog.questions.forEach((question, index) => {
    const path = `questions[${index}]`
    if (!question || typeof question !== 'object') {
      push(path, 'Frage fehlt')
      return
    }
    if (!clean(question.id, 100)) push(`${path}.id`, 'Frage-ID fehlt')
    else if (ids.has(question.id)) push(`${path}.id`, `doppelte Frage-ID: ${question.id}`)
    else ids.add(question.id)
    if (!clean(question.key, 60)) push(`${path}.key`, 'key fehlt')
    else if (keys.has(question.key)) push(`${path}.key`, `doppelter key: ${question.key}`)
    else keys.add(question.key)
    if (!clean(question.text, 300)) push(`${path}.text`, 'Fragetext fehlt')
    if (!ANSWER_KINDS.includes(question.kind)) push(`${path}.kind`, `kind muss ${ANSWER_KINDS.join(' oder ')} sein`)
    if (!QUESTION_SOURCES.includes(question.source)) push(`${path}.source`, `Quelle muss ${QUESTION_SOURCES.join(', ')} sein`)
    if (!QUESTION_STATUS.includes(question.status)) push(`${path}.status`, `Status muss ${QUESTION_STATUS.join(', ')} sein`)
    if (!Array.isArray(question.options) || question.options.length < 2) {
      push(`${path}.options`, 'mindestens zwei Optionen')
      return
    }
    if (question.options.length > MAX_OPTIONS) push(`${path}.options`, `hoechstens ${MAX_OPTIONS} Optionen`)
    const optionIds = new Set()
    const labels = new Set()
    question.options.forEach((option, optionIndex) => {
      validateOption(option, `${path}.options[${optionIndex}]`, errors)
      if (option?.id) {
        if (optionIds.has(option.id)) push(`${path}.options[${optionIndex}].id`, `doppelte Option-ID: ${option.id}`)
        optionIds.add(option.id)
      }
      const label = normalized(option?.label)
      if (label) {
        if (labels.has(label)) push(`${path}.options[${optionIndex}].label`, `doppeltes Label: ${option.label}`)
        labels.add(label)
      }
    })
    if (!Array.isArray(question.answer)) push(`${path}.answer`, 'answer muss ein Array sein')
    else {
      for (const id of question.answer) {
        if (!question.options.some((option) => option.id === id)) push(`${path}.answer`, `unbekannte Option: ${id}`)
      }
      if (question.kind === 'single' && question.answer.length > 1) push(`${path}.answer`, 'single erlaubt nur eine Antwort')
    }
    if (catalog.status === 'approved' && question.required && question.status === 'rejected') {
      push(`${path}.status`, 'eine Pflichtfrage darf nicht abgelehnt sein')
    }
  })
  return { ok: errors.length === 0, errors }
}

function invalidCatalog(errors) {
  const first = errors[0] || { path: 'catalog', message: 'unbekannt' }
  return Object.assign(
    new Error(`Fragenkatalog ungueltig: ${first.path} — ${first.message}`),
    { code: 'catalog_invalid', feld: first.path, errors },
  )
}

/**
 * Das Gate. Jede naechste Stufe ruft das auf, bevor sie den Katalog benutzt.
 * Chat braucht keinen Katalog; alles andere braucht eine Freigabe.
 */
export function assertCatalogApproved(catalog) {
  if (catalog?.status === 'not_required' && catalog?.lane === 'chat') {
    const check = validateCatalog(catalog)
    if (!check.ok) throw invalidCatalog(check.errors)
    return true
  }
  if (catalog?.status !== 'approved') {
    throw Object.assign(
      new Error('Fragenkatalog ist nicht freigegeben'),
      { code: 'catalog_not_approved', feld: 'status' },
    )
  }
  const check = validateCatalog(catalog)
  if (!check.ok) throw invalidCatalog(check.errors)
  return true
}

/**
 * Nutzerfreigabe. Nur ein Entwurf darf freigegeben werden. Die Freigabe
 * markiert alle nicht abgelehnten Fragen als approved.
 */
export function approveCatalog(catalog, { by = 'user', at = null } = {}) {
  const next = clone(catalog)
  if (next.status === 'not_required') return next
  if (next.status !== 'draft') throw badRequest('Katalog ist nicht im Entwurf')
  const check = validateCatalog(next)
  if (!check.ok) throw invalidCatalog(check.errors)
  if (next.questions.some((question) => question.required && question.status === 'rejected')) {
    throw badRequest('Eine Pflichtfrage ist abgelehnt; erst ersetzen oder wieder oeffnen')
  }
  next.status = 'approved'
  next.approvedBy = clean(by, 80) || 'user'
  next.approvedAt = at || nowIso()
  for (const question of next.questions) {
    if (question.status !== 'rejected') question.status = 'approved'
  }
  return next
}

/**
 * Eine Freigabe zuruecknehmen. Der Katalog wird wieder Entwurf, das Gate
 * schliesst sofort. So bleibt eine Korrektur nach der Freigabe moeglich,
 * ohne die Freigabe still zu ueberschreiben.
 */
export function reopenCatalog(catalog, { by = 'user', at = null } = {}) {
  const next = clone(catalog)
  if (next.status !== 'approved') throw badRequest('Nur ein freigegebener Katalog kann wieder geoeffnet werden')
  next.status = 'draft'
  next.approvedBy = null
  next.approvedAt = null
  next.edits.push({ at: at || nowIso(), questionId: null, fields: ['reopen'], by: clean(by, 80) || 'user' })
  return next
}

/**
 * Frage bearbeiten. Nur im Entwurf. Jede Aenderung wird im Katalog vermerkt.
 */
export function editQuestion(catalog, questionId, patch = {}) {
  const next = clone(catalog)
  if (next.status !== 'draft') throw badRequest('Nur ein Entwurf darf editiert werden')
  const question = next.questions.find((entry) => entry.id === questionId || entry.key === questionId)
  if (!question) throw badRequest(`Frage unbekannt: ${questionId}`)
  if (patch.text !== undefined) question.text = clean(patch.text, 300)
  if (patch.required !== undefined) question.required = Boolean(patch.required)
  if (patch.kind !== undefined) {
    if (!ANSWER_KINDS.includes(patch.kind)) throw badRequest(`kind muss ${ANSWER_KINDS.join(' oder ')} sein`)
    question.kind = patch.kind
    if (question.kind === 'single' && question.answer.length > 1) question.answer = question.answer.slice(0, 1)
  }
  if (patch.options !== undefined) question.options = normalizeOptions(patch.options, 'user')
  if (patch.reason !== undefined) question.reason = clean(patch.reason, 300)
  question.edited = true
  next.edits.push({ at: nowIso(), questionId: question.id, fields: Object.keys(patch) })
  const check = validateCatalog(next)
  if (!check.ok) throw invalidCatalog(check.errors)
  return next
}

/**
 * Eine Frage hinzufuegen (Nutzer oder UI). Die Quelle ist `user`.
 */
export function addQuestion(catalog, input = {}) {
  const next = clone(catalog)
  if (next.status !== 'draft') throw badRequest('Nur ein Entwurf darf ergaenzt werden')
  if (next.questions.length >= MAX_QUESTIONS) throw badRequest(`hoechstens ${MAX_QUESTIONS} Fragen`)
  const question = makeQuestion({
    key: input.key || `user:${digest(input.text || '')}`,
    text: input.text,
    kind: input.kind,
    required: input.required,
    options: input.options,
    source: 'user',
    reason: input.reason,
  })
  if (next.questions.some((entry) => entry.key === question.key || normalized(entry.text) === normalized(question.text))) {
    throw badRequest('Frage existiert bereits')
  }
  next.questions.push(question)
  next.edits.push({ at: nowIso(), questionId: question.id, fields: ['add'] })
  const check = validateCatalog(next)
  if (!check.ok) throw invalidCatalog(check.errors)
  return next
}

/**
 * Frage ablehnen oder wieder oeffnen. Nur im Entwurf.
 */
export function setQuestionStatus(catalog, questionId, status) {
  if (!QUESTION_STATUS.includes(status)) throw badRequest(`Status muss ${QUESTION_STATUS.join(', ')} sein`)
  const next = clone(catalog)
  if (next.status !== 'draft') throw badRequest('Nur ein Entwurf darf editiert werden')
  const question = next.questions.find((entry) => entry.id === questionId || entry.key === questionId)
  if (!question) throw badRequest(`Frage unbekannt: ${questionId}`)
  question.status = status
  next.edits.push({ at: nowIso(), questionId: question.id, fields: ['status'] })
  return next
}

/**
 * Stimme auf eine Frage. `single` braucht genau eine Option, `multi`
 * mindestens eine. Die Stimme ist eine Auswahl, kein Freitext.
 */
export function answerQuestion(catalog, questionId, optionIds) {
  const next = clone(catalog)
  const question = next.questions.find((entry) => entry.id === questionId || entry.key === questionId)
  if (!question) throw badRequest(`Frage unbekannt: ${questionId}`)
  if (question.status === 'rejected') throw badRequest('Frage ist abgelehnt')
  const ids = [...new Set((Array.isArray(optionIds) ? optionIds : [optionIds]).map(String))]
  if (question.kind === 'single' && ids.length !== 1) throw badRequest('single braucht genau eine Option')
  if (question.kind === 'multi' && ids.length < 1) throw badRequest('multi braucht mindestens eine Option')
  for (const id of ids) {
    if (!question.options.some((option) => option.id === id)) throw badRequest(`Option unbekannt: ${id}`)
  }
  question.answer = ids
  return next
}

function thinkerQuestion(proposal, index) {
  const text = clean(proposal?.text, 300)
  if (!text) throw badRequest(`Vorschlag ${index + 1} braucht einen Text`)
  const key = clean(proposal?.key, 60) || `thinker:${digest(text)}`
  const rawOptions = Array.isArray(proposal?.options) ? proposal.options : []
  if (rawOptions.length < 2 || rawOptions.length > MAX_THINKER_QUESTIONS) {
    throw badRequest(`Vorschlag ${index + 1} braucht 2 bis ${MAX_THINKER_QUESTIONS} Optionen`)
  }
  return makeQuestion({
    key,
    text,
    kind: proposal?.kind,
    required: proposal?.required === undefined ? false : Boolean(proposal.required),
    options: rawOptions.map((entry) => (typeof entry === 'string' ? { label: entry } : entry)),
    source: 'thinker',
    reason: proposal?.reason,
  })
}

/**
 * Wendet die Antwort des Thinkers an. Gueltige Vorschlaege werden ergaenzt;
 * gleiche keys oder gleiche Fragetexte werden zusammengefuehrt, nicht
 * dupliziert. Ungueltige Einzelvorschlaege landen in `rejected`.
 */
export function applyThinkerQuestions(catalog, raw = '') {
  let payload = raw
  if (typeof raw === 'string') {
    try {
      payload = JSON.parse(raw)
    } catch {
      throw Object.assign(new Error('Thinker-Antwort ist kein gueltiges JSON'), { code: 'catalog_invalid', feld: 'thinker.json' })
    }
  }
  const list = Array.isArray(payload) ? payload : payload?.questions
  if (!Array.isArray(list)) {
    throw Object.assign(new Error('Thinker-Antwort braucht questions[]'), { code: 'catalog_invalid', feld: 'thinker.questions' })
  }
  const next = clone(catalog)
  const added = []
  const merged = []
  const rejected = []
  for (const [index, proposal] of list.entries()) {
    if (index >= MAX_THINKER_QUESTIONS) {
      rejected.push({ index, reason: `hoechstens ${MAX_THINKER_QUESTIONS} Vorschlaege` })
      continue
    }
    let question = null
    try {
      question = thinkerQuestion(proposal, index)
    } catch (error) {
      rejected.push({ index, reason: error.message })
      continue
    }
    const existing = next.questions.find((entry) =>
      entry.key === question.key || normalized(entry.text) === normalized(question.text))
    if (existing) {
      const labels = new Set(existing.options.map((option) => normalized(option.label)))
      for (const option of question.options) {
        if (labels.has(normalized(option.label))) continue
        if (existing.options.length >= MAX_OPTIONS) break
        existing.options.push({ ...option, source: 'thinker' })
        labels.add(normalized(option.label))
      }
      existing.mergedFromThinker = true
      merged.push(existing.id)
      continue
    }
    if (next.questions.length >= MAX_QUESTIONS) {
      rejected.push({ index, reason: `hoechstens ${MAX_QUESTIONS} Fragen` })
      continue
    }
    next.questions.push(question)
    added.push(question.id)
  }
  const check = validateCatalog(next)
  if (!check.ok) throw invalidCatalog(check.errors)
  return { catalog: next, added, merged, rejected }
}

/**
 * Prompt fuer genau einen Thinker-Aufruf. Der Thinker sieht den normalisierten
 * Input und die vorhandenen Fragen; er ergaenzt nur, er wiederholt nicht.
 */
export function buildThinkerMessages({ input = null, catalog }) {
  const source = catalog || buildQuestionCatalog(input)
  const system = [
    'Du bist der Thinker der Factory.',
    'Der Runtime-Katalog deckt die Standardfragen bereits ab.',
    'Finde nur Fragen, die fehlen und die Entscheidung wirklich veraendern.',
    'Keine Doppelten, keine Fragen ohne Optionen, maximal 4 neue Fragen.',
    'Jede Frage braucht 2 bis 4 Optionen und einen Grund, warum sie fehlt.',
    'Keine Umsetzung, keine Dateiaenderung, kein Werkzeug.',
    'Antworte NUR mit JSON: {"questions":[{"key":"...","text":"...","kind":"single|multi","required":false,"reason":"...","options":[{"label":"...","description":"..."}]}]}',
  ].join(' ')
  const user = JSON.stringify({
    input: source.normalized,
    lane: source.lane,
    shape: source.shape,
    existing: source.questions.map((question) => ({
      key: question.key,
      text: question.text,
      required: question.required,
      options: question.options.map((option) => option.label),
    })),
    maxQuestions: MAX_THINKER_QUESTIONS,
  })
  return {
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    system,
    user,
  }
}

/**
 * Genau ein Thinker-Aufruf fuer fehlende Fragen. Der Aufruf ist vom
 * Arbeitspfad getrennt; ohne Route gibt es einen klaren Fehler, keinen
 * stillen Fallback.
 */
export async function proposeMissingQuestions({ input = null, catalog = null, deps = {} } = {}) {
  const source = catalog || buildQuestionCatalog(input)
  if (source.status !== 'draft') throw badRequest('Nur ein Entwurf kann ergaenzt werden')
  const { messages } = buildThinkerMessages({ input: input || { task: source.input }, catalog: source })
  const chatFn = deps.chat || (await import('../llm.mjs')).chat
  const chooseRouteFn = deps.chooseRoute || (await import('../model-router.mjs')).chooseRoute
  const config = deps.config || (await import('../store.mjs')).config
  const selection = chooseRouteFn({ role: 'thinker', task: source.normalized, config })
  const routes = selection?.routes || []
  if (!routes.length) throw conflict('Kein Modell mit Key fuer den Fragenkatalog')
  const response = await chatFn({
    config,
    messages,
    routes,
    role: 'thinker',
    maxSteps: 0,
    limitRpm: Number(config.rpmLimit || 40),
  })
  const applied = applyThinkerQuestions(source, String(response?.content || ''))
  return {
    ...applied,
    model: response?.model || null,
    provider: response?.provider || null,
    usage: response?.usage || null,
  }
}

/**
 * Serialisierung fuer die Ablage. Der Katalog bleibt eine JSON-Wahrheit, bis
 * eine eigene Tabelle existiert.
 */
export function serializeCatalog(catalog) {
  const check = validateCatalog(catalog)
  if (!check.ok) throw invalidCatalog(check.errors)
  return JSON.stringify(catalog, null, 2)
}

export function parseCatalog(raw) {
  let parsed = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw)
    } catch {
      throw Object.assign(new Error('Katalog ist kein gueltiges JSON'), { code: 'catalog_invalid', feld: 'json' })
    }
  }
  const check = validateCatalog(parsed)
  if (!check.ok) throw invalidCatalog(check.errors)
  return parsed
}

/**
 * Nur die Fragen, die zur Abstimmung stehen: nicht abgelehnt und mit
 * mindestens zwei Optionen.
 */
export function voteQuestions(catalog) {
  return (catalog?.questions || []).filter((question) =>
    question.status !== 'rejected' && Array.isArray(question.options) && question.options.length >= 2)
}
