import { reviewIndependenceProblem } from './review-independence.mjs'

// Ergebnisvertrag: was ein Job abliefern muss, bevor er als fertig gilt.
// Gesammelt werden alle Fehler mit Code und Feld, damit der Aufrufer genau
// reparieren kann. Das Schema orientiert sich an `factory/contracts/output.json`,
// ist aber eine eigene, schlanke Regel ohne Fremdlibs.

export const ALLOWED_STATUS = Object.freeze([
  'complete', 'complete_with_warnings', 'partial', 'blocked', 'invalid_input', 'invalid_output',
])
export const BOARD_STATES = Object.freeze(['working', 'idle', 'blocked', 'done'])
export const VERDICTS = Object.freeze(['pass', 'pass_with_notes', 'block'])
export const FINDING_ROLES = Object.freeze(['red-team', 'crosscheck', 'evil-twin'])

const ROLE_FIELDS = Object.freeze({
  orchestrator: ['scope', 'acceptance'],
  'department-manager': ['scope', 'acceptance'],
  'team-lead': ['scope', 'acceptance'],
  thinker: ['scope', 'acceptance'],
  atomizer: ['scope', 'acceptance'],
})

const PLAN_STEP_FIELDS = ['id', 'title', 'purpose', 'expected_result', 'acceptance']
export const PLAN_FIELDS = Object.freeze(['steps', 'tests', 'chain'])
export const CHAIN_FIELDS = Object.freeze(['role', 'perspective', 'contribution'])
export const DELEGATION_LIMIT = 8
const findingRoles = new Set(FINDING_ROLES)
const allowedStatus = new Set(ALLOWED_STATUS)
const boardStates = new Set(BOARD_STATES)
const verdicts = new Set(VERDICTS)

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isText = (value) => typeof value === 'string' && value.trim().length > 0
const push = (errors, code, field, message) => { errors.push({ code, field, message }) }

function checkIdentity(contract, options, errors) {
  if (!isText(contract.role)) {
    push(errors, 'role_missing', 'role', 'role fehlt')
  } else {
    if (options.role && contract.role !== options.role) {
      push(errors, 'role_mismatch', 'role', `role ist "${contract.role}", erwartet "${options.role}"`)
    }
    if (Array.isArray(options.knownRoles) && !options.knownRoles.includes(contract.role)) {
      push(errors, 'role_unknown', 'role', `Rolle unbekannt: "${contract.role}"`)
    }
  }
  if (!allowedStatus.has(contract.status)) {
    push(errors, 'status_invalid', 'status', `status ungueltig: ${JSON.stringify(contract.status)}`)
  }
  if (!isText(contract.summary)) push(errors, 'summary_missing', 'summary', 'summary fehlt')
  if (!Array.isArray(contract.evidence)) {
    push(errors, 'evidence_invalid', 'evidence', 'evidence muss ein Array sein')
  } else {
    contract.evidence.forEach((entry, index) => {
      const valid = isText(entry) || (isObject(entry) && Object.keys(entry).length > 0)
      if (!valid) push(errors, 'evidence_invalid', `evidence[${index}]`, 'Beleg ist leer oder falsch')
    })
  }
}

function checkBoard(board, errors) {
  if (!isObject(board)) {
    push(errors, 'board_missing', 'board', 'board fehlt')
    return
  }
  if (!boardStates.has(board.state)) push(errors, 'board_state_invalid', 'board.state', `board.state ungueltig: ${JSON.stringify(board.state)}`)
  if (!isText(board.summary)) push(errors, 'board_summary_missing', 'board.summary', 'board.summary fehlt')
  for (const key of ['openTasks', 'knownIssues', 'checked']) {
    if (!Array.isArray(board[key])) push(errors, `board_${key}_invalid`, `board.${key}`, `board.${key} muss ein Array sein`)
  }
  if (typeof board.handoff !== 'string') push(errors, 'board_handoff_missing', 'board.handoff', 'board.handoff fehlt')
}

function checkStatusDetails(contract, errors) {
  if (contract.status === 'partial' && !isText(contract.missingInput)) {
    push(errors, 'missing_input_required', 'missingInput', 'partial braucht missingInput')
  }
  if (contract.status === 'blocked' && !isText(contract.blockedReason)) {
    push(errors, 'blocked_reason_required', 'blockedReason', 'blocked braucht blockedReason')
  }
  if ((contract.status === 'invalid_input' || contract.status === 'invalid_output') && !isText(contract.reason)) {
    push(errors, 'reason_required', 'reason', `${contract.status} braucht reason`)
  }
}

