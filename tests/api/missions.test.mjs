// Pflichtfaelle fuer den Missions-HTTP-Endpunkt: Start nicht blockierend,
// Validierung mit ehrlichen Fehlercodes, Auth-Wand, Mission-Views im Snapshot,
// Events/SSE ohne erfundene mission.*-Typen und echte Runtime/Store-Kette.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { EVENT_TYPES } from '../../factory/core/events.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const required = [
  'api.missions.create_and_snapshot',
  'api.missions.validation_bad_goal',
  'api.missions.body_errors_and_limits',
  'api.missions.method_and_not_found',
  'api.missions.auth_wall',
  'api.missions.non_blocking_tick',
  'api.missions.events_and_sse',
  'api.missions.real_runtime_flow',
  'api.missions.error_mapping',
]

function makeRuntime({ store = createStore({ file: ':memory:' }), eventLog = createEventLog({ now: () => 9000 }), tickImpl } = {}) {
  let seq = 0
  const runtime = {
    store, eventLog, skillEngine: { list: () => [] }, tickCalls: 0, submitError: null,
    applyStatus: () => ({ ready: true }),
    tick() {
      runtime.tickCalls += 1
      return tickImpl ? tickImpl() : Promise.resolve([])
    },
    submitJob() { throw new Error('nicht gebraucht') },
    applyDeliverable: async () => { throw new Error('nicht gebraucht') },
    submitMission({ goal } = {}) {
      if (runtime.submitError) throw runtime.submitError
      seq += 1
      const at = 1700000000000 + seq
      const mission = store.createMission({ id: `mission-test-${seq}`, goal, now: at })
      const job = store.createJob({ id: `job-test-${seq}`, role: 'orchestrator', goal, missionId: mission.id, stage: 'plan', now: at })
      eventLog.append({ type: 'job.assigned', jobId: job.id, payload: { state: 'queued' } })
      return { mission: { ...mission, stage: 'plan' }, job }
    },
  }
  return runtime
}

async function withApi(options, fn) {
  const runtime = options.runtime || makeRuntime()
  const staticDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-missions-static-'))
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><title>Factory</title>')
  const auth = createAuthWall({ host: '127.0.0.1', token: options.token || '' })
  const api = createApiServer({ runtime, auth, staticDir, autoTick: options.autoTick === true, now: () => 4242 })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  try {
    await fn({ url: started.url, runtime, api })
  } finally {
    await api.close()
    runtime.store.close?.()
    fs.rmSync(staticDir, { recursive: true, force: true })
  }
}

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

async function firstSseFrame(response, wantedType) {
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let frame = null
  const deadline = Date.now() + 3000
  while (Date.now() < deadline && !frame) {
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
        frame = { id: Number(lines.find((line) => line.startsWith('id: ')).slice(4)), data }
      }
    }
  }
  await reader.cancel().catch(() => {})
  return frame
}

