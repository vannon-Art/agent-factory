// Pflichtfaelle fuer getrenntes Anwendungsziel und persistiertes `applied`:
// echte Runtime, echter Store, echte API auf Port 0, gescriptetes Modell.
// Kein Netz, keine echten Keys; alle Verzeichnisse sind synthetische Temp-Dirs.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes, throws } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'
import { scriptedLlm, toolCall } from '../runtime/fake.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const ROLES = path.join(ROOT, 'factory', 'roles')
const LIBRARY = path.join(ROOT, 'factory', 'skill')

export const required = [
  'api.applyflow.separate_target_and_workspace_untouched',
  'api.applyflow.persisted_applied_after_reopen',
  'api.applyflow.api_snapshot_and_apply',
  'api.applyflow.missing_target_code',
  'api.applyflow.target_inside_workspace_rejected',
  'api.applyflow.conflict_not_marked',
]

const PROVIDER = Object.freeze({
  id: 'fake', name: 'Fake', baseUrl: 'http://127.0.0.1:9/v1', defaultModel: 'fake-model',
  models: [{ id: 'fake-model' }], keyEnv: [], supportsTools: true, maxTokens: 256,
})

const CONTRACT = {
  role: 'editor',
  status: 'complete',
  summary: 'Die Datei out.txt wurde angelegt und gelesen.',
  evidence: ['out.txt: neue Datei im Workspace'],
  tests: [{ name: 'datei-kontrolle', status: 'passed', evidence: 'out.txt per read_file geprueft' }],
  changeReasons: { 'out.txt': 'Neue Datei fuer den Lauf.' },
  board: {
    state: 'done', summary: 'Datei angelegt.', openTasks: [], knownIssues: [],
    checked: ['out.txt'], handoff: '',
  },
}

function writeStep() {
  return toolCall('write_file', { path: 'out.txt', content: 'Hallo Ziel.\n' }, 'call-1')
}

function contractStep() {
  return { content: JSON.stringify(CONTRACT), toolCalls: [] }
}

function makeDirs() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-applyflow-'))
  const workspaceRoot = path.join(base, 'workspace')
  const targetRoot = path.join(base, 'target')
  const staticDir = path.join(base, 'static')
  for (const dir of [workspaceRoot, targetRoot, staticDir]) fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><title>Factory</title>')
  return { base, workspaceRoot, targetRoot, staticDir }
}

function makeRuntime({ base, workspaceRoot, targetRoot, storeFile = ':memory:', llm, now } = {}) {
  let tick = 1_700_000_000_000
  const clock = now || (() => { tick += 1; return tick })
  const store = createStore({ file: storeFile, now: clock })
  const eventLog = createEventLog({ now: clock })
  const skillEngine = createSkillEngine({ libraryDir: LIBRARY, rolesDir: ROLES })
  const workspace = createWorkspace({ root: workspaceRoot })
  const runtime = createRuntime({
    store, eventLog, workspace, applyDir: targetRoot,
    config: { maxSteps: 4, budgets: { requestTimeoutMs: 5000 } },
    skillEngine, llm: llm || scriptedLlm([writeStep(), contractStep()]),
    providers: [PROVIDER], provider: PROVIDER.id, env: {}, getValues: () => [],
    root: base, rolesDir: ROLES, now: clock,
  })
  return { runtime, store, eventLog }
}

async function produce(runtime) {
  const job = runtime.submitJob({ role: 'editor', goal: 'Lege bitte die Datei out.txt an.' })
  const outcomes = await runtime.tick()
  const stored = runtime.store.getJob(job.id)
  ok(stored && stored.deliverable, 'Deliverable muss nach dem Editor-Turn existieren')
  eq(outcomes[0].state, 'complete')
  return { jobId: job.id, deliverable: stored.deliverable }
}

async function withApi(runtime, staticDir, fn) {
  const api = createApiServer({
    runtime, auth: createAuthWall({ host: '127.0.0.1', token: '' }), staticDir, autoTick: false,
  })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  try {
    await fn(started.url)
  } finally {
    await api.close()
  }
}

async function call(url, route, { method = 'GET' } = {}) {
  const res = await fetch(`${url}${route}`, { method })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { json = null }
  return { status: res.status, json, text }
}

