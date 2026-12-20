// Pflichtfaelle fuer den Chat-Pfad: Thread/Nachricht persistieren, echte
// thread.created/thread.message-Events in Reihenfolge, Historie im LLM-Aufruf,
// ehrliche Fehlerantworten und Validierung ohne Nebenwirkungen.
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
import { buildMessages } from '../../factory/runtime/turn.mjs'
import {
  HISTORY_LIMIT,
  assistantReplyFor,
  historyForThread,
  normalizeMessageText,
  normalizeThreadTitle,
} from '../../factory/runtime/chat.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys } from './fake.mjs'

export const required = [
  'runtime.chat.thread_created_event_and_persist',
  'runtime.chat.message_roundtrip_events_history',
  'runtime.chat.error_reply_is_honest',
  'runtime.chat.validation_errors',
  'runtime.chat.history_limit_and_sanitize',
  'runtime.chat.assistant_reply_for_states',
  'runtime.chat.empty_default',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

function makeChat({ replies = [] } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-chat-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now: () => 2000 })
  const workspace = createWorkspace({ root: dir })
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  const llm = scriptedLlm(replies)
  let clock = 10000
  const runtime = createRuntime({
    store,
    eventLog,
    workspace,
    applyDir: targetDir,
    config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
    skillEngine,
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
    dir, targetDir, baseDir, store, eventLog, workspace, llm, runtime,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

const reply = (summary) => ({
  content: JSON.stringify(contract({ summary, tests: [], changeReasons: {} })),
})

test('runtime.chat.thread_created_event_and_persist', () => {
  const h = makeChat()
  const thread = h.runtime.createThread({ role: 'editor', title: '  Plan  ' })
  ok(thread.id.startsWith('thread-'))
  eq(thread.title, 'Plan')
  eq(thread.role, 'editor')
  eq(h.store.getThread(thread.id), thread)
  const events = h.eventLog.list()
  eq(events.length, 1)
  eq(events[0].type, 'thread.created')
  eq(events[0].threadId, thread.id)
  eq(events[0].payload, { threadId: thread.id, title: 'Plan', role: 'editor' })
  const fallback = h.runtime.createThread({ role: 'editor' })
  eq(fallback.title, 'Thread mit editor')
  eq(h.store.listThreads().map((entry) => entry.id), [thread.id, fallback.id])
  h.cleanup()
})

test('runtime.chat.message_roundtrip_events_history', async () => {
  const h = makeChat({ replies: [reply('Erste Antwort ist da.'), reply('Zweite Antwort ist da.')] })
  const thread = h.runtime.createThread({ role: 'editor', title: 'Dialog' })
  const first = await h.runtime.postMessage({ threadId: thread.id, text: '  Erste Frage  ' })
  eq(first.userMessage.text, 'Erste Frage')
  eq(first.userMessage.author, 'user')
  eq(first.userMessage.role, 'user')
  eq(first.assistantMessage.author, 'assistant')
  eq(first.assistantMessage.role, 'editor')
  eq(first.assistantMessage.status, 'ok')
  eq(first.assistantMessage.text, 'Erste Antwort ist da.')
  eq(first.assistantMessage.jobId, first.job.id)
  eq(first.job.state, 'complete')
  eq(h.store.listMessages(thread.id).map((message) => message.id), [first.userMessage.id, first.assistantMessage.id])
  const types = h.eventLog.list().map((event) => event.type)
  eq(types[0], 'thread.created')
  eq(types[1], 'thread.message')
  eq(types[2], 'job.assigned')
  eq(types[3], 'job.started')
  eq(types[types.length - 1], 'thread.message')
  const threadEvents = h.eventLog.list().filter((event) => event.type === 'thread.message')
  eq(threadEvents.length, 2)
  eq(threadEvents[0].threadId, thread.id)
  eq(threadEvents[0].payload.author, 'user')
  eq(threadEvents[0].payload.status, 'ok')
  eq(threadEvents[1].payload.author, 'assistant')
  eq(threadEvents[1].payload.messageId, first.assistantMessage.id)
  eq(threadEvents[1].payload.jobId, first.job.id)

  const second = await h.runtime.postMessage({ threadId: thread.id, text: 'Zweite Frage' })
  eq(second.assistantMessage.text, 'Zweite Antwort ist da.')
  eq(h.llm.calls.length, 2)
  const messages = h.llm.calls[1].messages
  const history = messages.filter((message) => message.role === 'user' || message.role === 'assistant')
  eq(history.map((message) => message.content), ['Erste Frage', 'Erste Antwort ist da.', 'Zweite Frage'])
  eq(h.store.listMessages(thread.id).length, 4)
  h.cleanup()
})

test('runtime.chat.error_reply_is_honest', async () => {
  const h = makeChat({ replies: [new Error('LLM kaputt')] })
  const thread = h.runtime.createThread({ role: 'editor' })
  const result = await h.runtime.postMessage({ threadId: thread.id, text: 'Bitte antworten.' })
  eq(result.job.state, 'failed')
  eq(result.assistantMessage.status, 'error')
  includes(result.assistantMessage.text, 'Das hat nicht geklappt')
  includes(result.assistantMessage.text, 'LLM kaputt')
  includes(h.eventLog.list().map((event) => event.type), 'job.failed')
  const last = h.eventLog.list()[h.eventLog.list().length - 1]
  eq(last.type, 'thread.message')
  eq(last.payload.status, 'error')
  h.cleanup()
})

test('runtime.chat.validation_errors', async () => {
  const h = makeChat()
  eq(throws(() => h.runtime.createThread({ role: 'gibt-es-nicht' }), /unbekannt/).code, 'unknown_role')
  eq(throws(() => h.runtime.createThread({ role: 'editor', title: 'x'.repeat(121) }), /laenger/).code, 'thread_invalid')
  eq(throws(() => normalizeThreadTitle(42, 'editor'), /Text/).code, 'thread_invalid')
  eq(throws(() => normalizeMessageText('   '), /leer/).code, 'message_invalid')
  eq(throws(() => normalizeMessageText('x'.repeat(4001)), /laenger/).code, 'message_invalid')
  eq(throws(() => normalizeMessageText(null), /Text/).code, 'message_invalid')
  eq(h.eventLog.list(), [])
  eq(h.store.listThreads(), [])
  const thread = h.runtime.createThread({ role: 'editor' })
  const before = h.eventLog.list().length
  eq((await rejects(h.runtime.postMessage({ threadId: thread.id, text: '  ' }), /leer/)).code, 'message_invalid')
  eq((await rejects(h.runtime.postMessage({ threadId: 'fehlt', text: 'Hallo' }), /fehlt/)).code, 'thread_missing')
  eq((await rejects(h.runtime.postMessage({ threadId: '', text: 'Hallo' }), /threadId/)).code, 'bad_request')
  eq(h.eventLog.list().length, before)
  eq(h.store.listJobs(), [])
  h.cleanup()
})

test('runtime.chat.history_limit_and_sanitize', () => {
  const h = makeChat()
  const thread = h.runtime.createThread({ role: 'editor' })
  for (let index = 0; index < 25; index += 1) {
    h.store.createMessage({
      threadId: thread.id,
      author: index % 2 === 0 ? 'user' : 'assistant',
      role: index % 2 === 0 ? 'user' : 'editor',
      text: `Nachricht ${index}`,
      now: 100 + index,
    })
  }
  const history = historyForThread(h.store, thread.id)
  eq(history.length, HISTORY_LIMIT)
  eq(history[0], { role: 'assistant', content: 'Nachricht 5' })
  eq(history[history.length - 1], { role: 'user', content: 'Nachricht 24' })
  eq(historyForThread(h.store, thread.id, { limit: 2 }).map((entry) => entry.content), ['Nachricht 23', 'Nachricht 24'])
  const messages = buildMessages({
    rolePrompt: 'Rolle',
    goal: 'Jetzt',
    selected: [],
    history: [
      { role: 'system', content: 'darf nicht rein' },
      { role: 'user', content: '  Alt  ' },
      { role: 'assistant', content: '   ' },
      { role: 'tool', content: 'nein' },
      { role: 'assistant', content: 'Antwort' },
    ],
  })
  eq(messages.map((message) => message.role), ['system', 'user', 'assistant', 'user'])
  eq(messages[1].content, 'Alt')
  eq(messages[2].content, 'Antwort')
  eq(messages[3].content, 'Jetzt')
  h.cleanup()
})

test('runtime.chat.assistant_reply_for_states', () => {
  eq(assistantReplyFor({ state: 'complete', result: { contract: { summary: 'Fertig.' } } }), { text: 'Fertig.', status: 'ok' })
  eq(assistantReplyFor({ state: 'complete_with_warnings', result: { contract: { summary: 'Fast fertig.' } } }), { text: 'Fast fertig.', status: 'ok' })
  eq(assistantReplyFor({ state: 'partial', result: { contract: { summary: 'Teilweise.' } } }), { text: 'Teilweise.', status: 'error' })
  eq(assistantReplyFor({ state: 'failed', result: { error: 'Kaputt', code: 'runtime_error' } }), { text: 'Das hat nicht geklappt: Kaputt', status: 'error' })
  eq(assistantReplyFor({ state: 'failed', result: { error: 'Ohne Code' } }), { text: 'Das hat nicht geklappt: Ohne Code', status: 'error' })
  eq(assistantReplyFor({ state: 'blocked', result: null }), { text: 'Der Lauf kommt nicht weiter.', status: 'error' })
  notOk(assistantReplyFor(null).status === 'ok')
})

test('runtime.chat.empty_default', () => {
  const h = makeChat()
  eq(h.store.listThreads(), [])
  eq(h.eventLog.list(), [])
  const thread = h.runtime.createThread({ role: 'editor' })
  eq(h.store.listThreads().length, 1)
  eq(h.store.listMessages(thread.id), [])
  h.cleanup()
})
