// Pflichtfaelle fuer die Thread-API: Auth-Wand, ehrliche Validierung (400/422),
// 404/409/500-Abbildung, echte Runtime-Kette mit thread.created/thread.message,
// History im Folgeaufruf, Snapshot/Event-Log/SSE und ehrliche Fehlerantworten.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes, throws } from '../helpers/harness.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'
import { parseMessageInput, parseThreadInput, threadErrorToHttp } from '../../factory/api/threads.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys } from '../runtime/fake.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const required = [
  'api.threads.auth_wall',
  'api.threads.create_list_detail_snapshot',
  'api.threads.validation',
  'api.threads.message_flow_events_sse',
  'api.threads.not_found_and_methods',
  'api.threads.error_mapping_and_internal',
]

function makeRealRuntime({ replies = [], token = '' } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-threads-api-'))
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
  const llm = scriptedLlm(replies)
  const runtime = createRuntime({
    store, eventLog, workspace: createWorkspace({ root: workspaceRoot }),
    config: { maxSteps: 4, budgets: { requestTimeoutMs: 5000 } }, skillEngine, llm,
    providers: [TEST_PROVIDER], provider: 'testprov', env: {}, getValues: testKeys(),
    root: base, applyDir: targetRoot, rolesDir: path.join(ROOT, 'factory', 'roles'), now,
  })
  const auth = createAuthWall({ host: '127.0.0.1', token })
  const api = createApiServer({ runtime, auth, staticDir, autoTick: false, now })
  return {
    base, staticDir, store, eventLog, llm, runtime, api,
    async start() {
      const started = await api.start({ port: 0, host: '127.0.0.1' })
      return started.url
    },
    async close() {
      await api.close()
      store.close?.()
      fs.rmSync(base, { recursive: true, force: true })
    },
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

async function firstSseFrame(response, wantedType) {
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let frame = null
  const deadline = Date.now() + 3000
  while (Date.now() < deadline && !frame) {
    const chunk = await Promise.race([
      reader.read(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('SSE-Timeout')), Math.max(1, deadline - Date.now()))),
    ])
    if (chunk.done) break
    buffer += decoder.decode(chunk.value, { stream: true })
    const blocks = buffer.split('\n\n')
    buffer = blocks.pop()
    for (const block of blocks) {
      if (!block.includes('data:')) continue
      const lines = block.split('\n')
      const data = JSON.parse(lines.find((line) => line.startsWith('data: ')).slice(6))
      if (data.type === wantedType) {
        frame = { id: Number(lines.find((line) => line.startsWith('id: ')).slice(4)), data }
      }
    }
  }
  await reader.cancel().catch(() => {})
  return frame
}

function reply(summary) {
  return { content: JSON.stringify(contract({ summary })) }
}

test('api.threads.auth_wall', async () => {
  const h = makeRealRuntime({ token: 'thread-token-123' })
  try {
    const url = await h.start()
    const guarded = [
      ['GET', '/api/threads'], ['POST', '/api/threads', { role: 'editor' }],
      ['GET', '/api/threads/thread-x'], ['GET', '/api/threads/thread-x/messages'],
      ['POST', '/api/threads/thread-x/messages', { text: 'Hallo' }], ['GET', '/api/snapshot'],
    ]
    for (const [method, route, body] of guarded) {
      const res = await call(url, route, { method, body })
      eq(res.status, 401, `${method} ${route}`)
      eq(res.json.code, 'unauthorized')
    }
    eq(h.store.listThreads().length, 0)
    eq(h.eventLog.lastSeq(), 0)
    const bearer = { authorization: 'Bearer thread-token-123' }
    const created = await call(url, '/api/threads', { method: 'POST', headers: bearer, body: { role: 'editor' } })
    eq(created.status, 201)
    eq((await call(url, '/api/threads', { headers: bearer })).status, 200)
    eq((await call(url, '/api/threads?token=thread-token-123')).status, 401)
  } finally {
    await h.close()
  }
})

