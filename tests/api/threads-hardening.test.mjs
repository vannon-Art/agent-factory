// F2-API-Haertung: Auth, Grenzen, Workspace-Isolation, 500er, Neustart, SSE, Assets.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createWorkspaceRegistry } from '../../factory/runtime/workspaces.mjs'
import { createStoreRouter } from '../../factory/runtime/store-router.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys } from '../runtime/fake.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const ROLES = path.join(ROOT, 'factory', 'roles')
const LIBRARY = path.join(ROOT, 'factory', 'skill')
const TOKEN = 'threads-hardening-token'
const AUTH = Object.freeze({ authorization: `Bearer ${TOKEN}` })

export const required = [
  'api.threads_hardening.auth_all_routes',
  'api.threads_hardening.bad_json_and_limits',
  'api.threads_hardening.workspace_isolation_and_readonly',
  'api.threads_hardening.internal_error_no_leak',
  'api.threads_hardening.persistence_restart',
  'api.threads_hardening.sse_thread_events_order',
  'api.threads_hardening.static_assets_and_traversal',
]

const reply = (summary) => ({ content: JSON.stringify(contract({ summary })) })
const STATIC_ASSETS = ['rooms/room-night-stage.png', 'agents/state-shinon-active-cut.png', 'agents/agent-vannon-cut.png', 'fonts/cinzel.woff2', 'fx/rain-heavy.png']
function mkStatic(base) {
  const dir = path.join(base, 'static'); fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>Factory</title>')
  for (const rel of STATIC_ASSETS) {
    const target = path.join(dir, 'assets', rel); fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.copyFileSync(path.join(ROOT, 'factory', 'app', 'public', 'assets', rel), target)
  }
  return dir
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

async function startSingle({ token = TOKEN, staticDir, replies = [] } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-threads-hard-'))
  const workspaceRoot = path.join(base, 'workspace'); const targetRoot = path.join(base, 'target')
  fs.mkdirSync(workspaceRoot, { recursive: true }); fs.mkdirSync(targetRoot, { recursive: true })
  const dir = staticDir || mkStatic(base)
  let tick = 1_700_000_000_000
  const now = () => { tick += 1; return tick }
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now })
  const llm = scriptedLlm(replies)
  const runtime = createRuntime({
    store, eventLog, workspace: createWorkspace({ root: workspaceRoot }),
    config: { maxSteps: 4, budgets: { requestTimeoutMs: 5000 } },
    skillEngine: createSkillEngine({ libraryDir: LIBRARY, rolesDir: ROLES }),
    llm, providers: [TEST_PROVIDER], provider: 'testprov', env: {}, getValues: testKeys(),
    root: base, applyDir: targetRoot, rolesDir: ROLES, now,
  })
  const api = createApiServer({
    runtime, auth: createAuthWall({ host: '127.0.0.1', token }),
    staticDir: dir, autoTick: false, now,
  })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  return {
    base, dir, store, eventLog, llm, runtime, api, url: started.url,
    async close() {
      await api.close()
      store.close?.()
      fs.rmSync(base, { recursive: true, force: true })
    },
  }
}

function routerDirs(base) {
  const dirs = { dataDir: path.join(base, 'data'), applyDir: path.join(base, 'targets', 'e2e'), workspaceRoot: path.join(base, 'default-ws') }
  for (const dir of Object.values(dirs)) fs.mkdirSync(dir, { recursive: true })
  return dirs
}

async function openRouterServer(base, dirs, { replies = [] } = {}) {
  const registry = createWorkspaceRegistry({
    file: path.join(dirs.dataDir, 'registry.db'), rootDir: ROOT, dataDir: dirs.dataDir,
    applyDir: dirs.applyDir, workspaceRoot: dirs.workspaceRoot, env: {},
  })
  const router = createStoreRouter({ dataDir: dirs.dataDir, registry, now: () => 7000 })
  const skillEngine = createSkillEngine({ libraryDir: LIBRARY, rolesDir: ROLES })
  const llm = scriptedLlm(replies)
  const runtime = createRuntime({
    router, skillEngine, applyDir: dirs.applyDir,
    config: { maxSteps: 4, budgets: { requestTimeoutMs: 5000 } },
    llm, providers: [TEST_PROVIDER], provider: 'testprov', env: {}, getValues: testKeys(),
    root: base, rolesDir: ROLES, now: () => 7100,
  })
  const api = createApiServer({
    runtime, auth: createAuthWall({ host: '127.0.0.1', token: '' }),
    staticDir: mkStatic(base), autoTick: false, now: () => 4242,
  })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  return {
    registry, router, runtime, llm, api, url: started.url,
    async close() {
      await api.close()
      router.close?.()
      registry.close?.()
    },
  }
}

