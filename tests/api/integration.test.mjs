// Integration: echte Runtime + echter Store + echtes Event-Log + echte
// Skill-Engine + echte API auf Port 0. Nur das Modell ist gescriptet, damit
// der Pfad Job -> Turn -> Deliverable -> Events -> SSE -> Apply ohne Netz
// und deterministisch geprueft wird.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const required = [
  'api.integration.job_to_deliverable_to_apply',
  'api.integration.sse_live_completion',
  'api.integration.no_key_fails_honestly',
  'api.integration.invalid_contract_fails_95_with_chain',
  'api.integration.events_and_snapshot_match',
  'api.integration.apply_missing_target',
  'api.integration.apply_conflict_not_persisted',
]

const FAKE_PROVIDER = {
  id: 'fake', name: 'Fake', baseUrl: 'http://127.0.0.1:9/v1', defaultModel: 'fake-model',
  models: [{ id: 'fake-model' }], keyEnv: [], supportsTools: true, maxTokens: 256,
}

const CONTRACT = {
  role: 'editor', status: 'complete', summary: 'Die Notiz wurde ergaenzt und geprueft.',
  evidence: ['notes.txt', 'testlauf: 1/1 gruen'],
  changeReasons: { 'notes.txt': 'Neue Notiz fuer den naechsten Lauf.' },
  tests: [{ name: 'notiz-test', status: 'passed', evidence: '1/1 gruen' }],
  board: {
    state: 'done', summary: 'Notiz geschrieben.', openTasks: [], knownIssues: [],
    checked: ['notes.txt'], handoff: '',
  },
}

function scriptedLlm(steps) {
  const queue = steps.slice()
  const requests = []
  return {
    requests,
    async chat(request) {
      requests.push(request)
      const step = queue.length > 1 ? queue.shift() : queue[0]
      return typeof step === 'function' ? step(request) : step
    },
  }
}

function writeStep() {
  return {
    content: null,
    toolCalls: [{ id: 'call-1', name: 'write_file', arguments: JSON.stringify({ path: 'notes.txt', content: 'Neuer Hinweis.\n' }) }],
  }
}

function contractStep(overrides = {}) {
  return { content: JSON.stringify({ ...CONTRACT, ...overrides }), toolCalls: [] }
}

async function setup({ llm, provider = FAKE_PROVIDER, getValues = () => [], applyMode = 'ready' } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-integration-'))
  const workspaceRoot = path.join(base, 'workspace')
  const targetRoot = path.join(base, 'targets', 'e2e')
  const missingTarget = path.join(base, 'targets', 'fehlt')
  const staticDir = path.join(base, 'static')
  fs.mkdirSync(workspaceRoot, { recursive: true })
  fs.mkdirSync(staticDir, { recursive: true })
  if (applyMode !== 'missing') fs.mkdirSync(targetRoot, { recursive: true })
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><title>Factory</title>')
  let tick = 1_700_000_000_000
  const now = () => { tick += 1; return tick }
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now })
  const skillEngine = createSkillEngine({
    libraryDir: path.join(ROOT, 'factory', 'skill'),
    rolesDir: path.join(ROOT, 'factory', 'roles'),
  })
  const workspace = createWorkspace({ root: workspaceRoot })
  const applyDir = applyMode === 'missing' ? missingTarget : targetRoot
  const runtime = createRuntime({
    store, eventLog, workspace, config: { maxSteps: 4, budgets: { requestTimeoutMs: 5000 } },
    skillEngine, llm, providers: [provider], provider: provider.id, env: {}, getValues,
    root: base, applyDir, rolesDir: path.join(ROOT, 'factory', 'roles'), now,
  })
  const api = createApiServer({
    runtime, auth: createAuthWall({ host: '127.0.0.1', token: '' }), staticDir, autoTick: false, now,
  })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  const cleanup = async () => {
    await api.close()
    store.close?.()
    fs.rmSync(base, { recursive: true, force: true })
  }
  return { url: started.url, runtime, api, store, eventLog, workspaceRoot, targetRoot, applyDir, cleanup }
}

