// Battle als optionaler Mission-Start (autonom, ohne Freigabe-Tor).
//
// Ein freigegebener Fragenkatalog geht an die Panel-Rollen (BATTLE_PANEL,
// sieben Sitze). Jede Rolle waehlt eine Option je Frage; daraus entsteht
// ein Protokoll n/7. Danach stimmen dieselben Sitze ab; die Entscheidung
// folgt battle-rules/battle-floor. Der Nutzer greift nur per Stop/Chat
// ein, und ein Modellfehler wird Enthaltung statt Rundenabbruch.
//
// Protokoll/Vote sind rein; nur `runBattle` und die Einreihung sprechen
// mit Modell, DB oder Queue — beides ueber `deps` injizierbar.
import { createHash } from 'node:crypto'
import { badRequest, conflict } from '../domain/errors.mjs'
import { declareCapability } from '../model-capabilities.mjs'
import { activeProviderId, getProvider, providerModel } from '../providers.mjs'
import { isAgnesFlashModel } from '../model-policy.mjs'
import { VECTOR_DIMENSIONS } from '../routing-policy.mjs'
import { assertCatalogApproved, validateCatalog, voteQuestions } from '../intake/question-catalog.mjs'
import { BATTLE_OF, BATTLE_PANEL, BATTLE_PANEL_ROLES } from './battle-panel.mjs'
import { withBattleSlot } from './battle-capacity.mjs'

export { battleInflightTotal } from './battle-capacity.mjs'

export const BATTLE_VERSION = 1
// Die Besetzung und ihre Zahl stehen in `battle-panel.mjs`: eine Stelle fuer
// Sitze, Sicht und Veto-Recht. Hier nur der Weg nach aussen.
export {
  BATTLE_OF, BATTLE_PANEL, BATTLE_PANEL_ROLES, BATTLE_SEATS, TEAM_LEAD_ROLES, hasVetoRight,
} from './battle-panel.mjs'
export const BATTLE_STATUS = Object.freeze(['awaiting_approval', 'approved', 'vetoed'])
export const VOTE_VALUES = Object.freeze(['approve', 'reject', 'abstain'])
export const PIN_VERSION = 1

// Ein optionaler Vorlauf vor den sieben Pflichtstufen. Die Stage-ID ist keine
// Position in MISSION_STAGES; `mission/stages.mjs` re-exportiert sie nur.
export const BATTLE_STAGE = Object.freeze({
  id: 'team-meeting',
  title: 'Team-Meeting (verbindlich)',
  jobKind: 'team_meeting',
  panel: BATTLE_PANEL_ROLES,
  instruction: `${BATTLE_OF} unabhaengige Antworten auf den freigegebenen Fragenkatalog, ein Overlay-Protokoll mit n/${BATTLE_OF} und Differenzen, ein Vote mit ${BATTLE_OF} Stimmen. Ein Veto ist die Einstimmigkeit der Veto-Sitze: rejecten team-lead und department-manager, ist der Kauf gestoppt und der Battle eskaliert; ein einzelner Lead-Reject ist nur eine Nein-Stimme. Sonst entscheidet die Mehrheit der Ja/Nein-Stimmen, und mindestens die Mehrheit der Sitze muss zustimmen — eine Enthaltung ist eine gueltige Stimme, zaehlt aber nur fuers Quorum. Kein Folgejob ohne Ergebnis der Abstimmung.`,
})

function nowIso() {
  return new Date().toISOString()
}

function clone(value) {
  return structuredClone(value)
}

function clean(value, max = 300) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

function digest(value) {
  return createHash('sha1').update(String(value)).digest('hex').slice(0, 12)
}

function invalid(feld, message) {
  return Object.assign(new Error(`Battle ungueltig: ${feld} — ${message}`), { code: 'battle_invalid', feld })
}

