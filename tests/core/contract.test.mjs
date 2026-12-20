import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import {
  ALLOWED_STATUS, BOARD_STATES, VERDICTS, FINDING_ROLES, validateContract,
} from '../../factory/core/contract.mjs'
import { REVIEW_ROLES } from '../../factory/runtime/routing.mjs'
import { PROOF_FIELD, PROOF_FIELDS } from '../../factory/core/review-independence.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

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
  'core.contract.output_catalog_no_legacy_refs',
  'core.contract.output_catalog_runtime_refs_exist',
  'core.contract.template_evidence_exists',
  'core.contract.review_roles_drift',
  'core.contract.independence_missing_rejected',
  'core.contract.independence_inconsistent_rejected',
  'core.contract.change_reasons_valid',
  'core.contract.plan_shape_message',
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

const proof = (over = {}) => ({
  decidedBy: 'runtime',
  reviewerProvider: 'beta',
  reviewerModel: 'beta-model',
  submitterProvider: 'alpha',
  submitterModel: 'alpha-model',
  submittedProviders: ['alpha'],
  submittedModels: ['alpha-model'],
  reviewerFamily: 'beta',
  submittedFamilies: ['alpha'],
  diverse: true,
  note: null,
  ...over,
})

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
  contract.independence = proof()
  result = validateContract(contract)
  ok(result.ok, JSON.stringify(result.errors))
})

test('core.contract.independence_missing_rejected', () => {
  const contract = base()
  contract.role = 'red-team'
  contract.verdict = 'pass'
  contract.findings = []
  ok(codes(validateContract(contract)).includes('independence_missing'))
  contract.independence = proof({ decidedBy: 'model' })
  ok(codes(validateContract(contract)).includes('independence_inconsistent'))
  contract.independence = {}
  ok(codes(validateContract(contract)).includes('independence_incomplete'))
})

test('core.contract.independence_inconsistent_rejected', () => {
  const contract = base()
  contract.role = 'red-team'
  contract.verdict = 'pass'
  contract.findings = []
  contract.independence = proof({ reviewerProvider: 'alpha', reviewerModel: 'alpha-model', reviewerFamily: 'alpha' })
  ok(codes(validateContract(contract)).includes('independence_inconsistent'))
  contract.independence = proof({ note: 'single_provider' })
  ok(codes(validateContract(contract)).includes('independence_inconsistent'), 'diverse:true vertraegt keinen Vermerk')
  contract.independence = proof({ diverse: false, note: null })
  ok(codes(validateContract(contract)).includes('independence_inconsistent'), 'ohne Unabhaengigkeit fehlt der Vermerk')
  contract.independence = proof()
  ok(validateContract(contract).ok, JSON.stringify(validateContract(contract).errors))
  const wrongRoute = validateContract(contract, { actualProvider: 'gamma', actualModel: 'gamma-model' })
  ok(codes(wrongRoute).includes('independence_inconsistent'), 'tatsaechliche Route muss zum Nachweis passen')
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
    tests: ['Regression: Plan bleibt pruefbar'],
    chain: [
      { role: 'thinker', perspective: 'Struktur', contribution: 'Schritte in Abhaengigkeit gebracht' },
      { role: 'art-director', perspective: 'Wirkung', contribution: 'Wirkung der Aenderung beschrieben' },
    ],
  }
  const result = validateContract(contract)
  ok(result.ok, JSON.stringify(result.errors))
  contract.plan = { ...contract.plan, tests: [] }
  ok(codes(validateContract(contract)).includes('plan_tests_missing'))
  contract.plan = { ...contract.plan, tests: ['x'], chain: [] }
  ok(codes(validateContract(contract)).includes('plan_chain_missing'))
  contract.plan = {
    ...contract.plan,
    chain: [{ role: 'thinker', perspective: 'Struktur', contribution: 'nur eine Perspektive' }],
  }
  ok(codes(validateContract(contract)).includes('plan_chain_single_perspective'))
  contract.plan = {
    ...contract.plan,
    chain: [
      { role: 'thinker', perspective: 'Struktur', contribution: 'Schritte geordnet' },
      { role: 'art-director', perspective: '   ', contribution: 'Wirkung beschrieben' },
    ],
  }
  const broken = validateContract(contract)
  ok(codes(broken).includes('plan_chain_invalid'))
  ok(broken.errors.some((entry) => entry.field === 'plan.chain[1].perspective'))
})

test('core.contract.change_reasons_valid', () => {
  const contract = base()
  contract.changeReasons = { 'app.txt': 'Neuer Inhalt laut Auftrag.' }
  let result = validateContract(contract)
  ok(result.ok, JSON.stringify(result.errors))
  contract.changeReasons = ['app.txt']
  result = validateContract(contract)
  ok(codes(result).includes('change_reasons_invalid'))
  eq(result.errors[0].field, 'changeReasons')
  contract.changeReasons = { 'app.txt': '   ' }
  result = validateContract(contract)
  ok(codes(result).includes('change_reasons_invalid'))
  eq(result.errors[0].field, 'changeReasons.app.txt')
})

