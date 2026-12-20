// Pflichtfaelle fuer Vertragswahrheit (D2/D3): test-agent fuehrt echte
// Pruefungen aus und seine passed-Behauptungen brauchen Protokolle; eine
// Dateiaenderung ohne bestandenen Test kippt Job, Exit, XP und Mission ehrlich
// auf partial.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine, normalizeSkill, runValidators } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys, toolCall } from './fake.mjs'

export const required = [
  'runtime.truth.complete_without_passed_test_partial',
  'runtime.truth.complete_with_warnings_without_test_partial',
  'runtime.truth.mission_halts_on_unproven_change',
  'runtime.truth.contradicted_claim_not_proof',
  'runtime.truth.nameless_passed_claim_fails',
  'runtime.evidence.test_agent_claims_need_protocol',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

function writeFiles(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, content)
  }
}

function makeRuntime({ replies = [], files = {}, skillEngine = null } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-truth-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  writeFiles(dir, files)
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog()
  const workspace = createWorkspace({ root: dir })
  const engine = skillEngine ?? createSkillEngine({ libraryDir, rolesDir })
  const llm = scriptedLlm(replies)
  let clock = 10000
  const runtime = createRuntime({
    store, eventLog, workspace, applyDir: targetDir,
    config: { maxSteps: 8, budgets: { requestTimeoutMs: 1000 } },
    skillEngine: engine, llm, providers: [TEST_PROVIDER], env: {}, getValues: testKeys(), provider: 'testprov',
    rolesDir, root: baseDir, now: () => (clock += 1), evidenceDir: path.join(baseDir, 'evidence'),
  })
  return { baseDir, dir, store, eventLog, workspace, runtime, cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) } }
}

const writeApp = () => toolCall('write_file', { path: 'app.txt', content: 'neu\n' })

