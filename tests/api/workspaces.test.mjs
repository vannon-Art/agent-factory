// Pflichtfaelle fuer Workspace-API: Registry-Routen, Scoping von Jobs,
// Missionen, Snapshot, Deliverables, Agents, Events/SSE und Kompatibilitaet.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createWorkspaceRegistry } from '../../factory/runtime/workspaces.mjs'
import { createStoreRouter } from '../../factory/runtime/store-router.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const ROLES = path.join(ROOT, 'factory', 'roles')
const LIBRARY = path.join(ROOT, 'factory', 'skill')

export const required = [
  'api.workspaces.list_and_register', 'api.workspaces.register_validation', 'api.workspaces.delete_guards',
  'api.workspaces.scope_jobs_missions_snapshot', 'api.workspaces.bad_workspace_params', 'api.workspaces.events_and_sse_scoped',
  'api.workspaces.readonly_and_unavailable_blocked', 'api.workspaces.auth_wall', 'api.workspaces.single_store_compat',
]

async function call(url, route, { method = 'GET', body, headers = {} } = {}) {
  const init = { method, headers: { ...headers } }
  if (body !== undefined) {
    init.body = typeof body === 'string' ? body : JSON.stringify(body)
    init.headers['content-type'] = init.headers['content-type'] || 'application/json'
  }
  const res = await fetch(`${url}${route}`, init)
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { json = null }
  return { status: res.status, json, text, headers: res.headers }
}

function makeDirs(base) {
  const dataDir = path.join(base, 'data')
  const applyDir = path.join(base, 'targets', 'e2e')
  const workspaceRoot = path.join(base, 'default-ws')
  const staticDir = path.join(base, 'static')
  for (const dir of [dataDir, applyDir, workspaceRoot, staticDir]) fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><title>Factory</title>')
  return { dataDir, applyDir, workspaceRoot, staticDir }
}

async function withApi(options, fn) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-ws-api-'))
  const dirs = makeDirs(base)
  const registry = createWorkspaceRegistry({
    file: path.join(dirs.dataDir, 'registry.db'),
    rootDir: ROOT, dataDir: dirs.dataDir, applyDir: dirs.applyDir,
    workspaceRoot: dirs.workspaceRoot, env: {},
  })
  const router = createStoreRouter({ dataDir: dirs.dataDir, registry, now: () => 7000 })
  const skillEngine = createSkillEngine({ libraryDir: LIBRARY, rolesDir: ROLES })
  const runtime = createRuntime({
    router, skillEngine, applyDir: dirs.applyDir,
    config: { maxSteps: 4, budgets: { requestTimeoutMs: 5000 } },
    llm: { async chat() { throw new Error('kein Modellaufruf erwartet') } },
    providers: [], env: {}, getValues: () => [], root: base, rolesDir: ROLES, now: () => 7100,
  })
  const auth = createAuthWall({ host: '127.0.0.1', token: options.token || '' })
  const api = createApiServer({ runtime, auth, staticDir: dirs.staticDir, autoTick: false, now: () => 4242 })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  const mkdir = (name) => {
    const dir = path.join(base, name)
    fs.mkdirSync(dir, { recursive: true })
    return dir
  }
  try {
    await fn({ url: started.url, runtime, router, registry, base, dirs, mkdir })
  } finally {
    await api.close()
    router.close()
    registry.close?.()
    fs.rmSync(base, { recursive: true, force: true })
  }
}

function register(url, name, dir, extra = {}) {
  const body = { name, path: dir, readOnly: false, confirmWritable: true, ...extra }
  return call(url, '/api/workspaces', { method: 'POST', body })
}

async function firstSseFrame(url, route, wantedType) {
  const controller = new AbortController()
  try {
    const stream = await fetch(`${url}${route}`, { signal: controller.signal })
    eq(stream.status, 200)
    const reader = stream.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    const deadline = Date.now() + 3000
    while (Date.now() < deadline) {
      const chunk = await Promise.race([
        reader.read(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('SSE-Timeout')), Math.max(1, deadline - Date.now()))),
      ])
      if (chunk.done) break
      buffer += decoder.decode(chunk.value, { stream: true })
      const blocks = buffer.split('\n\n')
      buffer = blocks.pop()
      for (const block of blocks) {
        if (!block.includes('data:')) continue
        const lines = block.split('\n')
        const data = JSON.parse(lines.find((line) => line.startsWith('data: ')).slice(6))
        if (data.type === wantedType) {
          return { id: Number(lines.find((line) => line.startsWith('id: ')).slice(4)), data }
        }
      }
    }
    return null
  } finally {
    controller.abort()
  }
}