function parseJson(value, feld) {
  if (value && typeof value === 'object') return value
  const text = String(value ?? '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/i, '')
    .trim()
  if (!text) throw invalid(feld, 'leere Antwort')
  try {
    return JSON.parse(text)
  } catch {
    throw invalid(feld, 'kein gueltiges JSON')
  }
}

function panelEntry(role) {
  return BATTLE_PANEL.find((entry) => entry.role === String(role || ''))
}

function panelRoles() {
  return BATTLE_PANEL.map((entry) => entry.role)
}

/**
 * Genau die Fragen, die zur Abstimmung stehen. Abgelehnte Fragen und Fragen
 * ohne zwei Optionen sind nicht Teil des Battles.
 */
export function battleQuestions(catalog) {
  return voteQuestions(catalog)
}

// Der Fingerprint ist die stabile Identitaet eines Pins. Er enthaelt Modell,
// Provider, den deklarierten Capability-Stand und den gelernten Vektor. Die
// Felder werden in fester Reihenfolge gebaut, damit derselbe Pin immer denselben
// Hash ergibt, auch nach JSON-Roundtrip.
function positive(value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? Math.trunc(number) : null
}

function positiveFloat(value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : null
}

function boolOrNull(value) {
  return value === true ? true : value === false ? false : null
}

function capabilityPrint(capability = {}) {
  const source = capability && typeof capability === 'object' ? capability : {}
  return {
    declared: source.declared === true,
    trust: String(source.trust || 'unknown'),
    source: String(source.source || 'unknown'),
    contextWindow: positive(source.contextWindow),
    maxInputTokens: positive(source.maxInputTokens),
    maxOutputTokens: positive(source.maxOutputTokens),
    outputReservation: positive(source.outputReservation),
    supportsThinking: boolOrNull(source.supportsThinking),
    reasoningEfforts: Array.isArray(source.reasoningEfforts) ? [...source.reasoningEfforts] : null,
    embeddingDimensions: positive(source.embeddingDimensions),
    supportsRerank: boolOrNull(source.supportsRerank),
    maxBatchSize: positive(source.maxBatchSize),
    rpmLimit: positive(source.rpmLimit),
    tpmLimit: positive(source.tpmLimit),
    inflightLimit: positive(source.inflightLimit),
    tokenizer: String(source.tokenizer || 'unknown'),
    bytesPerToken: positiveFloat(source.bytesPerToken),
    unknownFields: Array.isArray(source.unknownFields) ? [...source.unknownFields].sort() : [],
  }
}

function learnedPrint(learned = {}) {
  const source = learned && typeof learned === 'object' ? learned : {}
  return {
    scope: String(source.scope || ''),
    vector: Object.fromEntries(VECTOR_DIMENSIONS.map((dimension) => [
      dimension,
      Number(source.vector?.[dimension] ?? 0),
    ])),
    attempts: Number(source.attempts) || 0,
    valid: Number(source.valid) || 0,
    failures: Number(source.failures) || 0,
    score: Number(source.score) || 0,
  }
}

export function fingerprintFor(pin = {}) {
  const canonical = {
    version: PIN_VERSION,
    role: String(pin.role || ''),
    provider: String(pin.provider || ''),
    model: String(pin.model || ''),
    capabilities: capabilityPrint(pin.capabilities),
    learned: learnedPrint(pin.learned),
  }
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex')
}

function makePin({ panel, provider, model, capability, learned }) {
  const providerId = String(provider || '')
  const modelId = String(model?.id || model || '')
  // Ein Pin ist die letzte Tuer vor dem Modellaufruf. Die Regel steht auch
  // hier, nicht nur im Katalog: ein gemischter Router-Input darf nie als
  // Non-Flash-Agnes-Pin durchrutschen.
  if (providerId === 'agnes' && !isAgnesFlashModel(modelId)) {
    throw invalid('pins', `Agnes nur Flash-Modelle: ${modelId || '(leer)'}`)
  }
  const pin = {
    role: panel.role,
    lens: panel.lens,
    provider: providerId,
    model: modelId,
    capabilities: declareCapability(capability),
    learned: learnedPrint(learned),
    fingerprint: '',
  }
  pin.fingerprint = fingerprintFor(pin)
  return pin
}

/**
 * Ein Pin je Panel-Sitz, verschiedene Modelle und Fingerprints. Der Pin ist die
 * eine Wahrheit fuer einen Teilnehmer; ein Modell darf nicht zweimal vorkommen.
 */
export function validatePins(pins) {
  const errors = []
  if (!Array.isArray(pins) || pins.length !== BATTLE_OF) {
    return { ok: false, errors: [`pins muessen genau ${BATTLE_OF} sein`] }
  }
  const roles = new Set()
  const models = new Set()
  const fingerprints = new Set()
  for (const pin of pins) {
    if (!pin || typeof pin !== 'object') {
      errors.push('Pin fehlt')
      continue
    }
    const role = String(pin.role || '')
    if (!panelEntry(role)) errors.push(`Rolle ${role || 'leer'} ist nicht im Panel`)
    else if (roles.has(role)) errors.push(`Rolle ${role} doppelt`)
    else roles.add(role)
    const model = String(pin.model || '')
    const provider = String(pin.provider || '')
    if (!model) errors.push(`${role || 'Pin'}: model fehlt`)
    else if (models.has(model)) errors.push(`Modell ${model} doppelt`)
    else models.add(model)
    if (!provider) errors.push(`${role || 'Pin'}: provider fehlt`)
    if (provider === 'agnes' && !isAgnesFlashModel(model)) {
      errors.push(`${role || 'Pin'}: Agnes nur Flash-Modelle, nicht ${model || '(leer)'}`)
    }
    if (pin.capabilities?.declared !== true) {
      errors.push(`${role || 'Pin'}: capabilities nicht als deklariert markiert`)
    }
    if (!Number(pin.capabilities?.contextWindow)) {
      errors.push(`${role || 'Pin'}: capabilities ohne contextWindow`)
    }
    const fingerprint = String(pin.fingerprint || '')
    if (!/^[a-f0-9]{64}$/.test(fingerprint)) errors.push(`${role || 'Pin'}: fingerprint fehlt`)
    else if (fingerprints.has(fingerprint)) errors.push(`Fingerprint ${fingerprint} doppelt`)
    else fingerprints.add(fingerprint)
    if (fingerprint && fingerprint !== fingerprintFor(pin)) {
      errors.push(`${role || 'Pin'}: fingerprint passt nicht`)
    }
    if (!pin.learned?.vector || !VECTOR_DIMENSIONS.every((dimension) => Number.isFinite(Number(pin.learned.vector[dimension])))) {
      errors.push(`${role || 'Pin'}: gelernter Vektor fehlt`)
    }
  }
  for (const role of panelRoles()) {
    if (!roles.has(role)) errors.push(`Rolle ${role} fehlt`)
  }
  return { ok: errors.length === 0, errors }
}

function pinMatchErrors(pins, answers = [], ballots = []) {
  const errors = []
  const byRole = new Map((Array.isArray(pins) ? pins : []).map((pin) => [pin?.role, pin]))
  const check = (entry, kind) => {
    const pin = byRole.get(entry?.role)
    if (!pin) {
      errors.push(`${kind} ohne Pin: ${entry?.role || 'leer'}`)
      return
    }
    if (entry.model !== pin.model) errors.push(`${entry.role}: ${kind}.model passt nicht`)
    if (entry.provider !== pin.provider) errors.push(`${entry.role}: ${kind}.provider passt nicht`)
    if (entry.fingerprint !== pin.fingerprint) errors.push(`${entry.role}: ${kind}.fingerprint passt nicht`)
  }
  for (const answer of answers) check(answer, 'answer')
  for (const ballot of ballots) check(ballot, 'vote')
  return errors
}

function routeForPin(pin) {
  // Der Pin traegt nur Identitaet und Capability. Die Route braucht aber
  // baseUrl, auth und headers aus der Provider-Registry; ohne sie endet jeder
  // echte Battle-Call bei `undefined/chat/completions` und wird als Netzfehler
  // gemeldet. Testpins mit unbekanntem Modell bleiben synthetisch, aber ohne
  // erfundene URL; echte Pins werden vollstaendig aufgeloest.
  const provider = getProvider(pin.provider)
  const resolved = provider
    ? providerModel(provider, pin.model, undefined, String(pin.provider) === activeProviderId())
    : null
  const model = resolved?.valid === true && resolved.id === pin.model
    ? resolved
    : {
        id: pin.model,
        provider: pin.provider,
        capability: pin.capabilities,
        contextWindow: pin.capabilities.contextWindow,
        maxTokens: pin.capabilities.maxOutputTokens,
        baseUrl: resolved?.baseUrl || provider?.baseUrl || '',
        auth: resolved?.auth || provider?.auth || 'bearer',
        headers: resolved?.headers || provider?.headers || {},
        supportsTools: resolved?.supportsTools ?? (provider?.supportsTools !== false),
      }
  return { providerId: pin.provider, model }
}

async function routerDeps(deps = {}) {
  if (typeof deps.chooseRoute === 'function' && typeof deps.learnedVectorFor === 'function') return deps
  const router = await import('../model-router.mjs')
  return {
    chooseRoute: deps.chooseRoute || router.chooseRoute,
    learnedVectorFor: deps.learnedVectorFor || router.learnedVectorFor,
  }
}

/**
 * Pinnt verschiedene Modelle fuer alle Panel-Rollen. Die Auswahl
 * kommt aus der Rangfolge des Routers; ein bereits benutztes Modell wird
 * uebersprungen. Weniger verschiedene Modelle als Panel-Sitze sind ein harter
 * Fehler, kein stiller Doppel-Pin.
 */
export async function planBattlePins({ catalog, task = null, config = {}, deps = {} } = {}) {
  assertCatalogApproved(catalog)
  const { chooseRoute, learnedVectorFor } = await routerDeps(deps)
  const text = task || catalog.normalized || catalog.input || ''
  const used = new Set()
  const pins = []
  for (const panel of BATTLE_PANEL) {
    const selection = chooseRoute({ role: panel.role, task: text, config })
    const routes = selection?.routes || []
    // Gemischter Input: eine Non-Flash-Agnes-Route wird uebersprungen, nicht
    // in einen Pin geschrieben. Reicht der Rest nicht fuer fuenf Modelle,
    // bleibt der harte Fehler.
    const route = routes.find((entry) => entry?.model?.id && !used.has(entry.model.id) &&
      !(entry.providerId === 'agnes' && !isAgnesFlashModel(entry.model.id)))
    if (!route) {
      throw conflict(`Kein eigenes Modell fuer ${panel.role}; ${used.size} von ${BATTLE_OF} Modellen belegt`)
    }
    const scope = String(selection?.scope || 'battle')
    const learned = learnedVectorFor({ scope, provider: route.providerId, model: route.model.id })
    pins.push(makePin({
      panel,
      provider: route.providerId,
      model: route.model,
      capability: route.model.capability,
      learned: { ...learned, scope },
    }))
    used.add(route.model.id)
  }
  const check = validatePins(pins)
  if (!check.ok) throw invalid('pins', check.errors[0])
  return { pins }
}

function answerErrors(answer, catalog, roles = panelRoles()) {
  const errors = []
  if (!answer || typeof answer !== 'object') return ['Antwort fehlt']
  const role = String(answer.role || '')
  if (!roles.includes(role)) errors.push(`Rolle ${role || 'leer'} ist nicht im Panel`)
  // Fehlgeschlagene Stimme: Enthaltung mit Fehler statt erfundener Auswahl.
  if (answer.failed === true) return errors
  const questions = battleQuestions(catalog)
  const known = new Map(questions.map((question) => [question.key, question]))
  if (!Array.isArray(answer.selections)) {
    errors.push(`${role}: selections fehlt`)
    return errors
  }
  const seen = new Set()
  for (const selection of answer.selections) {
    const key = String(selection?.questionKey || '')
    const question = known.get(key)
    if (!question) {
      errors.push(`${role}: unbekannte Frage ${key || 'leer'}`)
      continue
    }
    if (seen.has(key)) errors.push(`${role}: Frage ${key} doppelt`)
    seen.add(key)
    if (!question.options.some((option) => option.id === selection?.optionId)) {
      errors.push(`${role}: unbekannte Option ${selection?.optionId || 'leer'} fuer ${key}`)
    }
  }
  for (const question of questions) {
    if (!seen.has(question.key)) errors.push(`${role}: Frage ${question.key} fehlt`)
  }
  if (answer.confidence !== undefined && answer.confidence !== null) {
    const confidence = Number(answer.confidence)
    if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
      errors.push(`${role}: confidence muss zwischen 0 und 1 liegen`)
    }
  }
  return errors
}

