// Pflichtfaelle fuer den autonomen Reparaturpfad: Scheitert das Gate an echten
// Testprotokollen, bekommt der Editor den konkreten Fehler und repariert; danach
// prueft das Gate dieselben Ziele erneut. Die Runden sind begrenzt, damit kein
// Kreis entsteht, und ohne gescheitertes Protokoll startet keine Reparatur.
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
import { REPAIR_LIMIT, REPAIR_MARKER, RECHECK_MARKER, repairDecision } from '../../factory/runtime/repair-plan.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys, toolCall } from './fake.mjs'

export const required = [
  'runtime.repair.gate_failure_queues_editor_repair',
  'runtime.repair.goal_carries_real_protocol_text',
  'runtime.repair.editor_fix_triggers_gate_recheck',
  'runtime.repair.recheck_green_ends_chain',
  'runtime.repair.repair_budget_exhausted_stops',
  'runtime.repair.no_repair_without_failed_protocol',
  'runtime.repair.mission_final_gate_repair_reaches_done',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

const FAILING_TEST = "console.error('SyntaxError: Named export Game fehlt in src/game.js')\nprocess.exit(1)\n"
const PASSING_TEST = "console.log('cli-test: gruen')\nprocess.exit(0)\n"

function writeTree(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, content)
  }
}

const board = (over = {}) => ({
  state: 'done', summary: 'Abnahme abgeschlossen.', openTasks: [], knownIssues: [], checked: [], handoff: '', ...over,
})

function gateBlocked(over = {}) {
  return {
    role: 'gate', status: 'blocked',
    blockedReason: 'tests/cli-test.mjs endet mit Exit 1 (SyntaxError).',
    summary: 'Die Gate-Pruefung ist an echten Testprotokollen gescheitert.',
    evidence: ['tests/cli-test.mjs: Exit 1, stderr SyntaxError'],
    tests: [{ name: 'tests/cli-test.mjs', status: 'failed', evidence: 'run_check Exit 1' }],
    board: board({ state: 'blocked', summary: 'Blocker im Testprotokoll.', handoff: 'Editor muss src/game.js reparieren.' }),
    ...over,
  }
}

function gatePassed(over = {}) {
  return {
    role: 'gate', status: 'complete',
    summary: 'Die Nachpruefung ist mit echtem Protokoll bestanden.',
    evidence: ['tests/cli-test.mjs: Exit 0'],
    tests: [{ name: 'tests/cli-test.mjs', status: 'passed', evidence: 'run_check Exit 0' }],
    board: board({ checked: ['tests/cli-test.mjs'], handoff: '' }),
    ...over,
  }
}

function editorRepairContract(over = {}) {
  return contract({
    role: 'editor', summary: 'Die Ursache in tests/cli-test.mjs wurde behoben und kontrolliert.',
    evidence: ['tests/cli-test.mjs:1 neu geschrieben und gelesen'],
    tests: [{ name: 'tests/cli-test.mjs', status: 'passed', evidence: 'read_file Kontrolle' }],
    changeReasons: { 'tests/cli-test.mjs': 'Uebersprungene Reparatur laut Gate-Protokoll.' },
    board: board({ checked: ['tests/cli-test.mjs'], handoff: 'Gate kann erneut pruefen.' }),
    reproduction: {
      errorType: 'role_invalid', before: { ok: false, exitCode: 95, status: 'failed', code: 'role_invalid' },
      after: { ok: true, exitCode: 0 }, passed: true, regressionTest: 'tests/cli-test.mjs',
    },
    ...over,
  })
}

const reply = (value) => ({ content: JSON.stringify(value) })

