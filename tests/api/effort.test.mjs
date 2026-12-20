// Pflichtfaelle fuer die Effort-API: lesen, setzen, persistieren, Snapshot,
// Validierung, Auth-Wand, Workspace-Scope und keine Key-Werte in Antworten.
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
const TOKEN = 'api-effort-token'

export const required = [
  'api.effort.get_and_snapshot',
  'api.effort.put_persists',
  'api.effort.validation_and_methods',
  'api.effort.auth_wall',
  'api.effort.workspace_scope',
]

async function withApi(fn, { config = {}, env = {} } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-effort-api-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  const staticDir = path.join(baseDir, 'static')
  for (const entry of [dir, targetDir, staticDir]) fs.mkdirSync(entry, { recursive: true })
  fs.writeFileSync(path.join(dir, 'app.txt'), 'alt\n')
  fs.writeFileSync(path.join(targetDir, 'app.txt'), 'alt\n')
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><title>Factory</title>')
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now: () => 9000 })
  const runtime = createRuntime({
    store, eventLog, workspace: createWorkspace({ root: dir }), applyDir: targetDir,
    config: { maxSteps: 6, budgets: { requestTimeoutMs: 1000 }, ...config },
    skillEngine: createSkillEngine({ libraryDir, rolesDir }),
    llm: scriptedLlm([]), providers: [TEST_PROVIDER], env, getValues: testKeys(),
    provider: 'testprov', rolesDir, root: baseDir, now: () => 10000,
  })
  const auth = createAuthWall({ host: '127.0.0.1', token: TOKEN })
  const api = createApiServer({ runtime, auth, staticDir, autoTick: false, now: () => 4242 })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  try {
    await fn({ url: started.url, runtime, store, eventLog })
  } finally {
    await api.close()
    store.close()
    fs.rmSync(baseDir, { recursive: true, force: true })
  }
}

async function call(url, route, { method = 'GET', body, auth = true } = {}) {
  const headers = {}
  if (auth) headers.authorization = `Bearer ${TOKEN}`
  const init = { method, headers }
  if (body !== undefined) {
    init.body = typeof body === 'string' ? body : JSON.stringify(body)
    init.headers['content-type'] = 'application/json'
  }
  const res = await fetch(`${url}${route}`, init)
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { json = null }
  return { status: res.status, json, text, headers: res.headers }
}

test('api.effort.get_and_snapshot', async () => {
  await withApi(async ({ url }) => {
    let res = await call(url, '/api/effort')
    eq(res.status, 200)
    const effort = res.json.effort
    eq(effort.mode, 'balanced')
    eq(effort.source, 'default')
    eq(effort.modes.map((mode) => mode.id), ['auto', 'quick', 'balanced', 'thorough'])
    eq(effort.profiles.quick.maxSteps, 3)
    eq(effort.profiles.balanced.maxSteps, 6)
    eq(effort.profiles.thorough.maxSteps, 12)
    ok(Array.isArray(effort.auto.sizes) && effort.auto.sizes.length === 3)
    notOk(res.text.includes('test-key'), 'Antwort darf keine Key-Werte enthalten')
    const snap = await call(url, '/api/snapshot')
    eq(snap.status, 200)
    eq(snap.json.effort.mode, 'balanced')
    eq(snap.json.effort.profiles.thorough.maxGenerations, 5)
    notOk(snap.text.includes('test-key'))
  })
})

test('api.effort.put_persists', async () => {
  await withApi(async ({ url, store }) => {
    let res = await call(url, '/api/effort', { method: 'PUT', body: { mode: 'auto' } })
    eq(res.status, 200)
    eq(res.json.effort.mode, 'auto')
    eq(res.json.effort.source, 'settings')
    eq(store.getSetting('runtime.effort'), 'auto')
    res = await call(url, '/api/effort')
    eq(res.status, 200)
    eq(res.json.effort.mode, 'auto')
    res = await call(url, '/api/effort', { method: 'PUT', body: { mode: '  THOROUGH ' } })
    eq(res.status, 200)
    eq(res.json.effort.mode, 'thorough')
    eq(store.getSetting('runtime.effort'), 'thorough')
    const snap = await call(url, '/api/snapshot')
    eq(snap.json.effort.mode, 'thorough')
    eq(snap.json.effort.source, 'settings')
  })
})

test('api.effort.validation_and_methods', async () => {
  await withApi(async ({ url, store }) => {
    let     res = await call(url, '/api/effort', { method: 'PUT', body: { mode: 'turbo' } })
    eq(res.status, 400)
    eq(res.json.code, 'bad_request')
    eq(store.getSetting('runtime.effort'), null)
    res = await call(url, '/api/effort', { method: 'PUT', body: { mode: 'quick', shell: 'rm' } })
    eq(res.status, 400)
    eq(res.json.code, 'bad_request')
    includes(res.json.error, 'unbekanntes Feld')
    eq(store.getSetting('runtime.effort'), null, 'unbekanntes Feld darf nichts speichern')
    res = await call(url, '/api/effort', { method: 'PUT', body: {} })
    eq(res.status, 400)
    res = await call(url, '/api/effort', { method: 'PUT', body: [] })
    eq(res.status, 400)
    res = await call(url, '/api/effort', { method: 'PUT', body: 'auto' })
    eq(res.status, 400)
    res = await call(url, '/api/effort', { method: 'POST', body: { mode: 'auto' } })
    eq(res.status, 405)
    includes(res.headers.get('allow') || '', 'GET')
    includes(res.headers.get('allow') || '', 'PUT')
    res = await call(url, '/api/effort')
    eq(res.status, 200)
    res = await call(url, '/api/effort/foo')
    eq(res.status, 404)
    res = await call(url, '/api/effort/foo', { method: 'PUT', body: { mode: 'auto' } })
    eq(res.status, 404)
    eq(store.getSetting('runtime.effort'), null)
  })
})

test('api.effort.auth_wall', async () => {
  await withApi(async ({ url }) => {
    let res = await call(url, '/api/effort', { auth: false })
    eq(res.status, 401)
    res = await call(url, '/api/effort', { method: 'PUT', body: { mode: 'quick' }, auth: false })
    eq(res.status, 401)
    res = await call(url, '/api/snapshot', { auth: false })
    eq(res.status, 401)
    const wrong = await fetch(`${url}/api/effort`, { headers: { authorization: 'Bearer falsch' } })
    eq(wrong.status, 401)
    res = await call(url, '/api/effort')
    eq(res.status, 200)
  })
})

test('api.effort.workspace_scope', async () => {
  await withApi(async ({ url, store }) => {
    let res = await call(url, '/api/effort?workspace=default')
    eq(res.status, 200)
    res = await call(url, '/api/snapshot?workspace=default')
    eq(res.json.effort.mode, 'balanced')
    res = await call(url, '/api/effort?workspace=fremd')
    eq(res.status, 400)
    eq(res.json.code, 'unknown_workspace')
    res = await call(url, '/api/effort', { method: 'PUT', body: { mode: 'quick', workspace: 'default' } })
    eq(res.status, 200)
    eq(res.json.effort.mode, 'quick')
    eq(store.getSetting('runtime.effort'), 'quick')
    res = await call(url, '/api/effort', { method: 'PUT', body: { mode: 'quick', workspace: 'fremd' } })
    eq(res.status, 400)
    eq(res.json.code, 'unknown_workspace')
  })
})
