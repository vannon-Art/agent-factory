// Pflichtfaelle fuer den Reparaturpfad in der Chat-Delegation: Auch inline
// delegierte Gate-Kinder reparieren ueber Editor und Gate-Nachpruefung, jede
// Station erscheint als eigene Nachricht im Thread, und die Runden sind begrenzt.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, includes } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { REPAIR_MARKER, RECHECK_MARKER, REPAIR_LIMIT } from '../../factory/runtime/repair-plan.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys, toolCall } from './fake.mjs'

export const required = [
  'runtime.repair.chat_delegation_repairs_gate',
  'runtime.repair.chat_delegation_repair_bounded',
  'runtime.repair.chat_repair_continuation',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

const FAILING_TEST = "console.error('SyntaxError: Named export Game fehlt in src/game.js')\nprocess.exit(1)\n"
const PASSING_TEST = "console.log('cli-test: gruen')\nprocess.exit(0)\n"

const board = (over = {}) => ({
  state: 'done', summary: 'Abnahme abgeschlossen.', openTasks: [], knownIssues: [], checked: [], handoff: '', ...over,
})

function gateBlocked() {
  return {
    role: 'gate', status: 'blocked',
    blockedReason: 'tests/cli-test.mjs endet mit Exit 1 (SyntaxError).',
    summary: 'Die Gate-Pruefung ist an echten Testprotokollen gescheitert.',
    evidence: ['tests/cli-test.mjs: Exit 1, stderr SyntaxError'],
    tests: [{ name: 'tests/cli-test.mjs', status: 'failed', evidence: 'run_check Exit 1' }],
    board: board({ state: 'blocked', summary: 'Blocker im Testprotokoll.', handoff: 'Editor muss reparieren.' }),
  }
}

function gatePassed() {
  return {
    role: 'gate', status: 'complete',
    summary: 'Die Nachpruefung ist mit echtem Protokoll bestanden.',
    evidence: ['tests/cli-test.mjs: Exit 0'],
    tests: [{ name: 'tests/cli-test.mjs', status: 'passed', evidence: 'run_check Exit 0' }],
    board: board({ checked: ['tests/cli-test.mjs'] }),
  }
}

function editorRepair() {
  return contract({
    role: 'editor', summary: 'Die Ursache in tests/cli-test.mjs wurde behoben und kontrolliert.',
    evidence: ['tests/cli-test.mjs:1 neu geschrieben und gelesen'],
    tests: [{ name: 'tests/cli-test.mjs', status: 'passed', evidence: 'read_file Kontrolle' }],
    changeReasons: { 'tests/cli-test.mjs': 'Reparatur laut Gate-Protokoll.' },
    board: board({ checked: ['tests/cli-test.mjs'], handoff: 'Gate kann erneut pruefen.' }),
    reproduction: {
      errorType: 'role_invalid', before: { ok: false, exitCode: 95, status: 'failed', code: 'role_invalid' },
      after: { ok: true, exitCode: 0 }, passed: true, regressionTest: 'tests/cli-test.mjs',
    },
  })
}

function orchestration() {
  return {
    role: 'orchestrator', status: 'complete',
    summary: 'Plan und Delegation stehen.',
    evidence: ['Lage: Rollen und Projektstruktur gelesen'],
    scope: 'Testabnahme mit Reparaturpfad', acceptance: 'Tests gruen mit echtem Protokoll',
    tests: [], changeReasons: {},
    board: board({ checked: ['Lage'] }),
    plan: { steps: [{ id: 'gate', title: 'Gate', purpose: 'Tests pruefen', depends_on: [], expected_result: 'Protokoll', acceptance: 'Exit 0' }], tests: ['Gate laeuft mit Protokoll'], chain: [{ role: 'thinker', perspective: 'Struktur', contribution: 'Reparaturpfad geordnet' }, { role: 'art-director', perspective: 'Wirkung', contribution: 'klare Rueckmeldung im Thread' }] },
    delegation: [{ role: 'gate', goal: 'Fuehre tests/cli-test.mjs mit run_check aus.' }],
  }
}

const reply = (value) => ({ content: JSON.stringify(value) })

function makeEnv({ replies = [] } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-repair-chat-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(path.join(dir, 'tests'), { recursive: true })
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'src/game.js'), 'module.exports = class Game {}\n')
  fs.writeFileSync(path.join(dir, 'tests/cli-test.mjs'), FAILING_TEST)
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'ziel', version: '1.0.0', scripts: {} }))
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