function makeGate({ files = {}, replies = [] } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-repair-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  writeTree(dir, {
    'package.json': JSON.stringify({ name: 'ziel', version: '1.0.0', scripts: { test: 'node tests/cli-test.mjs' } }),
    'src/game.js': 'module.exports = class Game {}\n',
    ...files,
  })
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
    baseDir, dir, store, eventLog, workspace, llm, runtime,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

const assignedFor = (h, jobId) => h.eventLog.list().find((event) => event.type === 'job.assigned' && event.jobId === jobId)

test('runtime.repair.gate_failure_queues_editor_repair', async () => {
  const h = makeGate({
    files: { 'tests/cli-test.mjs': FAILING_TEST },
    replies: [
      toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c1'),
      reply(gateBlocked()),
    ],
  })
  try {
    const gateJob = h.runtime.submitJob({ role: 'gate', goal: 'Fuehre tests/cli-test.mjs mit run_check aus.', stage: 'final-gate' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'blocked')
    eq(outcome.exit, 96)
    const jobs = h.store.listJobs()
    eq(jobs.map((job) => job.role), ['gate', 'editor'], 'kein blinder Gate-Zweitlauf, sondern Editor-Reparatur')
    const repair = jobs[1]
    includes(repair.goal, REPAIR_MARKER)
    eq(repair.replacesJobId, gateJob.id)
    eq(repair.generation, 2)
    eq(repair.state, 'queued')
    eq(assignedFor(h, repair.id).payload, {
      state: 'queued', repair: true, round: 1, maxRounds: REPAIR_LIMIT, replacesJobId: gateJob.id,
    })
    eq(jobs.filter((job) => job.role === 'gate').length, 1, 'kein doppelter Gate-Lauf')
  } finally { h.cleanup() }
})

test('runtime.repair.goal_carries_real_protocol_text', async () => {
  const h = makeGate({
    files: { 'tests/cli-test.mjs': FAILING_TEST },
    replies: [
      toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c1'),
      reply(gateBlocked()),
    ],
  })
  try {
    h.runtime.submitJob({ role: 'gate', goal: 'Fuehre tests/cli-test.mjs mit run_check aus.', stage: 'final-gate' })
    await h.runtime.runNext()
    const repair = h.store.listJobs().find((job) => job.role === 'editor')
    includes(repair.goal, 'tests/cli-test.mjs')
    includes(repair.goal, 'Exit 1')
    includes(repair.goal, 'SyntaxError: Named export Game fehlt in src/game.js')
    includes(repair.goal, 'Fuehre tests/cli-test.mjs mit run_check aus.')
    includes(repair.goal, 'Runde 1/2')
  } finally { h.cleanup() }
})

test('runtime.repair.editor_fix_triggers_gate_recheck', async () => {
  const h = makeGate({
    files: { 'tests/cli-test.mjs': FAILING_TEST },
    replies: [
      toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c1'),
      reply(gateBlocked()),
      toolCall('write_file', { path: 'tests/cli-test.mjs', content: PASSING_TEST }, 'c2'),
      reply(editorRepairContract()),
    ],
  })
  try {
    const gateJob = h.runtime.submitJob({ role: 'gate', goal: 'Fuehre tests/cli-test.mjs mit run_check aus.', stage: 'final-gate' })
    await h.runtime.runNext()
    const repair = h.store.listJobs().find((job) => job.role === 'editor')
    const editorOutcome = await h.runtime.runNext()
    eq(editorOutcome.state, 'complete')
    eq(h.store.getJob(repair.id).state, 'complete')
    const jobs = h.store.listJobs()
    eq(jobs.map((job) => job.role), ['gate', 'editor', 'gate'])
    const recheck = jobs[2]
    includes(recheck.goal, RECHECK_MARKER)
    includes(recheck.goal, 'Fuehre tests/cli-test.mjs mit run_check aus.')
    eq(recheck.replacesJobId, repair.id)
    eq(recheck.generation, 3)
    eq(recheck.stage, 'final-gate')
    eq(assignedFor(h, recheck.id).payload, { state: 'queued', repair: true, recheck: true, replacesJobId: repair.id })
    eq(gateJob.role, 'gate')
  } finally { h.cleanup() }
})

test('runtime.repair.recheck_green_ends_chain', async () => {
  const h = makeGate({
    files: { 'tests/cli-test.mjs': FAILING_TEST },
    replies: [
      toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c1'),
      reply(gateBlocked()),
      toolCall('write_file', { path: 'tests/cli-test.mjs', content: PASSING_TEST }, 'c2'),
      reply(editorRepairContract()),
      toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c3'),
      reply(gatePassed()),
    ],
  })
  try {
    h.runtime.submitJob({ role: 'gate', goal: 'Fuehre tests/cli-test.mjs mit run_check aus.', stage: 'final-gate' })
    await h.runtime.runNext()
    await h.runtime.runNext()
    const finalOutcome = await h.runtime.runNext()
    eq(finalOutcome.state, 'complete')
    eq(finalOutcome.exit, 0)
    const jobs = h.store.listJobs()
    eq(jobs.length, 3)
    const recheck = jobs[2]
    eq(recheck.state, 'complete')
    eq(recheck.result.testProtocols[0].ok, true)
    eq(recheck.result.testProtocols[0].exitCode, 0)
    eq(recheck.result.loopGuard, undefined)
    eq(await h.runtime.tick(), [], 'die Kette endet gruen ohne weitere Jobs')
    eq(h.store.listJobs().length, 3)
  } finally { h.cleanup() }
})

test('runtime.repair.repair_budget_exhausted_stops', async () => {
  const h = makeGate({
    files: { 'tests/cli-test.mjs': FAILING_TEST },
    replies: [
      toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c1'),
      reply(gateBlocked()),
      reply(editorRepairContract()),
      toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c2'),
      reply(gateBlocked()),
      reply(editorRepairContract()),
      toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c3'),
      reply(gateBlocked()),
    ],
  })
  try {
    h.runtime.submitJob({ role: 'gate', goal: 'Fuehre tests/cli-test.mjs mit run_check aus.', stage: 'final-gate' })
    const outcomes = await h.runtime.tick({ max: 20 })
    eq(outcomes.length, 5)
    eq(outcomes.map((outcome) => outcome.state), ['blocked', 'complete', 'blocked', 'complete', 'blocked'])
    const jobs = h.store.listJobs()
    eq(jobs.map((job) => job.role), ['gate', 'editor', 'gate', 'editor', 'gate'])
    const last = jobs[4]
    ok(last.result.loopGuard && last.result.loopGuard.stopped === true)
    eq(last.result.loopGuard.reason, 'repair_budget_exceeded')
    eq(last.result.loopGuard.rounds, REPAIR_LIMIT)
    eq(last.result.loopGuard.limit, REPAIR_LIMIT)
    eq(last.result.loopGuard.evidence, [last.id])
    eq(await h.runtime.tick({ max: 20 }), [], 'nach dem Budget startet keine weitere Runde')
    eq(h.store.listJobs().length, 5)
    eq(h.store.getJob(jobs[0].id).result.loopGuard, undefined, 'die erste Runde bleibt unmarkiert')
  } finally { h.cleanup() }
})

test('runtime.repair.mission_final_gate_repair_reaches_done', async () => {
  const stage = (over = {}) => contract({
    summary: 'Die Stufe wurde sauber abgeschlossen.', tests: [], changeReasons: {}, ...over,
  })
  const h = makeGate({
    files: { 'tests/cli-test.mjs': FAILING_TEST },
    replies: [
      reply(stage({ role: 'orchestrator', scope: 'Spiel reparieren', acceptance: 'Tests gruen.' })),
      reply(stage({ role: 'crosscheck', verdict: 'pass', findings: [] })),
      reply(stage({ role: 'editor' })),
      reply(stage({ role: 'evil-twin', verdict: 'pass', findings: [] })),
      reply(stage({ role: 'test-agent' })),
      toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c1'),
      reply(gateBlocked()),
      toolCall('write_file', { path: 'tests/cli-test.mjs', content: PASSING_TEST }, 'c2'),
      reply(editorRepairContract()),
      toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c3'),
      reply(gatePassed()),
      reply(stage({ role: 'publish' })),
    ],
  })
  try {
    const started = h.runtime.submitMission({ goal: 'Baue ein lauffaehiges Spiel.' })
    const first = await h.runtime.tick({ max: 6 })
    eq(first.length, 6)
    eq(first[5].state, 'blocked')
    const between = h.store.getMission(started.mission.id)
    eq(between.state, 'active', 'Gate-Block mit Reparaturpfad blockiert die Mission nicht')
    eq(between.stageIndex, 5)
    const betweenJobs = h.store.listJobs()
    eq(betweenJobs.length, 7)
    eq(betweenJobs[6].role, 'editor')
    includes(betweenJobs[6].goal, REPAIR_MARKER)
    eq(betweenJobs[6].missionId, null, 'Editor-Reparatur bleibt ausserhalb der Stufenmaschine')
    eq(betweenJobs[6].state, 'queued')
    const rest = await h.runtime.tick({ max: 20 })
    eq(rest.length, 3)
    const jobs = h.store.listJobs()
    eq(jobs.map((job) => job.role), [
      'orchestrator', 'crosscheck', 'editor', 'evil-twin', 'test-agent', 'gate', 'editor', 'gate', 'publish',
    ])
    eq(jobs.map((job) => job.stage), [
      'plan', 'plan-review', 'implement', 'adversarial-review', 'harden', 'final-gate', null, 'final-gate', 'push',
    ])
    eq(jobs[5].state, 'blocked')
    eq(jobs[7].state, 'complete')
    eq(jobs[7].missionId, started.mission.id)
    eq(jobs[8].state, 'complete')
    const mission = h.store.getMission(started.mission.id)
    eq(mission.state, 'done')
    eq(mission.stageIndex, 6)
  } finally { h.cleanup() }
})

test('runtime.repair.no_repair_without_failed_protocol', async () => {
  const h = makeGate({
    files: { 'tests/cli-test.mjs': FAILING_TEST },
    replies: [
      reply(gateBlocked({
        blockedReason: 'Kein Testlauf belegt; Angabe fehlt.',
        tests: [{ name: 'tests/cli-test.mjs', status: 'not_run', evidence: 'nicht gelaufen' }],
      })),
    ],
  })
  try {
    h.runtime.submitJob({ role: 'gate', goal: 'Pruefe ohne echten Lauf.', stage: 'final-gate' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'blocked')
    const jobs = h.store.listJobs()
    eq(jobs.length, 1, 'blockiertes Gate ohne Protokoll bleibt stehen')
    notOk(jobs.some((job) => job.role === 'editor'), 'ohne gescheitertes Protokoll keine Reparatur')
    eq(repairDecision({ job: { id: 'g', role: 'gate', goal: 'x' }, result: { testProtocols: [{ ok: true, path: 'tests/a.mjs' }] }, jobs: [] }), null)
  } finally { h.cleanup() }
})
