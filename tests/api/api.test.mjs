// Pflichtfaelle fuer die HTTP-API: Routen, Validierung, Fehlerform, Statik,
// Auth-Wand und Auto-Tick — gegen einen echten HTTP-Server auf Port 0.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes, rejects } from '../helpers/harness.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const required = [
  'api.routes.health_snapshot',
  'api.routes.job_create_and_list',
  'api.routes.job_validation',
  'api.routes.job_unknown_role',
  'api.routes.job_unknown_stage',
  'api.routes.payload_too_large',
  'api.routes.deliverable_endpoints',
  'api.routes.apply_error_codes',
  'api.routes.skills_agents',
  'api.routes.events_after_and_invalid',
  'api.routes.not_found_and_method',
  'api.routes.static_and_traversal',
  'api.routes.auth_wall',
  'api.routes.auto_tick',
]

function makeRuntime() {
  const jobs = new Map()
  const progression = [
    { role: 'editor', skillId: 'unified-diff', xp: 35, level: 2 },
    { role: 'editor', skillId: 'output-guard', xp: 10, level: 1 },
    { role: 'evil-twin', skillId: 'adversarial-review', xp: 120, level: 3 },
  ]
  const log = createEventLog({ now: () => 5000 })
  const skills = createSkillEngine({
    libraryDir: path.join(ROOT, 'factory', 'skill'),
    rolesDir: path.join(ROOT, 'factory', 'roles'),
    builtins: [],
  })
  let counter = 0
  const runtime = {
    store: {
      listJobs: () => [...jobs.values()],
      getJob: (id) => jobs.get(id) || null,
      listSkillProgress: () => progression.slice(), listMissions: () => [],
    },
    eventLog: log,
    skillEngine: skills,
    submitted: [],
    tickCalls: 0,
    applyStatus: () => ({ ready: true }),
    tick() {
      runtime.tickCalls += 1
      return Promise.resolve([])
    },
    submitJob(input) {
      if (input.role === 'gibt-es-nicht') {
        const error = new Error(`Rolle unbekannt: ${input.role}`)
        error.code = 'unknown_role'
        throw error
      }
      if (input.stage === 'quatsch') {
        const error = new Error(`Unbekannte Mission-Stufe: ${input.stage}`)
        error.code = 'unknown_stage'
        throw error
      }
      counter += 1
      const job = {
        id: `job-${counter}`, state: 'queued', exit: null, result: null, deliverable: null,
        missionId: null, stage: null, replacesJobId: null, generation: 1, ...input,
      }
      jobs.set(job.id, job)
      runtime.submitted.push(input)
      log.append({ type: 'job.assigned', jobId: job.id, payload: { state: 'queued' } })
      return job
    },
    async applyDeliverable(id) {
      const failures = {
        'dlv-fehler': ['apply_failed', 'Kontext passt nicht'], 'dlv-ohne-code': [undefined, 'Kontext ohne Code'],
        'dlv-schon': ['already_applied', 'Bereits'], 'dlv-ohne-ziel': ['apply_target_missing', 'Ziel fehlt'],
        'dlv-schlechtes-ziel': ['apply_target_invalid', 'Ziel ungueltig'],
      }
      if (failures[id]) {
        const [code, message] = failures[id]
        const error = new Error(message)
        if (code) error.code = code
        throw error
      }
      const job = [...jobs.values()].find((entry) => entry.deliverable?.id === id)
      if (!job) {
        const error = new Error('Lieferung fehlt')
        error.code = 'deliverable_missing'
        throw error
      }
      const appliedAt = '2026-12-16T06:30:00.000Z'
      log.append({ type: 'delivery.applied', jobId: job.id, payload: { deliveryId: id, appliedAt, target: 'targets/default' } })
      return { applied: ['a.txt'], removed: [], target: 'targets/default', appliedAt }
    },
  }
  const seed = {
    id: 'job-dlv', state: 'complete', role: 'editor', goal: 'Datei aendern', exit: 0, result: null,
    deliverable: {
      id: 'dlv-1', createdAt: '2026-12-16T06:00:00.000Z', status: 'complete',
      patch: '--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-alt\n+neu\n',
      report: { summary: 'Datei wurde geaendert.', changes: [{ file: 'a.txt', reason: 'Test' }], tests: [], risks: [], nextActions: [] },
      files: ['a.txt'],
    },
  }
  jobs.set(seed.id, seed)
  return runtime
}

function makeStaticDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-static-'))
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>Factory</title>')
  fs.mkdirSync(path.join(dir, 'assets'))
  fs.writeFileSync(path.join(dir, 'assets', 'app.js'), 'export const ok = 1\n')
  return dir
}

async function withApi(options, fn) {
  const runtime = options.runtime || makeRuntime()
  const staticDir = options.staticDir || makeStaticDir()
  const auth = options.auth || createAuthWall({ host: '127.0.0.1', token: options.token || '' })
  const api = createApiServer({ runtime, auth, staticDir, autoTick: options.autoTick === true, now: () => 1234 })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  try {
    await fn({ url: started.url, runtime, api })
  } finally {
    await api.close()
    fs.rmSync(staticDir, { recursive: true, force: true })
  }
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

test('api.routes.health_snapshot', async () => {
  await withApi({}, async ({ url }) => {
    const health = await call(url, '/api/health')
    eq(health.status, 200)
    eq(health.json, { ok: true, at: 1234 })
    const snap = await call(url, '/api/snapshot')
    eq(snap.status, 200)
    eq(snap.json.lastSeq, 0)
    eq(snap.json.jobs.length, 1)
    eq(snap.json.deliverables.length, 1)
    eq(snap.json.deliverables[0].jobId, 'job-dlv')
    eq(snap.json.deliverables[0].id, 'dlv-1')
    eq(snap.json.progression.length, 3)
    eq(snap.json.apply, { ready: true })
  })
})

test('api.routes.job_create_and_list', async () => {
  await withApi({}, async ({ url, runtime }) => {
    const created = await call(url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Mach den Diff sauber.' } })
    eq(created.status, 201)
    eq(created.json.job.role, 'editor')
    eq(created.json.job.state, 'queued')
    eq(runtime.submitted.length, 1)
    const list = await call(url, '/api/jobs')
    eq(list.status, 200)
    eq(list.json.jobs.length, 2)
    const single = await call(url, `/api/jobs/${created.json.job.id}`)
    eq(single.status, 200)
    eq(single.json.job.goal, 'Mach den Diff sauber.')
    const missing = await call(url, '/api/jobs/job-gibt-es-nicht')
    eq(missing.status, 404)
    eq(missing.json.code, 'not_found')
  })
})

test('api.routes.job_validation', async () => {
  await withApi({}, async ({ url, runtime }) => {
    const cases = [
      [{ goal: 'x' }, 'role'], [{ role: 'editor' }, 'goal'], [{ role: '', goal: 'x' }, 'role'],
      [{ role: 'editor', goal: 'x', stage: '' }, 'stage'], [{ role: 7, goal: 'x' }, 'role'],
    ]
    for (const [body, marker] of cases) {
      const res = await call(url, '/api/jobs', { method: 'POST', body })
      eq(res.status, 400, JSON.stringify(body))
      eq(res.json.code, 'bad_request')
      includes(res.json.error, marker)
    }
    const badJson = await call(url, '/api/jobs', { method: 'POST', body: '{kaputt' })
    eq(badJson.status, 400)
    const array = await call(url, '/api/jobs', { method: 'POST', body: '[]' })
    eq(array.status, 400)
    const empty = await call(url, '/api/jobs', { method: 'POST', body: '' })
    eq(empty.status, 400)
    eq(runtime.submitted.length, 0)
  })
})

test('api.routes.job_unknown_role', async () => {
  await withApi({}, async ({ url }) => {
    const res = await call(url, '/api/jobs', { method: 'POST', body: { role: 'gibt-es-nicht', goal: 'Test' } })
    eq(res.status, 400)
    eq(res.json.code, 'unknown_role')
    includes(res.json.error, 'gibt-es-nicht')
  })
})

test('api.routes.job_unknown_stage', async () => {
  await withApi({}, async ({ url, runtime }) => {
    const res = await call(url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Test', stage: 'quatsch' } })
    eq(res.status, 400)
    eq(res.json.code, 'unknown_stage')
    includes(res.json.error, 'quatsch')
    eq(runtime.submitted.length, 0)
  })
})

test('api.routes.payload_too_large', async () => {
  await withApi({}, async ({ url, runtime }) => {
    const big = JSON.stringify({ role: 'editor', goal: 'x'.repeat(1024 * 1024 + 50) })
    const res = await call(url, '/api/jobs', { method: 'POST', body: big })
    eq(res.status, 413)
    eq(res.json.code, 'payload_too_large')
    eq(runtime.submitted.length, 0)
    // Ohne Content-Length (chunked) muss die zweite Grenze greifen.
    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(big))
        controller.close()
      },
    })
    const chunked = await fetch(`${url}/api/jobs`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: stream, duplex: 'half',
    })
    eq(chunked.status, 413)
    eq((await chunked.json()).code, 'payload_too_large')
    eq(runtime.submitted.length, 0)
  })
})