test('runtime.truth.complete_without_passed_test_partial', async () => {
  const h = makeRuntime({
    files: { 'app.txt': 'alt\n' },
    replies: [writeApp(), { content: JSON.stringify(contract({ tests: [], changeReasons: { 'app.txt': 'Neuer Inhalt.' } })) }],
  })
  try {
    const job = h.runtime.submitJob({ role: 'editor', goal: 'Schreibe app.txt neu.' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'partial')
    eq(outcome.exit, 96)
    const stored = h.store.getJob(job.id)
    eq(stored.state, 'partial')
    eq(stored.exit, 96)
    eq(stored.deliverable.status, 'partial')
    eq(stored.deliverable.report.tests, [])
    eq(stored.result.contract.status, 'complete', 'der Modellvertrag bleibt unverfaelscht sichtbar; der Job traegt partial')
    const rows = h.store.listSkillProgress('editor')
    ok(rows.length > 0)
    ok(rows.every((entry) => entry.xp === 2), 'partial bringt reduzierte XP statt voller complete-XP')
    const waiting = h.eventLog.list().find((event) => event.type === 'job.waiting' && event.jobId === job.id)
    ok(waiting, 'job.waiting fehlt fuer den partial-Job')
    eq(waiting.payload, { state: 'partial' })
  } finally { h.cleanup() }
})

test('runtime.truth.complete_with_warnings_without_test_partial', async () => {
  const h = makeRuntime({
    files: { 'app.txt': 'alt\n' },
    replies: [
      writeApp(),
      { content: JSON.stringify(contract({
        status: 'complete_with_warnings', tests: [{ name: 'unit', status: 'not_run', evidence: 'nicht gelaufen' }],
        changeReasons: { 'app.txt': 'Neuer Inhalt.' },
      })) },
    ],
  })
  try {
    const job = h.runtime.submitJob({ role: 'editor', goal: 'Schreibe app.txt neu.' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'partial')
    eq(outcome.exit, 96)
    eq(h.store.getJob(job.id).deliverable.status, 'partial')
    eq(h.store.listSkillProgress('editor').every((entry) => entry.xp === 2), true)
  } finally { h.cleanup() }

  const guard = normalizeSkill({ id: 'needs-proof', name: 'Needs Proof', source: 'builtin', validators: [{ type: 'requires_fields', fields: ['proofX'] }] })
  const skillEngine = { select: () => [guard], run: (selected, output) => runValidators(selected, output) }
  const finding = makeRuntime({
    files: { 'app.txt': 'alt\n' }, skillEngine,
    replies: [writeApp(), { content: JSON.stringify(contract({ tests: [], changeReasons: { 'app.txt': 'Neuer Inhalt.' } })) }],
  })
  try {
    finding.runtime.submitJob({ role: 'editor', goal: 'Schreibe app.txt neu.' })
    const outcome = await finding.runtime.runNext()
    eq(outcome.state, 'partial', 'Skill-Befund plus fehlender Test kippt ebenfalls auf partial')
    eq(outcome.exit, 96)
  } finally { finding.cleanup() }

  const blocked = makeRuntime({
    files: { 'app.txt': 'alt\n' },
    replies: [
      writeApp(),
      { content: JSON.stringify(contract({
        status: 'blocked', blockedReason: 'Absichtlich blockiert.', tests: [], changeReasons: { 'app.txt': 'Neuer Inhalt.' },
      })) },
    ],
  })
  try {
    const job = blocked.runtime.submitJob({ role: 'editor', goal: 'Schreibe app.txt neu.' })
    const outcome = await blocked.runtime.runNext()
    eq(outcome.state, 'blocked', 'blocked bleibt blocked und wird nicht in partial umgedeutet')
    eq(outcome.exit, 96)
    eq(blocked.store.getJob(job.id).deliverable.status, 'blocked')
    eq(blocked.store.listSkillProgress('editor').every((entry) => entry.xp === 0), true)
  } finally { blocked.cleanup() }
})

test('runtime.truth.mission_halts_on_unproven_change', async () => {
  const base = { tests: [], changeReasons: {} }
  const h = makeRuntime({
    files: { 'app.txt': 'alt\n' },
    replies: [
      { content: JSON.stringify(contract({ role: 'orchestrator', scope: 'Mission', acceptance: 'Alle Stufen.', ...base })) },
      { content: JSON.stringify(contract({ role: 'crosscheck', verdict: 'pass', findings: [], ...base })) },
      writeApp(),
      { content: JSON.stringify(contract({ role: 'editor', tests: [], changeReasons: { 'app.txt': 'Neuer Inhalt.' } })) },
    ],
  })
  try {
    const started = h.runtime.submitMission({ goal: 'Mission mit ungeprueftem Schreibschritt.' })
    eq((await h.runtime.runNext()).state, 'complete')
    eq((await h.runtime.runNext()).state, 'complete')
    const implement = await h.runtime.runNext()
    eq(implement.state, 'partial')
    eq(implement.exit, 96)
    const mission = h.store.getMission(started.mission.id)
    eq(mission.state, 'blocked', 'Mission haelt nach ungeprueftem Schreibschritt an')
    eq(mission.stageIndex, 2)
    const jobs = h.store.listJobs().filter((job) => job.missionId === started.mission.id)
    ok(jobs.every((job) => job.stage !== 'adversarial-review'), 'keine spaetere Stufe wird enqueued')
    const implJob = jobs.find((job) => job.id === implement.jobId)
    eq(implJob.state, 'partial')
    eq(implJob.exit, 96)
    eq(implJob.deliverable.status, 'partial')
  } finally { h.cleanup() }
})

const PASSING_TEST = "console.log('cli-test: gruen')\nprocess.exit(0)\n"
const FAILING_TEST = "console.error('mcp-http: kaputt')\nprocess.exit(4)\n"
const agentContract = (over = {}) => JSON.stringify({
  role: 'test-agent', status: 'complete', summary: 'Pruefung mit echtem Protokoll abgeschlossen.',
  evidence: ['tests/cli-test.mjs: Exit 0'], tests: [{ name: 'tests/cli-test.mjs', status: 'passed', evidence: 'Exit 0' }],
  board: { state: 'done', summary: 'Pruefung abgeschlossen.', openTasks: [], knownIssues: [], checked: ['tests/cli-test.mjs'], handoff: '' },
  ...over,
})

test('runtime.evidence.test_agent_claims_need_protocol', async () => {
  const unproven = makeRuntime({ replies: [{ content: agentContract() }] })
  try {
    const job = unproven.runtime.submitJob({ role: 'test-agent', goal: 'Pruefe tests/cli-test.mjs.', stage: 'harden' })
    const outcome = await unproven.runtime.runNext()
    eq(outcome.state, 'complete_with_warnings')
    const stored = unproven.store.getJob(job.id)
    ok(stored.result.skillFindings.some((entry) => entry.code === 'test_without_protocol'))
    eq(stored.result.testProtocols, undefined)
  } finally { unproven.cleanup() }

  const contradict = makeRuntime({
    files: { 'tests/mcp-http-test.mjs': FAILING_TEST },
    replies: [
      toolCall('run_check', { path: 'tests/mcp-http-test.mjs' }, 'c1'),
      { content: agentContract({ tests: [{ name: 'tests/mcp-http-test.mjs', status: 'passed', evidence: 'behauptet gruen' }] }) },
    ],
  })
  try {
    const job = contradict.runtime.submitJob({ role: 'test-agent', goal: 'Pruefe tests/mcp-http-test.mjs.', stage: 'harden' })
    const outcome = await contradict.runtime.runNext()
    eq(outcome.state, 'complete_with_warnings')
    const stored = contradict.store.getJob(job.id)
    eq(stored.result.testProtocols[0].exitCode, 4)
    ok(stored.result.skillFindings.some((entry) => entry.code === 'protocol_contradicts_claim'))
  } finally { contradict.cleanup() }

  const real = makeRuntime({
    files: { 'tests/cli-test.mjs': PASSING_TEST },
    replies: [toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c1'), { content: agentContract() }],
  })
  try {
    const job = real.runtime.submitJob({ role: 'test-agent', goal: 'Pruefe tests/cli-test.mjs.', stage: 'harden' })
    const outcome = await real.runtime.runNext()
    eq(outcome.state, 'complete')
    eq(outcome.exit, 0)
    const stored = real.store.getJob(job.id)
    eq(stored.result.skillFindings, [])
    eq(stored.result.testProtocols.length, 1)
    includes(stored.result.testProtocols[0].stdout, 'cli-test: gruen')
  } finally { real.cleanup() }
})

// Eine passed-Behauptung ohne Testnamen ist kein Beleg: der Bericht verlangt
// einen Namen, sonst ist die Lieferung ungueltig und der Lauf scheitert sichtbar.
test('runtime.truth.nameless_passed_claim_fails', async () => {
  const h = makeRuntime({
    files: { 'app.txt': 'alt\n' },
    replies: [
      writeApp(),
      { content: JSON.stringify(contract({
        tests: [{ name: '', status: 'passed', evidence: 'behauptet gruen' }],
        changeReasons: { 'app.txt': 'Neuer Inhalt.' },
      })) },
    ],
  })
  try {
    const job = h.runtime.submitJob({ role: 'editor', goal: 'Schreibe app.txt neu.' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'failed', 'unbenannter Test ist keine Lieferung')
    eq(outcome.exit, 99, 'Laufzeitfehler endet mit Exit 99')
    const stored = h.store.getJob(job.id)
    eq(stored.state, 'failed')
    eq(stored.result.code, 'delivery_failed')
    ok(!stored.deliverable, 'gescheiterte Lieferung wird nicht abgelegt')
  } finally { h.cleanup() }
})

test('runtime.truth.contradicted_claim_not_proof', async () => {
  const h = makeRuntime({
    files: { 'app.txt': 'alt\n', 'tests/mcp-http-test.mjs': FAILING_TEST },
    replies: [
      toolCall('run_check', { path: 'tests/mcp-http-test.mjs' }, 'c1'),
      () => {
        fs.writeFileSync(path.join(h.dir, 'app.txt'), 'fremd\n')
        return { content: agentContract({
          tests: [{ name: 'tests/mcp-http-test.mjs', status: 'passed', evidence: 'behauptet gruen' }],
          changeReasons: { 'app.txt': 'Fremdaenderung im Workspace.' },
        }) }
      },
    ],
  })
  try {
    const job = h.runtime.submitJob({ role: 'test-agent', goal: 'Pruefe tests/mcp-http-test.mjs.', stage: 'harden' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'partial', 'widersprochene passed-Behauptung ist kein bestandener Test')
    eq(outcome.exit, 96)
    const stored = h.store.getJob(job.id)
    ok(stored.result.skillFindings.some((entry) => entry.code === 'protocol_contradicts_claim' && entry.testName === 'tests/mcp-http-test.mjs'))
    eq(stored.deliverable.status, 'partial')
    eq(stored.deliverable.report.tests[0].status, 'passed', 'die Modellbehauptung bleibt im Bericht sichtbar, der Job traegt partial')
  } finally { h.cleanup() }
})
