// Pflichtfaelle fuer die Runtime als Ganzes: Auftrag annehmen, autonom
// abarbeiten, Deliverable anwenden und offene Laeufe genau dreimal fortsetzen.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes, throws } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys, toolCall } from './fake.mjs'

export const required = [
  'runtime.service.submit_assigns',
  'runtime.service.submit_rejects_bad',
  'runtime.service.tick_completes_delivers_applies',
  'runtime.service.apply_missing',
  'runtime.service.continuation_cap',
  'runtime.service.contract_error_continues_once',
  'runtime.service.complete_no_continuation',
  'runtime.service.mission_stage_passed',
  'runtime.service.mission_runs_all_stages',
  'runtime.service.mission_blocks_after_cap',
  'runtime.service.apply_target_missing',
  'runtime.service.apply_target_invalid',
  'runtime.service.apply_conflict_not_persisted',
  'runtime.service.apply_persists_across_reopen',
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

function makeService({ replies = [], files = { 'app.txt': 'alt\n' }, targetExists = true, targetFiles } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-service-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(dir, { recursive: true })
  writeFiles(dir, files)
  if (targetExists) {
    fs.mkdirSync(targetDir, { recursive: true })
    writeFiles(targetDir, targetFiles ?? files)
  }
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog()
  const workspace = createWorkspace({ root: dir })
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  const llm = scriptedLlm(replies)
  let clock = 10000
  const runtime = createRuntime({
    store,
    eventLog,
    workspace,
    applyDir: targetDir,
    config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
    skillEngine,
    llm,
    providers: [TEST_PROVIDER],
    env: {},
    getValues: testKeys(),
    provider: 'testprov',
    rolesDir,
    root: baseDir,
    now: () => (clock += 1),
  })
  return {
    dir, targetDir, baseDir, store, eventLog, workspace, llm, runtime,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

const partial = () => ({
  content: JSON.stringify(contract({ status: 'partial', missingInput: 'Mehr Eingang noetig.', tests: [], changeReasons: {} })),
})

test('runtime.service.submit_assigns', () => {
  const h = makeService({ replies: [] })
  const job = h.runtime.submitJob({ role: 'editor', goal: 'Schreibe app.txt neu.' })
  eq(job.state, 'queued')
  ok(job.id.startsWith('job-'))
  eq(job.generation, 1)
  eq(h.store.getJob(job.id).state, 'queued')
  const events = h.eventLog.list()
  eq(events.length, 1)
  eq(events[0].type, 'job.assigned')
  eq(events[0].jobId, job.id)
  eq(events[0].seq, 1)
  eq(events[0].payload, { state: 'queued' })
  eq(h.eventLog.lastSeq(), 1)
  h.cleanup()
})

test('runtime.service.submit_rejects_bad', async () => {
  const h = makeService({ replies: [] })
  eq(throws(() => h.runtime.submitJob({ role: 'gibt-es-nicht', goal: 'x' }), /unbekannt/).code, 'unknown_role')
  eq(throws(() => h.runtime.submitJob({ role: 'editor', goal: '   ' }), /Ziel/).code, 'bad_request')
  eq(throws(() => h.runtime.submitJob({ role: 'editor', goal: 'x', stage: 'quatsch' }), /Unbekannte/).code, 'unknown_stage')
  eq(throws(() => h.runtime.submitMission({ goal: '   ' }), /Ziel/).code, 'bad_request')
  eq(h.eventLog.list(), [])
  eq(h.store.listJobs(), [])
  h.cleanup()
})

test('runtime.service.mission_stage_passed', async () => {
  const h = makeService({ replies: [] })
  const job = h.runtime.submitJob({ role: 'editor', goal: 'Haerte die Datei.', stage: 'harden', missionId: 'm-1' })
  eq(job.stage, 'harden')
  eq(job.missionId, 'm-1')
  eq(h.store.getJob(job.id).stage, 'harden')
  h.cleanup()
})

test('runtime.service.mission_runs_all_stages', async () => {
  const h = makeService({ replies: [
    { content: JSON.stringify(contract({ role: 'orchestrator', scope: 'Mission', acceptance: 'Alle Stufen gruen.', tests: [], changeReasons: {} })) },
    { content: JSON.stringify(contract({ role: 'crosscheck', verdict: 'pass', findings: [], tests: [], changeReasons: {} })) },
    toolCall('write_file', { path: 'app.txt', content: 'neu\n' }),
    { content: JSON.stringify(contract({ role: 'editor' })) },
    { content: JSON.stringify(contract({ role: 'evil-twin', verdict: 'pass', findings: [], tests: [], changeReasons: {} })) },
    { content: JSON.stringify(contract({ role: 'test-agent', tests: [], changeReasons: {} })) },
    { content: JSON.stringify(contract({ role: 'gate', tests: [], changeReasons: {} })) },
    { content: JSON.stringify(contract({ role: 'publish', tests: [], changeReasons: {} })) },
  ] })
  const started = h.runtime.submitMission({ goal: 'Mission ueber alle Stufen.' })
  eq(started.mission.stage, 'plan')
  eq(started.job.role, 'orchestrator')
  eq(started.job.stage, 'plan')
  eq(started.job.missionId, started.mission.id)
  const outcomes = await h.runtime.tick()
  eq(outcomes.length, 7)
  const jobs = h.store.listJobs()
  eq(jobs.map((job) => job.stage), ['plan', 'plan-review', 'implement', 'adversarial-review', 'harden', 'final-gate', 'push'])
  eq(jobs.map((job) => job.role), ['orchestrator', 'crosscheck', 'editor', 'evil-twin', 'test-agent', 'gate', 'publish'])
  ok(jobs.every((job) => job.missionId === started.mission.id))
  const implement = jobs.find((job) => job.stage === 'implement')
  eq(implement.state, 'complete')
  ok(implement.deliverable && implement.deliverable.status === 'complete')
  const mission = h.store.getMission(started.mission.id)
  eq(mission.state, 'done')
  eq(mission.stageIndex, 6)
  h.cleanup()
})

test('runtime.service.mission_blocks_after_cap', async () => {
  const planPartial = () => ({
    content: JSON.stringify(contract({
      role: 'orchestrator', scope: 'Mission', acceptance: 'Alle Stufen.',
      status: 'partial', missingInput: 'Mehr Eingang noetig.', tests: [], changeReasons: {},
    })),
  })
  const h = makeService({ replies: [planPartial(), planPartial(), planPartial(), planPartial()] })
  const started = h.runtime.submitMission({ goal: 'Kommt nicht durch.' })
  const outcomes = await h.runtime.tick()
  eq(outcomes.length, 3)
  const mission = h.store.getMission(started.mission.id)
  eq(mission.state, 'blocked')
  eq(mission.stageIndex, 0)
  eq(h.store.listJobs().length, 3)
  ok(h.store.listJobs().every((job) => job.stage === 'plan' && job.role === 'orchestrator'))
  h.cleanup()
})

test('runtime.service.tick_completes_delivers_applies', async () => {
  const h = makeService({ replies: [
    toolCall('write_file', { path: 'app.txt', content: 'neu\n' }),
    { content: JSON.stringify(contract()) },
  ] })
  const job = h.runtime.submitJob({ role: 'editor', goal: 'Schreibe app.txt neu.' })
  const outcomes = await h.runtime.tick()
  eq(outcomes.length, 1)
  eq(outcomes[0].jobId, job.id)
  eq(outcomes[0].state, 'complete')
  eq(outcomes[0].exit, 0)
  const stored = h.store.getJob(job.id)
  eq(stored.state, 'complete')
  eq(stored.deliverable.status, 'complete')
  const types = h.eventLog.list().map((event) => event.type)
  includes(types, 'job.assigned')
  includes(types, 'job.started')
  includes(types, 'delivery.created')
  includes(types, 'job.completed')
  const seqs = h.eventLog.list().map((event) => event.seq)
  eq(seqs, seqs.map((_, index) => index + 1))
  eq(h.eventLog.lastSeq(), seqs.length)
  eq(await h.runtime.tick(), [])
  // Der Agent schreibt in den Workspace; das Ziel bleibt bis zum Anwenden alt.
  eq(fs.readFileSync(path.join(h.dir, 'app.txt'), 'utf8'), 'neu\n')
  eq(fs.readFileSync(path.join(h.targetDir, 'app.txt'), 'utf8'), 'alt\n')
  eq(h.runtime.applyStatus(), { ready: true })
  const applied = h.runtime.applyDeliverable(stored.deliverable.id)
  ok(applied.applied.includes('app.txt'))
  eq(applied.removed, [])
  eq(applied.target, 'target')
  ok(typeof applied.appliedAt === 'string' && applied.appliedAt.length > 0)
  eq(fs.readFileSync(path.join(h.targetDir, 'app.txt'), 'utf8'), 'neu\n')
  eq(fs.readFileSync(path.join(h.dir, 'app.txt'), 'utf8'), 'neu\n')
  const updated = h.store.getJob(job.id)
  eq(updated.deliverable.applied, true)
  eq(updated.deliverable.appliedAt, applied.appliedAt)
  eq(updated.deliverable.appliedTo, 'target')
  const last = h.eventLog.list().at(-1)
  eq(last.type, 'delivery.applied')
  eq(last.jobId, job.id)
  eq(last.payload, { deliveryId: stored.deliverable.id, appliedAt: applied.appliedAt, target: 'target' })
  const before = h.eventLog.lastSeq()
  const again = throws(() => h.runtime.applyDeliverable(stored.deliverable.id), /bereits angewendet/)
  eq(again.code, 'already_applied')
  eq(h.eventLog.lastSeq(), before)
  h.cleanup()
})

test('runtime.service.apply_missing', async () => {
  const h = makeService({ replies: [] })
  const error = throws(() => h.runtime.applyDeliverable('dlv-gibts-nicht'), /fehlt/)
  eq(error.code, 'deliverable_missing')
  h.cleanup()
})

test('runtime.service.apply_target_missing', async () => {
  const h = makeService({
    targetExists: false,
    replies: [
      toolCall('write_file', { path: 'app.txt', content: 'neu\n' }),
      { content: JSON.stringify(contract()) },
    ],
  })
  const job = h.runtime.submitJob({ role: 'editor', goal: 'Schreibe app.txt neu.' })
  await h.runtime.tick()
  const stored = h.store.getJob(job.id)
  ok(stored.deliverable, 'Deliverable entstand im Workspace')
  eq(h.runtime.applyStatus(), { ready: false })
  const error = throws(() => h.runtime.applyDeliverable(stored.deliverable.id), /Anwendungsziel fehlt/)
  eq(error.code, 'apply_target_missing')
  notOk(h.store.getJob(job.id).deliverable.applied)
  notOk(h.eventLog.list().some((event) => event.type === 'delivery.applied'))
  h.cleanup()
})

test('runtime.service.apply_target_invalid', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-apply-guard-'))
  const ws = path.join(base, 'workspace')
  fs.mkdirSync(ws, { recursive: true })
  const make = (workspaceRoot, options) => createRuntime({
    store: createStore({ file: ':memory:' }),
    eventLog: createEventLog(),
    workspace: createWorkspace({ root: workspaceRoot }),
    config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
    llm: scriptedLlm([]),
    providers: [TEST_PROVIDER],
    env: {},
    getValues: testKeys(),
    provider: 'testprov',
    rolesDir,
    root: base,
    ...options,
  })
  eq(throws(() => make(ws, { applyDir: ws }), /getrennt/).code, 'apply_target_invalid')
  eq(throws(() => make(ws, { applyDir: path.join(ws, 'unter') }), /getrennt/).code, 'apply_target_invalid')
  eq(throws(() => make(ws, { env: { FACTORY_APPLY_DIR: 'workspace' } }), /getrennt/).code, 'apply_target_invalid')
  const parentWs = path.join(base, 'ziel', 'workspace')
  fs.mkdirSync(parentWs, { recursive: true })
  eq(throws(() => make(parentWs, { applyDir: path.join(base, 'ziel') }), /getrennt/).code, 'apply_target_invalid')
  fs.rmSync(base, { recursive: true, force: true })
})

test('runtime.service.apply_conflict_not_persisted', async () => {
  const h = makeService({
    targetFiles: { 'app.txt': 'anders\n' },
    replies: [
      toolCall('write_file', { path: 'app.txt', content: 'neu\n' }),
      { content: JSON.stringify(contract()) },
    ],
  })
  const job = h.runtime.submitJob({ role: 'editor', goal: 'Schreibe app.txt neu.' })
  await h.runtime.tick()
  const stored = h.store.getJob(job.id)
  const error = throws(() => h.runtime.applyDeliverable(stored.deliverable.id), /Kontext|passt|Patch|Hunk|Zeile/i)
  notOk(error?.code === 'already_applied')
  notOk(h.store.getJob(job.id).deliverable.applied)
  notOk(h.eventLog.list().some((event) => event.type === 'delivery.applied'))
  eq(fs.readFileSync(path.join(h.targetDir, 'app.txt'), 'utf8'), 'anders\n')
  fs.writeFileSync(path.join(h.targetDir, 'app.txt'), 'alt\n')
  const applied = h.runtime.applyDeliverable(stored.deliverable.id)
  eq(applied.target, 'target')
  eq(fs.readFileSync(path.join(h.targetDir, 'app.txt'), 'utf8'), 'neu\n')
  eq(h.store.getJob(job.id).deliverable.applied, true)
  h.cleanup()
})

test('runtime.service.apply_persists_across_reopen', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-apply-persist-'))
  const ws = path.join(base, 'workspace')
  const targetDir = path.join(base, 'target')
  for (const dir of [ws, targetDir]) {
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'app.txt'), 'alt\n')
  }
  const storeFile = path.join(base, 'runtime.db')
  const buildRuntime = (store, replies) => createRuntime({
    store,
    eventLog: createEventLog(),
    workspace: createWorkspace({ root: ws }),
    applyDir: targetDir,
    config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
    skillEngine: createSkillEngine({ libraryDir, rolesDir }),
    llm: scriptedLlm(replies),
    providers: [TEST_PROVIDER],
    env: {},
    getValues: testKeys(),
    provider: 'testprov',
    rolesDir,
    root: base,
    now: () => 50000,
  })
  const store = createStore({ file: storeFile })
  const runtime = buildRuntime(store, [
    toolCall('write_file', { path: 'app.txt', content: 'neu\n' }),
    { content: JSON.stringify(contract()) },
  ])
  const job = runtime.submitJob({ role: 'editor', goal: 'Schreibe app.txt neu.' })
  await runtime.tick()
  const stored = store.getJob(job.id)
  const applied = runtime.applyDeliverable(stored.deliverable.id)
  store.close()
  const reopened = createStore({ file: storeFile })
  const persisted = reopened.getJob(job.id)
  eq(persisted.deliverable.applied, true)
  eq(persisted.deliverable.appliedAt, applied.appliedAt)
  eq(persisted.deliverable.appliedTo, 'target')
  const runtime2 = buildRuntime(reopened, [])
  const error = throws(() => runtime2.applyDeliverable(stored.deliverable.id), /bereits angewendet/)
  eq(error.code, 'already_applied')
  reopened.close()
  fs.rmSync(base, { recursive: true, force: true })
})