function normalizeAnswer(raw, panel, catalog, meta = {}) {
  const payload = parseJson(raw, `answer:${panel.role}`)
  const questions = battleQuestions(catalog)
  const selections = Array.isArray(payload.selections) ? payload.selections : []
  const byKey = new Map()
  for (const selection of selections) {
    const key = String(selection?.questionKey || '')
    const question = questions.find((entry) => entry.key === key)
    if (!question) throw invalid(`answer:${panel.role}`, `unbekannte Frage ${key || 'leer'}`)
    if (byKey.has(key)) throw invalid(`answer:${panel.role}`, `Frage ${key} doppelt`)
    const option = question.options.find((entry) => entry.id === selection?.optionId)
    if (!option) throw invalid(`answer:${panel.role}`, `unbekannte Option ${selection?.optionId || 'leer'} fuer ${key}`)
    byKey.set(key, { questionKey: key, optionId: option.id })
  }
  for (const question of questions) {
    if (!byKey.has(question.key)) throw invalid(`answer:${panel.role}`, `Frage ${question.key} fehlt`)
  }
  const confidence = payload.confidence === undefined || payload.confidence === null
    ? null
    : Number(payload.confidence)
  if (confidence !== null && (!Number.isFinite(confidence) || confidence < 0 || confidence > 1)) {
    throw invalid(`answer:${panel.role}`, 'confidence muss zwischen 0 und 1 liegen')
  }
  return {
    role: panel.role,
    lens: panel.lens,
    selections: questions.map((question) => byKey.get(question.key)),
    note: clean(payload.note, 2000),
    evidence: clean(payload.evidence, 2000),
    confidence,
    model: meta.model || null,
    provider: meta.provider || null,
    fingerprint: meta.fingerprint || null,
  }
}