async function call(url, route, { method = 'GET', body, headers = {} } = {}) {
  const init = { method, headers: { ...headers } }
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

async function readSseFrames(response, wanted, { timeoutMs = 5000 } = {}) {
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const frames = []
  let buffer = ''
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const { value, done } = await Promise.race([
      reader.read(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('SSE-Timeout')), Math.max(1, deadline - Date.now()))),
    ])
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    while (buffer.includes('\n\n')) {
      const index = buffer.indexOf('\n\n')
      const block = buffer.slice(0, index)
      buffer = buffer.slice(index + 2)
      if (!block.includes('data:')) continue
      const lines = block.split('\n')
      const data = JSON.parse(lines.find((line) => line.startsWith('data: ')).slice(6))
      frames.push({ id: Number(lines.find((line) => line.startsWith('id: ')).slice(4)), data })
      if (wanted(frames)) {
        await reader.cancel().catch(() => {})
        return frames
      }
    }
  }
  await reader.cancel().catch(() => {})
  throw new Error(`SSE-Timeout: nur ${frames.length} Frames erhalten`)
}

test('api.integration.job_to_deliverable_to_apply', async () => {
  const llm = scriptedLlm([writeStep(), contractStep()])
  const ctx = await setup({ llm })
  try {
    const created = await call(ctx.url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Ergaenze notes.txt' } })
    eq(created.status, 201)
    const jobId = created.json.job.id
    const outcomes = await ctx.runtime.tick()
    eq(outcomes.length, 1)
    eq(outcomes[0].state, 'complete')
    eq(outcomes[0].exit, 0)
    eq(llm.requests.length, 2)
    const job = await call(ctx.url, `/api/jobs/${jobId}`)
    eq(job.status, 200)
    eq(job.json.job.state, 'complete')
    ok(job.json.job.deliverable, 'Deliverable muss am Job haengen')
    const deliverable = job.json.job.deliverable
    ok(deliverable.files.includes('notes.txt'))
    includes(deliverable.patch, '+Neuer Hinweis.')
    includes(deliverable.patch, 'notes.txt')
    eq(deliverable.status, 'complete')
    eq(deliverable.report.summary, CONTRACT.summary)
    eq(deliverable.report.tests[0].status, 'passed')
    const dl = await call(ctx.url, `/api/deliverables`)
    eq(dl.json.deliverables.map((entry) => entry.id), [deliverable.id])
    const dlJob = await call(ctx.url, `/api/jobs/${jobId}/deliverable`)
    eq(dlJob.json.id, deliverable.id)
    const agents = await call(ctx.url, '/api/agents')
    const editor = agents.json.agents.find((entry) => entry.role === 'editor')
    ok(editor && editor.xp > 0, 'Skill-XP muss beim selben Skill ankommen')
    ok(editor.skills.some((entry) => entry.skillId === 'output-guard'))
    // Der Patch landet im getrennten Ziel-Workspace, nicht im Agentenbaum.
    const apply = await call(ctx.url, `/api/deliverables/${deliverable.id}/apply`, { method: 'POST' })
    eq(apply.status, 200)
    includes(apply.json.applied, 'notes.txt')
    eq(apply.json.removed, [])
    eq(apply.json.target, 'targets/e2e')
    ok(typeof apply.json.appliedAt === 'string' && apply.json.appliedAt.length > 0)
    eq(fs.readFileSync(path.join(ctx.targetRoot, 'notes.txt'), 'utf8'), 'Neuer Hinweis.\n')
    eq(fs.readFileSync(path.join(ctx.workspaceRoot, 'notes.txt'), 'utf8'), 'Neuer Hinweis.\n')
    const again = await call(ctx.url, `/api/deliverables/${deliverable.id}/apply`, { method: 'POST' })
    eq(again.status, 409)
    eq(again.json.code, 'already_applied')
    const snapshot = await call(ctx.url, '/api/snapshot')
    eq(snapshot.json.apply, { ready: true })
    const loot = snapshot.json.deliverables.find((entry) => entry.id === deliverable.id)
    ok(loot, 'Deliverable muss im Snapshot stehen')
    eq(loot.applied, true)
    eq(loot.appliedAt, apply.json.appliedAt)
    eq(loot.appliedTo, 'targets/e2e')
    const appliedJob = await call(ctx.url, `/api/jobs/${jobId}/deliverable`)
    eq(appliedJob.json.applied, true)
    eq(appliedJob.json.appliedTo, 'targets/e2e')
    const events = await call(ctx.url, '/api/events?after=0')
    const types = events.json.events.map((event) => event.type)
    for (const wanted of ['job.assigned', 'job.started', 'skill.activated', 'delivery.created', 'job.completed', 'delivery.applied']) {
      includes(types, wanted)
    }
    const appliedEvent = events.json.events.find((event) => event.type === 'delivery.applied')
    eq(appliedEvent.payload.target, 'targets/e2e')
    eq(appliedEvent.payload.appliedAt, apply.json.appliedAt)
  } finally {
    await ctx.cleanup()
  }
})

test('api.integration.apply_missing_target', async () => {
  const llm = scriptedLlm([writeStep(), contractStep()])
  const ctx = await setup({ llm, applyMode: 'missing' })
  try {
    const created = await call(ctx.url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Ergaenze notes.txt' } })
    await ctx.runtime.tick()
    const job = await call(ctx.url, `/api/jobs/${created.json.job.id}`)
    const id = job.json.job.deliverable.id
    const before = await call(ctx.url, '/api/snapshot')
    eq(before.json.apply, { ready: false })
    const res = await call(ctx.url, `/api/deliverables/${id}/apply`, { method: 'POST' })
    eq(res.status, 409)
    eq(res.json.code, 'apply_target_missing')
    const after = await call(ctx.url, '/api/snapshot')
    notOk(after.json.deliverables[0].applied, 'nichts darf als angewendet gespeichert sein')
    notOk(fs.existsSync(path.join(ctx.applyDir, 'notes.txt')))
  } finally {
    await ctx.cleanup()
  }
})

test('api.integration.apply_conflict_not_persisted', async () => {
  const llm = scriptedLlm([writeStep(), contractStep()])
  const ctx = await setup({ llm })
  try {
    const created = await call(ctx.url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Ergaenze notes.txt' } })
    await ctx.runtime.tick()
    const job = await call(ctx.url, `/api/jobs/${created.json.job.id}`)
    const id = job.json.job.deliverable.id
    fs.writeFileSync(path.join(ctx.targetRoot, 'notes.txt'), 'abweichender Inhalt\n')
    const conflict = await call(ctx.url, `/api/deliverables/${id}/apply`, { method: 'POST' })
    eq(conflict.status, 409)
    eq(conflict.json.code, 'apply_failed')
    const mid = await call(ctx.url, `/api/jobs/${created.json.job.id}/deliverable`)
    notOk(mid.json.applied, 'gescheitertes Anwenden darf nicht persistiert werden')
    fs.rmSync(path.join(ctx.targetRoot, 'notes.txt'))
    const retry = await call(ctx.url, `/api/deliverables/${id}/apply`, { method: 'POST' })
    eq(retry.status, 200)
    eq(fs.readFileSync(path.join(ctx.targetRoot, 'notes.txt'), 'utf8'), 'Neuer Hinweis.\n')
    const snap = await call(ctx.url, '/api/snapshot')
    eq(snap.json.deliverables[0].applied, true)
  } finally {
    await ctx.cleanup()
  }
})

test('api.integration.sse_live_completion', async () => {
  const llm = scriptedLlm([writeStep(), contractStep()])
  const ctx = await setup({ llm })
  const controller = new AbortController()
  try {
    const stream = await fetch(`${ctx.url}/api/events/stream?after=0`, { signal: controller.signal })
    eq(stream.status, 200)
    const collecting = readSseFrames(stream, (frames) => frames.some((frame) => frame.data.type === 'job.completed'))
    await new Promise((resolve) => setTimeout(resolve, 30))
    const created = await call(ctx.url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Ergaenze notes.txt' } })
    eq(created.status, 201)
    await ctx.runtime.tick()
    const frames = await collecting
    const ids = frames.map((frame) => frame.id)
    eq(ids, [...ids].sort((a, b) => a - b))
    for (let index = 1; index < ids.length; index += 1) ok(ids[index] > ids[index - 1], 'Sequenz muss streng monoton sein')
    for (const frame of frames) eq(frame.id, frame.data.seq)
    const types = frames.map((frame) => frame.data.type)
    includes(types, 'job.assigned')
    includes(types, 'job.started')
    includes(types, 'delivery.created')
    includes(types, 'job.completed')
  } finally {
    controller.abort()
    await ctx.cleanup()
  }
})

test('api.integration.no_key_fails_honestly', async () => {
  const provider = { ...FAKE_PROVIDER, keyEnv: ['FEHLT_API_KEY'] }
  const llm = scriptedLlm([{ content: JSON.stringify(CONTRACT), toolCalls: [] }])
  const ctx = await setup({ llm, provider, getValues: () => [] })
  try {
    const created = await call(ctx.url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Ohne Schluessel' } })
    eq(created.status, 201)
    const outcomes = await ctx.runtime.tick()
    eq(outcomes[0].state, 'failed')
    eq(outcomes[0].exit, 3)
    eq(llm.requests.length, 0, 'ohne Key darf kein Modellaufruf passieren')
    const job = await call(ctx.url, `/api/jobs/${outcomes[0].jobId}`)
    eq(job.json.job.state, 'failed')
    eq(job.json.job.exit, 3)
    eq(job.json.job.result.code, 'no_key')
    notOk(job.json.job.deliverable)
    const events = await call(ctx.url, '/api/events?after=0')
    includes(events.json.events.map((event) => event.type), 'job.failed')
  } finally {
    await ctx.cleanup()
  }
})

test('api.integration.invalid_contract_fails_95_with_chain', async () => {
  // Drei unterschiedliche Fehlersignaturen: identische Fehler stoppt der
  // Loop-Guard bereits nach Generation 2 (eigener Pflichtfall in loops.test).
  const llm = scriptedLlm([
    { content: 'Das ist kein JSON-Vertrag.', toolCalls: [] },
    contractStep({ summary: '' }),
    contractStep({ status: 'quatsch' }),
  ])
  const ctx = await setup({ llm })
  try {
    const created = await call(ctx.url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Kaputter Vertrag' } })
    eq(created.status, 201)
    const outcomes = await ctx.runtime.tick()
    eq(outcomes.length, 3, 'Genau drei Generationen, dann stoppt der Sweep')
    ok(outcomes.every((outcome) => outcome.state === 'failed' && outcome.exit === 95))
    const jobs = await call(ctx.url, '/api/jobs')
    eq(jobs.json.jobs.length, 3)
    const second = jobs.json.jobs.find((entry) => entry.generation === 2)
    const third = jobs.json.jobs.find((entry) => entry.generation === 3)
    ok(second && third)
    eq(second.replacesJobId, outcomes[0].jobId)
    eq(third.replacesJobId, second.id)
    eq(jobs.json.jobs.filter((entry) => entry.generation === 4).length, 0)
    const snapshot = await call(ctx.url, '/api/snapshot')
    eq(snapshot.json.deliverables, [])
  } finally {
    await ctx.cleanup()
  }
})

test('api.integration.events_and_snapshot_match', async () => {
  const llm = scriptedLlm([writeStep(), contractStep()])
  const ctx = await setup({ llm })
  try {
    await call(ctx.url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Ergaenze notes.txt' } })
    await ctx.runtime.tick()
    const events = await call(ctx.url, '/api/events?after=0')
    const snapshot = await call(ctx.url, '/api/snapshot')
    eq(snapshot.json.lastSeq, events.json.lastSeq)
    eq(snapshot.json.lastSeq, ctx.eventLog.lastSeq())
    eq(events.json.events, ctx.eventLog.list())
    const seqs = events.json.events.map((event) => event.seq)
    eq(seqs, seqs.map((_, index) => index + 1))
    eq(snapshot.json.jobs.length, 1)
    eq(snapshot.json.jobs[0].state, 'complete')
    eq(snapshot.json.deliverables.length, 1)
    ok(snapshot.json.progression.length > 0)
    const replay = await call(ctx.url, `/api/events?after=${snapshot.json.lastSeq - 1}`)
    eq(replay.json.events.length, 1)
    eq(replay.json.events[0].seq, snapshot.json.lastSeq)
  } finally {
    await ctx.cleanup()
  }
})