test('api.workspaces.list_and_register', async () => {
  await withApi({}, async ({ url, mkdir, base }) => {
    const empty = await call(url, '/api/workspaces')
    eq(empty.status, 200)
    eq(empty.json.workspaces, [{ id: 'default', label: 'Default', readOnly: false, available: true, source: 'default', managed: false }])
    const alphaDir = mkdir('alpha')
    const created = await register(url, 'alpha', alphaDir)
    eq(created.status, 201)
    eq(created.json.workspace, { id: 'alpha', label: 'alpha', readOnly: false, available: true, source: 'registry', managed: false })
    notOk('root' in created.json.workspace)
    const list = await call(url, '/api/workspaces')
    eq(list.json.workspaces.map((entry) => entry.id), ['default', 'alpha'])
    notOk(list.text.includes(base))
    notOk(list.text.includes(alphaDir))
    const roDir = mkdir('ro-default')
    const ro = await call(url, '/api/workspaces', { method: 'POST', body: { name: 'ro1', path: roDir } })
    eq(ro.status, 201)
    eq(ro.json.workspace.readOnly, true)
  })
})

test('api.workspaces.register_validation', async () => {
  await withApi({}, async ({ url, mkdir, base, dirs }) => {
    const alphaDir = mkdir('alpha')
    eq((await register(url, 'alpha', alphaDir)).status, 201)
    const missingDir = path.join(base, 'fehlt')
    const filePath = path.join(base, 'datei.txt')
    fs.writeFileSync(filePath, 'x')
    const nested = path.join(alphaDir, 'unter')
    fs.mkdirSync(nested)
    const cases = [
      [{ name: 'x', path: alphaDir, extra: true }, 400, 'bad_request'],
      [{ name: 'bad name!', path: alphaDir }, 400, 'bad_request'],
      [{ name: {}, path: alphaDir }, 400, 'bad_request'],
      [{ name: 'default', path: alphaDir }, 409, 'workspace_exists'],
      [{ name: 'rel', path: 'relativ/pfad' }, 400, 'workspace_path_invalid'],
      [{ name: 'missing', path: missingDir }, 400, 'workspace_path_invalid'],
      [{ name: 'file', path: filePath }, 400, 'workspace_path_invalid'],
      [{ name: 'root', path: ROOT }, 400, 'workspace_path_protected'],
      [{ name: 'data', path: dirs.dataDir }, 400, 'workspace_path_protected'],
      [{ name: 'dup-path', path: alphaDir }, 409, 'workspace_path_duplicate'],
      [{ name: 'alpha', path: mkdir('other-alpha') }, 409, 'workspace_exists'],
      [{ name: 'nested', path: nested }, 409, 'workspace_nested'],
      [{ name: 'noconfirm', path: mkdir('noconfirm'), readOnly: false, confirmWritable: false }, 400, 'confirm_writable_required'],
    ]
    for (const [body, status, code] of cases) {
      const res = await call(url, '/api/workspaces', { method: 'POST', body })
      eq(res.status, status, JSON.stringify(body))
      eq(res.json.code, code, JSON.stringify(body))
    }
    const list = await call(url, '/api/workspaces')
    eq(list.json.workspaces.map((entry) => entry.id), ['default', 'alpha'])
  })
})