test('core.contract.plan_shape_message', () => {
  const contract = base()
  contract.plan = ['a', 'b']
  let result = validateContract(contract)
  const wrongPlan = result.errors.find((entry) => entry.code === 'plan_invalid')
  eq(wrongPlan.field, 'plan')
  ok(wrongPlan.message.includes('Objekt mit steps[]'))
  contract.plan = { steps: 'keine Liste' }
  result = validateContract(contract)
  const wrongSteps = result.errors.find((entry) => entry.code === 'plan_invalid')
  eq(wrongSteps.field, 'plan.steps')
  eq(wrongSteps.message, 'plan.steps muss ein Array sein')
})

test('core.contract.catalog_constants', () => {
  eq(ALLOWED_STATUS.length, 6)
  eq(BOARD_STATES.length, 4)
  eq(VERDICTS.length, 3)
  notOk(validateContract(null).ok)
  ok(validateContract(null).errors.some((entry) => entry.code === 'contract_missing'))
})

function stringsOf(value, out = []) {
  if (typeof value === 'string') out.push(value)
  else if (Array.isArray(value)) for (const entry of value) stringsOf(entry, out)
  else if (value && typeof value === 'object') for (const entry of Object.values(value)) stringsOf(entry, out)
  return out
}

const outputCatalog = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'factory/contracts/output.json'), 'utf8'))

test('core.contract.output_catalog_no_legacy_refs', () => {
  const strings = stringsOf(outputCatalog())
  notOk(strings.some((text) => text.includes('factory/lib/')), 'output.json zeigt auf tote factory/lib-Pfade')
  const mentionsIndependence = strings.some((text) => text.includes('review-independence.mjs'))
  ok(!mentionsIndependence || fs.existsSync(path.join(ROOT, 'factory/core/review-independence.mjs')), 'output.json zeigt auf fehlende review-independence.mjs')
  notOk(strings.some((text) => text.includes('role-truth.mjs')), 'output.json zeigt auf role-truth.mjs')
  notOk(strings.some((text) => text.includes('domain/contract.mjs')), 'output.json zeigt auf domain/contract.mjs')
  notOk(strings.some((text) => text.includes('planProblem')), 'output.json zeigt auf planProblem')
})

test('core.contract.output_catalog_runtime_refs_exist', () => {
  const catalog = outputCatalog()
  const notes = [
    catalog.reviewIndependence?.note || '',
    catalog.rolesWithFindingsNote || '',
    catalog.findingRequiredNote || '',
    catalog.plan?.stepNote || '',
  ].join('\n')
  ok(notes.includes('factory/core/contract.mjs'), 'Contract-Wahrheit factory/core/contract.mjs fehlt in den Notizen')
  ok(notes.includes('factory/runtime/routing.mjs'), 'Pruefrollen-Wahrheit factory/runtime/routing.mjs fehlt in den Notizen')
  const contractFile = path.join(ROOT, 'factory/core/contract.mjs')
  const routingFile = path.join(ROOT, 'factory/runtime/routing.mjs')
  ok(fs.existsSync(contractFile), 'factory/core/contract.mjs fehlt')
  ok(fs.existsSync(routingFile), 'factory/runtime/routing.mjs fehlt')
  const contractText = fs.readFileSync(contractFile, 'utf8')
  const routingText = fs.readFileSync(routingFile, 'utf8')
  ok(contractText.includes('export function validateContract'), 'validateContract fehlt')
  ok(contractText.includes('FINDING_ROLES'), 'FINDING_ROLES fehlt')
  ok(routingText.includes('REVIEW_ROLES'), 'REVIEW_ROLES fehlt')
  ok(Array.isArray(catalog.reviewIndependence?.roles), 'reviewIndependence.roles muss ein Array sein')
})

test('core.contract.template_evidence_exists', () => {
  const catalog = outputCatalog()
  const templates = Object.values(catalog.requiredByRole || {}).map((entry) => entry?.template).filter(Boolean)
  ok(templates.length >= 5, 'Rollen-Templates fehlen')
  for (const template of templates) {
    for (const item of template.evidence || []) {
      const rel = String(item).split(':')[0]
      ok(fs.existsSync(path.join(ROOT, rel)), `Template-Beleg ${rel} fehlt im Baum`)
    }
  }
})

test('core.contract.review_roles_drift', () => {
  const catalog = outputCatalog()
  eq(catalog.reviewIndependence.roles, [], 'Rollenliste bleibt leer; Wahrheit ist routing.mjs')
  eq(catalog.reviewIndependence.proofField, PROOF_FIELD, 'proofField muss die Kernkonstante spiegeln')
  eq(catalog.reviewIndependence.requiredFields, [...PROOF_FIELDS], 'requiredFields muss PROOF_FIELDS spiegeln')
  eq(catalog.rolesWithFindings, [...FINDING_ROLES], 'rolesWithFindings muss FINDING_ROLES entsprechen')
  for (const role of catalog.rolesWithFindings) {
    ok(REVIEW_ROLES.includes(role), `${role} fehlt in REVIEW_ROLES`)
  }
})