test('api.routes.deliverable_endpoints', async () => {
  await withApi({}, async ({ url }) => {
    const dl = await call(url, '/api/deliverables')
    eq(dl.status, 200)
    eq(dl.json.deliverables.map((entry) => entry.id), ['dlv-1'])
    const job = await call(url, '/api/jobs/job-dlv/deliverable')
    eq(job.status, 200)
    eq(job.json.id, 'dlv-1')
    const none = await call(url, '/api/jobs/job-1/deliverable')
    eq(none.status, 404)
    const apply = await call(url, '/api/deliverables/dlv-1/apply', { method: 'POST' })
    eq(apply.status, 200)
    eq(apply.json.applied, ['a.txt'])
    const events = await call(url, '/api/events?after=0')
    includes(events.json.events.map((event) => event.type), 'delivery.applied')
    const missing = await call(url, '/api/deliverables/dlv-weg/apply', { method: 'POST' })
    eq(missing.status, 404)
    eq(missing.json.code, 'deliverable_missing')
    const broken = await call(url, '/api/deliverables/dlv-fehler/apply', { method: 'POST' })
    eq(broken.status, 409)
    eq(broken.json.code, 'apply_failed')
    const wrongMethod = await call(url, '/api/deliverables/dlv-1/apply')
    eq(wrongMethod.status, 405)
    eq(wrongMethod.json.code, 'method_not_allowed')
    includes(wrongMethod.headers.get('allow'), 'POST')
  })
})

test('api.routes.apply_error_codes', async () => {
  await withApi({}, async ({ url }) => {
    const cases = [
      ['dlv-schon', 409, 'already_applied'],
      ['dlv-ohne-ziel', 409, 'apply_target_missing'],
      ['dlv-schlechtes-ziel', 409, 'apply_target_invalid'],
      ['dlv-ohne-code', 409, 'apply_failed'],
      ['dlv-fehler', 409, 'apply_failed'],
      ['dlv-weg', 404, 'deliverable_missing'],
    ]
    for (const [id, status, code] of cases) {
      const res = await call(url, `/api/deliverables/${id}/apply`, { method: 'POST' })
      eq(res.status, status, id)
      eq(res.json.code, code, id)
    }
  })
})

test('api.routes.skills_agents', async () => {
  await withApi({}, async ({ url }) => {
    const skills = await call(url, '/api/skills')
    eq(skills.status, 200)
    ok(skills.json.skills.length >= 10)
    ok(skills.json.skills.every((skill) => typeof skill.id === 'string' && typeof skill.guidance === 'string'))
    const agents = await call(url, '/api/agents')
    eq(agents.status, 200)
    const editor = agents.json.agents.find((entry) => entry.role === 'editor')
    eq(editor.xp, 45)
    eq(editor.level, 1)
    eq(editor.skills.map((entry) => entry.skillId), ['output-guard', 'unified-diff'])
    const twin = agents.json.agents.find((entry) => entry.role === 'evil-twin')
    eq(twin.level, 2)
    eq(agents.json.agents.map((entry) => entry.role), ['editor', 'evil-twin'])
  })
})

