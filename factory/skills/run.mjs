// EIN Validator-Runner: prueft ein Ergebnis gegen die deklarativen Pruefer der
// gewaehlten Skills und liefert Befunde zurueck. Unbekannte Pruefertypen und
// fehlende Custom-Funktionen sind Befunde, kein stilles Uebergehen.
export const VALIDATOR_TYPES = Object.freeze(['requires_fields', 'non_empty_array', 'one_of', 'custom'])

function getPath(output, field) {
  let current = output
  for (const part of String(field).split('.')) {
    if (current === null || typeof current !== 'object') return undefined
    current = current[part]
  }
  return current
}

function isMissing(value) {
  if (value === null || typeof value === 'undefined') return true
  return typeof value === 'string' && value.trim() === ''
}

function finding(skillId, validator, code, detail) {
  return { skill: skillId, validator, code, detail: String(detail ?? '') }
}

function customFindings(skillId, validator, output, custom) {
  const id = String(validator.id ?? '').trim()
  const fn = id ? custom[id] : null
  if (typeof fn !== 'function') {
    return [finding(skillId, 'custom', 'custom_missing', id || '(leer)')]
  }
  try {
    const result = fn(output)
    if (result === true || result === null || typeof result === 'undefined') return []
    if (typeof result === 'string') return [finding(skillId, 'custom', 'custom_failed', result)]
    if (result && typeof result === 'object' && result.ok === true) return []
    const detail = result && typeof result === 'object' && result.detail ? result.detail : 'custom validator lehnte ab'
    return [finding(skillId, 'custom', 'custom_failed', detail)]
  } catch (error) {
    return [finding(skillId, 'custom', 'custom_failed', error?.message ?? String(error))]
  }
}

function checkValidator(skillId, validator, output, custom) {
  switch (validator.type) {
    case 'requires_fields': {
      const fields = Array.isArray(validator.fields) ? validator.fields : []
      return fields.filter((field) => isMissing(getPath(output, field)))
        .map((field) => finding(skillId, 'requires_fields', 'field_missing', field))
    }
    case 'non_empty_array': {
      const value = getPath(output, validator.field)
      if (Array.isArray(value) && value.length > 0) return []
      return [finding(skillId, 'non_empty_array', 'array_not_empty', validator.field)]
    }
    case 'one_of': {
      const value = getPath(output, validator.field)
      const values = Array.isArray(validator.values) ? validator.values : []
      if (values.includes(value)) return []
      return [finding(skillId, 'one_of', 'value_not_allowed', `${validator.field}=${String(value)}`)]
    }
    case 'custom':
      return customFindings(skillId, validator, output, custom)
    default:
      return [finding(skillId, validator.type, 'validator_unknown', validator.type)]
  }
}

export function runValidators(skills, output, options = {}) {
  const list = Array.isArray(skills) ? skills : skills ? [skills] : []
  const custom = options?.custom && typeof options.custom === 'object' ? options.custom : {}
  const findings = []
  if (!output || typeof output !== 'object' || Array.isArray(output)) {
    findings.push(finding(list[0]?.id ?? null, 'output', 'output_invalid', 'Ergebnis ist kein Objekt'))
    return { ok: false, findings }
  }
  for (const skill of list) {
    const validators = Array.isArray(skill.validators) ? skill.validators : []
    for (const validator of validators) {
      findings.push(...checkValidator(skill.id, validator, output, custom))
    }
  }
  return { ok: findings.length === 0, findings }
}