test('runtime.repair.chat_delegation_repairs_gate', async () => {
  const h = makeEnv({ replies: [
    reply(orchestration()),
    toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c1'),
    reply(gateBlocked()),
    toolCall('write_file', { path: 'tests/cli-test.mjs', content: PASSING_TEST }, 'c2'),
    reply(editorRepair()),
    toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c3'),
    reply(gatePassed()),
  ] })
  try {
    const thread = h.runtime.createThread({ role: 'orchestrator', title: 'Testbelege' })
    const result = await h.runtime.postMessage({ threadId: thread.id, text: 'Liefere die Testprotokolle.' })
    eq(result.job.state, 'complete')
    const children = result.delegatedJobs
    eq(children.map((job) => job.role), ['gate', 'editor', 'gate'])
    eq(children.map((job) => job.state), ['blocked', 'complete', 'complete'])
    includes(children[1].goal, REPAIR_MARKER)
    includes(children[2].goal, RECHECK_MARKER)
    eq(children[2].result.testProtocols[0].ok, true)
    eq(children[2].result.testProtocols[0].exitCode, 0)
    const messages = h.store.listMessages(thread.id)
    eq(messages.map((entry) => entry.role), ['user', 'orchestrator', 'gate', 'editor', 'gate'])
    eq(messages.slice(2).map((entry) => entry.jobId), children.map((job) => job.id))
    eq(h.llm.calls.length, 7)
    eq(h.runtime.store.listJobs().length, 4)
    eq(fs.readFileSync(path.join(h.dir, 'tests/cli-test.mjs'), 'utf8'), PASSING_TEST)
  } finally { h.cleanup() }
})

test('runtime.repair.chat_delegation_repair_bounded', async () => {
  const h = makeEnv({ replies: [
    reply(orchestration()),
    toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c1'),
    reply(gateBlocked()),
    reply(editorRepair()),
    toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c2'),
    reply(gateBlocked()),
    reply(editorRepair()),
    toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c3'),
    reply(gateBlocked()),
  ] })
  try {
    const thread = h.runtime.createThread({ role: 'orchestrator', title: 'Testbelege' })
    const result = await h.runtime.postMessage({ threadId: thread.id, text: 'Liefere die Testprotokolle.' })
    const children = result.delegatedJobs
    eq(children.map((job) => job.role), ['gate', 'editor', 'gate', 'editor', 'gate'])
    eq(children.map((job) => job.state), ['blocked', 'complete', 'blocked', 'complete', 'blocked'])
    const last = h.store.getJob(children[4].id)
    eq(last.result.loopGuard.reason, 'repair_budget_exceeded')
    eq(last.result.loopGuard.rounds, REPAIR_LIMIT)
    eq(last.result.loopGuard.limit, REPAIR_LIMIT)
    const messages = h.store.listMessages(thread.id)
    eq(messages.length, 7)
    eq(messages.slice(2).map((entry) => entry.jobId), children.map((job) => job.id))
    eq(h.runtime.store.listJobs().length, 6)
  } finally { h.cleanup() }
})

test('runtime.repair.chat_repair_continuation', async () => {
  const h = makeEnv({ replies: [
    reply(orchestration()),
    toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c1'),
    reply(gateBlocked()),
    { content: 'Ich habe die Datei angesehen, aber keinen Vertrag geliefert.' },
    toolCall('write_file', { path: 'tests/cli-test.mjs', content: PASSING_TEST }, 'c2'),
    reply(editorRepair()),
  ] })
  try {
    const thread = h.runtime.createThread({ role: 'orchestrator', title: 'Testbelege' })
    const result = await h.runtime.postMessage({ threadId: thread.id, text: 'Liefere die Testprotokolle.' })
    eq(result.job.state, 'complete')
    const children = result.delegatedJobs
    eq(children.map((job) => job.role), ['gate', 'editor'], 'kaputtes JSON ist terminal: kein Folgejob')
    eq(children.map((job) => job.state), ['blocked', 'failed'])
    includes(children[1].goal, REPAIR_MARKER)
    eq(children[1].exit, 95)
    eq(children[1].result.code, 'contract_invalid')
    eq(children[1].result.anomaly.type, 'contract_violation')
    eq(h.store.listJobs().length, 3)
    eq(h.store.listJobs().filter((job) => job.goal.includes(REPAIR_MARKER)).length, 1, 'kein zweiter Editor-Reparaturjob')
    const messages = h.store.listMessages(thread.id)
    eq(messages.map((entry) => entry.role), ['user', 'orchestrator', 'gate', 'editor'])
    eq(h.llm.calls.length, 4, 'kein Modell-Call nach dem kaputten JSON')
    eq(fs.readFileSync(path.join(h.dir, 'tests/cli-test.mjs'), 'utf8'), FAILING_TEST)
  } finally { h.cleanup() }
})