test('api.applyflow.separate_target_and_workspace_untouched', async () => {
  const dirs = makeDirs()
  fs.writeFileSync(path.join(dirs.targetRoot, 'basis.txt'), 'Basis im Ziel.\n')
  fs.writeFileSync(path.join(dirs.workspaceRoot, 'nur-workspace.txt'), 'Bleibt im Workspace.\n')
  const { runtime, store } = makeRuntime(dirs)
  try {
    const { deliverable } = await produce(runtime)
    eq(fs.existsSync(path.join(dirs.targetRoot, 'out.txt')), false, 'Turn schreibt nicht ins Ziel')
    eq(fs.readFileSync(path.join(dirs.workspaceRoot, 'out.txt'), 'utf8'), 'Hallo Ziel.\n')
    const result = runtime.applyDeliverable(deliverable.id)
    includes(result.applied, 'out.txt')
    eq(result.removed, [])
    ok(typeof result.target === 'string' && result.target.trim(), 'target-Label fehlt')
    ok(typeof result.appliedAt === 'string' && !Number.isNaN(Date.parse(result.appliedAt)), 'appliedAt ungueltig')
    eq(fs.readFileSync(path.join(dirs.targetRoot, 'out.txt'), 'utf8'), 'Hallo Ziel.\n')
    eq(fs.readFileSync(path.join(dirs.targetRoot, 'basis.txt'), 'utf8'), 'Basis im Ziel.\n')
    eq(fs.readFileSync(path.join(dirs.workspaceRoot, 'nur-workspace.txt'), 'utf8'), 'Bleibt im Workspace.\n')
    eq(fs.readFileSync(path.join(dirs.workspaceRoot, 'out.txt'), 'utf8'), 'Hallo Ziel.\n')
    notOk(fs.existsSync(path.join(dirs.targetRoot, 'nur-workspace.txt')))
  } finally {
    store.close()
    fs.rmSync(dirs.base, { recursive: true, force: true })
  }
})

test('api.applyflow.persisted_applied_after_reopen', async () => {
  const dirs = makeDirs()
  const storeFile = path.join(dirs.base, 'data', 'runtime.db')
  const first = makeRuntime({ ...dirs, storeFile })
  let result
  let jobId
  let deliverableId
  try {
    const produced = await produce(first.runtime)
    jobId = produced.jobId
    deliverableId = produced.deliverable.id
    result = first.runtime.applyDeliverable(deliverableId)
    const appliedJob = first.store.getJob(jobId)
    eq(appliedJob.deliverable.applied, true)
    eq(appliedJob.deliverable.appliedAt, result.appliedAt)
    eq(appliedJob.deliverable.appliedTo, result.target)
  } finally {
    first.store.close()
  }
  const second = makeRuntime({ ...dirs, storeFile, llm: scriptedLlm([contractStep()]) })
  try {
    const job = second.store.getJob(jobId)
    ok(job && job.deliverable, 'Deliverable muss nach Reopen da sein')
    eq(job.deliverable.applied, true)
    eq(job.deliverable.appliedAt, result.appliedAt)
    eq(job.deliverable.appliedTo, result.target)
    eq(second.runtime.applyStatus().ready, true)
    second.store.close()
  } finally {
    fs.rmSync(dirs.base, { recursive: true, force: true })
  }
})

test('api.applyflow.api_snapshot_and_apply', async () => {
  const dirs = makeDirs()
  const { runtime, store } = makeRuntime(dirs)
  try {
    const { jobId, deliverable } = await produce(runtime)
    await withApi(runtime, dirs.staticDir, async (url) => {
      const before = await call(url, '/api/snapshot')
      eq(before.status, 200)
      eq(before.json.apply, { ready: true })
      eq(before.json.deliverables[0].applied, false)
      eq(before.json.deliverables[0].appliedAt, null)
      eq(before.json.deliverables[0].appliedTo, null)
      const beforeJob = await call(url, `/api/jobs/${jobId}/deliverable`)
      eq(beforeJob.status, 200)
      eq(beforeJob.json.applied, false)
      eq(beforeJob.json.appliedAt, null)
      eq(beforeJob.json.appliedTo, null)
      const apply = await call(url, `/api/deliverables/${deliverable.id}/apply`, { method: 'POST' })
      eq(apply.status, 200)
      includes(apply.json.applied, 'out.txt')
      eq(apply.json.removed, [])
      ok(typeof apply.json.target === 'string' && apply.json.target.trim())
      ok(typeof apply.json.appliedAt === 'string' && !Number.isNaN(Date.parse(apply.json.appliedAt)))
      eq(fs.readFileSync(path.join(dirs.targetRoot, 'out.txt'), 'utf8'), 'Hallo Ziel.\n')
      const after = await call(url, '/api/snapshot')
      eq(after.status, 200)
      eq(after.json.apply, { ready: true })
      eq(after.json.deliverables[0].applied, true)
      eq(after.json.deliverables[0].appliedAt, apply.json.appliedAt)
      eq(after.json.deliverables[0].appliedTo, apply.json.target)
      const jobDeliverable = await call(url, `/api/jobs/${jobId}/deliverable`)
      eq(jobDeliverable.status, 200)
      eq(jobDeliverable.json.applied, true)
      eq(jobDeliverable.json.appliedAt, apply.json.appliedAt)
      eq(jobDeliverable.json.appliedTo, apply.json.target)
      const again = await call(url, `/api/deliverables/${deliverable.id}/apply`, { method: 'POST' })
      eq(again.status, 409)
      eq(again.json.code, 'already_applied')
    })
  } finally {
    store.close()
    fs.rmSync(dirs.base, { recursive: true, force: true })
  }
})