test('runtime.service.continuation_cap', async () => {
  const h = makeService({ replies: [partial(), partial(), partial(), partial(), partial()] })
  h.runtime.submitJob({ role: 'editor', goal: 'Schreibe app.txt neu.' })
  const outcomes = await h.runtime.tick()
  eq(outcomes.length, 3)
  ok(outcomes.every((outcome) => outcome.state === 'partial' && outcome.exit === 96))
  const jobs = h.store.listJobs()
  eq(jobs.length, 3)
  eq(jobs.map((job) => job.generation), [1, 2, 3])
  eq(jobs.map((job) => job.state), ['partial', 'partial', 'partial'])
  eq(jobs[1].replacesJobId, jobs[0].id)
  eq(jobs[2].replacesJobId, jobs[1].id)
  eq(jobs[0].replacesJobId, null)
  eq(h.eventLog.list().filter((event) => event.type === 'job.assigned').length, 3)
  eq(await h.runtime.tick(), [])
  eq(h.store.listJobs().length, 3)
  eq(h.llm.calls.length, 3)
  h.cleanup()
})

test('runtime.service.contract_error_continues_once', async () => {
  const h = makeService({ replies: [{ content: '{"role":"editor"}' }, partial()] })
  h.runtime.submitJob({ role: 'editor', goal: 'Schreibe app.txt neu.' })
  const first = await h.runtime.runNext()
  eq(first.state, 'failed')
  eq(first.exit, 95)
  const jobs = h.store.listJobs()
  eq(jobs.length, 1, 'Vertragsfehler ist terminal: kein Folgejob')
  eq(jobs[0].state, 'failed')
  eq(jobs[0].result.code, 'contract_invalid')
  ok(jobs[0].result.anomaly && jobs[0].result.anomaly.type === 'contract_violation')
  eq(h.eventLog.list().filter((event) => event.type === 'job.assigned').length, 1)
  eq(h.llm.calls.length, 1, 'kein zweiter Modell-Call')
  eq(h.eventLog.list().filter((event) => event.type === 'skill.learned').length, 0, 'kein XP fuer kaputten Vertrag')
  h.cleanup()
})

test('runtime.service.complete_no_continuation', async () => {
  const h = makeService({ replies: [
    { content: JSON.stringify(contract({ tests: [], changeReasons: {} })) },
    { content: JSON.stringify(contract({ tests: [], changeReasons: {} })) },
  ] })
  h.runtime.submitJob({ role: 'editor', goal: 'Schreibe app.txt neu.' })
  const outcomes = await h.runtime.tick()
  eq(outcomes.length, 1)
  eq(outcomes[0].state, 'complete')
  eq(h.store.listJobs().length, 1)
  eq(await h.runtime.tick(), [])
  eq(h.llm.calls.length, 1)
  h.cleanup()
})