test('api.missions.create_and_snapshot', async () => {
  await withApi({ autoTick: false }, async ({ url, runtime }) => {
    const emptySnap = await call(url, '/api/snapshot')
    eq(emptySnap.status, 200)
    eq(emptySnap.json.missions, [])
    eq(emptySnap.json.apply, { ready: true })
    ok(Array.isArray(emptySnap.json.jobs) && Array.isArray(emptySnap.json.deliverables))
    const created = await call(url, '/api/missions', { method: 'POST', body: { goal: '  Projekt bauen  ' } })
    eq(created.status, 201)
    const mission = created.json.mission
    ok(typeof mission.id === 'string' && mission.id.startsWith('mission-'))
    eq(mission.goal, 'Projekt bauen')
    eq(mission.state, 'active')
    eq(mission.stageIndex, 0)
    eq(mission.stage, 'plan')
    eq(mission.jobIds.length, 1)
    ok(Number.isInteger(mission.createdAt) && Number.isInteger(mission.updatedAt))
    const job = runtime.store.getJob(mission.jobIds[0])
    ok(job, 'erster Stufen-Job muss angelegt sein')
    eq(job.missionId, mission.id)
    eq(job.stage, 'plan')
    eq(job.role, 'orchestrator')
    eq(job.state, 'queued')
    const list = await call(url, '/api/missions')
    eq(list.status, 200)
    eq(list.json.missions, [mission])
    const single = await call(url, `/api/missions/${encodeURIComponent(mission.id)}`)
    eq(single.status, 200)
    eq(single.json.mission, mission)
    const snap = await call(url, '/api/snapshot')
    eq(snap.status, 200)
    eq(snap.json.missions, [mission])
    eq(snap.json.jobs.length, 1)
    ok(Array.isArray(snap.json.progression))
    eq(typeof snap.json.lastSeq, 'number')
    const second = await call(url, '/api/missions', { method: 'POST', body: { goal: 'Zweites Ziel' } })
    eq(second.status, 201)
    const other = second.json.mission
    eq(other.jobIds.length, 1)
    notOk(mission.jobIds.includes(other.jobIds[0]))
    eq((await call(url, '/api/missions')).json.missions.map((entry) => entry.id), [mission.id, other.id])
    eq((await call(url, `/api/missions/${encodeURIComponent(mission.id)}`)).json.mission.jobIds, mission.jobIds)
    eq((await call(url, `/api/missions/${encodeURIComponent(other.id)}`)).json.mission.jobIds, other.jobIds)
    eq(runtime.tickCalls, 0)
  })
})
test('api.missions.validation_bad_goal', async () => {
  await withApi({ autoTick: false }, async ({ url, runtime }) => {
    const badBodies = [
      {}, { goal: '' }, { goal: '   ' }, { goal: 123 }, { goal: null }, { goal: {} }, { goal: [] },
      { goal: 'x'.repeat(4001) }, { goal: 'ok', extra: true }, { goal: 'ok', stages: ['plan'] },
    ]
    for (const body of badBodies) {
      const res = await call(url, '/api/missions', { method: 'POST', body })
      eq(res.status, 400, JSON.stringify(body).slice(0, 80))
      eq(res.json.code, 'bad_request')
    }
    eq(runtime.store.listJobs().length, 0)
    eq(runtime.store.listMissions(), [])
    eq(runtime.eventLog.lastSeq(), 0)
    eq(runtime.tickCalls, 0)
    const boundary = await call(url, '/api/missions', { method: 'POST', body: { goal: 'x'.repeat(4000) } })
    eq(boundary.status, 201)
    eq(boundary.json.mission.goal.length, 4000)
    const trimmed = await call(url, '/api/missions', { method: 'POST', body: { goal: `  ${'y'.repeat(4000)}  ` } })
    eq(trimmed.status, 201)
    eq(trimmed.json.mission.goal.length, 4000)
  })
})
test('api.missions.body_errors_and_limits', async () => {
  await withApi({ autoTick: false }, async ({ url, runtime }) => {
    for (const rawBody of ['{kaputt', '[]', '', '"x"', 'null', 'true']) {
      const res = await call(url, '/api/missions', { method: 'POST', body: rawBody })
      eq(res.status, 400, `roher Body ${JSON.stringify(rawBody)}`)
      eq(res.json.code, 'bad_request')
    }
    const big = JSON.stringify({ goal: 'x'.repeat(1024 * 1024 + 50) })
    const res = await call(url, '/api/missions', { method: 'POST', body: big })
    eq(res.status, 413)
    eq(res.json.code, 'payload_too_large')
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(big))
        controller.close()
      },
    })
    const chunked = await fetch(`${url}/api/missions`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: stream, duplex: 'half',
    })
    eq(chunked.status, 413)
    eq((await chunked.json()).code, 'payload_too_large')
    eq(runtime.store.listJobs().length, 0)
    eq(runtime.eventLog.lastSeq(), 0)
    eq(runtime.tickCalls, 0)
  })
})
test('api.missions.method_and_not_found', async () => {
  await withApi({ autoTick: false }, async ({ url }) => {
    const missing = await call(url, '/api/missions/gibt-es-nicht')
    eq(missing.status, 404)
    eq(missing.json.code, 'mission_missing')
    const badEncoding = await call(url, '/api/missions/%E0%A4%A')
    eq(badEncoding.status, 400)
    eq(badEncoding.json.code, 'bad_request')
    const created = await call(url, '/api/missions', { method: 'POST', body: { goal: 'Fuer Methoden' } })
    eq(created.status, 201)
    const id = encodeURIComponent(created.json.mission.id)
    const postSingle = await call(url, `/api/missions/${id}`, { method: 'POST', body: { goal: 'x' } })
    eq(postSingle.status, 405)
    eq(postSingle.json.code, 'method_not_allowed')
    includes(postSingle.headers.get('allow'), 'GET')
    const deleteList = await call(url, '/api/missions', { method: 'DELETE' })
    eq(deleteList.status, 405)
    includes(deleteList.headers.get('allow'), 'GET')
    includes(deleteList.headers.get('allow'), 'POST')
    const putSingle = await call(url, `/api/missions/${id}`, { method: 'PUT' })
    eq(putSingle.status, 405)
    const extra = await call(url, `/api/missions/${id}/extra`)
    eq(extra.status, 404)
    eq(extra.json.code, 'not_found')
    const patchList = await call(url, '/api/missions', { method: 'PATCH' })
    eq(patchList.status, 405)
  })
})
test('api.missions.auth_wall', async () => {
  await withApi({ token: 'synthetik-token-123', autoTick: false }, async ({ url, runtime }) => {
    eq((await call(url, '/api/health')).status, 200)
    for (const [method, route] of [['POST', '/api/missions'], ['GET', '/api/missions'], ['GET', '/api/missions/mission-fremd'], ['GET', '/api/snapshot']]) {
      const res = await call(url, route, { method, body: method === 'POST' ? { goal: 'Ohne Token' } : undefined })
      eq(res.status, 401, `${method} ${route}`)
      eq(res.json.code, 'unauthorized')
    }
    const wrong = await call(url, '/api/missions', { method: 'POST', headers: { authorization: 'Bearer falsch' }, body: { goal: 'Falsch' } })
    eq(wrong.status, 401)
    const query = await call(url, '/api/missions?token=synthetik-token-123')
    eq(query.status, 401)
    eq(runtime.store.listJobs().length, 0)
    eq(runtime.eventLog.lastSeq(), 0)
    const bearer = { authorization: 'Bearer synthetik-token-123' }
    const created = await call(url, '/api/missions', { method: 'POST', headers: bearer, body: { goal: 'Mit Token' } })
    eq(created.status, 201)
    const id = encodeURIComponent(created.json.mission.id)
    const list = await call(url, '/api/missions', { headers: bearer })
    eq(list.status, 200)
    eq(list.json.missions.length, 1)
    eq((await call(url, `/api/missions/${id}`, { headers: bearer })).status, 200)
    const viaHeader = await call(url, '/api/missions', { method: 'POST', headers: { 'x-factory-token': 'synthetik-token-123' }, body: { goal: 'Header Token' } })
    eq(viaHeader.status, 201)
    const foreign = await call(url, '/api/missions/mission-fremd', { headers: bearer })
    eq(foreign.status, 404)
    eq(foreign.json.code, 'mission_missing')
    eq(Object.keys(foreign.json).sort(), ['code', 'error'])
    eq((await call(url, `/api/missions/${id}`)).status, 401)
    eq((await call(url, '/api/missions')).status, 401)
  })
})
test('api.missions.non_blocking_tick', async () => {
  let release
  const pending = new Promise((resolve) => { release = resolve })
  const runtime = makeRuntime({ tickImpl: () => pending })
  await withApi({ runtime, autoTick: true }, async ({ url }) => {
    const created = await call(url, '/api/missions', { method: 'POST', body: { goal: 'Nicht blockierend' } })
    eq(created.status, 201)
    eq((await call(url, '/api/missions')).json.missions.length, 1)
    eq((await call(url, '/api/snapshot')).json.missions.length, 1)
    for (let i = 0; i < 50 && runtime.tickCalls < 1; i += 1) await new Promise((resolve) => setTimeout(resolve, 5))
    eq(runtime.tickCalls, 1)
    release([])
  })
  const runtime2 = makeRuntime()
  await withApi({ runtime: runtime2, autoTick: false }, async ({ url }) => {
    eq((await call(url, '/api/missions', { method: 'POST', body: { goal: 'Ohne Tick' } })).status, 201)
    await new Promise((resolve) => setTimeout(resolve, 25))
    eq(runtime2.tickCalls, 0)
  })
})

