// Normalizer fuer Routine-Entwuerfe: Prompt-Bausteine, Skill-Bausteine und
// Intents werden getrennt validiert; Fehler tragen einen klaren Code. Rollen
// muessen in der einen Whitelist stehen, sonst wird Phase 2 typisiert abgelehnt.
import { isWhitelistedRole } from '../core/roles.mjs'
const KEBAB = /^[a-z0-9][a-z0-9-]*$/
const ROLE = /^(?:\*|[a-z0-9][a-z0-9-]*)$/
export const MAX_TITLE_CHARS = 120
export const MAX_BODY_CHARS = 2000
export const MAX_RATIONALE_CHARS = 500

function fail(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value) => (typeof value === 'string' ? value.trim() : '')
const ROLE_SPLIT = /[|,;/]+/

// Modelle schreiben Rollen gern als Auswahlliste ("editor|*|...", "editor, red-team")
// oder lassen sie leer. Die Runtime repariert das auf eine gueltige Rolle:
// leer wird "*", sonst gilt der erste gueltige Treffer; bleibt keiner uebrig,
// ist der Entwurf ungueltig.
export function normalizeDraftRole(value) {
  const raw = text(value).toLowerCase()
  if (!raw) return '*'
  if (ROLE.test(raw)) return raw
  return raw.split(ROLE_SPLIT).map((part) => part.trim()).filter(Boolean).find((part) => ROLE.test(part)) || ''
}

function roleListOf(value, field, code) {
  const seen = new Set()
  const out = []
  for (const entry of listOf(value, field, code)) {
    const role = normalizeDraftRole(entry)
    if (!ROLE.test(role) || seen.has(role)) continue
    seen.add(role)
    out.push(role)
  }
  return out
}
// Ueberlange Texte werden gekuerzt statt den ganzen Routine-Lauf zu beenden:
// ein zu langer Block ist ein Entwurfsfehler, kein Grund, alles wegzuwerfen.
export const clampText = (value, max) => {
  const clean = text(value)
  return clean.length > max ? clean.slice(0, max).trimEnd() : clean
}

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
  const role = normalizeDraftRole(draft.role)
  const part = text(draft.part).toLowerCase()
  const title = clampText(draft.title, MAX_TITLE_CHARS)
  const body = clampText(draft.body, MAX_BODY_CHARS)
  if (!ROLE.test(role)) throw fail(code, 'role ist ungueltig')
  if (role !== '*' && !isWhitelistedRole(role)) throw fail('role_invalid', `Rolle nicht in der Whitelist: ${role}`)
  if (!KEBAB.test(part)) throw fail(code, 'part ist ungueltig')
  if (!title) throw fail(code, 'title fehlt')
  if (!body) throw fail(code, 'body fehlt')
  return { role, part, title, body, weight: weightOf(draft.weight, code) }
}

export function normalizeSkillBlockDraft(draft) {
  const code = 'skill_block_invalid'
  if (!isObject(draft)) throw fail(code, 'Skill-Baustein muss ein Objekt sein')
  const skillId = text(draft.skillId).toLowerCase()
  const title = clampText(draft.title, MAX_TITLE_CHARS)
  const body = clampText(draft.body, MAX_BODY_CHARS)
  if (!KEBAB.test(skillId)) throw fail(code, 'skillId ist ungueltig')
  if (!title) throw fail(code, 'title fehlt')
  if (!body) throw fail(code, 'body fehlt')
  const roles = roleListOf(draft.roles, 'roles', code)
  const invalid = roles.find((role) => !isWhitelistedRole(role))
  if (invalid) throw fail('role_invalid', `Rolle nicht in der Whitelist: ${invalid}`)
  return {
    skillId, title, body, roles,
    stages: listOf(draft.stages, 'stages', code),
    weight: weightOf(draft.weight, code),
  }
}

export function normalizeIntentDraft(draft) {
  const code = 'intent_invalid'
  if (!isObject(draft)) throw fail(code, 'Intent muss ein Objekt sein')
  const id = text(draft.id).toLowerCase()
  const title = clampText(draft.title, MAX_TITLE_CHARS)
  if (!KEBAB.test(id)) throw fail(code, 'id ist ungueltig')
  if (!title) throw fail(code, 'title fehlt')
  const rationaleRaw = draft.rationale === undefined || draft.rationale === null ? '' : draft.rationale
  if (typeof rationaleRaw !== 'string') throw fail(code, 'rationale ist ungueltig')
  const rationale = clampText(rationaleRaw, MAX_RATIONALE_CHARS)
  const field = (value) => text(value).toLowerCase()
  const role = field(draft.role)
  if (role && !isWhitelistedRole(role)) throw fail('role_invalid', `Rolle nicht in der Whitelist: ${role}`)
  return {
    id, title,
    role,
    stage: field(draft.stage),
    skillId: field(draft.skillId),
    part: field(draft.part),
    weight: weightOf(draft.weight, code),
    rationale,
  }
}