test('api.threads.create_list_detail_snapshot', async () => {
  const h = makeRealRuntime()
  try {
    const url = await h.start()
    const empty = await call(url, '/api/snapshot')
    eq(empty.status, 200)
    eq(empty.json.threads, [])
    const created = await call(url, '/api/threads', { method: 'POST', body: { role: 'editor', title: '  Mein Thread  ' } })
    eq(created.status, 201)
    const thread = created.json.thread
    ok(thread.id.startsWith('thread-'))
    eq(thread.title, 'Mein Thread')
    eq(thread.role, 'editor')
    eq(thread.messages, [])
    ok(Number.isInteger(thread.createdAt) && Number.isInteger(thread.updatedAt))
    const events = await call(url, '/api/events?after=0')
    eq(events.status, 200)
    eq(events.json.events.length, 1)
    const event = events.json.events[0]
    eq(event.type, 'thread.created')
    eq(event.threadId, thread.id)
    eq(event.payload, { threadId: thread.id, title: 'Mein Thread', role: 'editor' })
    const list = await call(url, '/api/threads')
    eq(list.status, 200)
    eq(list.json.threads, [thread])
    const detail = await call(url, `/api/threads/${encodeURIComponent(thread.id)}`)
    eq(detail.status, 200)
    eq(detail.json.thread, thread)
    eq((await call(url, `/api/threads/${encodeURIComponent(thread.id)}/messages`)).json.messages, [])
    const snap = await call(url, '/api/snapshot')
    eq(snap.status, 200)
    eq(snap.json.threads, [thread])
    eq(snap.json.lastSeq, events.json.lastSeq)
    const second = await call(url, '/api/threads', { method: 'POST', body: { role: 'editor' } })
    eq(second.status, 201)
    eq(second.json.thread.title, 'Thread mit editor')
    eq((await call(url, '/api/threads')).json.threads.map((entry) => entry.id), [thread.id, second.json.thread.id])
  } finally {
    await h.close()
  }
})

test('api.threads.validation', async () => {
  const h = makeRealRuntime()
  try {
    const url = await h.start()
    for (const body of [{}, { role: '' }, { role: '   ' }, { role: 123 }, { role: 'editor', extra: true }]) {
      const res = await call(url, '/api/threads', { method: 'POST', body })
      eq(res.status, 400, JSON.stringify(body))
      eq(res.json.code, 'bad_request')
    }
    const badTitles = [
      { role: 'editor', title: '' }, { role: 'editor', title: '   ' },
      { role: 'editor', title: 'x'.repeat(121) }, { role: 'editor', title: 123 },
    ]
    for (const body of badTitles) {
      const res = await call(url, '/api/threads', { method: 'POST', body })
      eq(res.status, 422, JSON.stringify(body).slice(0, 80))
      eq(res.json.code, 'thread_invalid')
    }
    const unknown = await call(url, '/api/threads', { method: 'POST', body: { role: 'gibt-es-nicht' } })
    eq(unknown.status, 400)
    eq(unknown.json.code, 'unknown_role')
    const created = await call(url, '/api/threads', { method: 'POST', body: { role: 'editor' } })
    eq(created.status, 201)
    const id = encodeURIComponent(created.json.thread.id)
    for (const body of [{}, { text: '' }, { text: '   ' }, { text: 123 }, { text: 'x'.repeat(4001) }]) {
      const res = await call(url, `/api/threads/${id}/messages`, { method: 'POST', body })
      eq(res.status, 422, JSON.stringify(body).slice(0, 80))
      eq(res.json.code, 'message_invalid')
    }
    const extra = await call(url, `/api/threads/${id}/messages`, { method: 'POST', body: { text: 'ok', extra: true } })
    eq(extra.status, 400)
    eq(extra.json.code, 'bad_request')
    eq(h.store.listThreads().length, 1)
    eq(h.store.listMessages(created.json.thread.id), [])
    eq(h.eventLog.list().filter((event) => event.type === 'thread.message').length, 0)
    eq(h.llm.calls.length, 0)
    eq(parseThreadInput({ role: 'editor', title: 'x'.repeat(120) }).title.length, 120)
    eq(parseMessageInput({ text: 'x'.repeat(4000) }).text.length, 4000)
    eq(throws(() => parseThreadInput({ role: 'editor', title: '' })).status, 422)
    eq(throws(() => parseThreadInput({ role: 'editor', title: 'x'.repeat(121) })).status, 422)
    eq(throws(() => parseMessageInput({ text: '' })).status, 422)
    eq(throws(() => parseMessageInput({ text: 'x'.repeat(4001) })).status, 422)
    eq(parseThreadInput({ role: ' editor ', title: '  Mein Thread  ' }), { role: 'editor', title: 'Mein Thread' })
  } finally {
    await h.close()
  }
})

