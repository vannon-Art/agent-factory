// Pflichtfaelle fuer die Evolution-API: Snapshot, Modellwahl mit Persistenz,
// Validierung, Auth-Wand, Workspace-Scope und ehrlicher Fehler ohne Routine.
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
import { TEST_PROVIDER, contract, scriptedLlm, testKeys } from '../runtime/fake.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')
const EVO_PROVIDER = { ...TEST_PROVIDER, id: 'evoprov', name: 'Evo', free: true, models: [{ id: 'test-model' }, { id: 'test-model-2' }] }
const TOKEN = 'api-evolution-token'

export const required = [
  'api.evolution.get_snapshot',
  'api.evolution.put_model_persists',
  'api.evolution.validation_and_methods',
  'api.evolution.auth_wall',
  'api.evolution.disabled_runtime',
  'api.evolution.workspace_query',
  'api.evolution.chat_schedules_routine_drain',
]

async function withApi({ evolution = true, token = TOKEN, autoTick = false, replies = [] } = {}, fn) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-evolution-api-'))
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
    llm: scriptedLlm(replies), providers: [EVO_PROVIDER], env: {}, getValues: testKeys(),
    provider: 'evoprov', rolesDir, root: baseDir, now: () => 10000, evolution,
  })
  const auth = createAuthWall({ host: '127.0.0.1', token })
  const api = createApiServer({ runtime, auth, staticDir, autoTick, now: () => 4242 })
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

test('api.evolution.get_snapshot', async () => {
  await withApi({}, async ({ url }) => {
    const res = await call(url, '/api/evolution')
    eq(res.status, 200)
    const evolution = res.json.evolution
    eq(evolution.config.providerId, 'evoprov')
    eq(evolution.config.model, 'test-model')
    const evo = evolution.config.providers.find((entry) => entry.id === 'evoprov')
    ok(evo, 'Provider evoprov fehlt')
    eq(evo.available, true)
    eq(evo.free, true)
    includes(evo.models, 'test-model-2')
    eq(evolution.runs, [])
    eq(evolution.promptBlocks, [])
    eq(evolution.skillBlocks, [])
    eq(evolution.intents, [])
    eq(evolution.notes, [])
    ok(!res.text.includes('test-key'), 'Antwort darf keine Key-Werte enthalten')
  })
})

test('api.evolution.put_model_persists', async () => {
  await withApi({}, async ({ url, store, eventLog }) => {
    const res = await call(url, '/api/evolution/model', { method: 'PUT', body: { providerId: 'evoprov', model: 'test-model-2' } })
    eq(res.status, 200)
    eq(res.json.config.model, 'test-model-2')
    eq(res.json.config.source, 'settings')
    eq(store.getSetting('evolution.provider'), 'evoprov')
    eq(store.getSetting('evolution.model'), 'test-model-2')
    const changed = eventLog.list().filter((event) => event.type === 'evolution.model.changed')
    eq(changed.length, 1)
    eq(changed[0].payload.providerId, 'evoprov')
    eq(changed[0].payload.model, 'test-model-2')
    const again = await call(url, '/api/evolution')
    eq(again.json.evolution.config.model, 'test-model-2')
  })
})

test('api.evolution.validation_and_methods', async () => {
  await withApi({}, async ({ url }) => {
    let res = await call(url, '/api/evolution/model', { method: 'PUT', body: { providerId: 'evoprov', model: 'gibt-es-nicht' } })
    eq(res.status, 400)
    eq(res.json.code, 'bad_request')
    res = await call(url, '/api/evolution/model', { method: 'PUT', body: { model: 'test-model' } })
    eq(res.status, 400)
    res = await call(url, '/api/evolution/model', { method: 'PUT', body: [] })
    eq(res.status, 400)
    res = await call(url, '/api/evolution/model', { method: 'PUT', body: { providerId: 'evoprov', model: 'test-model', shell: 'rm' } })
    eq(res.status, 400)
    eq(res.json.code, 'bad_request')
    includes(res.json.error, 'unbekanntes Feld')
    res = await call(url, '/api/evolution/model', { method: 'POST', body: { providerId: 'evoprov', model: 'test-model' } })
    eq(res.status, 405)
    res = await call(url, '/api/evolution/model')
    eq(res.status, 405)
    res = await call(url, '/api/evolution')
    eq(res.status, 200)
    res = await call(url, '/api/evolution', { method: 'PUT', body: {} })
    eq(res.status, 405)
    res = await call(url, '/api/evolution/foo')
    eq(res.status, 404)
    res = await call(url, '/api/evolution/model/x')
    eq(res.status, 404)
  })
})