test('api.workspaces.delete_guards', async () => {
  await withApi({}, async ({ url, mkdir, router, dirs }) => {
    const alphaDir = mkdir('alpha')
    eq((await register(url, 'alpha', alphaDir)).status, 201)
    eq((await register(url, 'beta', mkdir('beta'))).status, 201)
    const missing = await call(url, '/api/workspaces/unbekannt', { method: 'DELETE' })
    eq(missing.status, 404)
    eq(missing.json.code, 'workspace_missing')
    const builtin = await call(url, '/api/workspaces/default', { method: 'DELETE' })
    eq(builtin.status, 409)
    eq(builtin.json.code, 'workspace_protected')
    const jobRes = await call(url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Laeuft noch', workspace: 'alpha' } })
    eq(jobRes.status, 201)
    const busy = await call(url, '/api/workspaces/alpha', { method: 'DELETE' })
    eq(busy.status, 409)
    eq(busy.json.code, 'workspace_busy')
    includes((await call(url, '/api/workspaces')).json.workspaces.map((entry) => entry.id), 'alpha')
    router.context('alpha').store.finishJob(jobRes.json.job.id, { state: 'complete', exit: 0, now: 9000 })
    const removed = await call(url, '/api/workspaces/alpha', { method: 'DELETE' })
    eq(removed.status, 200)
    eq(removed.json, { removed: true, id: 'alpha' })
    notOk(fs.existsSync(path.join(dirs.dataDir, 'stores', 'alpha')))
    eq((await call(url, '/api/workspaces')).json.workspaces.map((entry) => entry.id), ['default', 'beta'])
    eq((await call(url, '/api/workspaces/alpha', { method: 'DELETE' })).status, 404)
    eq((await call(url, '/api/workspaces/alpha', { method: 'GET' })).status, 405)
  })
})

test('api.workspaces.scope_jobs_missions_snapshot', async () => {
  await withApi({}, async ({ url, mkdir, router }) => {
    eq((await register(url, 'alpha', mkdir('alpha'))).status, 201)
    eq((await register(url, 'beta', mkdir('beta'))).status, 201)
    const alphaJob = await call(url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Alpha Job', workspace: 'alpha' } })
    eq(alphaJob.status, 201)
    eq(alphaJob.json.job.workspace, 'alpha')
    eq(alphaJob.json.job.state, 'queued')
    const betaMission = await call(url, '/api/missions', { method: 'POST', body: { goal: 'Beta Mission', workspace: 'beta' } })
    eq(betaMission.status, 201)
    eq(betaMission.json.mission.workspace, 'beta')
    eq(betaMission.json.mission.jobIds.length, 1)
    const jobId = alphaJob.json.job.id
    const missionId = betaMission.json.mission.id
    const jobsA = await call(url, '/api/jobs?workspace=alpha')
    eq(jobsA.json.jobs.map((job) => job.id), [jobId])
    eq(jobsA.json.jobs[0].workspace, 'alpha')
    eq((await call(url, '/api/jobs')).json.jobs, [])
    eq((await call(url, '/api/jobs?workspace=beta')).json.jobs.length, 1)
    eq((await call(url, `/api/jobs/${encodeURIComponent(jobId)}?workspace=alpha`)).status, 200)
    eq((await call(url, `/api/jobs/${encodeURIComponent(jobId)}?workspace=beta`)).status, 404)
    const missionsB = await call(url, '/api/missions?workspace=beta')
    eq(missionsB.json.missions.map((mission) => mission.id), [missionId])
    eq(missionsB.json.missions[0].workspace, 'beta')
    eq((await call(url, '/api/missions')).json.missions, [])
    eq((await call(url, `/api/missions/${encodeURIComponent(missionId)}?workspace=beta`)).status, 200)
    eq((await call(url, '/api/missions?workspace=alpha')).json.missions, [])
    eq((await call(url, `/api/missions/${encodeURIComponent(missionId)}?workspace=alpha`)).json.code, 'mission_missing')
    const snapA = await call(url, '/api/snapshot?workspace=alpha')
    eq(snapA.json.workspace, 'alpha')
    eq(snapA.json.jobs.map((job) => job.id), [jobId])
    eq(snapA.json.missions, [])
    ok(snapA.json.lastSeq >= 1)
    const snapB = await call(url, '/api/snapshot?workspace=beta')
    eq(snapB.json.workspace, 'beta')
    eq(snapB.json.missions.map((mission) => mission.id), [missionId])
    eq(snapB.json.jobs.length, 1)
    ok(snapB.json.lastSeq >= 1)
    const snapDefault = await call(url, '/api/snapshot')
    eq(snapDefault.json.workspace, 'default')
    eq(snapDefault.json.jobs, [])
    eq(snapDefault.json.missions, [])
    eq(snapDefault.json.lastSeq, 0)
    router.context('alpha').store.setSkillProgress('editor', 'unified-diff', { xp: 25, level: 1, now: 8000 })
    eq((await call(url, '/api/agents?workspace=alpha')).json.agents.map((agent) => agent.role), ['editor'])
    eq((await call(url, '/api/agents?workspace=beta')).json.agents, [])
    router.context('alpha').store.finishJob(jobId, {
      state: 'complete', exit: 0, now: 8100,
      deliverable: { id: 'dlv-alpha', status: 'complete', patch: '', files: [], report: { summary: 'ok', tests: [], risks: [], nextActions: [] } },
    })
    eq((await call(url, '/api/deliverables?workspace=alpha')).json.deliverables.map((entry) => entry.id), ['dlv-alpha'])
    eq((await call(url, '/api/deliverables?workspace=beta')).json.deliverables, [])
    eq((await call(url, `/api/jobs/${encodeURIComponent(jobId)}/deliverable?workspace=alpha`)).status, 200)
    eq((await call(url, `/api/jobs/${encodeURIComponent(jobId)}/deliverable?workspace=beta`)).status, 404)
  })
})

test('api.workspaces.bad_workspace_params', async () => {
  await withApi({}, async ({ url, mkdir, router, base }) => {
    const alphaDir = mkdir('alpha')
    eq((await register(url, 'alpha', alphaDir)).status, 201)
    for (const ws of ['', 7, null]) {
      const res = await call(url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'x', workspace: ws } })
      eq(res.status, 400, JSON.stringify(ws))
      eq(res.json.code, 'bad_request')
    }
    const unknownJob = await call(url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'x', workspace: 'gibt-es-nicht' } })
    eq(unknownJob.status, 400)
    eq(unknownJob.json.code, 'unknown_workspace')
    const unknownMission = await call(url, '/api/missions', { method: 'POST', body: { goal: 'x', workspace: 'gibt-es-nicht' } })
    eq(unknownMission.status, 400)
    eq(unknownMission.json.code, 'unknown_workspace')
    eq((await call(url, '/api/jobs?workspace=')).json.code, 'bad_request')
    eq((await call(url, '/api/jobs?workspace=gibt-es-nicht')).json.code, 'unknown_workspace')
    eq((await call(url, '/api/snapshot?workspace=gibt-es-nicht')).status, 400)
    eq((await call(url, '/api/events?workspace=')).status, 400)
    eq(router.context('alpha').store.listJobs(), [])
    eq(router.context('default').store.listJobs(), [])
    notOk(fs.existsSync(path.join(base, 'unexpected')))
  })
})

