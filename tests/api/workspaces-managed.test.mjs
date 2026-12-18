// Pflichtfaelle fuer Workspace-Verwaltung ueber die API: Anlegen ohne Pfad
// unter .factory/workspaces, relative Anzeige, Ordner-Entfernung und Guards.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { createWorkspaceRegistry } from '../../factory/runtime/workspaces.mjs'
import { createStoreRouter } from '../../factory/runtime/store-router.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'
import { ensureFactoryHome } from '../../factory/core/factory-home.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const ROLES = path.join(ROOT, 'factory', 'roles')
const LIBRARY = path.join(ROOT, 'factory', 'skill')

export const required = [
  'api.workspaces_managed.create_and_list_location',
  'api.workspaces_managed.validation_codes',
  'api.workspaces_managed.delete_removes_folder',
  'api.workspaces_managed.auth_wall',
  'api.workspaces_managed.discovered_folder_listed_and_protected',
]

async function call(url, route, { method = 'GET', body, headers = {} } = {}) {
  const init = { method, headers: { ...headers } }
  if (body !== undefined) {
    init.body = typeof body === 'string' ? body : JSON.stringify(body)
    init.headers['content-type'] = 'application/json'
  }
  const res = await fetch(`${url}${route}`, init)
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { json = null }
  return { status: res.status, json, text }
}

async function withApi(token, fn) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-managed-api-'))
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
  const auth = createAuthWall({ host: '127.0.0.1', token })
  const api = createApiServer({ runtime, auth, autoTick: false, now: () => 4242 })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  try {
    await fn({ url: started.url, base, layout, router, registry })
  } finally {
    await api.close()
    router.close()
    registry.close?.()
    fs.rmSync(base, { recursive: true, force: true })
  }
}

test('api.workspaces_managed.create_and_list_location', async () => {
  await withApi('', async ({ url, base, layout }) => {
    const created = await call(url, '/api/workspaces', { method: 'POST', body: { name: 'todo-shell' } })
    eq(created.status, 201)
    eq(created.json.workspace, {
      id: 'todo-shell', label: 'todo-shell', readOnly: false, available: true,
      source: 'registry', managed: true, location: '.factory/workspaces/todo-shell',
    })
    ok(fs.statSync(path.join(layout.workspacesDir, 'todo-shell')).isDirectory(), 'Ordner liegt physisch im .factory-Baum')
    notOk(created.text.includes(base), 'keine absoluten Host-Pfade in der Antwort')
    const list = await call(url, '/api/workspaces')
    eq(list.json.workspaces.map((entry) => entry.id), ['default', 'todo-shell'])
    eq(list.json.workspaces[0].location, '.factory/workspaces/default')
    eq(list.json.workspaces[1].location, '.factory/workspaces/todo-shell')
    notOk(list.text.includes(base))
    // Ein Job im verwalteten Workspace landet im getrennten Store.
    const job = await call(url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Datei schreiben', workspace: 'todo-shell' } })
    eq(job.status, 201)
    eq(job.json.job.workspace, 'todo-shell')
    ok(fs.existsSync(path.join(layout.storesDir, 'todo-shell', 'runtime.db')))
  })
})

test('api.workspaces_managed.validation_codes', async () => {
  await withApi('', async ({ url }) => {
    await call(url, '/api/workspaces', { method: 'POST', body: { name: 'alpha' } })
    const cases = [
      [{ name: 'bad name!' }, 400, 'bad_request'],
      [{ name: '' }, 400, 'bad_request'],
      [{ name: {} }, 400, 'bad_request'],
      [{ name: 'x', path: '' }, 400, 'bad_request'],
      [{ name: 'x', path: 42 }, 400, 'bad_request'],
      [{ name: 'x', path: 'relativ' }, 400, 'workspace_path_invalid'],
      [{ name: 'alpha' }, 409, 'workspace_exists'],
      [{ name: 'default' }, 409, 'workspace_exists'],
      [{ name: 'x', extra: true }, 400, 'bad_request'],
      [{ name: 'x', readOnly: 'ja' }, 400, 'bad_request'],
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

test('api.workspaces_managed.delete_removes_folder', async () => {
  await withApi('', async ({ url, layout, router }) => {
    await call(url, '/api/workspaces', { method: 'POST', body: { name: 'alpha' } })
    const job = await call(url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Laeuft', workspace: 'alpha' } })
    eq(job.status, 201)
    const busy = await call(url, '/api/workspaces/alpha', { method: 'DELETE' })
    eq(busy.status, 409)
    eq(busy.json.code, 'workspace_busy')
    router.context('alpha').store.finishJob(job.json.job.id, { state: 'complete', exit: 0, now: 9000 })
    const removed = await call(url, '/api/workspaces/alpha', { method: 'DELETE' })
    eq(removed.status, 200)
    eq(removed.json, { removed: true, id: 'alpha' })
    notOk(fs.existsSync(path.join(layout.workspacesDir, 'alpha')), 'verwalteter Ordner ist weg')
    notOk(fs.existsSync(path.join(layout.storesDir, 'alpha')))
    eq((await call(url, '/api/workspaces')).json.workspaces.map((entry) => entry.id), ['default'])
    eq((await call(url, '/api/workspaces', { method: 'DELETE' })).status, 405)
    eq((await call(url, '/api/workspaces/missing', { method: 'DELETE' })).status, 404)
  })
})

test('api.workspaces_managed.discovered_folder_listed_and_protected', async () => {
  await withApi('', async ({ url, layout }) => {
    const dropped = path.join(layout.workspacesDir, 'handablage')
    fs.mkdirSync(dropped, { recursive: true })
    fs.writeFileSync(path.join(dropped, 'notiz.txt'), 'bleibt\n')
    const list = await call(url, '/api/workspaces')
    eq(list.json.workspaces.map((entry) => entry.id), ['default', 'handablage'])
    const entry = list.json.workspaces[1]
    eq(entry.source, 'folder')
    eq(entry.readOnly, false)
    eq(entry.managed, true)
    eq(entry.location, '.factory/workspaces/handablage')
    const del = await call(url, '/api/workspaces/handablage', { method: 'DELETE' })
    eq(del.status, 409)
    eq(del.json.code, 'workspace_protected')
    ok(fs.existsSync(path.join(dropped, 'notiz.txt')), 'Ordner bleibt erhalten')
    eq((await call(url, '/api/workspaces')).json.workspaces.map((item) => item.id), ['default', 'handablage'])
  })
})

test('api.workspaces_managed.auth_wall', async () => {
  await withApi('geheim-token', async ({ url }) => {
    const unauth = await call(url, '/api/workspaces', { method: 'POST', body: { name: 'alpha' } })
    eq(unauth.status, 401)
    eq((await call(url, '/api/workspaces')).status, 401)
    const created = await call(url, '/api/workspaces', {
      method: 'POST', body: { name: 'alpha' }, headers: { authorization: 'Bearer geheim-token' },
    })
    eq(created.status, 201)
    includes((await call(url, '/api/workspaces', { headers: { 'x-factory-token': 'geheim-token' } })).json.workspaces.map((e) => e.id), 'alpha')
  })
})
