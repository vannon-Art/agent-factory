// F2-Haertung des Chat-Pfads: Nebenwirkungsfreiheit bei Fehlern, Historie,
// unerwartete Turn-Fehler, Workspace-Isolation, Persistenz ueber Neustart und
// einmaliger Job-Claim. Keine Produktdateien, nur belegbare Pflichtfaelle.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes, throws, rejects } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createWorkspaceRegistry } from '../../factory/runtime/workspaces.mjs'
import { createStoreRouter } from '../../factory/runtime/store-router.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys } from './fake.mjs'

export const required = [
  'runtime.chat_hardening.missing_thread_no_side_effects',
  'runtime.chat_hardening.role_and_message_validation',
  'runtime.chat_hardening.history_order_current_last',
  'runtime.chat_hardening.llm_error_recovery_events',
  'runtime.chat_hardening.unexpected_turn_throw_recovery',
  'runtime.chat_hardening.workspace_isolation',
  'runtime.chat_hardening.persistence_across_reopen',
  'runtime.chat_hardening.claim_job_once',
  'runtime.chat_hardening.claim_job_null_fails_honestly',
  'runtime.chat_hardening.archived_thread_rejects_message',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

const reply = (summary) => ({
  content: JSON.stringify(contract({ summary, tests: [], changeReasons: {} })),
})

function makeChat({ replies = [], skillEngine } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-chat-hard-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now: () => 2000 })
  const workspace = createWorkspace({ root: dir })
  const engine = skillEngine ?? createSkillEngine({ libraryDir, rolesDir })
  const llm = scriptedLlm(replies)
  let clock = 10000
  const runtime = createRuntime({
    store,
    eventLog,
    workspace,
    applyDir: targetDir,
    config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
    skillEngine: engine,
    llm,
    providers: [TEST_PROVIDER],
    env: {},
    getValues: testKeys(),
    provider: 'testprov',
    rolesDir,
    root: baseDir,
    now: () => (clock += 1),
  })
  return {
    baseDir, dir, targetDir, store, eventLog, workspace, llm, runtime,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

function indexOfType(events, type) {
  return events.findIndex((event) => event.type === type)
}

test('runtime.chat_hardening.missing_thread_no_side_effects', async () => {
  const h = makeChat()
  try {
    eq((await rejects(h.runtime.postMessage({ threadId: 'fehlt', text: 'Hallo' }), /fehlt/)).code, 'thread_missing')
    eq((await rejects(h.runtime.postMessage({ threadId: '   ', text: 'Hallo' }), /threadId/)).code, 'bad_request')
    eq((await rejects(h.runtime.postMessage({ threadId: 42, text: 'Hallo' }), /threadId/)).code, 'bad_request')
    eq(h.store.listThreads(), [])
    eq(h.store.listJobs(), [])
    eq(h.store.listThreads().length, 0)
    eq(h.eventLog.list(), [])
    eq(h.eventLog.lastSeq(), 0)
    eq(h.llm.calls.length, 0)
  } finally {
    h.cleanup()
  }
})

test('runtime.chat_hardening.role_and_message_validation', async () => {
  const h = makeChat()
  try {
    eq(throws(() => h.runtime.createThread({ role: 'gibt-es-nicht' }), /unbekannt/).code, 'unknown_role')
    eq(throws(() => h.runtime.createThread({ role: '' }), /ungueltig/).code, 'unknown_role')
    eq(throws(() => h.runtime.createThread({ role: 'editor', title: 'x'.repeat(121) }), /laenger/).code, 'thread_invalid')
    eq(h.store.listThreads(), [])
    eq(h.eventLog.list(), [])
    const thread = h.runtime.createThread({ role: 'editor', title: 'Pruefung' })
    const before = h.eventLog.list().length
    eq((await rejects(h.runtime.postMessage({ threadId: thread.id, text: '   ' }), /leer/)).code, 'message_invalid')
    eq((await rejects(h.runtime.postMessage({ threadId: thread.id, text: 'x'.repeat(4001) }), /laenger/)).code, 'message_invalid')
    eq((await rejects(h.runtime.postMessage({ threadId: thread.id, text: null }), /Text/)).code, 'message_invalid')
    eq(h.eventLog.list().length, before)
    eq(h.store.listJobs(), [])
    eq(h.store.listMessages(thread.id), [])
    eq(h.llm.calls.length, 0)
  } finally {
    h.cleanup()
  }
})

test('runtime.chat_hardening.history_order_current_last', async () => {
  const h = makeChat({ replies: [reply('Erste Antwort.'), reply('Zweite Antwort.')] })
  try {
    const thread = h.runtime.createThread({ role: 'editor', title: 'Verlauf' })
    const first = await h.runtime.postMessage({ threadId: thread.id, text: 'Erste Frage' })
    eq(first.job.state, 'complete')
    const firstMessages = h.llm.calls[0].messages
    eq(firstMessages[0].role, 'system')
    eq(firstMessages[firstMessages.length - 1], { role: 'user', content: 'Erste Frage' })
    const second = await h.runtime.postMessage({ threadId: thread.id, text: '  Zweite Frage  ' })
    eq(second.job.state, 'complete')
    eq(h.llm.calls.length, 2)
    const messages = h.llm.calls[1].messages
    eq(messages[0].role, 'system')
    const history = messages.filter((message) => message.role === 'user' || message.role === 'assistant')
    eq(history.map((message) => message.content), ['Erste Frage', 'Erste Antwort.', 'Zweite Frage'])
    eq(history.map((message) => message.role), ['user', 'assistant', 'user'])
    eq(messages[messages.length - 1], { role: 'user', content: 'Zweite Frage' })
    notOk(messages.some((message) => message.role === 'tool'))
    eq(h.store.listMessages(thread.id).map((message) => message.author), ['user', 'assistant', 'user', 'assistant'])
  } finally {
    h.cleanup()
  }
})

test('runtime.chat_hardening.llm_error_recovery_events', async () => {
  const h = makeChat({ replies: [new Error('LLM kaputt')] })
  try {
    const thread = h.runtime.createThread({ role: 'editor', title: 'Fehler' })
    const result = await h.runtime.postMessage({ threadId: thread.id, text: 'Bitte antworten.' })
    eq(result.job.state, 'failed')
    eq(result.assistantMessage.status, 'error')
    includes(result.assistantMessage.text, 'Das hat nicht geklappt')
    includes(result.assistantMessage.text, 'LLM kaputt')
    const events = h.eventLog.list()
    const types = events.map((event) => event.type)
    const created = indexOfType(events, 'thread.created')
    const userMsg = types.indexOf('thread.message')
    const assigned = indexOfType(events, 'job.assigned')
    const started = indexOfType(events, 'job.started')
    const failed = indexOfType(events, 'job.failed')
    ok(created === 0 && userMsg > created && assigned > userMsg && started > assigned && failed > started)
    eq(types[types.length - 1], 'thread.message')
    eq(events[events.length - 1].payload.status, 'error')
    eq(events[events.length - 1].payload.author, 'assistant')
    eq(events[events.length - 1].payload.jobId, result.job.id)
    const userEvent = events.find((event) => event.type === 'thread.message' && event.payload.author === 'user')
    eq(userEvent.payload.text, 'Bitte antworten.')
    eq(userEvent.threadId, thread.id)
    notOk(h.store.listJobs().some((job) => job.state === 'running'))
    eq(h.store.listMessages(thread.id).length, 2)
  } finally {
    h.cleanup()
  }
})

test('runtime.chat_hardening.unexpected_turn_throw_recovery', async () => {
  const base = createSkillEngine({ libraryDir, rolesDir })
  const broken = {
    ...base,
    select() { throw new Error('Skill-Auswahl kaputt') },
  }
  const h = makeChat({ skillEngine: broken, replies: [reply('Nie erreicht.')] })
  try {
    const thread = h.runtime.createThread({ role: 'editor', title: 'Abbruch' })
    const result = await h.runtime.postMessage({ threadId: thread.id, text: 'Lauf los.' })
    eq(result.job.state, 'failed')
    eq(result.job.exit, 99)
    eq(result.job.result.code, 'runtime_error')
    includes(result.job.result.error, 'Skill-Auswahl kaputt')
    eq(result.assistantMessage.status, 'error')
    includes(result.assistantMessage.text, 'Das hat nicht geklappt')
    includes(result.assistantMessage.text, 'Skill-Auswahl kaputt')
    notOk(h.store.listJobs().some((job) => job.state === 'running'))
    const events = h.eventLog.list()
    const types = events.map((event) => event.type)
    ok(indexOfType(events, 'job.started') < indexOfType(events, 'job.failed'))
    eq(types[types.length - 1], 'thread.message')
    eq(events[events.length - 1].payload.status, 'error')
    eq(events[events.length - 1].payload.jobId, result.job.id)
    eq(h.llm.calls.length, 0)
  } finally {
    h.cleanup()
  }
})

test('runtime.chat_hardening.workspace_isolation', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-chat-ws-'))
  const rootDir = path.join(base, 'project')
  const dataDir = path.join(base, 'data')
  const defaultRoot = path.join(base, 'ws-default')
  const applyDir = path.join(base, 'targets', 'default')
  const alphaRoot = path.join(base, 'ws-alpha')
  const betaRoot = path.join(base, 'ws-beta')
  const roRoot = path.join(base, 'ws-ro')
  for (const dir of [rootDir, dataDir, defaultRoot, applyDir, alphaRoot, betaRoot, roRoot]) {
    fs.mkdirSync(dir, { recursive: true })
  }
  const registry = createWorkspaceRegistry({
    file: ':memory:', rootDir, dataDir, applyDir, workspaceRoot: defaultRoot, env: {},
  })
  registry.register({ name: 'alpha', path: alphaRoot, readOnly: false, confirmWritable: true })
  registry.register({ name: 'beta', path: betaRoot, readOnly: false, confirmWritable: true })
  registry.register({ name: 'ro', path: roRoot })
  const router = createStoreRouter({ dataDir, registry })
  const llm = scriptedLlm([reply('Alpha Antwort.')])
  let clock = 50000
  const runtime = createRuntime({
    router,
    applyDir,
    config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
    skillEngine: createSkillEngine({ libraryDir, rolesDir }),
    llm,
    providers: [TEST_PROVIDER],
    env: {},
    getValues: testKeys(),
    provider: 'testprov',
    rolesDir,
    root: rootDir,
    now: () => (clock += 1),
  })
  const storeOf = (id) => router.context(id).store
  const logOf = (id) => router.context(id).eventLog
  try {
    const thread = runtime.createThread({ role: 'editor', title: 'Alpha Thread', workspace: 'alpha' })
    const result = await runtime.postMessage({ threadId: thread.id, text: 'Hallo Alpha', workspace: 'alpha' })
    eq(result.assistantMessage.text, 'Alpha Antwort.')
    eq(storeOf('alpha').listThreads().map((entry) => entry.id), [thread.id])
    eq(storeOf('alpha').listMessages(thread.id).length, 2)
    includes(logOf('alpha').list().map((event) => event.type), 'thread.created')
    includes(logOf('alpha').list().map((event) => event.type), 'thread.message')
    for (const other of ['default', 'beta', 'ro']) {
      eq(storeOf(other).listThreads(), [])
      eq(storeOf(other).listJobs(), [])
      eq(logOf(other).list(), [])
    }
    eq((await rejects(runtime.postMessage({ threadId: thread.id, text: 'Falscher Workspace', workspace: 'beta' }), /fehlt/)).code, 'thread_missing')
    eq(storeOf('beta').listJobs(), [])
    eq(logOf('beta').list(), [])
    eq(throws(() => runtime.createThread({ role: 'editor', workspace: 'missing' }), /unbekannt/).code, 'unknown_workspace')
    eq(throws(() => runtime.createThread({ role: 'editor', workspace: 'ro' }), /schreibgeschuetzt/).code, 'workspace_read_only')
    eq(storeOf('ro').listThreads(), [])
    eq(logOf('ro').list(), [])
  } finally {
    router.close()
    registry.close()
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('runtime.chat_hardening.persistence_across_reopen', async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-chat-persist-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  const dbFile = path.join(baseDir, 'data', 'runtime.db')
  const eventsFile = path.join(baseDir, 'data', 'events.jsonl')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  let store = null
  try {
    let clock = 20000
    const now = () => (clock += 1)
    store = createStore({ file: dbFile, now })
    let eventLog = createEventLog({ file: eventsFile, now: () => 3000 })
    const workspace = createWorkspace({ root: dir })
    const skillEngine = createSkillEngine({ libraryDir, rolesDir })
    const makeRuntime = (llm) => createRuntime({
      store, eventLog, workspace, applyDir: targetDir,
      config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
      skillEngine, llm, providers: [TEST_PROVIDER], env: {},
      getValues: testKeys(), provider: 'testprov', rolesDir, root: baseDir, now,
    })
    const firstRuntime = makeRuntime(scriptedLlm([reply('Erste Antwort.')]))
    const thread = firstRuntime.createThread({ role: 'editor', title: 'Dauerhaft' })
    const first = await firstRuntime.postMessage({ threadId: thread.id, text: 'Erste Frage' })
    eq(first.job.state, 'complete')
    const persistedEvents = eventLog.list()
    const persistedSeq = eventLog.lastSeq()
    ok(persistedSeq >= 5)
    store.close()
    store = createStore({ file: dbFile, now })
    eventLog = createEventLog({ file: eventsFile, now: () => 3000 })
    eq(eventLog.lastSeq(), persistedSeq)
    eq(eventLog.list().map((event) => event.seq), persistedEvents.map((event) => event.seq))
    eq(store.listThreads().map((entry) => entry.id), [thread.id])
    eq(store.listMessages(thread.id).map((message) => message.text), ['Erste Frage', 'Erste Antwort.'])
    const llm2 = scriptedLlm([reply('Zweite Antwort.')])
    const secondRuntime = makeRuntime(llm2)
    const second = await secondRuntime.postMessage({ threadId: thread.id, text: 'Zweite Frage' })
    eq(second.assistantMessage.text, 'Zweite Antwort.')
    const history = llm2.calls[0].messages.filter((message) => message.role === 'user' || message.role === 'assistant')
    eq(history.map((message) => message.content), ['Erste Frage', 'Erste Antwort.', 'Zweite Frage'])
    eq(eventLog.lastSeq() > persistedSeq, true)
    eq(store.listMessages(thread.id).length, 4)
  } finally {
    store?.close?.()
    fs.rmSync(baseDir, { recursive: true, force: true })
  }
})

test('runtime.chat_hardening.claim_job_null_fails_honestly', async () => {
  const h = makeChat()
  const originalClaim = h.store.claimJob
  let claimCalls = 0
  h.store.claimJob = () => { claimCalls += 1; return null }
  try {
    const thread = h.runtime.createThread({ role: 'editor', title: 'Nicht beanspruchbar' })
    const result = await h.runtime.postMessage({ threadId: thread.id, text: 'Bitte laufen.' })
    eq(claimCalls, 1)
    eq(result.job.state, 'failed')
    eq(result.job.exit, 99)
    eq(result.job.result.code, 'runtime_error')
    includes(result.job.result.error, 'nicht beanspruchbar')
    eq(result.assistantMessage.status, 'error')
    eq(result.assistantMessage.jobId, result.job.id)
    includes(result.assistantMessage.text, 'Das hat nicht geklappt')
    includes(result.assistantMessage.text, 'nicht beanspruchbar')
    const events = h.eventLog.list()
    const types = events.map((event) => event.type)
    const assigned = indexOfType(events, 'job.assigned')
    const failed = indexOfType(events, 'job.failed')
    ok(assigned >= 0 && failed > assigned)
    eq(types[types.length - 1], 'thread.message')
    eq(events[events.length - 1].payload.status, 'error')
    eq(events[events.length - 1].payload.jobId, result.job.id)
    eq(types.includes('job.started'), false)
    notOk(h.store.listJobs().some((job) => job.state === 'running' || job.state === 'queued'))
    eq(h.store.listMessages(thread.id).length, 2)
    eq(h.llm.calls.length, 0)
  } finally {
    h.store.claimJob = originalClaim
    h.cleanup()
  }
})

test('runtime.chat_hardening.claim_job_once', () => {
  let tick = 1000
  const store = createStore({ file: ':memory:', now: () => { tick += 1; return tick } })
  try {
    eq(throws(() => store.claimJob('fehlt')).code, 'job_missing')
    eq(throws(() => store.claimJob('   ')).code, 'bad_request')
    store.createJob({ id: 'j-1', role: 'editor', goal: 'Ziel', now: 1000 })
    const claimed = store.claimJob('j-1')
    eq(claimed.state, 'running')
    eq(store.claimJob('j-1'), null)
    store.finishJob('j-1', { state: 'failed', exit: 1, now: 2000 })
    eq(store.claimJob('j-1'), null)
    eq(store.getJob('j-1').state, 'failed')
  } finally {
    store.close()
  }
})

test('runtime.chat_hardening.archived_thread_rejects_message', async () => {
  const h = makeChat({ replies: [reply('Wieder da.')] })
  try {
    const thread = h.runtime.createThread({ role: 'editor', title: 'Alt' })
    const archived = h.runtime.archiveThread({ threadId: thread.id, archived: true })
    eq(archived.archivedAt > 0, true)
    eq(archived.id, thread.id)
    const error = await rejects(h.runtime.postMessage({ threadId: thread.id, text: 'Hallo' }), /archiviert/)
    eq(error.code, 'thread_archived')
    eq(h.store.listMessages(thread.id).length, 0, 'kein Schreibzugriff auf einen archivierten Thread')
    eq(h.store.listJobs().length, 0, 'kein Job fuer einen archivierten Thread')
    eq(h.runtime.archiveThread({ threadId: thread.id, archived: true }).archivedAt, archived.archivedAt, 'Archivieren ist idempotent')
    eq(h.runtime.archiveThread({ threadId: thread.id, archived: false }).archivedAt, null)
    const out = await h.runtime.postMessage({ threadId: thread.id, text: 'Hallo' })
    eq(out.assistantMessage.text, 'Wieder da.')
    eq(throws(() => h.runtime.archiveThread({ threadId: 'fehlt' })).code, 'thread_missing')
    eq(throws(() => h.runtime.archiveThread({ threadId: '  ' })).code, 'bad_request')
  } finally {
    h.cleanup()
  }
})