test('api.applyflow.missing_target_code', async () => {
  const dirs = makeDirs()
  const missingTarget = path.join(dirs.base, 'fehlt-noch')
  const { runtime, store } = makeRuntime({ ...dirs, targetRoot: missingTarget })
  try {
    const { deliverable } = await produce(runtime)
    eq(runtime.applyStatus().ready, false)
    const direct = throws(() => runtime.applyDeliverable(deliverable.id), /Ziel|fehlt/i)
    eq(direct.code, 'apply_target_missing')
    await withApi(runtime, dirs.staticDir, async (url) => {
      const snap = await call(url, '/api/snapshot')
      eq(snap.json.apply, { ready: false })
      const res = await call(url, `/api/deliverables/${deliverable.id}/apply`, { method: 'POST' })
      eq(res.status, 409)
      eq(res.json.code, 'apply_target_missing')
      eq(fs.existsSync(missingTarget), false)
    })
  } finally {
    store.close()
    fs.rmSync(dirs.base, { recursive: true, force: true })
  }
})

test('api.applyflow.target_inside_workspace_rejected', async () => {
  const dirs = makeDirs()
  const cases = [dirs.workspaceRoot, path.join(dirs.workspaceRoot, 'ziel'), path.dirname(dirs.workspaceRoot)]
  for (const targetRoot of cases) {
    const store = createStore({ file: ':memory:' })
    try {
      const error = throws(() => createRuntime({
        store,
        eventLog: createEventLog(),
        workspace: createWorkspace({ root: dirs.workspaceRoot }),
        applyDir: targetRoot,
        skillEngine: createSkillEngine({ libraryDir: LIBRARY, rolesDir: ROLES }),
        llm: scriptedLlm([contractStep()]),
        providers: [PROVIDER], provider: PROVIDER.id, env: {}, getValues: () => [],
        root: dirs.base, rolesDir: ROLES,
      }), /Ziel|Workspace/i)
      eq(error.code, 'apply_target_invalid')
    } finally {
      store.close()
    }
  }
  fs.rmSync(dirs.base, { recursive: true, force: true })
})

test('api.applyflow.conflict_not_marked', async () => {
  const dirs = makeDirs()
  fs.writeFileSync(path.join(dirs.targetRoot, 'out.txt'), 'Schon da.\n')
  const { runtime, store } = makeRuntime(dirs)
  try {
    const { jobId, deliverable } = await produce(runtime)
    const direct = throws(() => runtime.applyDeliverable(deliverable.id), /./)
    notOk(direct.code === 'already_applied', 'Konflikt ist kein Doppel-Apply')
    const job = store.getJob(jobId)
    notOk(job.deliverable.applied === true, 'Konflikt darf nicht als angewendet gelten')
    eq(fs.readFileSync(path.join(dirs.targetRoot, 'out.txt'), 'utf8'), 'Schon da.\n')
    await withApi(runtime, dirs.staticDir, async (url) => {
      const res = await call(url, `/api/deliverables/${deliverable.id}/apply`, { method: 'POST' })
      eq(res.status, 409)
      notOk(res.json.code === 'already_applied')
      const snap = await call(url, '/api/snapshot')
      eq(snap.json.deliverables[0].applied, false)
      eq(snap.json.deliverables[0].appliedAt, null)
      eq(snap.json.deliverables[0].appliedTo, null)
      eq(fs.readFileSync(path.join(dirs.targetRoot, 'out.txt'), 'utf8'), 'Schon da.\n')
    })
  } finally {
    store.close()
    fs.rmSync(dirs.base, { recursive: true, force: true })
  }
})
