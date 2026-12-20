// Wirkungsbeleg fuer Reparaturjobs: Vorher muss der Fehler belegt sein, nachher
// muss der Lauf gruen sein oder typisiert abgelehnt werden, und der Fall muss
// als Regressionstest im Workspace liegen. Ohne das kein complete.
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const text = (value) => (typeof value === 'string' ? value.trim() : '')
const push = (errors, code, field, message) => errors.push({ code, field, message })
const TYPED_CODES = new Set(['role_invalid', 'contract_invalid', 'delegation_invalid'])

export function validRegressionPath(regressionTest) {
  const path = text(regressionTest).replace(/\\/g, '/')
  if (!path || path.startsWith('/') || path.includes('..') || path.includes('\0')) return false
  return /^tests\/[A-Za-z0-9][A-Za-z0-9._/-]*\.(?:mjs|js)$/.test(path)
}

export function validateReproduction(reproduction, { files = null } = {}) {
  const errors = []
  if (!isObject(reproduction)) {
    push(errors, 'reproduction_missing', 'reproduction', 'Reproduktionsfall fehlt.')
    return { ok: false, errors }
  }
  if (!text(reproduction.errorType)) push(errors, 'reproduction_invalid', 'errorType', 'errorType fehlt')
  const before = reproduction.before
  if (!isObject(before)) {
    push(errors, 'reproduction_invalid', 'before', 'before fehlt')
  } else {
    const beforeCode = text(before.code)
    const failed = before.ok === false
      || (Number.isInteger(before.exitCode) && before.exitCode !== 0)
      || ['failed', 'blocked'].includes(text(before.status))
      || TYPED_CODES.has(beforeCode)
    if (!failed) push(errors, 'reproduction_before_not_failed', 'before', 'Vorher-Beleg zeigt keinen Fehler')
  }
  const after = reproduction.after
  if (!isObject(after)) {
    push(errors, 'reproduction_invalid', 'after', 'after fehlt')
  } else {
    const afterCode = text(after.code)
    const green = after.ok === true && (after.exitCode === undefined || after.exitCode === null || after.exitCode === 0)
    const rejected = (after.rejected === true || TYPED_CODES.has(afterCode)) && Boolean(afterCode)
    if (!green && !rejected) push(errors, 'reproduction_after_unproven', 'after', 'Nachher-Beleg ist weder gruen noch typisiert abgelehnt')
  }
  if (reproduction.passed !== true) push(errors, 'reproduction_invalid', 'passed', 'passed muss true sein')
  const regressionTest = text(reproduction.regressionTest)
  if (!validRegressionPath(regressionTest)) {
    push(errors, 'reproduction_regression_missing', 'regressionTest', 'regressionTest muss ein gespeicherter Test unter tests/ sein')
  } else if (files && typeof files === 'object') {
    const content = files[regressionTest.replace(/\\/g, '/')]
    if (typeof content !== 'string' || !content.trim()) {
      push(errors, 'reproduction_regression_missing', 'regressionTest', `Regressionstest ${regressionTest} fehlt im Workspace`)
    }
  }
  return { ok: errors.length === 0, errors }
}