async function withRouter(fn) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-threads-ws-')); const dirs = routerDirs(base)
  const server = await openRouterServer(base, dirs)
  try { return await fn({ base, dirs, ...server }) } finally { await server.close(); fs.rmSync(base, { recursive: true, force: true }) }
}

async function sseTypes(url, route, count, { headers = {}, filter = () => true } = {}) {
  const controller = new AbortController()
  const found = []
  try {
    const res = await fetch(`${url}${route}`, { signal: controller.signal, headers })
    eq(res.status, 200)
    includes(res.headers.get('content-type'), 'text/event-stream')
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    const deadline = Date.now() + 4000
    while (Date.now() < deadline && found.length < count) {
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
        if (!filter(data)) continue
        const id = Number(lines.find((line) => line.startsWith('id: ')).slice(4))
        found.push({ id, data })
        if (found.length >= count) break
      }
    }
    return found
  } finally {
    controller.abort()
  }
}

test('api.threads_hardening.auth_all_routes', async () => {
  const h = await startSingle()
  try {
    const cases = [
      ['GET', '/api/threads'], ['POST', '/api/threads', { role: 'editor' }],
      ['GET', '/api/threads/t1'], ['GET', '/api/threads/t1/messages'],
      ['POST', '/api/threads/t1/messages', { text: 'Hallo' }], ['GET', '/api/snapshot'],
    ]
    for (const [method, route, body] of cases) {
      for (const headers of [{}, { authorization: 'Bearer falsch' }, { 'x-factory-token': 'falsch' }]) {
        const res = await call(h.url, route, { method, body, headers })
        eq(res.status, 401, `${method} ${route}`)
        eq(res.json.code, 'unauthorized')
      }
    }
    const query = await call(h.url, `/api/threads?token=${TOKEN}`)
    eq(query.status, 401, 'Query-Token bleibt verboten')
    const okCall = await call(h.url, '/api/threads', { headers: AUTH })
    eq(okCall.status, 200)
    eq(h.store.listThreads(), [])
    eq(h.eventLog.lastSeq(), 0)
  } finally {
    await h.close()
  }
})

test('api.threads_hardening.bad_json_and_limits', async () => {
  const h = await startSingle()
  try {
    const created = await call(h.url, '/api/threads', { method: 'POST', headers: AUTH, body: { role: 'editor' } })
    eq(created.status, 201)
    const id = encodeURIComponent(created.json.thread.id)
    const badBodies = ['{', '[]', '123', 'null', '"text"', '   ']
    for (const raw of badBodies) {
      for (const route of ['/api/threads', `/api/threads/${id}/messages`]) {
        const res = await call(h.url, route, { method: 'POST', headers: { ...AUTH, 'content-type': 'application/json' }, body: raw })
        eq(res.status, 400, `${route} ${JSON.stringify(raw)}`)
        eq(res.json.code, 'bad_request')
      }
    }
    const tooBig = JSON.stringify({ role: 'editor', title: 'x'.repeat(1024 * 1024 + 32) })
    const bigThread = await call(h.url, '/api/threads', { method: 'POST', headers: AUTH, body: tooBig })
    eq(bigThread.status, 413)
    eq(bigThread.json.code, 'payload_too_large')
    const bigMessage = await call(h.url, `/api/threads/${id}/messages`, { method: 'POST', headers: AUTH, body: tooBig })
    eq(bigMessage.status, 413)
    const titleTooLong = await call(h.url, '/api/threads', { method: 'POST', headers: AUTH, body: { role: 'editor', title: 'x'.repeat(121) } })
    eq(titleTooLong.status, 422)
    eq(titleTooLong.json.code, 'thread_invalid')
    const textTooLong = await call(h.url, `/api/threads/${id}/messages`, { method: 'POST', headers: AUTH, body: { text: 'x'.repeat(4001) } })
    eq(textTooLong.status, 422)
    eq(textTooLong.json.code, 'message_invalid')
    for (const bad of [{ role: 'editor', title: 7 }, { role: 'editor', title: ['x'] }]) {
      eq((await call(h.url, '/api/threads', { method: 'POST', headers: AUTH, body: bad })).status, 422)
    }
    eq(h.store.listThreads().length, 1)
    eq(h.store.listMessages(created.json.thread.id), [])
    eq(h.eventLog.list().filter((event) => event.type === 'thread.message').length, 0)
    eq(h.llm.calls.length, 0)
  } finally {
    await h.close()
  }
})

