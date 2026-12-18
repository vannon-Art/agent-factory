// Normalizer fuer Routine-Entwuerfe: Prompt-Bausteine, Skill-Bausteine und
// Intents werden getrennt validiert; Fehler tragen einen klaren Code.
const KEBAB = /^[a-z0-9][a-z0-9-]*$/
const ROLE = /^(?:\*|[a-z0-9][a-z0-9-]*)$/

function fail(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value) => (typeof value === 'string' ? value.trim() : '')

function weightOf(value, code) {
  const weight = value === undefined || value === null ? 1 : value
  if (!Number.isInteger(weight) || weight < 1 || weight > 10) {
    throw fail(code, 'weight muss eine ganze Zahl von 1 bis 10 sein')
  }
  return weight
}

function listOf(value, field, code) {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) throw fail(code, `${field} muss ein Array sein`)
  const seen = new Set()
  const out = []
  for (const entry of value) {
    if (typeof entry !== 'string') throw fail(code, `${field} enthaelt keinen Text`)
    const clean = entry.trim().toLowerCase()
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    out.push(clean)
  }
  return out
}

export function normalizePromptBlockDraft(draft) {
  const code = 'prompt_block_invalid'
  if (!isObject(draft)) throw fail(code, 'Prompt-Baustein muss ein Objekt sein')
  const role = text(draft.role).toLowerCase()
  const part = text(draft.part).toLowerCase()
  const title = text(draft.title)
  const body = text(draft.body)
  if (!ROLE.test(role)) throw fail(code, 'role ist ungueltig')
  if (!KEBAB.test(part)) throw fail(code, 'part ist ungueltig')
  if (!title || title.length > 120) throw fail(code, 'title fehlt oder ist zu lang')
  if (!body || body.length > 2000) throw fail(code, 'body fehlt oder ist zu lang')
  return { role, part, title, body, weight: weightOf(draft.weight, code) }
}

export function normalizeSkillBlockDraft(draft) {
  const code = 'skill_block_invalid'
  if (!isObject(draft)) throw fail(code, 'Skill-Baustein muss ein Objekt sein')
  const skillId = text(draft.skillId).toLowerCase()
  const title = text(draft.title)
  const body = text(draft.body)
  if (!KEBAB.test(skillId)) throw fail(code, 'skillId ist ungueltig')
  if (!title || title.length > 120) throw fail(code, 'title fehlt oder ist zu lang')
  if (!body || body.length > 2000) throw fail(code, 'body fehlt oder ist zu lang')
  return {
    skillId, title, body,
    roles: listOf(draft.roles, 'roles', code),
    stages: listOf(draft.stages, 'stages', code),
    weight: weightOf(draft.weight, code),
  }
}

export function normalizeIntentDraft(draft) {
  const code = 'intent_invalid'
  if (!isObject(draft)) throw fail(code, 'Intent muss ein Objekt sein')
  const id = text(draft.id).toLowerCase()
  const title = text(draft.title)
  if (!KEBAB.test(id)) throw fail(code, 'id ist ungueltig')
  if (!title || title.length > 120) throw fail(code, 'title fehlt oder ist zu lang')
  const rationale = draft.rationale === undefined || draft.rationale === null ? '' : draft.rationale
  if (typeof rationale !== 'string' || rationale.trim().length > 500) {
    throw fail(code, 'rationale ist ungueltig')
  }
  const field = (value) => text(value).toLowerCase()
  return {
    id, title,
    role: field(draft.role),
    stage: field(draft.stage),
    skillId: field(draft.skillId),
    part: field(draft.part),
    weight: weightOf(draft.weight, code),
    rationale: rationale.trim(),
  }
}
