// Pflichtfaelle fuer die Mehr-Workspace-Runtime: getrennte Stores und
// Event-Logs, ehrliche Fehler, Tick im richtigen Root, Ketten und Apply im
// richtigen Workspace. Der Einzel-Store-Modus bleibt kompatibel.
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
import { createWorkspaceRegistry } from '../../factory/runtime/workspaces.mjs'
import { createStoreRouter } from '../../factory/runtime/store-router.mjs'
import { createWorkspaceGateway } from '../../factory/runtime/service-workspaces.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys, toolCall } from './fake.mjs'

export const required = [
  'runtime.service_ws.isolated_stores_and_logs', 'runtime.service_ws.unknown_workspace_rejected', 'runtime.service_ws.readonly_and_unavailable_rejected', 'runtime.service_ws.tick_runs_in_workspace_root',
  'runtime.service_ws.continuation_stays_in_workspace', 'runtime.service_ws.mission_chain_stays_in_workspace', 'runtime.service_ws.apply_deliverable_in_workspace', 'runtime.service_ws.scan_does_not_open_unused_workspaces',
  'runtime.service_ws.single_store_mode_compat', 'runtime.service_ws.mission_stage_context_and_verdict_block', 'runtime.service_ws.layout_override_used',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles'), libraryDir = path.join(ROOT, 'factory/skill')
const partial = () => ({
  content: JSON.stringify(contract({ status: 'partial', missingInput: 'Mehr Eingang noetig.', tests: [], changeReasons: {} })),
})

function makeEnv({ replies = [], seed = {} } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-service-ws-'))
  const rootDir = path.join(base, 'project'), dataDir = path.join(base, 'data')
  const defaultRoot = path.join(base, 'ws-default'), defaultApply = path.join(base, 'targets', 'default')
  for (const dir of [rootDir, dataDir, defaultRoot, defaultApply]) fs.mkdirSync(dir, { recursive: true })
  const roots = {}
  for (const name of ['alpha', 'beta', 'ro', 'gone', 'gamma']) {
    roots[name] = path.join(base, `ws-${name}`)
    fs.mkdirSync(roots[name], { recursive: true })
  }
  for (const [name, files] of Object.entries(seed)) {
    const root = name === 'default' ? defaultRoot : roots[name]
    for (const [rel, content] of Object.entries(files)) {
      const abs = path.join(root, rel)
      fs.mkdirSync(path.dirname(abs), { recursive: true })
      fs.writeFileSync(abs, content)
    }
  }
  const registry = createWorkspaceRegistry({
    file: ':memory:', rootDir, dataDir, applyDir: defaultApply, workspaceRoot: defaultRoot, env: {},
  })
  registry.register({ name: 'alpha', path: roots.alpha, readOnly: false, confirmWritable: true })
  registry.register({ name: 'beta', path: roots.beta, readOnly: false, confirmWritable: true })
  const router = createStoreRouter({ dataDir, registry })
  const llm = scriptedLlm(replies)
  let clock = 50000
  const runtime = createRuntime({
    router,
    applyDir: defaultApply,
    config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
    skillEngine: createSkillEngine({ libraryDir, rolesDir }),
    llm,
    providers: [TEST_PROVIDER],
    env: {},
    getValues: testKeys(),
    provider: 'testprov',
    rolesDir,
    root: rootDir,
    now: () => (clock += 1),
  })
  return {
    base, rootDir, dataDir, defaultRoot, defaultApply, roots, registry, router, runtime, llm,
    store: (id) => router.context(id).store,
    log: (id) => router.context(id).eventLog,
    cleanup: () => {
      router.close()
      registry.close()
      fs.rmSync(base, { recursive: true, force: true })
    },
  }
}

test('runtime.service_ws.isolated_stores_and_logs', () => {
  const h = makeEnv()
  try {
    eq(h.runtime.workspaces, h.router)
    const jobA = h.runtime.submitJob({ role: 'editor', goal: 'Alpha Arbeit', workspace: 'alpha' })
    const startedB = h.runtime.submitMission({ goal: 'Beta Mission', workspace: 'beta' })
    const jobD = h.runtime.submitJob({ role: 'editor', goal: 'Default Arbeit' })
    eq(h.store('alpha').listJobs().map((job) => job.id), [jobA.id])
    eq(h.store('alpha').listMissions(), [])
    eq(h.store('beta').listJobs().map((job) => job.id), [startedB.job.id])
    eq(h.store('beta').listMissions().map((mission) => mission.id), [startedB.mission.id])
    eq(h.store('default').listJobs().map((job) => job.id), [jobD.id])
    eq(h.store('default').listMissions(), [])
    const logA = h.log('alpha')
    eq(logA.list().map((event) => event.seq), [1])
    eq(logA.list()[0].type, 'job.assigned')
    eq(logA.list()[0].jobId, jobA.id)
    const logB = h.log('beta')
    eq(logB.list().map((event) => event.seq), [1])
    eq(logB.list()[0].jobId, startedB.job.id)
    const logD = h.log('default')
    eq(logD.list().map((event) => event.jobId), [jobD.id])
    eq(logD.lastSeq(), 1)
    ok(fs.existsSync(path.join(h.dataDir, 'stores', 'alpha', 'runtime.db')))
    ok(fs.existsSync(path.join(h.dataDir, 'stores', 'beta', 'runtime.db')))
    ok(fs.existsSync(path.join(h.dataDir, 'stores', 'default', 'runtime.db')))
    ok(fs.existsSync(path.join(h.dataDir, 'stores', 'alpha', 'events.jsonl')))
    ok(fs.existsSync(path.join(h.dataDir, 'stores', 'beta', 'events.jsonl')))
  } finally {
    h.cleanup()
  }
})

test('runtime.service_ws.unknown_workspace_rejected', () => {
  const h = makeEnv()
  try {
    const attempt = (fn) => throws(fn, /./).code
    eq(attempt(() => h.runtime.submitJob({ role: 'editor', goal: 'x', workspace: 'missing' })), 'unknown_workspace')
    eq(attempt(() => h.runtime.submitMission({ goal: 'x', workspace: 'missing' })), 'unknown_workspace')
    eq(attempt(() => h.runtime.createMission({ goal: 'x', workspace: 'missing' })), 'unknown_workspace')
    for (const id of ['default', 'alpha', 'beta']) {
      eq(h.store(id).listJobs(), [])
      eq(h.store(id).listMissions(), [])
      eq(h.log(id).list(), [])
      eq(h.log(id).lastSeq(), 0)
    }
  } finally {
    h.cleanup()
  }
})

test('runtime.service_ws.readonly_and_unavailable_rejected', () => {
  const h = makeEnv()
  try {
    h.registry.register({ name: 'ro', path: h.roots.ro })
    h.registry.register({ name: 'gone', path: h.roots.gone, readOnly: false, confirmWritable: true })
    fs.rmSync(h.roots.gone, { recursive: true, force: true })
    const code = (fn) => throws(fn, /./).code
    eq(code(() => h.runtime.submitJob({ role: 'editor', goal: 'x', workspace: 'ro' })), 'workspace_read_only')
    eq(code(() => h.runtime.submitMission({ goal: 'x', workspace: 'ro' })), 'workspace_read_only')
    eq(code(() => h.runtime.submitJob({ role: 'editor', goal: 'x', workspace: 'gone' })), 'workspace_unavailable')
    eq(code(() => h.runtime.submitMission({ goal: 'x', workspace: 'gone' })), 'workspace_unavailable')
    for (const id of ['default', 'alpha', 'beta', 'ro']) {
      eq(h.store(id).listJobs(), [])
      eq(h.store(id).listMissions(), [])
      eq(h.log(id).list(), [])
      eq(h.log(id).lastSeq(), 0)
    }
  } finally {
    h.cleanup()
  }
})

test('runtime.service_ws.tick_runs_in_workspace_root', async () => {
  const h = makeEnv({
    replies: [
      toolCall('write_file', { path: 'app.txt', content: 'neu\n' }),
      { content: JSON.stringify(contract()) },
    ],
    seed: { alpha: { 'app.txt': 'alt\n' } },
  })
  try {
    const job = h.runtime.submitJob({ role: 'editor', goal: 'Schreibe app.txt in Alpha.', workspace: 'alpha' })
    const outcomes = await h.runtime.tick()
    eq(outcomes.length, 1)
    eq(outcomes[0].jobId, job.id)
    eq(outcomes[0].state, 'complete')
    eq(outcomes[0].exit, 0)
    eq(fs.readFileSync(path.join(h.roots.alpha, 'app.txt'), 'utf8'), 'neu\n')
    notOk(fs.existsSync(path.join(h.defaultRoot, 'app.txt')))
    const stored = h.store('alpha').getJob(job.id)
    eq(stored.state, 'complete')
    ok(stored.deliverable)
    eq(h.store('default').listJobs(), [])
    const types = h.log('alpha').list().map((event) => event.type)
    includes(types, 'job.assigned')
    includes(types, 'job.started')
    includes(types, 'delivery.created')
    includes(types, 'job.completed')
    const seqs = h.log('alpha').list().map((event) => event.seq)
    eq(seqs, seqs.map((_, index) => index + 1))
    eq(h.log('default').list(), [])
  } finally {
    h.cleanup()
  }
})

test('runtime.service_ws.continuation_stays_in_workspace', async () => {
  const h = makeEnv({
    replies: [partial(), { content: JSON.stringify(contract()) }],
    seed: { alpha: { 'app.txt': 'alt\n' } },
  })
  try {
    const first = h.runtime.submitJob({ role: 'editor', goal: 'Fortsetzung in Alpha.', workspace: 'alpha' })
    const outcomes = await h.runtime.tick()
    eq(outcomes.length, 2)
    eq(outcomes[0].state, 'partial')
    eq(outcomes[1].state, 'complete')
    const jobs = h.store('alpha').listJobs()
    eq(jobs.length, 2)
    eq(jobs[1].replacesJobId, first.id)
    eq(jobs[1].generation, 2)
    eq(jobs.map((job) => job.state), ['partial', 'complete'])
    eq(h.store('default').listJobs(), [])
    eq(h.log('alpha').list().filter((event) => event.type === 'job.assigned').length, 2)
    eq(h.log('default').list(), [])
  } finally {
    h.cleanup()
  }
})

test('runtime.service_ws.mission_chain_stays_in_workspace', async () => {
  const h = makeEnv({
    replies: [{
      content: JSON.stringify(contract({
        role: 'orchestrator', scope: 'Mission', acceptance: 'Alle Stufen gruen.', tests: [], changeReasons: {},
      })),
    }],
  })
  try {
    const started = h.runtime.submitMission({ goal: 'Mission in Beta.', workspace: 'beta' })
    const outcomes = await h.runtime.tick({ max: 1, workspace: 'beta' })
    eq(outcomes.length, 1)
    eq(outcomes[0].exit, 0)
    const jobs = h.store('beta').listJobs()
    eq(jobs.length, 2)
    eq(jobs.map((job) => job.stage), ['plan', 'plan-review'])
    eq(jobs[0].missionId, started.mission.id)
    eq(jobs[1].missionId, started.mission.id)
    eq(jobs[0].state, 'complete')
    eq(jobs[1].state, 'queued')
    const mission = h.store('beta').getMission(started.mission.id)
    eq(mission.stageIndex, 1)
    eq(mission.state, 'active')
    eq(h.store('alpha').listJobs(), [])
    eq(h.store('default').listJobs(), [])
    eq(h.log('alpha').list(), [])
    eq(h.log('default').list(), [])
    eq(h.log('beta').list().filter((event) => event.type === 'job.assigned').length, 2)
    eq(await h.runtime.tick({ max: 1, workspace: 'alpha' }), [])
    eq(h.llm.calls.length, 1)
  } finally {
    h.cleanup()
  }
})

test('runtime.service_ws.apply_deliverable_in_workspace', async () => {
  const h = makeEnv({
    replies: [
      toolCall('write_file', { path: 'app.txt', content: 'neu\n' }),
      { content: JSON.stringify(contract()) },
    ],
    seed: { alpha: { 'app.txt': 'alt\n' } },
  })
  try {
    const alphaTarget = path.join(h.rootDir, '.factory', 'targets', 'workspaces', 'alpha')
    fs.mkdirSync(alphaTarget, { recursive: true })
    fs.writeFileSync(path.join(alphaTarget, 'app.txt'), 'alt\n')
    const job = h.runtime.submitJob({ role: 'editor', goal: 'Alpha anwenden.', workspace: 'alpha' })
    await h.runtime.tick()
    const stored = h.store('alpha').getJob(job.id)
    ok(stored.deliverable)
    eq(h.runtime.applyStatus({ workspace: 'alpha' }), { ready: true })
    const applied = h.runtime.applyDeliverable(stored.deliverable.id)
    ok(applied.applied.includes('app.txt'))
    eq(fs.readFileSync(path.join(alphaTarget, 'app.txt'), 'utf8'), 'neu\n')
    const updated = h.store('alpha').getJob(job.id)
    eq(updated.deliverable.applied, true)
    eq(updated.deliverable.appliedTo, applied.target)
    const last = h.log('alpha').list().at(-1)
    eq(last.type, 'delivery.applied')
    eq(last.payload.deliveryId, stored.deliverable.id)
    eq(h.log('default').list(), [])
    const seqBefore = h.log('alpha').lastSeq()
    eq(throws(() => h.runtime.applyDeliverable(stored.deliverable.id), /./).code, 'already_applied')
    eq(h.log('alpha').lastSeq(), seqBefore)
  } finally {
    h.cleanup()
  }
})

test('runtime.service_ws.scan_does_not_open_unused_workspaces', async () => {
  const h = makeEnv({
    replies: [
      toolCall('write_file', { path: 'app.txt', content: 'gamma-neu\n' }),
      { content: JSON.stringify(contract()) },
    ],
    seed: { gamma: { 'app.txt': 'alt\n' } },
  })
  try {
    h.registry.register({ name: 'gamma', path: h.roots.gamma, readOnly: false, confirmWritable: true })
    const storeDir = (id) => path.join(h.dataDir, 'stores', id)
    eq(await h.runtime.tick(), [])
    eq(throws(() => h.runtime.applyDeliverable('dlv-fehlt'), /./).code, 'deliverable_missing')
    for (const id of ['alpha', 'beta', 'gamma']) {
      notOk(fs.existsSync(storeDir(id)), `Scan darf keinen Store fuer ${id} anlegen`)
    }
    const job = h.runtime.submitJob({ role: 'editor', goal: 'Gamma Arbeit', workspace: 'gamma' })
    ok(fs.existsSync(path.join(storeDir('gamma'), 'runtime.db')))
    const outcomes = await h.runtime.tick()
    eq(outcomes.length, 1)
    eq(outcomes[0].jobId, job.id)
    eq(outcomes[0].state, 'complete')
    eq(fs.readFileSync(path.join(h.roots.gamma, 'app.txt'), 'utf8'), 'gamma-neu\n')
    notOk(fs.existsSync(storeDir('alpha')))
    notOk(fs.existsSync(storeDir('beta')))
  } finally {
    h.cleanup()
  }
})

test('runtime.service_ws.single_store_mode_compat', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-service-single-'))
  const ws = path.join(base, 'workspace')
  const target = path.join(base, 'target')
  for (const dir of [ws, target]) {
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'app.txt'), 'alt\n')
  }
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog()
  const runtime = createRuntime({
    store,
    eventLog,
    workspace: createWorkspace({ root: ws }),
    applyDir: target,
    config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
    skillEngine: createSkillEngine({ libraryDir, rolesDir }),
    llm: scriptedLlm([
      toolCall('write_file', { path: 'app.txt', content: 'neu\n' }),
      { content: JSON.stringify(contract()) },
    ]),
    providers: [TEST_PROVIDER],
    env: {},
    getValues: testKeys(),
    provider: 'testprov',
    rolesDir,
    root: base,
    now: () => 70000,
  })
  try {
    const job = runtime.submitJob({ role: 'editor', goal: 'Einzel-Store bleibt.' })
    const outcomes = await runtime.tick()
    eq(outcomes.length, 1)
    eq(outcomes[0].state, 'complete')
    eq(store.listJobs().map((entry) => entry.id), [job.id])
    const stored = store.getJob(job.id)
    ok(stored.deliverable)
    const applied = runtime.applyDeliverable(stored.deliverable.id)
    ok(applied.applied.includes('app.txt'))
    eq(fs.readFileSync(path.join(target, 'app.txt'), 'utf8'), 'neu\n')
    eq(eventLog.list().at(-1).type, 'delivery.applied')
  } finally {
    store.close()
    fs.rmSync(base, { recursive: true, force: true })
  }
})
test('runtime.service_ws.layout_override_used', () => {
  const h = makeEnv()
  try {
    const customTargets = path.join(h.base, 'custom-targets')
    const gateway = createWorkspaceGateway({
      router: h.router, rootDir: h.rootDir, env: {}, applyDir: h.defaultApply,
      layout: { targetsDir: customTargets },
    })
    eq(gateway.resolve('alpha').targetDir, path.join(customTargets, 'workspaces', 'alpha'))
    eq(gateway.resolve('default').targetDir, path.resolve(h.defaultApply))
  } finally {
    h.cleanup()
  }
})
test('runtime.service_ws.mission_stage_context_and_verdict_block', async () => {
  const h = makeEnv({ replies: [
    { content: JSON.stringify(contract({ role: 'orchestrator', scope: 'Mission', acceptance: 'Alle Stufen gruen.', tests: [], changeReasons: {} })) },
    { content: JSON.stringify(contract({ role: 'crosscheck', verdict: 'block', findings: [{ problem: 'Plan blockiert.' }], tests: [], changeReasons: {} })) },
  ] })
  try {
    const started = h.runtime.submitMission({ goal: 'Mission mit blockiertem Plan.', workspace: 'beta' })
    const outcomes = await h.runtime.tick({ max: 2, workspace: 'beta' })
    eq(outcomes.length, 2)
    const jobs = h.store('beta').listJobs()
    eq(jobs.length, 3)
    eq(jobs.map((job) => job.stage), ['plan', 'plan-review', null])
    ok(jobs[1].goal.includes('Stufe plan-review'), 'Stufenauftrag fehlt im Folgejob')
    ok(jobs[1].goal.includes('Scope: Mission'), 'Plan-Scope fehlt im Folgejob')
    ok(jobs[1].goal.includes('Abnahme: Alle Stufen gruen.'), 'Plan-Abnahme fehlt im Folgejob')
    eq(jobs[2].role, 'orchestrator')
    eq(jobs[2].state, 'queued')
    ok(jobs[2].goal.includes('[review-reparatur]'), 'Reparaturmarker fehlt im Reparaturjob')
    ok(jobs[2].goal.includes('Plan blockiert.'), 'Befund fehlt im Reparaturjob')
    const mission = h.store('beta').getMission(started.mission.id)
    eq(mission.state, 'active', 'blockierte Pruefung repariert autonom weiter')
    eq(mission.stageIndex, 1)
    eq(h.store('beta').listJobs().length, 3)
  } finally {
    h.cleanup()
  }
})
