// Pflichtfaelle fuer den SSE-Strom: Replay ab Sequenz, Live-Frames mit id,
// Auth-Wand, ungueltiges after und sauberes Aufraeumen beim Schliessen.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, eq, ok, notOk, includes, throws } from '../helpers/harness.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'
import { parseAfter } from '../../factory/api/sse.mjs'

export const required = [
  'api.sse.parse_after',
  'api.sse.replay_after',
  'api.sse.live_after_replay',
  'api.sse.auth_required',
  'api.sse.invalid_after',
  'api.sse.after_beyond_last_seq',
  'api.sse.empty_log_connect',
]

function fakeRuntime(eventLog) {
  return {
    store: { listJobs: () => [], getJob: () => null, listSkillProgress: () => [], listMissions: () => [] },
    eventLog,
    skillEngine: { list: () => [] },
    submitJob() { throw new Error('nicht gebraucht') },
    tick: async () => [],
    applyDeliverable: async () => { throw new Error('nicht gebraucht') },
  }
}

function readSse(url, { headers = {} } = {}) {
  const controller = new AbortController()
  let timeout = null
  const withTimeout = (promise, ms = 3000) => Promise.race([
    promise,
    new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('SSE-Timeout')), ms) }),
  ]).finally(() => clearTimeout(timeout))
  const res = fetch(url, { headers, signal: controller.signal })
  return { res, controller, withTimeout }
}

async function nextEvent(reader, decoder, state) {
  for (let guard = 0; guard < 50; guard += 1) {
    while (!state.buffer.includes('\n\n')) {
      const { value, done } = await state.withTimeout(reader.read())
      if (done) throw new Error('SSE-Strom vorzeitig beendet')
      state.buffer += decoder.decode(value, { stream: true })
    }
    const index = state.buffer.indexOf('\n\n')
    const frame = state.buffer.slice(0, index)
    state.buffer = state.buffer.slice(index + 2)
    if (!frame.includes('data:')) continue
    const lines = frame.split('\n')
    const data = JSON.parse(lines.find((line) => line.startsWith('data: ')).slice(6))
    const id = Number(lines.find((line) => line.startsWith('id: ')).slice(4))
    const event = lines.find((line) => line.startsWith('event: ')).slice(7)
    return { id, event, data }
  }
  throw new Error('kein Ereignis-Frame erhalten')
}

async function withServer({ token = '' } = {}, fn) {
  const eventLog = createEventLog({ now: () => 777 })
  const runtime = fakeRuntime(eventLog)
  const staticDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-sse-'))
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html>')
  const auth = createAuthWall({ host: '127.0.0.1', token })
  const api = createApiServer({ runtime, auth, staticDir, autoTick: false })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  try {
    await fn({ url: started.url, eventLog, api })
  } finally {
    await api.close()
    fs.rmSync(staticDir, { recursive: true, force: true })
  }
}

test('api.sse.parse_after', () => {
  eq(parseAfter(null), 0)
  eq(parseAfter(''), 0)
  eq(parseAfter(undefined), 0)
  eq(parseAfter('7'), 7)
  eq(parseAfter(0), 0)
  throws(() => parseAfter('-1'), /after/)
  throws(() => parseAfter('abc'), /after/)
  throws(() => parseAfter('1.5'), /after/)
  throws(() => parseAfter('99999999999999999999999'), /after/)
})

test('api.sse.replay_after', async () => {
  await withServer({}, async ({ url, eventLog }) => {
    eventLog.append({ type: 'job.assigned', jobId: 'j1', payload: { state: 'queued' } })
    eventLog.append({ type: 'job.started', jobId: 'j1', payload: { state: 'running' } })
    eventLog.append({ type: 'job.completed', jobId: 'j1', payload: { state: 'complete' } })
    const { res, controller, withTimeout } = readSse(`${url}/api/events/stream?after=1`)
    const response = await res
    eq(response.status, 200)
    includes(response.headers.get('content-type'), 'text/event-stream')
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    const state = { buffer: '', withTimeout }
    const first = await nextEvent(reader, decoder, state)
    const second = await nextEvent(reader, decoder, state)
    eq(first.id, 2)
    eq(first.event, 'job.started')
    eq(first.data.seq, 2)
    eq(second.id, 3)
    eq(second.event, 'job.completed')
    controller.abort()
  })
})

test('api.sse.live_after_replay', async () => {
  await withServer({}, async ({ url, eventLog }) => {
    eventLog.append({ type: 'job.assigned', jobId: 'j1', payload: { state: 'queued' } })
    const { res, controller, withTimeout } = readSse(`${url}/api/events/stream?after=1`)
    const response = await res
    eq(response.status, 200)
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    const state = { buffer: '', withTimeout }
    const pending = nextEvent(reader, decoder, state)
    await new Promise((resolve) => setTimeout(resolve, 40))
    eventLog.append({ type: 'job.started', jobId: 'j1', payload: { state: 'running' } })
    const live = await pending
    eq(live.id, 2)
    eq(live.event, 'job.started')
    eq(live.data.payload.state, 'running')
    controller.abort()
  })
})

test('api.sse.auth_required', async () => {
  await withServer({ token: 'geheim' }, async ({ url, eventLog }) => {
    eventLog.append({ type: 'job.assigned', jobId: 'j1', payload: { state: 'queued' } })
    const denied = await fetch(`${url}/api/events/stream`)
    eq(denied.status, 401)
    eq((await denied.json()).code, 'unauthorized')
    const { res, controller, withTimeout } = readSse(`${url}/api/events/stream?after=0`, { headers: { authorization: 'Bearer geheim' } })
    const response = await res
    eq(response.status, 200)
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    const first = await nextEvent(reader, decoder, { buffer: '', withTimeout })
    eq(first.id, 1)
    controller.abort()
  })
})

test('api.sse.invalid_after', async () => {
  await withServer({}, async ({ url }) => {
    const res = await fetch(`${url}/api/events/stream?after=kaputt`)
    eq(res.status, 400)
    const body = await res.json()
    eq(body.code, 'bad_request')
    includes(body.error, 'after')
  })
})

test('api.sse.after_beyond_last_seq', async () => {
  await withServer({}, async ({ url, eventLog }) => {
    eventLog.append({ type: 'job.assigned', jobId: 'j1', payload: { state: 'queued' } })
    const res = await fetch(`${url}/api/events/stream?after=5`)
    eq(res.status, 400)
    const body = await res.json()
    eq(body.code, 'bad_request')
    includes(body.error, 'after')
    notOk(String(res.headers.get('content-type') || '').includes('text/event-stream'), 'kein SSE-Stream bei unmoeglichem after')
  })
})

test('api.sse.empty_log_connect', async () => {
  await withServer({}, async ({ url, eventLog, api }) => {
    const { res, controller, withTimeout } = readSse(`${url}/api/events/stream`)
    const response = await res
    eq(response.status, 200)
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    const state = { buffer: '', withTimeout }
    const pending = nextEvent(reader, decoder, state)
    await new Promise((resolve) => setTimeout(resolve, 30))
    eventLog.append({ type: 'delivery.created', payload: { deliveryId: 'd-1', status: 'complete' } })
    const frame = await pending
    eq(frame.id, 1)
    eq(frame.event, 'delivery.created')
    controller.abort()
    ok(api.url === null || typeof api.url === 'string')
    const started = Date.now()
    await api.close()
    ok(Date.now() - started < 1000, 'close darf nicht auf offene Verbindungen warten')
  })
})