test('api.workspaces.events_and_sse_scoped', async () => {
  await withApi({}, async ({ url, mkdir, router }) => {
    eq((await register(url, 'alpha', mkdir('alpha'))).status, 201)
    eq((await register(url, 'beta', mkdir('beta'))).status, 201)
    const jobA = await call(url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Alpha', workspace: 'alpha' } })
    const jobB = await call(url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Beta', workspace: 'beta' } })
    const eventsA = await call(url, '/api/events?workspace=alpha&after=0')
    eq(eventsA.status, 200)
    eq(eventsA.json.events.map((event) => event.type), ['job.assigned'])
    eq(eventsA.json.events[0].jobId, jobA.json.job.id)
    eq(eventsA.json.lastSeq, 1)
    const eventsB = await call(url, '/api/events?workspace=beta&after=0')
    eq(eventsB.json.events.map((event) => event.type), ['job.assigned'])
    eq(eventsB.json.events[0].jobId, jobB.json.job.id)
    eq(eventsB.json.lastSeq, 1)
    const frame = await firstSseFrame(url, '/api/events/stream?workspace=alpha&after=0', 'job.assigned')
    ok(frame, 'SSE muss job.assigned fuer alpha liefern')
    eq(frame.id, 1)
    eq(frame.data.jobId, jobA.json.job.id)
    await call(url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Alpha 2', workspace: 'alpha' } })
    eq((await call(url, '/api/events?workspace=alpha&after=0')).json.lastSeq, 2)
    eq((await call(url, '/api/events?workspace=beta&after=0')).json.lastSeq, 1)
    eq(router.context('beta').eventLog.lastSeq(), 1)
  })
})

test('api.workspaces.readonly_and_unavailable_blocked', async () => {
  await withApi({}, async ({ url, mkdir, router }) => {
    const roDir = mkdir('ro')
    const ro = await call(url, '/api/workspaces', { method: 'POST', body: { name: 'ro', path: roDir, readOnly: true } })
    eq(ro.status, 201)
    eq(ro.json.workspace.readOnly, true)
    const jobRes = await call(url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Verboten', workspace: 'ro' } })
    eq(jobRes.status, 409)
    eq(jobRes.json.code, 'workspace_read_only')
    const missionRes = await call(url, '/api/missions', { method: 'POST', body: { goal: 'Verboten', workspace: 'ro' } })
    eq(missionRes.status, 409)
    eq(missionRes.json.code, 'workspace_read_only')
    eq(router.context('ro').store.listJobs(), [])
    const goneDir = mkdir('gone')
    eq((await register(url, 'gone', goneDir)).status, 201)
    fs.rmSync(goneDir, { recursive: true, force: true })
    const goneJob = await call(url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Weg', workspace: 'gone' } })
    eq(goneJob.status, 409)
    eq(goneJob.json.code, 'workspace_unavailable')
    eq(router.context('gone').store.listJobs(), [])
  })
})

test('api.workspaces.auth_wall', async () => {
  const token = 'ws-token-123'
  await withApi({ token }, async ({ url, mkdir }) => {
    const dir = mkdir('alpha')
    const denied = await call(url, '/api/workspaces')
    eq(denied.status, 401)
    eq(denied.json.code, 'unauthorized')
    const deniedPost = await call(url, '/api/workspaces', { method: 'POST', body: { name: 'alpha', path: dir, readOnly: false, confirmWritable: true } })
    eq(deniedPost.status, 401)
    const bearer = { authorization: `Bearer ${token}` }
    eq((await call(url, '/api/workspaces', { headers: bearer })).status, 200)
    const created = await call(url, '/api/workspaces', {
      method: 'POST', headers: { 'x-factory-token': token },
      body: { name: 'alpha', path: dir, readOnly: false, confirmWritable: true },
    })
    eq(created.status, 201)
    eq((await call(url, '/api/snapshot?workspace=alpha', { headers: bearer })).status, 200)
    eq((await call(url, '/api/snapshot?workspace=alpha')).status, 401)
  })
})

test('api.workspaces.single_store_compat', async () => {
  const job = {
    id: 'job-alt', state: 'queued', role: 'editor', goal: 'Alt', missionId: null, stage: null,
    exit: null, result: null, deliverable: null, replacesJobId: null, generation: 1, createdAt: 1, updatedAt: 1,
  }
  const log = createEventLog({ now: () => 5000 })
  const skills = createSkillEngine({ libraryDir: LIBRARY, rolesDir: ROLES, builtins: [] })
  const runtime = {
    store: { listJobs: () => [job], getJob: (id) => (id === job.id ? job : null), listSkillProgress: () => [], listMissions: () => [] },
    eventLog: log, skillEngine: skills, applyStatus: () => ({ ready: true }),
    tick: async () => [], submitJob: () => { throw new Error('nicht gebraucht') }, applyDeliverable: async () => ({}),
  }
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-ws-compat-'))
  const staticDir = path.join(base, 'static')
  fs.mkdirSync(staticDir)
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><title>Factory</title>')
  const api = createApiServer({ runtime, auth: createAuthWall({ host: '127.0.0.1', token: '' }), staticDir, autoTick: false, now: () => 1234 })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  try {
    const snap = await call(started.url, '/api/snapshot')
    eq(snap.status, 200)
    eq(snap.json.jobs.length, 1)
    notOk('workspace' in snap.json.jobs[0])
    eq((await call(started.url, '/api/jobs')).json.jobs.length, 1)
    notOk('workspace' in (await call(started.url, '/api/jobs')).json.jobs[0])
    const list = await call(started.url, '/api/workspaces')
    eq(list.status, 200)
    eq(list.json.workspaces.map((entry) => entry.id), ['default'])
    const dir = path.join(base, 'alpha')
    fs.mkdirSync(dir)
    const created = await call(started.url, '/api/workspaces', { method: 'POST', body: { name: 'alpha', path: dir, readOnly: false, confirmWritable: true } })
    eq(created.status, 400)
    eq(created.json.code, 'workspaces_unavailable')
    const del = await call(started.url, '/api/workspaces/default', { method: 'DELETE' })
    eq(del.status, 400)
    eq(del.json.code, 'workspaces_unavailable')
    eq((await call(started.url, '/api/snapshot?workspace=default')).status, 200)
    const unknown = await call(started.url, '/api/snapshot?workspace=alpha')
    eq(unknown.status, 400)
    eq(unknown.json.code, 'unknown_workspace')
  } finally {
    await api.close()
    fs.rmSync(base, { recursive: true, force: true })
  }
})
