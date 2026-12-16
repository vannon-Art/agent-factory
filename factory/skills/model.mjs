// EIN Skill-Modell fuer die ganze Engine. Jede Quelle (Markdown-Bibliothek,
// programmatisches Builtin, spaeter Paket oder gelernt) wird hier auf dieselbe
// Form normalisiert, damit Auswahl, Pruefung und Fortschritt an derselben ID
// haengen und nicht an vier verschiedenen Darstellungen.

export const SKILL_SOURCES = Object.freeze(['builtin', 'markdown', 'package', 'learned'])

const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/

/** Benannter Fehler der Engine: Code + Meldung, nie ein stilles undefined. */
export class SkillError extends Error {
  constructor(message, code = 'skill_error') {
    super(message)
    this.name = 'SkillError'
    this.code = code
  }
}

/**
 * `skill/paths-only.md`, `factory/skill/paths-only.md`, `paths-only.md`,
 * `factory-daemon/SKILL.md` und `paths-only` ergeben dieselbe ID.
 */
export function normalizeSkillId(ref) {
  const raw = String(ref ?? '').trim().replace(/\\/g, '/')
  if (!raw) throw new SkillError('Skill-Referenz ist leer', 'skill_id_empty')
  if (raw.startsWith('/') || raw.includes('..') || raw.includes('\0')) {
    throw new SkillError(`ungueltige Skill-Referenz: ${ref}`, 'skill_id_invalid')
  }
  const withoutPrefix = raw.replace(/^(?:factory\/)?skill\//i, '')
  const segments = withoutPrefix.split('/').filter(Boolean)
  if (!segments.length) throw new SkillError('Skill-Referenz ist leer', 'skill_id_empty')
  let id = segments[segments.length - 1].replace(/\.md$/i, '').toLowerCase()
  // `factory-daemon/SKILL.md`: der Ordnername ist die ID.
  if (id === 'skill' && segments.length >= 2) id = segments[segments.length - 2].toLowerCase()
  if (!ID_PATTERN.test(id)) throw new SkillError(`ungueltige Skill-ID: ${ref}`, 'skill_id_invalid')
  return id
}

function cleanList(value, { lower = false } = {}) {
  if (typeof value === 'undefined' || value === null) return []
  if (!Array.isArray(value)) throw new SkillError('Liste erwartet (Array)', 'skill_list_invalid')
  const seen = new Set()
  const out = []
  for (const entry of value) {
    if (typeof entry !== 'string') throw new SkillError('Listeneintrag muss Text sein', 'skill_list_invalid')
    const text = lower ? entry.trim().toLowerCase() : entry.trim()
    if (!text || seen.has(text)) continue
    seen.add(text)
    out.push(text)
  }
  return out
}

export function normalizeTriggers(triggers = {}) {
  if (triggers === null || typeof triggers !== 'object' || Array.isArray(triggers)) {
    throw new SkillError('triggers muss ein Objekt sein', 'skill_triggers_invalid')
  }
  return {
    roles: cleanList(triggers.roles, { lower: true }),
    keywords: cleanList(triggers.keywords, { lower: true }),
    stages: cleanList(triggers.stages, { lower: true }),
  }
}

export function normalizeValidators(validators = []) {
  if (!Array.isArray(validators)) throw new SkillError('validators muss ein Array sein', 'skill_validators_invalid')
  return validators.map((validator) => {
    if (!validator || typeof validator !== 'object' || Array.isArray(validator)) {
      throw new SkillError('validator muss ein Objekt sein', 'skill_validator_invalid')
    }
    if (typeof validator.type !== 'string' || !validator.type.trim()) {
      throw new SkillError('validator.type fehlt', 'skill_validator_invalid')
    }
    return { ...validator, type: validator.type.trim().toLowerCase() }
  })
}

export function normalizeProgression(progression) {
  const source = progression ?? {}
  if (typeof source !== 'object' || Array.isArray(source)) {
    throw new SkillError('progression muss ein Objekt sein', 'skill_progression_invalid')
  }
  const xp = source.xp ?? 0
  const level = source.level ?? 1
  if (!Number.isInteger(xp) || xp < 0) {
    throw new SkillError('progression.xp muss eine ganze Zahl >= 0 sein', 'skill_progression_invalid')
  }
  if (!Number.isInteger(level) || level < 1) {
    throw new SkillError('progression.level muss eine ganze Zahl >= 1 sein', 'skill_progression_invalid')
  }
  return { xp, level }
}

function textField(value, field, id) {
  if (typeof value === 'undefined' || value === null) return ''
  if (typeof value !== 'string') throw new SkillError(`Skill ${id}: ${field} muss Text sein`, 'skill_field_invalid')
  return value
}

/** Normalisiert und validiert einen Skill; wirft SkillError mit klarem Grund. */
export function normalizeSkill(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new SkillError('Skill muss ein Objekt sein', 'skill_invalid')
  }
  const id = normalizeSkillId(input.id)
  if (typeof input.name !== 'string' || !input.name.trim()) {
    throw new SkillError(`Skill ${id}: name fehlt`, 'skill_name_missing')
  }
  const source = String(input.source ?? '').trim().toLowerCase()
  if (!SKILL_SOURCES.includes(source)) {
    throw new SkillError(`Skill ${id}: unbekannte Quelle ${input.source ?? '(leer)'}`, 'skill_source_invalid')
  }
  let steps = []
  if (typeof input.steps !== 'undefined' && input.steps !== null) {
    if (!Array.isArray(input.steps)) throw new SkillError(`Skill ${id}: steps muss ein Array sein`, 'skill_steps_invalid')
    steps = cleanList(input.steps)
  }
  return {
    id,
    name: input.name.trim(),
    description: textField(input.description, 'description', id),
    source,
    guidance: textField(input.guidance, 'guidance', id),
    triggers: normalizeTriggers(input.triggers),
    validators: normalizeValidators(input.validators),
    steps,
    progression: normalizeProgression(input.progression),
  }
}
