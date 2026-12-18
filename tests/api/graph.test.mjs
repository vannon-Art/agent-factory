// Pflichtfaelle fuer GET /api/graph und snapshot.graph: echte Store-Daten,
// leere und gefuellte Graphen, Methoden/Unterpfad, Auth-Wand und Workspace-Scope.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes, notOk } from '../helpers/harness.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'
import { TEST_PROVIDER, scriptedLlm, testKeys } from '../runtime/fake.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')
const TOKEN = 'api-graph-token'

export const required = [
  'api.graph.empty_graph',
  'api.graph.filled_snapshot_and_route',
  'api.graph.method_and_subpath',
  'api.graph.auth_wall',
  'api.graph.workspace_scope',
]

async function withApi(fn) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-graph-api-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  const staticDir = path.join(baseDir, 'static')
  for (const entry of [dir, targetDir, staticDir]) fs.mkdirSync(entry, { recursive: true })
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><title>Factory</title>')
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now: () => 9000 })
  const runtime = createRuntime({
    store, eventLog, workspace: createWorkspace({ root: dir }), applyDir: targetDir,
    config: { maxSteps: 6, budgets: { requestTimeoutMs: 1000 } },
    skillEngine: createSkillEngine({ libraryDir, rolesDir }),
    llm: scriptedLlm([]), providers: [TEST_PROVIDER], env: {}, getValues: testKeys(),
    provider: 'testprov', rolesDir, root: baseDir, now: () => 10000,
  })
  const auth = createAuthWall({ host: '127.0.0.1', token: TOKEN })
  const api = createApiServer({ runtime, auth, staticDir, autoTick: false, now: () => 4242 })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  try {
    await fn({ url: started.url, store })
  } finally {
    await api.close()
    store.close()
    fs.rmSync(baseDir, { recursive: true, force: true })
  }
}

async function call(url, route, { method = 'GET', auth = true } = {}) {
  const headers = {}
  if (auth) headers.authorization = `Bearer ${TOKEN}`
  const res = await fetch(`${url}${route}`, { method, headers })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { json = null }
  return { status: res.status, json, text, headers: res.headers }
}

function seed(store) {
  const mission = store.createMission({ id: 'mission-g1', goal: 'Graph Mission', now: 1000 })
  const job = store.createJob({
    id: 'job-g1', role: 'editor', goal: 'Datei aendern', missionId: mission.id, stage: 'build', now: 1001,
  })
  store.finishJob(job.id, {
    state: 'complete', exit: 0, result: { steps: 1 },
    deliverable: { id: 'del-g1', files: ['app.txt'], summary: 'Fertig' }, now: 1002,
  })
  const thread = store.createThread({ id: 'thread-g1', title: 'Graph Thread', role: 'editor', now: 1003 })
  store.createMessage({
    id: 'msg-g1', threadId: thread.id, author: 'user', role: 'editor', text: 'Los', jobId: job.id, now: 1004,
  })
}

test('api.graph.empty_graph', async () => {
  await withApi(async ({ url }) => {
    const res = await call(url, '/api/graph')
    eq(res.status, 200)
    eq(res.json.graph.nodes, [])
    eq(res.json.graph.edges, [])
    eq(res.json.graph.counts, { nodes: 0, edges: 0 })
    const snap = await call(url, '/api/snapshot')
    eq(snap.status, 200)
    eq(snap.json.graph, res.json.graph)
  })
})

test('api.graph.filled_snapshot_and_route', async () => {
  await withApi(async ({ url, store }) => {
    seed(store)
    const res = await call(url, '/api/graph')
    eq(res.status, 200)
    const graph = res.json.graph
    const ids = graph.nodes.map((node) => node.id)
    includes(ids, 'mission:mission-g1')
    includes(ids, 'job:job-g1')
    includes(ids, 'role:editor')
    includes(ids, 'thread:thread-g1')
    includes(ids, 'deliverable:del-g1')
    eq(graph.counts.nodes, ids.length)
    eq(graph.counts.edges, graph.edges.length)
    const edgeTypes = graph.edges.map((edge) => edge.type)
    includes(edgeTypes, 'mission_job')
    includes(edgeTypes, 'job_role')
    includes(edgeTypes, 'thread_job')
    includes(edgeTypes, 'job_deliverable')
    const snap = await call(url, '/api/snapshot')
    eq(snap.status, 200)
    eq(snap.json.graph, graph)
    eq(snap.json.jobs.length, 1)
    eq(snap.json.effort.mode, 'balanced')
    notOk(res.text.includes('test-key'))
  })
})

test('api.graph.method_and_subpath', async () => {
  await withApi(async ({ url }) => {
    for (const method of ['POST', 'PUT', 'DELETE']) {
      const res = await call(url, '/api/graph', { method })
      eq(res.status, 405)
      includes(res.headers.get('allow') || '', 'GET')
    }
    let res = await call(url, '/api/graph/foo')
    eq(res.status, 404)
    eq(res.json.code, 'not_found')
    res = await call(url, '/api/graph/extra/deep')
    eq(res.status, 404)
  })
})

test('api.graph.auth_wall', async () => {
  await withApi(async ({ url }) => {
    let res = await call(url, '/api/graph', { auth: false })
    eq(res.status, 401)
    res = await call(url, '/api/snapshot', { auth: false })
    eq(res.status, 401)
    const wrong = await fetch(`${url}/api/graph`, { headers: { authorization: 'Bearer falsch' } })
    eq(wrong.status, 401)
    res = await call(url, '/api/graph')
    eq(res.status, 200)
  })
})

test('api.graph.workspace_scope', async () => {
  await withApi(async ({ url }) => {
    let res = await call(url, '/api/graph?workspace=default')
    eq(res.status, 200)
    eq(res.json.graph.counts, { nodes: 0, edges: 0 })
    res = await call(url, '/api/graph?workspace=fremd')
    eq(res.status, 400)
    eq(res.json.code, 'unknown_workspace')
    ok((await call(url, '/api/snapshot?workspace=default')).json.graph)
  })
})