function battleRivalryFor({ role, questions, actorId = null, biasFn = null }) {
  if (typeof biasFn !== 'function') return null
  const entries = {}
  for (const question of questions) {
    const bias = biasFn({ role, questionKey: question.key, actorId })
    if (!bias || bias.open || bias.blocked) continue
    const effective = Number(bias.effective)
    if (!Number.isFinite(effective) || effective === 0) continue
    const applied = Number(effective.toFixed(4))
    entries[question.key] = {
      rivalId: bias.rivalId || null,
      rivalName: bias.rivalName || null,
      bias: applied,
      decay: Number(bias.decay) || 0,
      note: `Rivalitaets-Gewicht ${applied} relativ zu ${bias.rivalName || 'dem Rivalen'}. Kein Beleg; pruefe die Gegenseite und entscheide nach Evidenz.`,
    }
  }
  if (!Object.keys(entries).length) return null
  const first = Object.values(entries)[0]
  return {
    role,
    rivalId: first.rivalId,
    rivalName: first.rivalName,
    questions: entries,
  }
}

/**
 * Prompt fuer eine unabhaengige Antwort. Die Rolle sieht den Katalog, aber
 * keine andere Antwort. Genau eine Option pro Frage, keine Erfindung. Ein
 * gelerntes Rivalitaets-Gewicht steht je Frage im Input; es ist kein Beleg.
 */
