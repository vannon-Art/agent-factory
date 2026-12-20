// Pflichtfaelle fuer die Hub-API: Snapshot, Freischalten mit echter
// Voraussetzung, Validierung, Idempotenz, Auth-Wand und ehrliches Aus ohne
// aktive Evolution-Routine.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes } from '../helpers/harness.mjs'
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
const EVO_PROVIDER = { ...TEST_PROVIDER, id: 'evoprov', name: 'Evo', free: true, models: [{ id: 'test-model' }] }
const TOKEN = 'api-hub-token'

export const required = [
  'api.hub.get_snapshot',
  'api.hub.unlock_requires_progress_and_validates',
  'api.hub.unlock_persists_and_is_idempotent',
  'api.hub.disabled_and_auth',
]

async function withApi({ evolution = true, token = TOKEN } = {}, fn) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-hub-api-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  const staticDir = path.join(baseDir, 'static')
  for (const entry of [dir, targetDir, staticDir]) fs.mkdirSync(entry, { recursive: true })
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><title>Factory</title>')
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now: () => 9000 })
  const runtime = createRuntime({
    store, eventLog, workspace: createWorkspace({ root: dir }), applyDir: targetDir,
    config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
    skillEngine: createSkillEngine({ libraryDir, rolesDir }),
    llm: scriptedLlm([]), providers: [EVO_PROVIDER], env: {}, getValues: testKeys(),
    provider: 'evoprov', rolesDir, root: baseDir, now: () => 10000, evolution,
  })
  const auth = createAuthWall({ host: '127.0.0.1', token })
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
  return { status: res.status, json, text }
}

function seedCompleteJob(store) {
  const job = store.createJob({ id: 'seed-hub', role: 'editor', goal: 'Saat fuer den Hub.' })
  store.finishJob(job.id, {
    state: 'complete', exit: 0, result: {}, deliverable: { id: 'dlv-seed-hub', applied: false, status: 'complete' }, now: 1,
  })
}

test('api.hub.get_snapshot', async () => {
  await withApi({}, async ({ url }) => {
    const res = await call(url, '/api/hub')
    eq(res.status, 200)
    eq(res.json.hub.xp, 0)
    eq(res.json.hub.level, 1)
    eq(res.json.hub.figures, {})
    eq(res.json.hub.upgrades.length, 3)
    ok(res.json.hub.upgrades.every((upgrade) => upgrade.unlocked === false))
    eq(res.json.hub.stats.completedJobs, 0)
    ok(!res.text.includes('test-key'), 'Antwort darf keine Key-Werte enthalten')
    const ws = await call(url, '/api/hub?workspace=default')
    eq(ws.status, 200)
    const fremd = await call(url, '/api/hub?workspace=gibt-es-nicht')
    eq(fremd.status, 400)
    eq(fremd.json.code, 'unknown_workspace')
  })
})

test('api.hub.unlock_requires_progress_and_validates', async () => {
  await withApi({}, async ({ url }) => {
    let res = await call(url, '/api/hub/unlock', { method: 'POST', body: { upgradeId: 'handoff-schmiede' } })
    eq(res.status, 409)
    eq(res.json.code, 'hub_upgrade_locked')
    res = await call(url, '/api/hub/unlock', { method: 'POST', body: { upgradeId: 'unbekannt' } })
    eq(res.status, 404)
    eq(res.json.code, 'hub_upgrade_unknown')
    res = await call(url, '/api/hub/unlock', { method: 'POST', body: {} })
    eq(res.status, 400)
    eq(res.json.code, 'bad_request')
    res = await call(url, '/api/hub/unlock', { method: 'POST', body: [] })
    eq(res.status, 400)
    res = await call(url, '/api/hub/unlock', { method: 'POST', body: { upgradeId: 'handoff-schmiede', shell: 'rm' } })
    eq(res.status, 400)
    eq(res.json.code, 'bad_request')
    includes(res.json.error, 'unbekanntes Feld')
    res = await call(url, '/api/hub/unlock', { method: 'POST', body: { upgradeId: 'handoff-schmiede', workspace: 7 } })
    eq(res.status, 400)
    res = await call(url, '/api/hub/unlock', { method: 'POST', body: { upgradeId: 'handoff-schmiede', workspace: 'gibt-es-nicht' } })
    eq(res.status, 400)
    eq(res.json.code, 'unknown_workspace')
    res = await call(url, '/api/hub', { method: 'POST', body: {} })
    eq(res.status, 405)
    res = await call(url, '/api/hub/unlock', { method: 'GET' })
    eq(res.status, 405)
    res = await call(url, '/api/hub/mehr/zeugs')
    eq(res.status, 404)
  })
})

test('api.hub.unlock_persists_and_is_idempotent', async () => {
  await withApi({}, async ({ url, store }) => {
    seedCompleteJob(store)
    const first = await call(url, '/api/hub/unlock', { method: 'POST', body: { upgradeId: 'handoff-schmiede' } })
    eq(first.status, 200)
    eq(first.json.unlockedId, 'handoff-schmiede')
    eq(first.json.hub.upgrades.find((entry) => entry.id === 'handoff-schmiede').unlocked, true)
    eq(first.json.hub.xp, 25)
    const again = await call(url, '/api/hub/unlock', { method: 'POST', body: { upgradeId: 'handoff-schmiede' } })
    eq(again.status, 200)
    eq(again.json.hub.xp, 25)
    eq(store.listPromptBlocks({ status: 'active' }).length, 1)
    const after = await call(url, '/api/hub')
    eq(after.status, 200)
    eq(after.json.hub.upgrades.find((entry) => entry.id === 'handoff-schmiede').unlocked, true)
    eq(JSON.parse(store.getSetting('hub.unlocks')), ['handoff-schmiede'])

    const skill = await call(url, '/api/hub/unlock', { method: 'POST', body: { upgradeId: 'beleg-waechter' } })
    eq(skill.status, 200)
    eq(store.listSkillBlocks({ status: 'active' }).map((entry) => entry.skillId), ['hub-belegwaechter'])
    const locked = await call(url, '/api/hub/unlock', { method: 'POST', body: { upgradeId: 'weitblick' } })
    eq(locked.status, 409)
    eq(locked.json.code, 'hub_upgrade_locked')
    includes(skill.text, 'hub-belegwaechter')
  })
})

test('api.hub.disabled_and_auth', async () => {
  await withApi({ evolution: false }, async ({ url }) => {
    let res = await call(url, '/api/hub')
    eq(res.status, 409)
    eq(res.json.code, 'hub_disabled')
    res = await call(url, '/api/hub/unlock', { method: 'POST', body: { upgradeId: 'handoff-schmiede' } })
    eq(res.status, 409)
    eq(res.json.code, 'hub_disabled')
  })
  await withApi({}, async ({ url }) => {
    let res = await call(url, '/api/hub', { auth: false })
    eq(res.status, 401)
    res = await call(url, '/api/hub/unlock', { method: 'POST', body: { upgradeId: 'handoff-schmiede' }, auth: false })
    eq(res.status, 401)
  })
})