test('api.evolution.auth_wall', async () => {
  await withApi({}, async ({ url }) => {
    let res = await call(url, '/api/evolution', { auth: false })
    eq(res.status, 401)
    res = await call(url, '/api/evolution/model', { method: 'PUT', body: { providerId: 'evoprov', model: 'test-model' }, auth: false })
    eq(res.status, 401)
    const wrong = await fetch(`${url}/api/evolution`, { headers: { authorization: 'Bearer falsch' } })
    eq(wrong.status, 401)
    res = await call(url, '/api/evolution')
    eq(res.status, 200)
  })
})

test('api.evolution.disabled_runtime', async () => {
  await withApi({ evolution: false }, async ({ url }) => {
    let res = await call(url, '/api/evolution')
    eq(res.status, 409)
    eq(res.json.code, 'evolution_disabled')
    res = await call(url, '/api/evolution/model', { method: 'PUT', body: { providerId: 'evoprov', model: 'test-model' } })
    eq(res.status, 409)
    eq(res.json.code, 'evolution_disabled')
  })
})

test('api.evolution.workspace_query', async () => {
  await withApi({}, async ({ url }) => {
    let res = await call(url, '/api/evolution?workspace=default')
    eq(res.status, 200)
    res = await call(url, '/api/evolution?workspace=fremd')
    eq(res.status, 400)
    eq(res.json.code, 'unknown_workspace')
  })
})

test('api.evolution.chat_schedules_routine_drain', async () => {
  const project = { content: JSON.stringify(contract({ tests: [], changeReasons: {} })) }
  const phase1 = { content: JSON.stringify({ summary: 'Ruhiger Chatlauf.', patterns: ['editor arbeitet'], anomalies: [], priorities: ['Skills erweitern'], task: 'Erweitere Skill-Bausteine fuer editor.' }) }
  const phase2 = { content: JSON.stringify({
    promptBlocks: [{ role: 'editor', part: 'guidance', title: 'Kurze Belege', body: 'Nenne jeden Beleg mit Pfad und Zeile.', weight: 1, rationale: 'Chattest' }],
    skillBlocks: [{ skillId: 'learned-chat-drain', title: 'Chat-Beleg', body: 'Pruefe jeden Beleg gegen die Datei.', roles: ['editor'], stages: ['implement'], weight: 1, rationale: 'Chattest' }],
    intents: [],
  }) }
  await withApi({ autoTick: true, replies: [project, phase1, phase2] }, async ({ url, store, eventLog }) => {
    const created = await call(url, '/api/threads', { method: 'POST', body: { role: 'editor', title: 'Chat mit Routine' } })
    eq(created.status, 201)
    const id = encodeURIComponent(created.json.thread.id)
    const posted = await call(url, `/api/threads/${id}/messages`, { method: 'POST', body: { text: 'Bitte die Routine anstossen.' } })
    eq(posted.status, 201)
    const deadline = Date.now() + 3000
    while (Date.now() < deadline) {
      const runs = store.listRoutineRuns()
      if (runs.length === 1 && runs[0].status !== 'queued') break
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    const runs = store.listRoutineRuns()
    eq(runs.length, 1)
    eq(runs[0].status, 'complete')
    eq(store.listSkillBlocks().map((block) => block.skillId), ['learned-chat-drain'])
    ok(eventLog.list().some((event) => event.type === 'evolution.routine.completed'))
  })
})
