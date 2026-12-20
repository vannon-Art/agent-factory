// Pflichtfall fuer die Archiv-Route der Threads: archivieren setzt archivedAt,
// der Snapshot zeigt es, Nachrichten sind danach 409 thread_archived, und
// wiederherstellen macht den Chat wieder schreibbar. Falsche Bodies/methoden
// bleiben ehrliche Fehler.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok } from '../helpers/harness.mjs'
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

export const required = ['api.threads.archive_route_and_guard', 'api.threads.archive_workspace_router']

async function call(url, route, { method = 'GET', body } = {}) {
  const init = { method, headers: {} }
  if (body !== undefined) {
    init.body = JSON.stringify(body)
    init.headers['content-type'] = 'application/json'
  }
  const res = await fetch(`${url}${route}`, init)
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { json = null }
  return { status: res.status, json, text }
}

test('api.threads.archive_route_and_guard', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-threads-archive-'))
  const workspaceRoot = path.join(base, 'workspace')
  const targetRoot = path.join(base, 'target')
  const staticDir = path.join(base, 'static')
  for (const dir of [workspaceRoot, targetRoot, staticDir]) fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><title>Factory</title>')
  let tick = 1_700_000_000_000
  const now = () => { tick += 1; return tick }
  const store = createStore({ file: ':memory:' })
  const llm = scriptedLlm([{ content: JSON.stringify(contract({ summary: 'Wieder da.', tests: [], changeReasons: {} })) }])
  const runtime = createRuntime({
    store, eventLog: createEventLog({ now }), workspace: createWorkspace({ root: workspaceRoot }),
    config: { maxSteps: 4, budgets: { requestTimeoutMs: 5000 } },
    skillEngine: createSkillEngine({ libraryDir: path.join(ROOT, 'factory', 'skill'), rolesDir: path.join(ROOT, 'factory', 'roles') }),
    llm, providers: [TEST_PROVIDER], provider: 'testprov', env: {}, getValues: testKeys(),
    root: base, applyDir: targetRoot, rolesDir: path.join(ROOT, 'factory', 'roles'), now,
  })
  const api = createApiServer({ runtime, auth: createAuthWall({ host: '127.0.0.1', token: '' }), staticDir, autoTick: false, now })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  const url = started.url
  try {
    const created = await call(url, '/api/threads', { method: 'POST', body: { role: 'editor', title: 'Alt' } })
    eq(created.status, 201)
    eq(created.json.thread.archivedAt, null)
    const threadId = created.json.thread.id
    const archived = await call(url, `/api/threads/${encodeURIComponent(threadId)}/archive`, { method: 'POST', body: {} })
    eq(archived.status, 200)
    ok(Number.isInteger(archived.json.thread.archivedAt) && archived.json.thread.archivedAt > 0)
    const snap = await call(url, '/api/snapshot')
    eq(snap.json.threads[0].archivedAt, archived.json.thread.archivedAt)
    const blocked = await call(url, `/api/threads/${encodeURIComponent(threadId)}/messages`, { method: 'POST', body: { text: 'Hallo' } })
    eq(blocked.status, 409)
    eq(blocked.json.code, 'thread_archived')
    eq(store.listMessages(threadId).length, 0, 'keine Nachricht auf archiviertem Thread')
    const bad = await call(url, `/api/threads/${encodeURIComponent(threadId)}/archive`, { method: 'POST', body: { archived: 'ja' } })
    eq(bad.status, 400)
    const extra = await call(url, `/api/threads/${encodeURIComponent(threadId)}/archive`, { method: 'POST', body: { x: 1 } })
    eq(extra.status, 400)
    const restored = await call(url, `/api/threads/${encodeURIComponent(threadId)}/archive`, { method: 'POST', body: { archived: false } })
    eq(restored.status, 200)
    eq(restored.json.thread.archivedAt, null)
    const sent = await call(url, `/api/threads/${encodeURIComponent(threadId)}/messages`, { method: 'POST', body: { text: 'Hallo' } })
    eq(sent.status, 201)
    eq(sent.json.assistantMessage.text, 'Wieder da.')
    eq((await call(url, `/api/threads/${encodeURIComponent(threadId)}/archive`)).status, 405)
    eq((await call(url, '/api/threads/thread-fehlt/archive', { method: 'POST', body: {} })).status, 404)
  } finally {
    await api.close()
    store.close?.()
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('api.threads.archive_workspace_router', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-threads-archive-ws-'))
  const dataDir = path.join(base, 'data')
  const applyDir = path.join(base, 'targets', 'e2e')
  const workspaceRoot = path.join(base, 'default-ws')
  const staticDir = path.join(base, 'static')
  for (const dir of [dataDir, applyDir, workspaceRoot, staticDir]) fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><title>Factory</title>')
  const registry = createWorkspaceRegistry({
    file: path.join(dataDir, 'registry.db'), rootDir: ROOT, dataDir, applyDir, workspaceRoot, env: {},
  })
  const router = createStoreRouter({ dataDir, registry, now: () => 7000 })
  const runtime = createRuntime({
    router, skillEngine: createSkillEngine({ libraryDir: path.join(ROOT, 'factory', 'skill'), rolesDir: path.join(ROOT, 'factory', 'roles') }),
    applyDir, config: { maxSteps: 4, budgets: { requestTimeoutMs: 5000 } },
    llm: { async chat() { throw new Error('kein Modellaufruf erwartet') } },
    providers: [], env: {}, getValues: () => [], root: base, rolesDir: path.join(ROOT, 'factory', 'roles'), now: () => 7100,
  })
  const api = createApiServer({ runtime, auth: createAuthWall({ host: '127.0.0.1', token: '' }), staticDir, autoTick: false, now: () => 4242 })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  const url = started.url
  try {
    const alphaDir = path.join(base, 'alpha')
    fs.mkdirSync(alphaDir, { recursive: true })
    const registered = await call(url, '/api/workspaces', { method: 'POST', body: { name: 'alpha', path: alphaDir, readOnly: false, confirmWritable: true } })
    eq(registered.status, 201)
    const created = await call(url, '/api/threads', { method: 'POST', body: { role: 'editor', title: 'Alpha-Chat', workspace: 'alpha' } })
    eq(created.status, 201)
    const threadId = created.json.thread.id
    const enc = encodeURIComponent(threadId)
    const wrongStore = await call(url, `/api/threads/${enc}/archive`, { method: 'POST', body: {} })
    eq(wrongStore.status, 404, 'Default-Store kennt den Alpha-Thread nicht')
    eq(wrongStore.json.code, 'thread_missing')
    eq(router.context('default').store.listThreads().length, 0)
    eq(router.context('default').eventLog.lastSeq(), 0)
    const archived = await call(url, `/api/threads/${enc}/archive?workspace=alpha`, { method: 'POST', body: {} })
    eq(archived.status, 200)
    eq(archived.json.thread.workspace, 'alpha')
    ok(Number.isInteger(archived.json.thread.archivedAt) && archived.json.thread.archivedAt > 0)
    eq(router.context('alpha').store.getThread(threadId).archivedAt, archived.json.thread.archivedAt)
    eq(router.context('default').store.listThreads().length, 0)
    eq(router.context('default').eventLog.lastSeq(), 0)
    const listed = await call(url, '/api/threads?workspace=alpha')
    eq(listed.json.threads.length, 1)
    eq(listed.json.threads[0].archivedAt, archived.json.thread.archivedAt)
    const restored = await call(url, `/api/threads/${enc}/archive?workspace=alpha`, { method: 'POST', body: { archived: false } })
    eq(restored.status, 200)
    eq(restored.json.thread.archivedAt, null)
    const fromBody = await call(url, `/api/threads/${enc}/archive`, { method: 'POST', body: { archived: true, workspace: 'alpha' } })
    eq(fromBody.status, 200)
    ok(Number.isInteger(fromBody.json.thread.archivedAt))
    eq(router.context('default').store.listThreads().length, 0)
  } finally {
    await api.close()
    router.close?.()
    registry.close?.()
    fs.rmSync(base, { recursive: true, force: true })
  }
})
