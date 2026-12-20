// Pflichtfaelle fuer POST /api/workspaces/:id/open: der Ordner eines echten
// Workspace geht an den Dateimanager, unbekannte IDs sind 404, ein fehlender
// Ordner ist 409, falsche Methoden 405 und ohne Router gibt es kein Oeffnen.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import { createWorkspaceRegistry } from '../../factory/runtime/workspaces.mjs'
import { createStoreRouter } from '../../factory/runtime/store-router.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'
import { ensureFactoryHome } from '../../factory/core/factory-home.mjs'
import { createEventLog } from '../../factory/events/log.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const ROLES = path.join(ROOT, 'factory', 'roles')
const LIBRARY = path.join(ROOT, 'factory', 'skill')

export const required = [
  'api.workspace_open.opens_registered_folder',
  'api.workspace_open.unknown_workspace_is_404',
  'api.workspace_open.unavailable_folder_is_409',
  'api.workspace_open.method_guard',
  'api.workspace_open.single_store_unavailable',
]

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

async function withApi(fn) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-ws-open-'))
  const layout = ensureFactoryHome({ root: base, env: {} })
  const registry = createWorkspaceRegistry({
    file: layout.registryFile, rootDir: base, dataDir: layout.dataDir,
    applyDir: layout.defaultTargetDir, workspaceRoot: layout.defaultWorkspaceDir,
    managedRoot: layout.workspacesDir, env: {},
  })
  const router = createStoreRouter({ dataDir: layout.dataDir, registry, now: () => 7000 })
  const runtime = createRuntime({
    router, skillEngine: createSkillEngine({ libraryDir: LIBRARY, rolesDir: ROLES }),
    applyDir: layout.defaultTargetDir, config: { maxSteps: 4, budgets: { requestTimeoutMs: 5000 } },
    llm: { async chat() { throw new Error('kein Modellaufruf erwartet') } },
    providers: [], env: {}, getValues: () => [], root: base, rolesDir: ROLES, now: () => 7100,
  })
  const opened = []
  const auth = createAuthWall({ host: '127.0.0.1', token: '' })
  const api = createApiServer({
    runtime, auth, autoTick: false, now: () => 4242,
    openFolder: (dir) => { opened.push(dir); return { ok: fs.existsSync(dir), code: fs.existsSync(dir) ? null : 'workspace_unavailable' } },
  })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  try {
    await fn({ url: started.url, base, layout, opened, router, registry })
  } finally {
    await api.close()
    router.close()
    registry.close?.()
    fs.rmSync(base, { recursive: true, force: true })
  }
}

test('api.workspace_open.opens_registered_folder', async () => {
  await withApi(async ({ url, layout, opened }) => {
    const created = await call(url, '/api/workspaces', { method: 'POST', body: { name: 'todo-shell' } })
    eq(created.status, 201)
    const res = await call(url, '/api/workspaces/todo-shell/open', { method: 'POST' })
    eq(res.status, 200)
    eq(res.json, { opened: true, id: 'todo-shell' })
    eq(opened.length, 1)
    eq(opened[0], fs.realpathSync(path.join(layout.workspacesDir, 'todo-shell')))
    const defaultOpen = await call(url, '/api/workspaces/default/open', { method: 'POST' })
    eq(defaultOpen.status, 200)
    eq(opened[1], fs.realpathSync(layout.defaultWorkspaceDir))
  })
})

test('api.workspace_open.unknown_workspace_is_404', async () => {
  await withApi(async ({ url, opened }) => {
    const res = await call(url, '/api/workspaces/gibtsnicht/open', { method: 'POST' })
    eq(res.status, 404)
    eq(res.json.code, 'workspace_missing')
    eq(opened.length, 0, 'unbekannte ID oeffnet nichts')
  })
})

test('api.workspace_open.unavailable_folder_is_409', async () => {
  await withApi(async ({ url, layout, opened }) => {
    const created = await call(url, '/api/workspaces', { method: 'POST', body: { name: 'weg' } })
    eq(created.status, 201)
    fs.rmSync(path.join(layout.workspacesDir, 'weg'), { recursive: true, force: true })
    const res = await call(url, '/api/workspaces/weg/open', { method: 'POST' })
    eq(res.status, 409)
    eq(res.json.code, 'workspace_unavailable')
    eq(opened.length, 1, 'Aufruf erreicht den Dateimanager, der Ordner fehlt')
  })
})

test('api.workspace_open.method_guard', async () => {
  await withApi(async ({ url }) => {
    const get = await call(url, '/api/workspaces/default/open')
    eq(get.status, 405)
    const post = await call(url, '/api/workspaces/default/kaputt', { method: 'POST' })
    eq(post.status, 404)
    eq(post.json.code, 'not_found')
  })
})

test('api.workspace_open.single_store_unavailable', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-ws-open-single-'))
  const staticDir = path.join(base, 'static')
  fs.mkdirSync(staticDir)
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><title>Factory</title>')
  const log = createEventLog({ now: () => 5000 })
  const runtime = {
    store: { listJobs: () => [], getJob: () => null, listSkillProgress: () => [], listMissions: () => [] },
    eventLog: log, skillEngine: createSkillEngine({ libraryDir: LIBRARY, rolesDir: ROLES, builtins: [] }),
    applyStatus: () => ({ ready: true }), tick: async () => [],
  }
  const api = createApiServer({
    runtime, auth: createAuthWall({ host: '127.0.0.1', token: '' }), staticDir, autoTick: false, now: () => 1,
    openFolder: () => ({ ok: true }),
  })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  try {
    const res = await call(started.url, '/api/workspaces/default/open', { method: 'POST' })
    eq(res.status, 400)
    eq(res.json.code, 'workspaces_unavailable')
    notOk(res.text.includes('<'), 'Antwort bleibt JSON')
    ok(res.json && typeof res.json === 'object')
  } finally {
    await api.close()
    fs.rmSync(base, { recursive: true, force: true })
  }
})