test('api.routes.events_after_and_invalid', async () => {
  await withApi({}, async ({ url, runtime }) => {
    await call(url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Eins' } })
    const all = await call(url, '/api/events')
    eq(all.status, 200)
    eq(all.json.lastSeq, 1)
    eq(all.json.events.map((event) => event.seq), [1])
    const tail = await call(url, '/api/events?after=0')
    eq(tail.json.events.map((event) => event.seq), [1])
    const none = await call(url, '/api/events?after=1')
    eq(none.json.events, [])
    for (const bad of ['abc', '-1', '1.5']) {
      const res = await call(url, `/api/events?after=${bad}`)
      eq(res.status, 400, bad)
      eq(res.json.code, 'bad_request')
    }
    eq((await call(url, '/api/events?after=')).status, 200)
    runtime.eventLog.append({ type: 'delivery.created', payload: { deliveryId: 'd-1', status: 'complete' } })
    const next = await call(url, '/api/events?after=1')
    eq(next.json.events.map((event) => event.seq), [2])
  })
})

test('api.routes.not_found_and_method', async () => {
  await withApi({}, async ({ url }) => {
    const missing = await call(url, '/api/unbekannt')
    eq(missing.status, 404)
    eq(missing.json.code, 'not_found')
    const method = await call(url, '/api/snapshot', { method: 'POST' })
    eq(method.status, 405)
    eq(method.json.code, 'method_not_allowed')
    includes(method.headers.get('allow'), 'GET')
    const healthPost = await call(url, '/api/health', { method: 'POST' })
    eq(healthPost.status, 405)
  })
})

test('api.routes.static_and_traversal', async () => {
  await withApi({}, async ({ url }) => {
    const index = await call(url, '/')
    eq(index.status, 200)
    includes(index.text, 'Factory')
    includes(index.headers.get('content-type'), 'text/html')
    const asset = await call(url, '/assets/app.js')
    eq(asset.status, 200)
    includes(asset.headers.get('content-type'), 'javascript')
    const missing = await call(url, '/gibt-es-nicht.js')
    eq(missing.status, 404)
    eq(missing.json.code, 'not_found')
    const traversal = await call(url, '/..%2f..%2fpackage.json')
    eq(traversal.status, 404)
    notOk(traversal.text.includes('agent-factory'))
    const postStatic = await call(url, '/', { method: 'POST' })
    eq(postStatic.status, 405)
  })
})

test('api.routes.auth_wall', async () => {
  await withApi({ token: 'geheim' }, async ({ url }) => {
    const health = await call(url, '/api/health')
    eq(health.status, 200)
    const denied = await call(url, '/api/snapshot')
    eq(denied.status, 401)
    eq(denied.json, { error: 'nicht autorisiert', code: 'unauthorized' })
    const viaQuery = await call(url, '/api/snapshot?token=geheim')
    eq(viaQuery.status, 401)
    const bearer = await call(url, '/api/snapshot', { headers: { authorization: 'Bearer geheim' } })
    eq(bearer.status, 200)
    const header = await call(url, '/api/jobs', { method: 'POST', headers: { 'x-factory-token': 'geheim' }, body: { role: 'editor', goal: 'Mit Token' } })
    eq(header.status, 201)
    const staticRes = await call(url, '/')
    eq(staticRes.status, 200)
  })
})

test('api.routes.auto_tick', async () => {
  await withApi({ autoTick: true }, async ({ url, runtime }) => {
    const res = await call(url, '/api/jobs', { method: 'POST', body: { role: 'editor', goal: 'Automatisch' } })
    eq(res.status, 201)
    await new Promise((resolve) => setTimeout(resolve, 30))
    eq(runtime.tickCalls, 1)
  })
})
