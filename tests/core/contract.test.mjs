import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import {
  ALLOWED_STATUS, BOARD_STATES, VERDICTS, validateContract,
} from '../../factory/core/contract.mjs'

export const required = [
  'core.contract.valid_minimal',
  'core.contract.summary_missing',
  'core.contract.status_invalid',
  'core.contract.role_mismatch',
  'core.contract.role_unknown',
  'core.contract.board_invalid',
  'core.contract.partial_needs_input',
  'core.contract.blocked_needs_reason',
  'core.contract.role_scope_required',
  'core.contract.review_findings',
  'core.contract.plan_dependency',
  'core.contract.plan_cycle',
]

const base = () => ({
  role: 'editor',
  status: 'complete',
  summary: 'Datei geaendert und geprueft.',
  evidence: ['tests/core/contract.test.mjs'],
  board: {
    state: 'done',
    summary: 'Fertig',
    openTasks: [],
    knownIssues: [],
    checked: ['editor'],
    handoff: '',
  },
})

const codes = (result) => result.errors.map((entry) => entry.code)

test('core.contract.valid_minimal', () => {
  const result = validateContract(base(), { role: 'editor' })
  ok(result.ok, JSON.stringify(result.errors))
  eq(result.errors, [])
})

test('core.contract.summary_missing', () => {
  const contract = base()
  contract.summary = '   '
  const result = validateContract(contract)
  notOk(result.ok)
  ok(codes(result).includes('summary_missing'))
  eq(result.errors[0].field, 'summary')
})

test('core.contract.status_invalid', () => {
  const contract = base()
  contract.status = 'done'
  const result = validateContract(contract)
  notOk(result.ok)
  ok(codes(result).includes('status_invalid'))
})

test('core.contract.role_mismatch', () => {
  const result = validateContract(base(), { role: 'test-agent' })
  notOk(result.ok)
  ok(codes(result).includes('role_mismatch'))
})

test('core.contract.role_unknown', () => {
  const contract = base()
  contract.role = 'erfundene-rolle'
  const result = validateContract(contract, { knownRoles: ['editor', 'test-agent'] })
  notOk(result.ok)
  ok(codes(result).includes('role_unknown'))
})

test('core.contract.board_invalid', () => {
  const contract = base()
  contract.board.state = 'irgendwas'
  contract.board.checked = 'editor'
  delete contract.board.handoff
  const result = validateContract(contract)
  const found = codes(result)
  ok(found.includes('board_state_invalid'))
  ok(found.includes('board_checked_invalid'))
  ok(found.includes('board_handoff_missing'))
})

test('core.contract.partial_needs_input', () => {
  const contract = base()
  contract.status = 'partial'
  let result = validateContract(contract)
  ok(codes(result).includes('missing_input_required'))
  contract.missingInput = 'Zugang zum Repository'
  result = validateContract(contract)
  ok(result.ok, JSON.stringify(result.errors))
})

test('core.contract.blocked_needs_reason', () => {
  const contract = base()
  contract.status = 'blocked'
  let result = validateContract(contract)
  ok(codes(result).includes('blocked_reason_required'))
  contract.blockedReason = 'Abhaengigkeit fehlt'
  result = validateContract(contract)
  ok(result.ok, JSON.stringify(result.errors))
})

test('core.contract.role_scope_required', () => {
  const contract = base()
  contract.role = 'orchestrator'
  let result = validateContract(contract)
  ok(codes(result).includes('role_field_missing'))
  ok(result.errors.some((entry) => entry.field === 'scope'))
  contract.scope = 'Mission planen'
  contract.acceptance = 'Alle Stufen belegt'
  result = validateContract(contract)
  ok(result.ok, JSON.stringify(result.errors))
})

test('core.contract.review_findings', () => {
  const contract = base()
  contract.role = 'red-team'
  let result = validateContract(contract)
  ok(codes(result).includes('verdict_invalid'))
  ok(codes(result).includes('findings_invalid'))
  contract.verdict = 'pass'
  contract.findings = [{ problem: '' }]
  result = validateContract(contract)
  ok(codes(result).includes('finding_problem_missing'))
  contract.verdict = 'pass_with_notes'
  contract.findings = [{ problem: 'Randfall fehlt', severity: 'low' }]
  result = validateContract(contract)
  ok(result.ok, JSON.stringify(result.errors))
})

test('core.contract.plan_dependency', () => {
  const contract = base()
  contract.plan = {
    steps: [
      { id: 'a', title: 'A', purpose: 'Zweck', depends_on: ['b'], expected_result: 'fertig', acceptance: 'gruen' },
      { id: 'b', title: 'B', purpose: 'Zweck', depends_on: ['fehlt'], expected_result: 'fertig', acceptance: 'gruen' },
    ],
  }
  const result = validateContract(contract)
  ok(codes(result).includes('plan_unknown_dependency'))
})

test('core.contract.plan_cycle', () => {
  const contract = base()
  contract.plan = {
    steps: [
      { id: 'a', title: 'A', purpose: 'Zweck', depends_on: ['b'], expected_result: 'fertig', acceptance: 'gruen' },
      { id: 'b', title: 'B', purpose: 'Zweck', depends_on: ['a'], expected_result: 'fertig', acceptance: 'gruen' },
    ],
  }
  const result = validateContract(contract)
  ok(codes(result).includes('plan_cycle'))
})

test('core.contract.plan_valid', () => {
  const contract = base()
  contract.plan = {
    steps: [
      { id: 'a', title: 'A', purpose: 'Zweck', depends_on: [], expected_result: 'fertig', acceptance: 'gruen' },
      { id: 'b', title: 'B', purpose: 'Zweck', depends_on: ['a'], expected_result: 'fertig', acceptance: 'gruen' },
    ],
  }
  const result = validateContract(contract)
  ok(result.ok, JSON.stringify(result.errors))
})

test('core.contract.catalog_constants', () => {
  eq(ALLOWED_STATUS.length, 6)
  eq(BOARD_STATES.length, 4)
  eq(VERDICTS.length, 3)
  notOk(validateContract(null).ok)
  ok(validateContract(null).errors.some((entry) => entry.code === 'contract_missing'))
})
