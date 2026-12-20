// Pflichtfaelle fuer Complete nur mit Wirkungsbeleg: Reparaturjobs brauchen
// einen validierten Reproduktionsfall, Orchestrator-Delegation braucht Plan mit
// Testfaellen und Verdikt vor jedem QA-Job.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { validateContract } from '../../factory/core/contract.mjs'
import { validateReproduction } from '../../factory/runtime/reproduction.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys, toolCall } from './fake.mjs'

export const required = [
  'runtime.reproduction.validator_rules',
  'runtime.reproduction.repair_without_proof_not_complete',
  'runtime.reproduction.repair_with_proof_complete',
  'runtime.reproduction.orchestrator_plan_required_for_delegation',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')
const FAILING_TEST = "console.error('SyntaxError: Named export Game fehlt in src/game.js')\nprocess.exit(1)\n"
const PASSING_TEST = "console.log('cli-test: gruen')\nprocess.exit(0)\n"
const reply = (value) => ({ content: JSON.stringify(value) })
const board = (over = {}) => ({
  state: 'done', summary: 'Abnahme abgeschlossen.', openTasks: [], knownIssues: [], checked: [], handoff: '', ...over,
})
const validReproduction = (over = {}) => ({
  errorType: 'role_invalid',
  before: { ok: false, exitCode: 95, status: 'failed', code: 'role_invalid' },
  after: { ok: true, exitCode: 0 },
  passed: true, regressionTest: 'tests/cli-test.mjs', ...over,
})
const gateBlocked = () => ({
  role: 'gate', status: 'blocked',
  blockedReason: 'tests/cli-test.mjs endet mit Exit 1 (SyntaxError).',
  summary: 'Die Gate-Pruefung ist an echten Testprotokollen gescheitert.',
  evidence: ['tests/cli-test.mjs: Exit 1, stderr SyntaxError'],
  tests: [{ name: 'tests/cli-test.mjs', status: 'failed', evidence: 'run_check Exit 1' }],
  board: board({ state: 'blocked', checked: [] }),
})

function makeEnv({ replies = [] } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-reproduction-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(path.join(dir, 'tests'), { recursive: true })
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'tests/cli-test.mjs'), FAILING_TEST)
  fs.writeFileSync(path.join(dir, 'src/game.js'), 'module.exports = class Game {}\n')
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog()
  const workspace = createWorkspace({ root: dir })
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  const llm = scriptedLlm(replies)
  let clock = 10000
  const runtime = createRuntime({
    store, eventLog, workspace, applyDir: targetDir,
    config: { maxSteps: 8, budgets: { requestTimeoutMs: 1000 } },
    skillEngine, llm, providers: [TEST_PROVIDER], env: {}, getValues: testKeys(),
    provider: 'testprov', rolesDir, root: baseDir, now: () => (clock += 1),
  })
  return {
    store, eventLog, workspace, llm, runtime,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

const editorRepairContract = (over = {}) => contract({
  role: 'editor', summary: 'Die Ursache in tests/cli-test.mjs wurde behoben und kontrolliert.',
  evidence: ['tests/cli-test.mjs:1 neu geschrieben und gelesen'],
  tests: [{ name: 'tests/cli-test.mjs', status: 'passed', evidence: 'Kontrolllauf' }],
  changeReasons: { 'tests/cli-test.mjs': 'Reparatur laut Gate-Protokoll.' },
  board: board({ checked: ['tests/cli-test.mjs'] }), ...over,
})

test('runtime.reproduction.validator_rules', () => {
  ok(validateReproduction(validReproduction(), { files: { 'tests/cli-test.mjs': 'x' } }).ok)
  const noRepro = validateReproduction(null)
  notOk(noRepro.ok)
  eq(noRepro.errors[0].code, 'reproduction_missing')
  notOk(validateReproduction(validReproduction({ errorType: '' })).ok)
  notOk(validateReproduction(validReproduction({ before: { ok: true, exitCode: 0 } })).ok)
  notOk(validateReproduction(validReproduction({ after: { ok: false } })).ok)
  notOk(validateReproduction(validReproduction({ passed: false })).ok)
  notOk(validateReproduction(validReproduction({ regressionTest: 'src/regression.mjs' })).ok)
  const missingFile = validateReproduction(validReproduction({ regressionTest: 'tests/fehlt.test.mjs' }), { files: { 'tests/cli-test.mjs': 'x' } })
  notOk(missingFile.ok)
  ok(missingFile.errors.some((entry) => entry.code === 'reproduction_regression_missing'))
  ok(validateReproduction(validReproduction({ after: { rejected: true, code: 'role_invalid' } }), { files: { 'tests/cli-test.mjs': 'x' } }).ok)
})

test('runtime.reproduction.repair_without_proof_not_complete', async () => {
  const h = makeEnv({ replies: [
    toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c1'), reply(gateBlocked()),
    toolCall('write_file', { path: 'tests/cli-test.mjs', content: PASSING_TEST }, 'c2'),
    reply(editorRepairContract()),
  ] })
  try {
    h.runtime.submitJob({ role: 'gate', goal: 'Fuehre tests/cli-test.mjs mit run_check aus.', stage: 'final-gate' })
    await h.runtime.runNext()
    const editor = h.store.listJobs().find((job) => job.role === 'editor')
    includes(editor.goal, '[gate-reparatur]')
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'partial', 'Reparatur ohne Wirkungsbeleg wird nicht complete')
    eq(outcome.exit, 96)
    const stored = h.store.getJob(editor.id)
    eq(stored.result.reproduction.ok, false)
    ok(stored.result.skillFindings.some((entry) => entry.code === 'reproduction_proof_missing'))
    const nextJobs = h.store.listJobs().filter((job) => job.role === 'gate')
    eq(nextJobs.length, 2, 'Nachpruefung darf laufen, aber kein stilles Complete')
  } finally { h.cleanup() }
})