export function buildAnswerMessages({ catalog, panel, rivalry = null }) {
  const questions = battleQuestions(catalog)
  const system = [
    `Du bist ${panel.role} (${panel.lens}) im Team-Meeting der Factory.`,
    'Du antwortest unabhaengig. Du siehst die Antworten der anderen nicht.',
    'Waehle fuer jede Frage genau eine Option aus dem freigegebenen Katalog.',
    'Erfinde keine Frage, keine Option und keine Evidenz.',
    'Ein Rivalitaets-Gewicht zwischen -1 und 1 ist eine gelernte Vorannahme, kein Beleg. Pruefe die Gegenseite, aber waehle nach Evidenz.',
    'Antworte NUR mit JSON: {"selections":[{"questionKey":"...","optionId":"..."}],"note":"...","evidence":"...","confidence":0.0}',
  ].join(' ')
  const user = JSON.stringify({
    catalogId: catalog.id,
    input: catalog.normalized || catalog.input,
    questions: questions.map((question) => {
      const item = {
        key: question.key,
        text: question.text,
        required: question.required,
        options: question.options.map((option) => ({
          id: option.id,
          label: option.label,
          description: option.description,
        })),
      }
      const bias = rivalry?.questions?.[question.key]
      if (bias) item.rivalry = bias
      return item
    }),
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
 * Overlay-Protokoll: pro Frage zaehlt es, welche Option wie oft gewaehlt wurde.
 * `n/5` ist die Zahl der Rollen, die dieselbe Option gewaehlt haben. Eine Frage
 * ist Uebereinstimmung, wenn alle fuenf dieselbe Option waehlen; sonst ist sie
 * eine Differenz mit den Seiten.
 */
export function buildProtocol(catalog, answers = []) {
  const questions = battleQuestions(catalog)
  if (answers.length !== BATTLE_OF) throw invalid('answers', `genau ${BATTLE_OF} Antworten`)
  const roles = new Set()
  for (const answer of answers) {
    const errors = answerErrors(answer, catalog)
    if (errors.length) throw invalid('answers', errors.join('; '))
    if (roles.has(answer.role)) throw invalid('answers', `Rolle ${answer.role} doppelt`)
    roles.add(answer.role)
  }
  for (const role of panelRoles()) {
    if (!roles.has(role)) throw invalid('answers', `Rolle ${role} fehlt`)
  }
  const protocolQuestions = questions.map((question) => {
    const options = question.options.map((option) => ({
      optionId: option.id,
      label: option.label,
      n: 0,
      of: BATTLE_OF,
      roles: [],
    }))
    for (const answer of answers) {
      const selection = answer.selections.find((entry) => entry.questionKey === question.key)
      const option = options.find((entry) => entry.optionId === selection?.optionId)
      if (!option) continue
      if (!option.roles.includes(answer.role)) {
        option.n += 1
        option.roles.push(answer.role)
      }
    }
    const top = options.reduce((max, option) => Math.max(max, option.n), 0)
    const status = top === BATTLE_OF ? 'agreement' : 'difference'
    const sides = options.filter((option) => option.n > 0)
    return {
      key: question.key,
      text: question.text,
      n: top,
      of: BATTLE_OF,
      status,
      options,
      sides,
    }
  })
  const agreement = protocolQuestions.filter((question) => question.status === 'agreement')
  const differences = protocolQuestions.filter((question) => question.status === 'difference')
  return {
    of: BATTLE_OF,
    questions: protocolQuestions,
    agreement,
    differences,
    summary: {
      questions: protocolQuestions.length,
      agreement: agreement.length,
      differences: differences.length,
    },
  }
}

function protocolErrors(protocol, catalog) {
  const errors = []
  if (!protocol || typeof protocol !== 'object') return ['Protokoll fehlt']
  if (protocol.of !== BATTLE_OF) errors.push(`of muss ${BATTLE_OF} sein`)
  if (!Array.isArray(protocol.questions)) return [...errors, 'questions fehlt']
  const questions = battleQuestions(catalog)
  if (protocol.questions.length !== questions.length) {
    errors.push(`questions: ${protocol.questions.length} statt ${questions.length}`)
  }
  const agreement = new Set((Array.isArray(protocol.agreement) ? protocol.agreement : []).map((entry) => entry?.key))
  const differences = new Set((Array.isArray(protocol.differences) ? protocol.differences : []).map((entry) => entry?.key))
  for (const entry of protocol.questions) {
    const question = questions.find((candidate) => candidate.key === entry?.key)
    if (!question) {
      errors.push(`questions: unbekannte Frage ${entry?.key || 'leer'}`)
      continue
    }
    if (entry.of !== BATTLE_OF) errors.push(`${entry.key}: of`)
    if (!Array.isArray(entry.options) || entry.options.length !== question.options.length) {
      errors.push(`${entry.key}: options`)
      continue
    }
    const top = Math.max(0, ...entry.options.map((option) => Number(option?.n) || 0))
    if (Number(entry.n) !== top) errors.push(`${entry.key}: n`)
    const expected = top === BATTLE_OF ? 'agreement' : 'difference'
    if (entry.status !== expected) errors.push(`${entry.key}: status`)
    if (entry.status === 'agreement' && !agreement.has(entry.key)) errors.push(`${entry.key}: agreement fehlt`)
    if (entry.status === 'difference' && !differences.has(entry.key)) errors.push(`${entry.key}: difference fehlt`)
  }
  return errors
}

// `validateProtocol` stand hier als oeffentliche Huelle um `protocolErrors` und
// hatte keinen Leser. `validateBattle` prueft das Protokoll direkt; eine zweite
// Signatur fuer dieselbe Regel ist keine Absicherung.

/**
 * Prompt fuer eine Stimme. Jede Rolle sieht das Protokoll, aber keine andere
 * Stimme. Die Stimme ist eine Empfehlung; die Entscheidung bleibt beim Nutzer.
 */
export function buildVoteMessages({ catalog, protocol, panel, rivalry = null }) {
  const system = [
    `Du bist ${panel.role} (${panel.lens}) im Team-Meeting der Factory.`,
    'Du stimmst unabhaengig ab, ob die Mission mit diesem Protokoll starten soll.',
    'Deine Stimme zaehlt im autonomen Verfahren. Der Nutzer greift nur per Stop oder Chat ein.',
    'Ein Rivalitaets-Gewicht zwischen -1 und 1 ist eine gelernte Vorannahme, kein Beleg. Pruefe die Gegenseite, aber waehle nach Evidenz.',
    'Antworte NUR mit JSON: {"vote":"approve|reject|abstain","reason":"..."}',
  ].join(' ')
  const user = JSON.stringify({
    catalogId: catalog.id,
    summary: protocol.summary,
    questions: protocol.questions.map((question) => ({
      key: question.key,
      text: question.text,
      n: question.n,
      of: question.of,
      status: question.status,
      sides: question.sides.map((side) => ({
        optionId: side.optionId,
        label: side.label,
        n: side.n,
        of: side.of,
        roles: side.roles,
      })),
    })),
    rivalry: rivalry ? {
      role: rivalry.role,
      rivalId: rivalry.rivalId,
      rivalName: rivalry.rivalName,
      questions: Object.entries(rivalry.questions || {}).map(([questionKey, entry]) => ({
        questionKey,
        rivalId: entry.rivalId,
        rivalName: entry.rivalName,
        bias: entry.bias,
        decay: entry.decay,
      })),
    } : undefined,
    question: 'Soll die Mission mit diesem Protokoll starten?',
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

function normalizeBallot(raw, panel, meta = {}) {
  const payload = parseJson(raw, `vote:${panel.role}`)
  const vote = String(payload.vote || '').toLowerCase()
  if (!VOTE_VALUES.includes(vote)) throw invalid(`vote:${panel.role}`, `vote muss ${VOTE_VALUES.join(', ')} sein`)
  return {
    role: panel.role,
    lens: panel.lens,
    vote,
    reason: clean(payload.reason, 500),
    model: meta.model || null,
    provider: meta.provider || null,
    fingerprint: meta.fingerprint || null,
  }
}

/**
 * Genau so viele Stimmen wie Panel-Sitze (BATTLE_OF), eine pro Rolle. Mehrheit gewinnt; Gleichstand ist
 * ausdruecklich ein Gleichstand und wird nicht stillschweigend aufgeloest.
 */
export function tallyVotes(ballots = []) {
  if (!Array.isArray(ballots) || ballots.length !== BATTLE_OF) {
    throw invalid('vote', `genau ${BATTLE_OF} Stimmen`)
  }
  const roles = new Set()
  let approve = 0
  let reject = 0
  let abstain = 0
  for (const ballot of ballots) {
    const role = String(ballot?.role || '')
    if (!panelEntry(role)) throw invalid('vote', `Rolle ${role || 'leer'} ist nicht im Panel`)
    if (roles.has(role)) throw invalid('vote', `Rolle ${role} doppelt`)
    roles.add(role)
    const vote = String(ballot?.vote || '').toLowerCase()
    if (!VOTE_VALUES.includes(vote)) throw invalid('vote', `Stimme ${vote || 'leer'} ungueltig`)
    if (vote === 'approve') approve += 1
    else if (vote === 'reject') reject += 1
    else abstain += 1
  }
  for (const role of panelRoles()) {
    if (!roles.has(role)) throw invalid('vote', `Rolle ${role} fehlt`)
  }
  const outcome = approve > reject ? 'approved' : reject > approve ? 'rejected' : 'tie'
  return {
    of: BATTLE_OF,
    ballots,
    approve,
    reject,
    abstain,
    outcome,
    tie: outcome === 'tie',
  }
}

export function validateVote(vote) {
  try {
    const expected = tallyVotes(vote?.ballots || [])
    const errors = []
    if (vote?.of !== BATTLE_OF) errors.push(`of muss ${BATTLE_OF} sein`)
    if (vote?.approve !== expected.approve) errors.push('approve')
    if (vote?.reject !== expected.reject) errors.push('reject')
    if (vote?.abstain !== expected.abstain) errors.push('abstain')
    if (vote?.outcome !== expected.outcome) errors.push('outcome')
    if (Boolean(vote?.tie) !== expected.tie) errors.push('tie')
    return { ok: errors.length === 0, errors }
  } catch (error) {
    return { ok: false, errors: [error.message] }
  }
}

/**
 * Baut das Battle-Objekt. Der Katalog muss freigegeben sein; Antworten und
 * Stimmen muessen vollstaendig sein. Das Ergebnis wartet auf den Nutzer.
 */
export function buildBattle({ catalog, answers, ballots, pins, missionId = null, now = null }) {
  assertCatalogApproved(catalog)
  const pinCheck = validatePins(pins)
  if (!pinCheck.ok) throw invalid('pins', pinCheck.errors[0])
  const protocol = buildProtocol(catalog, answers)
  const vote = tallyVotes(ballots)
  const matchErrors = pinMatchErrors(pins, answers, ballots)
  if (matchErrors.length) throw invalid('pins', matchErrors[0])
  const at = now || nowIso()
  return {
    version: BATTLE_VERSION,
    id: `battle_${digest(`${catalog.id}:${missionId || ''}:${at}`)}`,
    catalogId: catalog.id,
    missionId: missionId || null,
    catalog,
    pins: clone(pins),
    answers,
    protocol,
    vote,
    status: 'awaiting_approval',
    approval: null,
    createdAt: at,
  }
}

export function validateBattle(battle) {
  const errors = []
  if (!battle || typeof battle !== 'object') return { ok: false, errors: ['Battle fehlt'] }
  if (battle.version !== BATTLE_VERSION) errors.push(`version muss ${BATTLE_VERSION} sein`)
  if (!clean(battle.id, 120)) errors.push('id fehlt')
  const catalogCheck = validateCatalog(battle.catalog)
  if (!catalogCheck.ok) errors.push(`catalog: ${catalogCheck.errors[0]?.message || 'ungueltig'}`)
  if (battle.catalog?.status !== 'approved') errors.push('catalog ist nicht freigegeben')
  const answers = Array.isArray(battle.answers) ? battle.answers : []
  if (answers.length !== BATTLE_OF) errors.push(`answers muessen ${BATTLE_OF} sein`)
  const answerRoles = new Set()
  for (const answer of answers) {
    errors.push(...answerErrors(answer, battle.catalog))
    if (answer?.role) {
      if (answerRoles.has(answer.role)) errors.push(`Antwortrolle ${answer.role} doppelt`)
      answerRoles.add(answer.role)
    }
  }
  for (const role of panelRoles()) {
    if (!answerRoles.has(role)) errors.push(`Antwortrolle ${role} fehlt`)
  }
  const pinCheck = validatePins(battle.pins)
  if (!pinCheck.ok) errors.push(...pinCheck.errors)
  errors.push(...pinMatchErrors(battle.pins, answers, battle.vote?.ballots || []))
  errors.push(...protocolErrors(battle.protocol, battle.catalog))
  const voteCheck = validateVote(battle.vote)
  if (!voteCheck.ok) errors.push(...voteCheck.errors.map((error) => `vote: ${error}`))
  if (!BATTLE_STATUS.includes(battle.status)) errors.push(`status ${battle.status || 'leer'} ungueltig`)
  if (battle.status === 'approved') {
    if (battle.approval?.decision !== 'approve') errors.push('approved ohne Nutzer-Freigabe')
  } else if (battle.status === 'vetoed') {
    if (battle.approval?.decision !== 'veto') errors.push('vetoed ohne Nutzer-Veto')
  } else if (battle.approval) {
    errors.push('awaiting_approval darf keine Freigabe tragen')
  }
  return { ok: errors.length === 0, errors }
}

/**
 * Das Gate. Jeder Folgejob ruft das vor der Einreihung. Ein Veto, ein
 * ausstehender Vote oder eine fehlende Nutzer-Freigabe blockieren.
 */
export function assertBattleCleared(battle) {
  const check = validateBattle(battle)
  if (!check.ok) throw invalid('battle', check.errors[0] || 'ungueltig')
  if (battle.status !== 'approved') {
    const reason = battle.status === 'vetoed'
      ? 'Nutzer-Veto'
      : battle.vote?.outcome === 'tie' ? 'Gleichstand, Nutzer muss entscheiden' : 'Nutzer-Freigabe fehlt'
    throw Object.assign(
      new Error(`Battle nicht freigegeben: ${reason}`),
      { code: 'battle_not_cleared', feld: 'status', status: battle.status, outcome: battle.vote?.outcome || null },
    )
  }
  if (battle.approval?.decision !== 'approve') {
    throw Object.assign(
      new Error('Battle nicht freigegeben: Nutzer-Entscheidung fehlt'),
      { code: 'battle_not_cleared', feld: 'approval', status: battle.status },
    )
  }
  return true
}

/**
 * Nutzer-Freigabe. Ein klares Vote-Ergebnis `rejected` darf nur mit
 * ausdruecklichem Override und Begruendung ueberstimmt werden. Ein
 * Gleichstand geht an den Nutzer; ohne Notiz wird das festgehalten.
 */
export function approveBattle(battle, { by = 'user', at = null, override = false, note = '' } = {}) {
  const check = validateBattle(battle)
  if (!check.ok) throw invalid('battle', check.errors[0])
  if (battle.status === 'vetoed') {
    throw Object.assign(new Error('Battle ist vetoed; erst wieder oeffnen'), { code: 'battle_vetoed', feld: 'status' })
  }
  if (battle.status === 'approved') return clone(battle)
  const reason = clean(note, 500)
  if (battle.vote?.outcome === 'rejected') {
    if (!override) {
      throw Object.assign(
        new Error('Vote hat abgelehnt; Freigabe braucht override und Begruendung'),
        { code: 'battle_rejected', feld: 'vote' },
      )
    }
    if (!reason) throw badRequest('Override braucht eine Begruendung')
  }
  const next = clone(battle)
  next.status = 'approved'
  next.approval = {
    decision: 'approve',
    by: clean(by, 80) || 'user',
    at: at || nowIso(),
    note: reason || (battle.vote?.outcome === 'tie' ? 'Gleichstand vom Nutzer entschieden' : ''),
    override: Boolean(override && battle.vote?.outcome === 'rejected'),
  }
  return next
}

/**
 * Nutzer-Veto. Es gilt auch gegen ein zustimmendes Vote und gegen eine bereits
 * erteilte Freigabe.
 */
export function vetoBattle(battle, { by = 'user', at = null, note = '' } = {}) {
  const check = validateBattle(battle)
  if (!check.ok) throw invalid('battle', check.errors[0])
  if (battle.status === 'vetoed') return clone(battle)
  const next = clone(battle)
  next.status = 'vetoed'
  next.approval = {
    decision: 'veto',
    by: clean(by, 80) || 'user',
    at: at || nowIso(),
    note: clean(note, 500),
    override: false,
  }
  return next
}

/**
 * Eine Entscheidung zuruecknehmen. Das Gate schliesst sofort wieder.
 */
export function reopenBattle(battle) {
  const check = validateBattle(battle)
  if (!check.ok) throw invalid('battle', check.errors[0])
  const next = clone(battle)
  next.status = 'awaiting_approval'
  next.approval = null
  return next
}

/** Fuenf Antworten, Overlay, fuenf Stimmen — Entwurf, kein Job wird eingeordnet. */
export async function runBattle({ catalog, pins = null, missionId = null, deps = {} } = {}) {
  assertCatalogApproved(catalog)
  const chatFn = deps.chat || (await import('../llm.mjs')).chat
  const config = deps.config || (await import('../store.mjs')).config
  const traceFn = deps.trace || (await import('../trace.mjs')).trace
  const relation = deps.rivalryBiasFor && deps.rivalryActorForPin
    ? null
    : await import('../relation.mjs')
  const biasFn = deps.rivalryBiasFor || relation.rivalryBiasFor
  const actorFn = deps.rivalryActorForPin || relation.rivalryActorForPin
  const questions = battleQuestions(catalog)
  const rivalries = new Map()
  const plan = pins ? { pins } : await planBattlePins({ catalog, config, deps })
  const pinCheck = validatePins(plan.pins)
  if (!pinCheck.ok) throw invalid('pins', pinCheck.errors[0])
  const pinByRole = new Map(plan.pins.map((pin) => [pin.role, pin]))
  const answers = await Promise.all(BATTLE_PANEL.map(async (panel) => {
    const pin = pinByRole.get(panel.role)
    if (!pin) throw invalid('pins', `Pin fuer ${panel.role} fehlt`)
    try {
      const actorId = actorFn({ role: panel.role, provider: pin.provider, model: pin.model })
      const rivalry = battleRivalryFor({ role: panel.role, questions, actorId, biasFn })
      rivalries.set(panel.role, rivalry)
      const { messages } = buildAnswerMessages({ catalog, panel, rivalry })
      const response = await withBattleSlot(pin, traceFn, missionId, () => chatFn({
        config, messages, routes: [routeForPin(pin)], role: panel.role, maxSteps: 0,
        limitRpm: Number(config.rpmLimit || 0), jobId: deps.jobId || null, sessionId: deps.sessionId || null,
      }))
      return normalizeAnswer(response?.content, panel, catalog, { model: pin.model, provider: pin.provider, fingerprint: pin.fingerprint })
    } catch (error) {
      // Ein Modellfehler toetet die Runde nicht: Enthaltung (failed) statt Abbruch.
      return {
        role: panel.role, lens: panel.lens, selections: [], note: '', evidence: '', confidence: null,
        model: pin.model, provider: pin.provider, fingerprint: pin.fingerprint, failed: true, error: String(error?.message || error).slice(0, 300),
      }
    }
  }))
  const protocol = buildProtocol(catalog, answers)
  const ballots = await Promise.all(BATTLE_PANEL.map(async (panel) => {
    const pin = pinByRole.get(panel.role)
    if (!pin) throw invalid('pins', `Pin fuer ${panel.role} fehlt`)
    try {
      const rivalry = rivalries.get(panel.role) || null
      const { messages } = buildVoteMessages({ catalog, protocol, panel, rivalry })
      const response = await withBattleSlot(pin, traceFn, missionId, () => chatFn({
        config, messages, routes: [routeForPin(pin)], role: panel.role, maxSteps: 0,
        limitRpm: Number(config.rpmLimit || 0), jobId: deps.jobId || null, sessionId: deps.sessionId || null,
      }))
      return normalizeBallot(response?.content, panel, { model: pin.model, provider: pin.provider, fingerprint: pin.fingerprint })
    } catch (error) {
      // Fehlgeschlagene Stimme = Enthaltung mit Fehlertext, kein Abbruch.
      return {
        role: panel.role, lens: panel.lens, vote: 'abstain', reason: `Modellfehler: ${String(error?.message || error).slice(0, 460)}`,
        model: pin.model, provider: pin.provider, fingerprint: pin.fingerprint,
      }
    }
  }))
  const battle = buildBattle({ catalog, answers, ballots, pins: plan.pins, missionId })
  await traceFn('battle.complete', {
    battleId: battle.id,
    catalogId: catalog.id,
    missionId: missionId || null,
    answers: answers.length,
    votes: ballots.length,
    outcome: battle.vote.outcome,
    fingerprints: plan.pins.map((pin) => pin.fingerprint),
  })
  return { battle, answerCalls: answers.length, voteCalls: ballots.length }
}

/**
 * Job-Spec fuer den optionalen Missionsstart. Der Job traegt den freigegebenen
 * Katalog im Kontext; der Battle-Runner liest ihn dort.
 */
export function buildTeamMeetingJob({
  catalog,
  pins,
  missionId = null,
  revision = null,
  sessionId = null,
  workspace = '',
  parentId = null,
  acceptance = '',
  now = null,
} = {}) {
  assertCatalogApproved(catalog)
  const pinCheck = validatePins(pins)
  if (!pinCheck.ok) throw invalid('pins', pinCheck.errors[0])
  const questions = battleQuestions(catalog)
  // Nie ein leerer Auftrag: der Job traegt die Abnahme aus dem Katalog. Ein
  // direkter Aufruf ohne Text bekommt die pruefbare Battle-Abnahme, nicht ''.
  const jobAcceptance = String(acceptance || '').trim()
    || `Battle-Protokoll mit ${questions.length} Fragen, fuenf Antworten und fuenf Stimmen; Nutzer-Freigabe offen.`
  const task = [
    'Team-Meeting als Missionsstart.',
    `Freigegebener Fragenkatalog ${catalog.id} mit ${questions.length} Fragen; fuenf Modelle gepinnt.`,
    'Fuenf unabhaengige Antworten, Overlay-Protokoll mit n/5 und Differenzen, Vote mit fuenf Stimmen.',
    'Kein Folgejob ohne Nutzer-Freigabe.',
  ].join(' ')
  // Kein stilles Kuerzen: ein abgeschnittener Pin waere kein Pin mehr. Die
  // Queue prueft die 20k-Grenze und weist den Job sichtbar ab.
  const context = JSON.stringify({
    battle: {
      catalogId: catalog.id,
      catalog,
      panel: panelRoles(),
      approvalRequired: true,
      pins,
      fingerprints: pins.map((pin) => pin.fingerprint),
    },
  })
  return {
    role: 'thinker',
    task,
    context,
    jobKind: 'team_meeting',
    missionId,
    revision,
    sessionId,
    workspace,
    parentId,
    acceptance: jobAcceptance,
    createdAt: now || nowIso(),
  }
}

/**
 * Reiht den Team-Meeting-Job ein. `deps.enqueue` erwartet eine Batch-Funktion
 * wie `enqueueBatch(inputs)`; ohne Injektion wird die echte Queue benutzt.
 */
export async function enqueueTeamMeeting(args = {}, { enqueue: enqueueFn = null } = {}) {
  const { pins = null, deps = {}, config = {}, ...rest } = args
  const plan = pins ? { pins } : await planBattlePins({ catalog: rest.catalog, config, deps })
  const job = buildTeamMeetingJob({ ...rest, pins: plan.pins })
  const enqueueBatchFn = enqueueFn || (await import('../job-queue.mjs')).enqueueBatch
  const stored = await enqueueBatchFn([job])
  return stored?.[0] || null
}

/**
 * Das einzige Tor fuer Folgejobs. `deps.enqueue` erwartet `enqueueBatch`.
 * Ohne Freigabe wird die Queue nie aufgerufen; der Test pinnt genau das.
 */
export async function releaseBattleJobs(battle, jobs, { enqueue: enqueueFn = null } = {}) {
  assertBattleCleared(battle)
  // Ein Funktionsargument ist der Missionspfad: die Funktion darf erst nach
  // dem Gate laufen. So bleibt `releaseBattleJobs` die einzige Tuer fuer
  // Folgearbeit, auch wenn der Folgejob aus einer Stufe entsteht.
  if (typeof jobs === 'function') return jobs()
  const list = Array.isArray(jobs) ? jobs : [jobs]
  if (!list.length) throw badRequest('Keine Folgejobs')
  const enqueueBatchFn = enqueueFn || (await import('../job-queue.mjs')).enqueueBatch
  return enqueueBatchFn(list)
}

// Das Battle erreicht die Oberflaeche als Objekt (`battle-store.mjs`); eine
// Serialisierung mit eigener Validierung daneben hatte keinen Leser.
export function parseBattle(raw) {
  const parsed = parseJson(raw, 'battle.json')
  const check = validateBattle(parsed)
  if (!check.ok) throw invalid('battle', check.errors[0])
  return parsed
}