function checkRoleFields(contract, errors) {
  const role = String(contract.role ?? '')
  for (const field of ROLE_FIELDS[role] || []) {
    if (!isText(contract[field])) push(errors, 'role_field_missing', field, `${role} braucht ${field}`)
  }
  if (!findingRoles.has(role)) return
  if (!verdicts.has(contract.verdict)) push(errors, 'verdict_invalid', 'verdict', `verdict ungueltig: ${JSON.stringify(contract.verdict)}`)
  if (!Array.isArray(contract.findings)) {
    push(errors, 'findings_invalid', 'findings', 'findings muss ein Array sein')
    return
  }
  contract.findings.forEach((finding, index) => {
    if (!isObject(finding) || !isText(finding.problem)) {
      push(errors, 'finding_problem_missing', `findings[${index}].problem`, 'finding.problem fehlt')
    }
  })
}

// changeReasons ist optional, aber wenn es da ist, muss jede Begruendung ein
// nicht-leerer Text sein; stille Standardtexte erfindet die Lieferung nicht.
function checkChangeReasons(contract, errors) {
  if (contract.changeReasons === undefined) return
  if (!isObject(contract.changeReasons)) {
    push(errors, 'change_reasons_invalid', 'changeReasons', 'changeReasons muss ein Objekt { "<pfad>": "<begruendung>" } sein')
    return
  }
  for (const [file, reason] of Object.entries(contract.changeReasons)) {
    if (!isText(file) || !isText(reason)) {
      push(errors, 'change_reasons_invalid', `changeReasons.${file}`, `Begruendung fehlt fuer ${file || '(leerer Pfad)'}`)
    }
  }
}

// Kahn-Algorithmus: bleibt ein Schritt uebrig, zeigt eine Abhaengigkeit im Kreis.
function hasCycle(steps) {
  const indegree = new Map(steps.map((step) => [step.id, 0]))
  const dependents = new Map(steps.map((step) => [step.id, []]))
  for (const step of steps) {
    for (const dep of step.depends_on) {
      if (!indegree.has(dep)) continue
      indegree.set(step.id, indegree.get(step.id) + 1)
      dependents.get(dep).push(step.id)
    }
  }
  const queue = [...indegree.entries()].filter(([, count]) => count === 0).map(([id]) => id)
  let seen = 0
  while (queue.length) {
    const id = queue.shift()
    seen += 1
    for (const next of dependents.get(id)) {
      indegree.set(next, indegree.get(next) - 1)
      if (indegree.get(next) === 0) queue.push(next)
    }
  }
  return seen !== steps.length
}

function checkPlanTests(tests, errors) {
  if (!Array.isArray(tests) || tests.length === 0) {
    push(errors, 'plan_tests_missing', 'plan.tests', 'plan.tests braucht mindestens einen Testfall')
    return
  }
  tests.forEach((entry, index) => {
    const validText = isText(entry)
    const validObject = isObject(entry) && ['name', 'description', 'expect', 'expected'].some((key) => isText(entry[key]))
    if (!validText && !validObject) push(errors, 'plan_tests_invalid', `plan.tests[${index}]`, 'Testfall braucht Text oder name/description/expect')
  })
}

// Planungskette statt Verdikt: kreative Vorarbeit aus verschiedenen
// Perspektiven; der Ergebnisvertrag ist ihr letzter Schritt.
function checkPlanChain(chain, errors) {
  if (!Array.isArray(chain) || chain.length === 0) {
    push(errors, 'plan_chain_missing', 'plan.chain', 'plan.chain braucht mindestens zwei Perspektiven')
    return
  }
  const roles = new Set()
  chain.forEach((entry, index) => {
    if (!isObject(entry)) {
      push(errors, 'plan_chain_invalid', `plan.chain[${index}]`, 'Perspektive ist kein Objekt')
      return
    }
    for (const field of CHAIN_FIELDS) {
      if (!isText(entry[field])) push(errors, 'plan_chain_invalid', `plan.chain[${index}].${field}`, `${field} fehlt`)
    }
    if (isText(entry.role)) roles.add(entry.role.trim().toLowerCase())
  })
  if (roles.size < 2) push(errors, 'plan_chain_single_perspective', 'plan.chain', 'plan.chain braucht mindestens zwei verschiedene Rollen')
}