test('runtime.reproduction.repair_with_proof_complete', async () => {
  const h = makeEnv({ replies: [
    toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c1'), reply(gateBlocked()),
    toolCall('write_file', { path: 'tests/cli-test.mjs', content: PASSING_TEST }, 'c2'),
    reply(editorRepairContract({ reproduction: validReproduction() })),
  ] })
  try {
    h.runtime.submitJob({ role: 'gate', goal: 'Fuehre tests/cli-test.mjs mit run_check aus.', stage: 'final-gate' })
    await h.runtime.runNext()
    const editor = h.store.listJobs().find((job) => job.role === 'editor')
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'complete')
    eq(outcome.exit, 0)
    const stored = h.store.getJob(editor.id)
    eq(stored.result.reproduction.ok, true)
    ok(stored.deliverable, 'Lieferung entsteht mit Wirkungsbeleg')
    eq(stored.deliverable.status, 'complete')
  } finally { h.cleanup() }
})

test('runtime.reproduction.orchestrator_plan_required_for_delegation', async () => {
  const base = {
    role: 'orchestrator', status: 'complete', summary: 'Plan steht und ist delegiert.',
    evidence: ['Lage gelesen'], scope: 'Tests liefern', acceptance: 'Protokoll Exit 0',
    board: board(), tests: [], changeReasons: {},
    delegation: [{ role: 'gate', goal: 'Fuehre tests/cli-test.mjs mit run_check aus.' }],
  }
  const missingPlan = validateContract(base, { role: 'orchestrator' })
  ok(missingPlan.errors.some((entry) => entry.code === 'plan_required_for_delegation'))
  const steps = [{ id: 'a', title: 'A', purpose: 'Z', depends_on: [], expected_result: 'E', acceptance: 'A' }]
  const chain = [
    { role: 'thinker', perspective: 'Struktur', contribution: 'Schritte geordnet' },
    { role: 'art-director', perspective: 'Wirkung', contribution: 'Wirkung beschrieben' },
  ]
  const badPlan = validateContract({
    ...base, plan: { steps, tests: [] },
  }, { role: 'orchestrator' })
  ok(badPlan.errors.some((entry) => entry.code === 'plan_tests_missing'))
  ok(badPlan.errors.some((entry) => entry.code === 'plan_chain_missing'))
  const singlePerspective = validateContract({
    ...base, plan: { steps, tests: ['Gate liefert Protokoll'], chain: [chain[0]] },
  }, { role: 'orchestrator' })
  ok(singlePerspective.errors.some((entry) => entry.code === 'plan_chain_single_perspective'))
  const brokenEntry = validateContract({
    ...base, plan: { steps, tests: ['Gate liefert Protokoll'], chain: [chain[0], { ...chain[1], contribution: '  ' }] },
  }, { role: 'orchestrator' })
  ok(brokenEntry.errors.some((entry) => entry.code === 'plan_chain_invalid' && entry.field === 'plan.chain[1].contribution'))
  const goodPlan = { steps, tests: ['Gate liefert Protokoll'], chain }
  ok(validateContract({ ...base, plan: goodPlan }, { role: 'orchestrator' }).ok)

  const h = makeEnv({ replies: [reply(base)] })
  try {
    const job = h.runtime.submitJob({ role: 'orchestrator', goal: 'Delegiere ohne Plan an QA.' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'failed')
    eq(outcome.exit, 95)
    const stored = h.store.getJob(job.id)
    ok(stored.result.errors.some((entry) => entry.code === 'plan_required_for_delegation'))
    eq(h.store.listJobs().length, 1, 'ohne Plan startet kein QA-Job')
    eq(h.llm.calls.length, 1)
  } finally { h.cleanup() }
})