test('api.threads.message_flow_events_sse', async () => {
  const h = makeRealRuntime({ replies: [reply('Erste Antwort ist da.'), reply('Zweite Antwort ist da.')] })
  try {
    const url = await h.start()
    const created = await call(url, '/api/threads', { method: 'POST', body: { role: 'editor', title: 'Chat' } })
    eq(created.status, 201)
    const threadId = created.json.thread.id
    const id = encodeURIComponent(threadId)
    const first = await call(url, `/api/threads/${id}/messages`, { method: 'POST', body: { text: '  Hallo Welt  ' } })
    eq(first.status, 201)
    eq(first.json.userMessage.author, 'user')
    eq(first.json.userMessage.role, 'user')
    eq(first.json.userMessage.text, 'Hallo Welt')
    eq(first.json.userMessage.status, 'ok')
    eq(first.json.assistantMessage.author, 'assistant')
    eq(first.json.assistantMessage.role, 'editor')
    eq(first.json.assistantMessage.text, 'Erste Antwort ist da.')
    eq(first.json.assistantMessage.status, 'ok')
    eq(first.json.assistantMessage.jobId, first.json.job.id)
    eq(first.json.job.state, 'complete')
    eq(first.json.thread.messages.length, 2)
    eq(first.json.thread.messages.map((m) => m.author), ['user', 'assistant'])
    eq(h.llm.calls.length, 1)
    const second = await call(url, `/api/threads/${id}/messages`, { method: 'POST', body: { text: 'Und weiter' } })
    eq(second.status, 201)
    eq(second.json.thread.messages.length, 4)
    eq(second.json.assistantMessage.text, 'Zweite Antwort ist da.')
    eq(h.llm.calls.length, 2)
    const history = h.llm.calls[1].messages.map((m) => `${m.role}:${m.content}`)
    ok(history.includes('user:Hallo Welt'), 'erste Nutzernachricht muss in History sein')
    ok(history.includes('assistant:Erste Antwort ist da.'), 'erste Antwort muss in History sein')
    eq(history[history.length - 1], 'user:Und weiter')
    const events = await call(url, '/api/events?after=0')
    eq(events.status, 200)
    const types = events.json.events.map((event) => event.type)
    eq(types[0], 'thread.created')
    eq(types.filter((type) => type === 'thread.message').length, 4)
    eq(types.filter((type) => type === 'job.assigned').length, 2)
    eq(types.filter((type) => type === 'job.completed').length, 2)
    const userEvents = events.json.events.filter((event) => event.type === 'thread.message' && event.payload.author === 'user')
    eq(userEvents.length, 2)
    eq(userEvents[0].threadId, threadId)
    eq(userEvents[0].payload.text, 'Hallo Welt')
    eq(userEvents[0].payload.status, 'ok')
    const messages = await call(url, `/api/threads/${id}/messages`)
    eq(messages.status, 200)
    eq(messages.json.messages.length, 4)
    const snap = await call(url, '/api/snapshot')
    eq(snap.status, 200)
    eq(snap.json.threads.length, 1)
    eq(snap.json.threads[0].messages.length, 4)
    eq(snap.json.lastSeq, events.json.lastSeq)
    const controller = new AbortController()
    try {
      const stream = await fetch(`${url}/api/events/stream?after=0`, { signal: controller.signal })
      eq(stream.status, 200)
      const frame = await firstSseFrame(stream, 'thread.created')
      ok(frame, 'SSE muss thread.created liefern')
      eq(frame.id, frame.data.seq)
      eq(frame.data.threadId, threadId)
      eq(frame.data.payload.title, 'Chat')
    } finally {
      controller.abort()
    }
  } finally {
    await h.close()
  }
})