function checkPlan(plan, errors) {
  if (!isObject(plan)) {
    push(errors, 'plan_invalid', 'plan', 'plan muss ein Objekt mit steps[] sein')
    return
  }
  if (!Array.isArray(plan.steps)) {
    push(errors, 'plan_invalid', 'plan.steps', 'plan.steps muss ein Array sein')
    return
  }
  checkPlanTests(plan.tests, errors)
  checkPlanChain(plan.chain, errors)
  const ids = new Set()
  let validSteps = true
  plan.steps.forEach((step, index) => {
    if (!isObject(step)) {
      push(errors, 'plan_step_invalid', `plan.steps[${index}]`, 'Schritt ist kein Objekt')
      validSteps = false
      return
    }
    for (const field of PLAN_STEP_FIELDS) {
      if (!isText(step[field])) push(errors, 'plan_step_invalid', `plan.steps[${index}].${field}`, `${field} fehlt`)
    }
    if (!Array.isArray(step.depends_on) || step.depends_on.some((dep) => !isText(dep))) {
      push(errors, 'plan_step_invalid', `plan.steps[${index}].depends_on`, 'depends_on muss ein String-Array sein')
      validSteps = false
    }
    if (isText(step.id)) {
      if (ids.has(step.id)) push(errors, 'plan_duplicate_step', `plan.steps[${index}].id`, `Schritt-ID doppelt: ${step.id}`)
      ids.add(step.id)
    }
  })
  if (!validSteps) return
  for (const step of plan.steps) {
    for (const dep of step.depends_on) {
      if (!ids.has(dep)) push(errors, 'plan_unknown_dependency', `plan.steps.${step.id}.depends_on`, `unbekannte Abhaengigkeit: ${dep}`)
    }
  }
  if (hasCycle(plan.steps)) push(errors, 'plan_cycle', 'plan.steps', 'Plan enthaelt einen Abhaengigkeitszyklus')
}

// Delegation ist optional und nur fuer den Orchestrator gedacht: echte Rollen,
// echte Auftraege, keine Selbstdelegation, harte Obergrenze gegen Wildwuchs.
function checkDelegation(contract, options, errors) {
  if (contract.delegation === undefined) return
  if (!Array.isArray(contract.delegation)) {
    push(errors, 'delegation_invalid', 'delegation', 'delegation muss ein Array sein')
    return
  }
  if (contract.delegation.length > DELEGATION_LIMIT) {
    push(errors, 'delegation_too_large', 'delegation', `hoechstens ${DELEGATION_LIMIT} Delegationen`)
  }
  const known = Array.isArray(options.knownRoles) ? options.knownRoles : null
  contract.delegation.forEach((entry, index) => {
    if (!isObject(entry)) {
      push(errors, 'delegation_invalid', `delegation[${index}]`, 'Delegation ist kein Objekt')
      return
    }
    const role = isText(entry.role) ? entry.role.trim() : ''
    if (!role) push(errors, 'delegation_role_missing', `delegation[${index}].role`, 'role fehlt')
    else {
      if (role === 'orchestrator') push(errors, 'delegation_self', `delegation[${index}].role`, 'Orchestrator delegiert nicht an sich selbst')
      if (known && !known.includes(role)) push(errors, 'delegation_role_unknown', `delegation[${index}].role`, `Rolle unbekannt: ${role}`)
    }
    if (!isText(entry.goal)) push(errors, 'delegation_goal_missing', `delegation[${index}].goal`, 'goal fehlt')
  })
}

// Oeffentliche Pruefung: sammelt alle Fehler statt beim ersten abzubrechen.
export function validateContract(contract, options = {}) {
  const errors = []
  if (!isObject(contract)) {
    push(errors, 'contract_missing', 'contract', 'Contract fehlt oder ist kein Objekt')
    return { ok: false, errors }
  }
  checkIdentity(contract, options, errors)
  checkBoard(contract.board, errors)
  checkStatusDetails(contract, errors)
  checkRoleFields(contract, errors)
  const independence = reviewIndependenceProblem(contract, options)
  if (independence) errors.push(independence)
  checkChangeReasons(contract, errors)
  if (contract.plan !== undefined) checkPlan(contract.plan, errors)
  checkDelegation(contract, options, errors)
  const delegates = Array.isArray(contract.delegation) && contract.delegation.length > 0
  const success = contract.status === 'complete' || contract.status === 'complete_with_warnings'
  if (contract.role === 'orchestrator' && delegates && success && contract.plan === undefined) {
    push(errors, 'plan_required_for_delegation', 'plan', 'Orchestrator-Delegation braucht plan mit steps, tests und chain')
  }
  return { ok: errors.length === 0, errors }
}