test('api.missions.events_and_sse', async () => {
  await withApi({ autoTick: false }, async ({ url, runtime }) => {
    notOk(EVENT_TYPES.some((type) => type.startsWith('mission.')), 'keine erfundenen mission.*-Typen')
    const created = await call(url, '/api/missions', { method: 'POST', body: { goal: 'Mit Ereignis' } })
    eq(created.status, 201)
    const mission = created.json.mission
    const events = await call(url, '/api/events?after=0')
    eq(events.status, 200)
    const assigned = events.json.events.filter((event) => event.type === 'job.assigned')
    eq(assigned.length, 1)
    eq(assigned[0].jobId, mission.jobIds[0])
    eq(assigned[0].payload.state, 'queued')
    eq(events.json.events.some((event) => String(event.type).startsWith('mission.')), false)
    const job = runtime.store.getJob(mission.jobIds[0])
    eq(job.missionId, mission.id)
    eq(job.stage, 'plan')
    eq((await call(url, '/api/snapshot')).json.lastSeq, events.json.lastSeq)
    const controller = new AbortController()
    try {
      const stream = await fetch(`${url}/api/events/stream?after=0`, { signal: controller.signal })
      eq(stream.status, 200)
      const frame = await firstSseFrame(stream, 'job.assigned')
      ok(frame, 'SSE muss job.assigned liefern')
      eq(frame.id, frame.data.seq)
      eq(frame.data.jobId, mission.jobIds[0])
      eq(frame.data.payload.state, 'queued')
    } finally {
      controller.abort()
    }
  })
})