test('api.threads_hardening.workspace_isolation_and_readonly', async () => {
  await withRouter(async ({ url, base, router }) => {
    const roDir = path.join(base, 'ro')
    const alphaDir = path.join(base, 'alpha')
    fs.mkdirSync(roDir, { recursive: true })
    fs.mkdirSync(alphaDir, { recursive: true })
    eq((await call(url, '/api/workspaces', { method: 'POST', body: { name: 'ro', path: roDir, readOnly: true } })).status, 201)
    eq((await call(url, '/api/workspaces', { method: 'POST', body: { name: 'alpha', path: alphaDir, readOnly: false, confirmWritable: true } })).status, 201)
    for (const route of ['/api/threads', '/api/threads?workspace=ro']) {
      const res = await call(url, route, { method: 'POST', body: { role: 'editor', workspace: 'ro' } })
      eq(res.status, 409, route)
      eq(res.json.code, 'workspace_read_only')
    }
    const unknown = await call(url, '/api/threads', { method: 'POST', body: { role: 'editor', workspace: 'gibt-es-nicht' } })
    eq(unknown.status, 400)
    eq(unknown.json.code, 'unknown_workspace')
    eq((await call(url, '/api/threads?workspace=gibt-es-nicht')).status, 400)
    eq(router.context('ro').store.listThreads(), [])
    const created = await call(url, '/api/threads', { method: 'POST', body: { role: 'editor', title: 'Alpha', workspace: 'alpha' } })
    eq(created.status, 201)
    eq(created.json.thread.workspace, 'alpha')
    const id = encodeURIComponent(created.json.thread.id)
    const msg = await call(url, `/api/threads/${id}/messages`, { method: 'POST', body: { text: 'Hallo Alpha', workspace: 'alpha' } })
    eq(msg.status, 201)
    eq(msg.json.thread.workspace, 'alpha')
    eq((await call(url, '/api/threads')).json.threads, [])
    const alphaList = await call(url, '/api/threads?workspace=alpha')
    eq(alphaList.json.threads.length, 1)
    eq(alphaList.json.threads[0].workspace, 'alpha')
    eq(alphaList.json.threads[0].messages.length, 2)
    const snapAlpha = await call(url, '/api/snapshot?workspace=alpha')
    eq(snapAlpha.json.threads.length, 1)
    eq(snapAlpha.json.threads[0].workspace, 'alpha')
    eq((await call(url, '/api/snapshot')).json.threads, [])
    eq(router.context('default').eventLog.lastSeq(), 0)
    ok(router.context('alpha').eventLog.lastSeq() >= 4)
    const roPost = await call(url, `/api/threads/${id}/messages`, { method: 'POST', body: { text: 'Verboten', workspace: 'ro' } })
    eq(roPost.status, 409)
    eq(roPost.json.code, 'workspace_read_only')
    eq(router.context('alpha').store.listMessages(created.json.thread.id).length, 2)
  })
})