test('api.threads.not_found_and_methods', async () => {
  const h = makeRealRuntime()
  try {
    const url = await h.start()
    const missing = await call(url, '/api/threads/thread-fehlt')
    eq(missing.status, 404)
    eq(missing.json.code, 'thread_missing')
    eq((await call(url, '/api/threads/thread-fehlt/messages')).json.code, 'thread_missing')
    const postMissing = await call(url, '/api/threads/thread-fehlt/messages', { method: 'POST', body: { text: 'Hallo' } })
    eq(postMissing.status, 404)
    eq(postMissing.json.code, 'thread_missing')
    const badEncoding = await call(url, '/api/threads/%E0%A4%A')
    eq(badEncoding.status, 400)
    eq(badEncoding.json.code, 'bad_request')
    const created = await call(url, '/api/threads', { method: 'POST', body: { role: 'editor' } })
    const id = encodeURIComponent(created.json.thread.id)
    const postSingle = await call(url, `/api/threads/${id}`, { method: 'POST', body: { role: 'editor' } })
    eq(postSingle.status, 405)
    eq(postSingle.json.code, 'method_not_allowed')
    includes(postSingle.headers.get('allow'), 'GET')
    const deleteList = await call(url, '/api/threads', { method: 'DELETE' })
    eq(deleteList.status, 405)
    includes(deleteList.headers.get('allow'), 'GET')
    includes(deleteList.headers.get('allow'), 'POST')
    const putMessages = await call(url, `/api/threads/${id}/messages`, { method: 'PUT' })
    eq(putMessages.status, 405)
    includes(putMessages.headers.get('allow'), 'GET')
    includes(putMessages.headers.get('allow'), 'POST')
    const extra = await call(url, `/api/threads/${id}/extra`)
    eq(extra.status, 404)
    eq(extra.json.code, 'not_found')
    eq((await call(url, `/api/threads/${id}/messages/extra`)).status, 404)
  } finally {
    await h.close()
  }
})

test('api.threads.error_mapping_and_internal', async () => {
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now: () => 100 })
  let createError = null
  let postError = null
  const runtime = {
    store, eventLog, skillEngine: { list: () => [] },
    createThread() { if (createError) throw createError; throw new Error('nicht gebraucht') },
    async postMessage() { if (postError) throw postError; throw new Error('nicht gebraucht') },
    tick: async () => [],
  }
  const staticDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-threads-errors-'))
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><title>Factory</title>')
  const api = createApiServer({ runtime, auth: createAuthWall({ host: '127.0.0.1', token: '' }), staticDir, autoTick: false })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  try {
    const url = started.url
    const createCases = [
      ['thread_exists', 409], ['thread_invalid', 422], ['unknown_role', 400],
      ['workspace_read_only', 409], ['workspace_missing', 404],
    ]
    for (const [code, status] of createCases) {
      createError = Object.assign(new Error(`Fehler ${code}`), { code })
      const res = await call(url, '/api/threads', { method: 'POST', body: { role: 'editor' } })
      eq(res.status, status, code)
      eq(res.json.code, code)
    }
    createError = new Error('geheimer Interna-Text')
    const internalCreate = await call(url, '/api/threads', { method: 'POST', body: { role: 'editor' } })
    eq(internalCreate.status, 500)
    eq(internalCreate.json.code, 'internal_error')
    notOk(internalCreate.text.includes('geheimer Interna-Text'))
    const postCases = [
      ['thread_missing', 404], ['message_exists', 409], ['message_invalid', 422],
      ['bad_request', 400], ['workspace_read_only', 409],
    ]
    for (const [code, status] of postCases) {
      postError = Object.assign(new Error(`Fehler ${code}`), { code })
      const res = await call(url, '/api/threads/thread-x/messages', { method: 'POST', body: { text: 'Hallo' } })
      eq(res.status, status, code)
      eq(res.json.code, code)
    }
    postError = new Error('geheimer Interna-Text')
    const internalPost = await call(url, '/api/threads/thread-x/messages', { method: 'POST', body: { text: 'Hallo' } })
    eq(internalPost.status, 500)
    eq(internalPost.json.code, 'internal_error')
    notOk(internalPost.text.includes('geheimer Interna-Text'))
    eq(threadErrorToHttp(Object.assign(new Error('x'), { code: 'thread_missing' })).status, 404)
    eq(threadErrorToHttp(Object.assign(new Error('x'), { code: 'message_exists' })).status, 409)
  } finally {
    await api.close()
    store.close?.()
    fs.rmSync(staticDir, { recursive: true, force: true })
  }
})