test('api.missions.real_runtime_flow', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-missions-real-'))
  const workspaceRoot = path.join(base, 'workspace')
  const targetRoot = path.join(base, 'target')
  const staticDir = path.join(base, 'static')
  fs.mkdirSync(workspaceRoot, { recursive: true })
  fs.mkdirSync(targetRoot, { recursive: true })
  fs.mkdirSync(staticDir, { recursive: true })
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><title>Factory</title>')
  let tick = 1_700_000_000_000
  const now = () => { tick += 1; return tick }
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now })
  const skillEngine = createSkillEngine({ libraryDir: path.join(ROOT, 'factory', 'skill'), rolesDir: path.join(ROOT, 'factory', 'roles') })
  const provider = { id: 'fake', name: 'Fake', baseUrl: 'http://127.0.0.1:9/v1', defaultModel: 'fake-model', models: [{ id: 'fake-model' }], keyEnv: [], supportsTools: true, maxTokens: 256 }
  let llmCalls = 0
  const llm = { async chat() { llmCalls += 1; throw new Error('ohne Tick darf kein Modellaufruf passieren') } }
  const runtime = createRuntime({
    store, eventLog, workspace: createWorkspace({ root: workspaceRoot }),
    config: { maxSteps: 4, budgets: { requestTimeoutMs: 5000 } }, skillEngine, llm,
    providers: [provider], provider: 'fake', env: {}, getValues: () => [], root: base,
    applyDir: targetRoot, rolesDir: path.join(ROOT, 'factory', 'roles'), now,
  })
  const api = createApiServer({ runtime, auth: createAuthWall({ host: '127.0.0.1', token: '' }), staticDir, autoTick: false, now })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  try {
    const one = await call(started.url, '/api/missions', { method: 'POST', body: { goal: 'Erste Mission' } })
    eq(one.status, 201)
    const m1 = one.json.mission
    ok(store.getMission(m1.id), 'Mission muss im echten Store liegen')
    eq(store.listMissions().map((entry) => entry.id), [m1.id])
    const job = store.getJob(m1.jobIds[0])
    ok(job)
    eq(job.role, 'orchestrator')
    eq(job.stage, 'plan')
    eq(job.missionId, m1.id)
    eq(job.state, 'queued')
    const two = await call(started.url, '/api/missions', { method: 'POST', body: { goal: 'Zweite Mission' } })
    eq(two.status, 201)
    const m2 = two.json.mission
    eq(store.listMissions().map((entry) => entry.id), [m1.id, m2.id])
    const list = await call(started.url, '/api/missions')
    eq(list.status, 200)
    eq(list.json.missions.map((entry) => entry.id), [m1.id, m2.id])
    const snap = await call(started.url, '/api/snapshot')
    eq(snap.status, 200)
    eq(snap.json.missions.map((entry) => entry.id), [m1.id, m2.id])
    eq(snap.json.missions[0], list.json.missions[0])
    eq(llmCalls, 0)
    eq(eventLog.list().filter((event) => event.type === 'job.assigned').length, 2)
  } finally {
    await api.close()
    store.close?.()
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('api.missions.error_mapping', async () => {
  await withApi({ autoTick: false }, async ({ url, runtime }) => {
    const exists = new Error('Mission existiert bereits')
    exists.code = 'mission_exists'
    runtime.submitError = exists
    const conflict = await call(url, '/api/missions', { method: 'POST', body: { goal: 'Kollision' } })
    eq(conflict.status, 409)
    eq(conflict.json.code, 'mission_exists')
    const bad = new Error('Mission braucht ein nicht-leeres Ziel')
    bad.code = 'bad_request'
    runtime.submitError = bad
    const rejected = await call(url, '/api/missions', { method: 'POST', body: { goal: 'Intern abgelehnt' } })
    eq(rejected.status, 400)
    eq(rejected.json.code, 'bad_request')
    runtime.submitError = new Error('geheimer Interna-Text')
    const internal = await call(url, '/api/missions', { method: 'POST', body: { goal: 'Boom' } })
    eq(internal.status, 500)
    eq(internal.json.code, 'internal_error')
    notOk(internal.text.includes('geheimer Interna-Text'))
    eq(runtime.eventLog.lastSeq(), 0)
  })
})
