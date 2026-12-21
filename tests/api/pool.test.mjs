// Pflichtfaelle fuer die Pool-API: Provider- und Key-uebergreifende Sicht.
// Jeder Key ist eine eigene Budget-Einheit (3x NVIDIA = 3), niemals Key-Werte
// in der Antwort, Methode und unbekannte Pfade sauber begrenzt.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'
import { scriptedLlm } from '../runtime/fake.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')
const TOKEN = 'api-pool-token'

export const required = [
  'api.pool.provider_key_counts',
  'api.pool.method_and_unknown_path',
  'api.pool.no_key_values_in_response',
  'api.pool.usage_by_model',
]

const alpha = Object.freeze({
  id: 'alpha', name: 'Alpha', baseUrl: 'https://alpha.test/v1', defaultModel: 'alpha-model',
  keyEnv: ['ALPHA_KEY'], maxTokens: 1000, free: true, rpmLimit: 40,
})
const beta = Object.freeze({
  id: 'beta', name: 'Beta', baseUrl: 'https://beta.test/v1', defaultModel: 'beta-model',
  keyEnv: ['BETA_KEY', 'BETA_KEY_2'], maxTokens: 1000, free: false,
})
const local = Object.freeze({
  id: 'lokal', name: 'Lokal', baseUrl: 'http://127.0.0.1:11434/v1', defaultModel: 'lokal-modell',
  keyEnv: [], maxTokens: 1000,
})

const VALUES = {
  ALPHA_KEY: ['wert-alpha-1', 'wert-alpha-2', 'wert-alpha-3'],
  BETA_KEY: ['wert-beta-1'],
  BETA_KEY_2: ['wert-beta-2'],
}
const getValues = (name) => VALUES[name] ?? []

async function withApi(fn) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-pool-api-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  const staticDir = path.join(baseDir, 'static')
  for (const entry of [dir, targetDir, staticDir]) fs.mkdirSync(entry, { recursive: true })
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><title>Factory</title>')
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now: () => 9000 })
  const runtime = createRuntime({
    store, eventLog, workspace: createWorkspace({ root: dir }), applyDir: targetDir,
    config: { maxSteps: 3, budgets: { requestTimeoutMs: 1000 } },
    skillEngine: createSkillEngine({ libraryDir, rolesDir }),
    llm: scriptedLlm([]), providers: [alpha, beta, local], env: {}, getValues,
    rolesDir, root: baseDir, now: () => 10000,
  })
  const auth = createAuthWall({ host: '127.0.0.1', token: TOKEN })
  const api = createApiServer({ runtime, auth, staticDir, autoTick: false, now: () => 4242 })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  try {
    await fn({ url: started.url, runtime })
  } finally {
    await api.close()
    store.close()
    fs.rmSync(baseDir, { recursive: true, force: true })
  }
}

async function call(url, route, { method = 'GET', body } = {}) {
  const headers = { accept: 'application/json', authorization: `Bearer ${TOKEN}` }
  const init = { method, headers }
  if (body !== undefined) { headers['content-type'] = 'application/json'; init.body = JSON.stringify(body) }
  const res = await fetch(`${url}${route}`, init)
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { /* raw */ }
  return { status: res.status, data, text }
}

test('api.pool.provider_key_counts', async () => {
  await withApi(async ({ url }) => {
    const res = await call(url, '/api/pool')
    eq(res.status, 200)
    const pool = res.data?.pool ?? []
    const byId = new Map(pool.map((entry) => [entry.id, entry]))
    // Jeder Key zaehlt einzeln: 3 ALPHA-Keys = 3 Budget-Einheiten.
    eq(byId.get('alpha')?.totalKeys, 3)
    eq(byId.get('alpha')?.rpmLimit, 40)
    eq(byId.get('beta')?.totalKeys, 2)
    eq(byId.get('beta')?.free, false)
    // Lokaler Anbieter ohne keyEnv bleibt mit 0 Keys gelistet.
    eq(byId.get('lokal')?.totalKeys, 0)
    // Pool-Liste ueberspannt Provider.
    ok(pool.length >= 3, 'Pool listet alle Provider')
    ok(Array.isArray(res.data?.live), 'live-Sicht ist beigelegt')
  })
})

test('api.pool.method_and_unknown_path', async () => {
  await withApi(async ({ url }) => {
    const post = await call(url, '/api/pool', { method: 'POST', body: {} })
    eq(post.status, 405)
    const deeper = await call(url, '/api/pool/extra')
    eq(deeper.status, 404)
  })
})

// Verbrauch kommt aus echten Job-Ergebnissen: je Anbieter/Modell Jobs,
// bestanden/gescheitert, Tokens und Laufzeit - ohne Job kein Eintrag.
test('api.pool.usage_by_model', async () => {
  await withApi(async ({ url, runtime }) => {
    const store = runtime.store
    const seed = (id, state, result, now) => {
      store.createJob({ id, role: 'editor', goal: `Job ${id} fuer die Verbrauchsmessung.`, now })
      store.claimNextJob({ now: now + 1 })
      store.finishJob(id, { state, exit: state === 'complete' ? 0 : 90, result, now: now + 2 })
    }
    seed('u1', 'complete', { provider: { providerId: 'alpha', model: 'alpha-model' }, usage: { total: 1200, durationMs: 4000 } }, 100)
    seed('u2', 'complete', { provider: { providerId: 'alpha', model: 'alpha-model' }, usage: { total: 300, durationMs: 1000 } }, 200)
    seed('u3', 'failed', { provider: { providerId: 'beta', model: 'beta-model' }, usage: { total: 500, durationMs: 2500 }, code: 'provider_unavailable' }, 300)
    { store.createJob({ id: 'u4', role: 'editor', goal: 'Job ohne Provider im Ergebnis.', now: 400 }); store.claimNextJob({ now: 401 }); store.finishJob('u4', { state: 'failed', exit: 3, result: { code: 'no_key' }, now: 402 }) }
    const res = await call(url, '/api/pool')
    eq(res.status, 200)
    const usage = res.data?.usage ?? []
    eq(usage.length, 2, 'nur Jobs mit Provider landen in der Verbrauchssicht')
    const alphaRow = usage.find((row) => row.providerId === 'alpha' && row.model === 'alpha-model')
    ok(alphaRow, 'alpha-Zeile fehlt')
    eq(alphaRow.jobs, 2)
    eq(alphaRow.ok, 2)
    eq(alphaRow.failed, 0)
    eq(alphaRow.tokens, 1500)
    eq(alphaRow.durationMs, 5000)
    const betaRow = usage.find((row) => row.providerId === 'beta')
    eq(betaRow.failed, 1)
    eq(betaRow.tokens, 500)
    eq(usage[0].providerId, 'alpha', 'groesster Verbrauch steht oben')
    for (const value of ['wert-alpha-1', 'wert-beta-1']) notOk(res.text.includes(value), 'kein Key-Wert in der Verbrauchssicht')
  })
})

test('api.pool.no_key_values_in_response', async () => {
  await withApi(async ({ url }) => {
    const res = await call(url, '/api/pool')
    eq(res.status, 200)
    const text = res.text
    for (const value of ['wert-alpha-1', 'wert-alpha-2', 'wert-alpha-3', 'wert-beta-1', 'wert-beta-2']) {
      notOk(text.includes(value), `Antwort enthaelt Key-Wert ${value}`)
    }
    notOk(text.includes('apiKey'), 'Antwort enthaelt apiKey-Feld')
  })
})
