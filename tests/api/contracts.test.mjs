// API-Faelle fuer Contract-Snapshots: Liste, Detail, Anpassung mit Revision,
// ehrliche Fehler (400/404/405/422) und kein Snapshot-Zugriff ohne Workspace.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys } from '../runtime/fake.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const required = [
  'api.contracts.list_detail_adapt_revision',
  'api.contracts.validation_errors',
  'api.contracts.not_found_and_methods',
]

function makeApi({ replies = [] } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-contracts-api-'))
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
  const skillEngine = createSkillEngine({
    libraryDir: path.join(ROOT, 'factory', 'skill'),
    rolesDir: path.join(ROOT, 'factory', 'roles'),
  })
  const runtime = createRuntime({
    store, eventLog, workspace: createWorkspace({ root: workspaceRoot }),
    config: { maxSteps: 4, budgets: { requestTimeoutMs: 5000 } }, skillEngine,
    llm: scriptedLlm(replies), providers: [TEST_PROVIDER], provider: 'testprov',
    env: {}, getValues: testKeys(), root: base, applyDir: targetRoot,
    rolesDir: path.join(ROOT, 'factory', 'roles'), now,
  })
  const api = createApiServer({ runtime, auth: createAuthWall({ host: '127.0.0.1', token: '' }), staticDir, autoTick: false, now })
  return {
    base, workspaceRoot, runtime, store,
    async start() { return (await api.start({ port: 0, host: '127.0.0.1' })).url },
    async close() { await api.close(); store.close?.(); fs.rmSync(base, { recursive: true, force: true }) },
  }
}

async function call(url, route, { method = 'GET', body } = {}) {
  const init = { method, headers: {} }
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

async function seed(h) {
  // Bestehendes Projekt mit Job-Historie: keine kreative Vor-Kette im Test.
  h.store.createJob({ id: 'job-bestehend', role: 'editor', goal: 'Fruehere Aenderung.', now: 1 })
  h.store.finishJob('job-bestehend', { state: 'complete', exit: 0, now: 2 })
  const thread = h.runtime.createThread({ role: 'orchestrator', title: 'Plan' })
  await h.runtime.postMessage({ threadId: thread.id, text: 'Plane die Aenderung.' })
  const snapshots = h.runtime.listContractSnapshots({})
  eq(snapshots.length, 1)
  return snapshots[0]
}

const orchestratorReply = () => ({
  content: JSON.stringify(contract({
    role: 'orchestrator', summary: 'Contract vorbereitet.', evidence: ['Lage'], scope: 'Ansicht umbauen',
    acceptance: 'Ansicht gebaut', tests: [], changeReasons: {},
    board: { state: 'done', summary: 'Bereit', openTasks: [], knownIssues: [], checked: ['Lage'], handoff: '' },
  })),
})

const editorReply = () => ({
  content: JSON.stringify(contract({ role: 'editor', summary: 'Ansicht gebaut.', tests: [], changeReasons: {} })),
})

test('api.contracts.list_detail_adapt_revision', async () => {
  const h = makeApi({ replies: [orchestratorReply(), editorReply()] })
  const url = await h.start()
  try {
    const seeded = await seed(h)
    ok(seeded.id.startsWith('contract-'))
    eq(seeded.revision, 1)
    eq(fs.existsSync(path.join(h.workspaceRoot, seeded.path)), true)
    const list = await call(url, '/api/contracts')
    eq(list.status, 200)
    eq(list.json.contracts.length, 1)
    eq(list.json.contracts[0].id, seeded.id)
    const detail = await call(url, `/api/contracts/${seeded.id}`)
    eq(detail.status, 200)
    eq(detail.json.contract.id, seeded.id)
    eq(detail.json.contract.contract.scope, 'Ansicht umbauen')
    const adapt = await call(url, `/api/contracts/${seeded.id}`, {
      method: 'PUT', body: { title: 'Neuer Titel', scope: 'Ansicht umbauen und testen' },
    })
    eq(adapt.status, 200)
    eq(adapt.json.contract.revision, 2)
    eq(adapt.json.contract.title, 'Neuer Titel')
    eq(adapt.json.contract.contract.scope, 'Ansicht umbauen und testen')
    const dir = path.join(h.workspaceRoot, '.factory', 'contracts')
    eq(fs.existsSync(path.join(dir, `${seeded.id}.rev1.json`)), true)
    const archive = JSON.parse(fs.readFileSync(path.join(dir, `${seeded.id}.rev1.json`), 'utf8'))
    eq(archive.revision, 1)
    const again = await call(url, '/api/contracts')
    eq(again.json.contracts[0].revision, 2)
    eq(again.json.contracts.length, 1, 'Anpassung legt keine zweite Datei an')
  } finally {
    await h.close()
  }
})

test('api.contracts.validation_errors', async () => {
  const h = makeApi({ replies: [orchestratorReply(), editorReply()] })
  const url = await h.start()
  try {
    const seeded = await seed(h)
    const empty = await call(url, `/api/contracts/${seeded.id}`, { method: 'PUT', body: {} })
    eq(empty.status, 400)
    eq(empty.json.code, 'bad_request')
    const unknownField = await call(url, `/api/contracts/${seeded.id}`, {
      method: 'PUT', body: { scope: 'Neu', delegation: [] },
    })
    eq(unknownField.status, 400)
    eq(unknownField.json.code, 'bad_request')
    const notText = await call(url, `/api/contracts/${seeded.id}`, { method: 'PUT', body: { summary: 42 } })
    eq(notText.status, 422)
    const emptyScope = await call(url, `/api/contracts/${seeded.id}`, { method: 'PUT', body: { scope: '   ' } })
    eq(emptyScope.status, 422)
    eq(emptyScope.json.code, 'contract_snapshot_invalid')
    const badBody = await call(url, `/api/contracts/${seeded.id}`, { method: 'PUT', body: '[]' })
    eq(badBody.status, 400)
    const unchanged = await call(url, `/api/contracts/${seeded.id}`)
    eq(unchanged.json.contract.revision, 1)
  } finally {
    await h.close()
  }
})

test('api.contracts.not_found_and_methods', async () => {
  const h = makeApi({ replies: [orchestratorReply(), editorReply()] })
  const url = await h.start()
  try {
    const seeded = await seed(h)
    const missing = await call(url, '/api/contracts/contract-gibts-nicht')
    eq(missing.status, 404)
    includes(missing.json.code, 'contract_snapshot_missing')
    const badId = await call(url, '/api/contracts/X')
    eq(badId.status, 400)
    eq(badId.json.code, 'bad_request')
    const postList = await call(url, '/api/contracts', { method: 'POST', body: {} })
    ok(postList.status === 404 || postList.status === 405)
    notOk(postList.status === 200)
    const del = await call(url, `/api/contracts/${seeded.id}`, { method: 'DELETE' })
    notOk(del.status === 200)
    const missingAdapt = await call(url, '/api/contracts/contract-gibts-nicht', {
      method: 'PUT', body: { summary: 'Neu' },
    })
    eq(missingAdapt.status, 404)
  } finally {
    await h.close()
  }
})