test('api.threads_hardening.internal_error_no_leak', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-threads-500-'))
  const staticDir = mkStatic(base)
  const store = createStore({ file: ':memory:' })
  const runtime = {
    store, eventLog: createEventLog({ now: () => 100 }), skillEngine: { list: () => [] },
    createThread() { throw new Error('geheimer-thread-fehler') },
    async postMessage() { throw new Error('geheimer-post-fehler') },
    tick: async () => [],
  }
  const api = createApiServer({ runtime, auth: createAuthWall({ host: '127.0.0.1', token: '' }), staticDir, autoTick: false })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  try {
    const create = await call(started.url, '/api/threads', { method: 'POST', body: { role: 'editor' } })
    eq(create.status, 500)
    eq(create.json.code, 'internal_error')
    notOk(create.text.includes('geheimer-thread-fehler'))
    const post = await call(started.url, '/api/threads/t1/messages', { method: 'POST', body: { text: 'Hallo' } })
    eq(post.status, 500)
    eq(post.json.code, 'internal_error')
    notOk(post.text.includes('geheimer-post-fehler'))
    const method = await call(started.url, '/api/threads', { method: 'PATCH', body: { role: 'editor' } })
    eq(method.status, 405)
    includes(method.headers.get('allow'), 'GET')
    includes(method.headers.get('allow'), 'POST')
  } finally {
    await api.close()
    store.close?.()
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('api.threads_hardening.persistence_restart', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-threads-restart-'))
  const dirs = routerDirs(base)
  let first = null
  let second = null
  try {
    first = await openRouterServer(base, dirs, { replies: [reply('Antwort vor dem Neustart.')] })
    const alphaDir = path.join(base, 'alpha')
    fs.mkdirSync(alphaDir, { recursive: true })
    eq((await call(first.url, '/api/workspaces', { method: 'POST', body: { name: 'alpha', path: alphaDir, readOnly: false, confirmWritable: true } })).status, 201)
    const created = await call(first.url, '/api/threads', { method: 'POST', body: { role: 'editor', title: 'Bleibt', workspace: 'alpha' } })
    eq(created.status, 201)
    const threadId = created.json.thread.id
    const msg = await call(first.url, `/api/threads/${encodeURIComponent(threadId)}/messages`, { method: 'POST', body: { text: 'Vor Neustart', workspace: 'alpha' } })
    eq(msg.status, 201)
    eq(msg.json.thread.messages.length, 2)
    await first.close()
    first = null
    second = await openRouterServer(base, dirs)
    const list = await call(second.url, '/api/threads?workspace=alpha')
    eq(list.status, 200)
    eq(list.json.threads.length, 1)
    eq(list.json.threads[0].id, threadId)
    eq(list.json.threads[0].title, 'Bleibt')
    eq(list.json.threads[0].messages.map((m) => m.text), ['Vor Neustart', 'Antwort vor dem Neustart.'])
    const detail = await call(second.url, `/api/threads/${encodeURIComponent(threadId)}?workspace=alpha`)
    eq(detail.json.thread.messages.length, 2)
    const events = await call(second.url, '/api/events?after=0&workspace=alpha')
    ok(events.json.events.some((event) => event.type === 'thread.created'))
    eq(events.json.events.filter((event) => event.type === 'thread.message').length, 2)
    eq((await call(second.url, '/api/threads')).json.threads, [])
  } finally {
    if (first) await first.close().catch(() => {})
    if (second) await second.close().catch(() => {})
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('api.threads_hardening.sse_thread_events_order', async () => {
  const h = await startSingle({ replies: [reply('SSE-Antwort.')] })
  try {
    const created = await call(h.url, '/api/threads', { method: 'POST', headers: AUTH, body: { role: 'editor', title: 'SSE' } })
    eq(created.status, 201)
    const id = encodeURIComponent(created.json.thread.id)
    const msg = await call(h.url, `/api/threads/${id}/messages`, { method: 'POST', headers: AUTH, body: { text: 'Hallo SSE' } })
    eq(msg.status, 201)
    const filter = (data) => data.type === 'thread.created' || data.type === 'thread.message'
    const threadFrames = await sseTypes(h.url, '/api/events/stream?after=0', 3, { headers: AUTH, filter })
    eq(threadFrames.length, 3)
    eq(threadFrames.map((frame) => frame.data.type), ['thread.created', 'thread.message', 'thread.message'])
    ok(threadFrames[0].data.seq < threadFrames[1].data.seq && threadFrames[1].data.seq < threadFrames[2].data.seq)
    for (const frame of threadFrames) eq(frame.id, frame.data.seq)
    eq(threadFrames[1].data.payload.author, 'user')
    eq(threadFrames[2].data.payload.author, 'assistant')
  } finally {
    await h.close()
  }
})

test('api.threads_hardening.static_assets_and_traversal', async () => {
  const h = await startSingle()
  try {
    const assets = [
      ['/assets/rooms/room-night-stage.png', 'image/png'],
      ['/assets/agents/state-shinon-active-cut.png', 'image/png'],
      ['/assets/agents/agent-vannon-cut.png', 'image/png'],
      ['/assets/fonts/cinzel.woff2', 'font/woff2'],
      ['/assets/fx/rain-heavy.png', 'image/png'],
    ]
    for (const [asset, type] of assets) {
      const res = await fetch(`${h.url}${asset}`, { headers: { authorization: `Bearer ${TOKEN}` } })
      eq(res.status, 200, asset)
      includes(res.headers.get('content-type') || '', type)
      ok((await res.arrayBuffer()).byteLength > 100, asset)
    }
    const badPaths = [
      '/assets/%2e%2e/%2e%2e/etc/passwd',
      '/assets/rooms/..%2f..%2f..%2fetc/passwd',
      '/assets/%00index.html',
      '/assets/rooms/fehlt.png',
    ]
    for (const bad of badPaths) {
      const res = await fetch(`${h.url}${bad}`, { headers: { authorization: `Bearer ${TOKEN}` } })
      notOk(res.status === 200, bad)
      ok(res.status === 404 || res.status === 400, `${bad} -> ${res.status}`)
      await res.arrayBuffer().catch(() => {})
    }
  } finally {
    await h.close()
  }
})
