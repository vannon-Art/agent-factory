// Chat-UI-Helfer: Eingabevalidierung, ehrliche Fehlermeldungen, Thread-Start,
// Nachricht senden, Figuren-Zustaende aus echten Jobs und Anzeigehelfer.
// Reine Module, kein DOM; die JSX-Verdrahtung prueft der Browser-Slice.
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import { createUiState, applyEvent, listThreads, listThreadMessages } from '../../factory/app/client/store.mjs'
import { applyThreadEvent } from '../../factory/app/client/threads.mjs'
import {
  MESSAGE_TEXT_MAX,
  THREAD_TITLE_MAX,
  validateMessageText,
  validateThreadInput,
  chatErrorMessage,
  startThread,
  sendMessage,
  figureStateForRole,
  messageAuthorLabel,
  threadPreview,
} from '../../factory/app/client/chat.mjs'

export const required = [
  'ui.chat.validate_message_text',
  'ui.chat.validate_thread_input',
  'ui.chat.error_messages_are_honest',
  'ui.chat.start_thread_success',
  'ui.chat.start_thread_rejects_invalid_without_api',
  'ui.chat.start_thread_maps_api_error',
  'ui.chat.start_thread_rejects_invalid_response',
  'ui.chat.send_message_success',
  'ui.chat.send_message_rejects_invalid_without_api',
  'ui.chat.send_message_maps_api_error',
  'ui.chat.send_message_rejects_invalid_response',
  'ui.chat.figure_state_for_role',
  'ui.chat.author_label_and_preview',
  'ui.store.thread_message_missing_thread_resync',
  'ui.store.thread_event_invalid_and_duplicate',
  'ui.store.list_threads_copy_and_last_event',
]

const idle = (seq = 0) => ({ ...createUiState(), lastSeq: seq })

function apiError(code, status, message = 'kaputt') {
  const error = new Error(message)
  error.code = code
  error.status = status
  return error
}

test('ui.chat.validate_message_text', () => {
  eq(validateMessageText(undefined), { ok: false, code: 'message_missing', error: 'Nachricht fehlt: Bitte einen Text eingeben.' })
  eq(validateMessageText('   '), { ok: false, code: 'message_missing', error: 'Nachricht fehlt: Bitte einen Text eingeben.' })
  eq(validateMessageText(42).code, 'message_missing')
  eq(validateMessageText('  Hallo Welt  '), { ok: true, text: 'Hallo Welt' })
  eq(validateMessageText('x'.repeat(MESSAGE_TEXT_MAX)).ok, true)
  const tooLong = validateMessageText('x'.repeat(MESSAGE_TEXT_MAX + 1))
  eq(tooLong.ok, false)
  eq(tooLong.code, 'message_too_long')
  ok(tooLong.error.includes('4000'))
})

test('ui.chat.validate_thread_input', () => {
  eq(validateThreadInput({ role: '  ' }).ok, false)
  eq(validateThreadInput({ role: 'editor' }), { ok: true, title: 'Thread mit editor', role: 'editor' })
  eq(validateThreadInput({ role: ' editor ', title: '  Mein Thread  ' }), { ok: true, title: 'Mein Thread', role: 'editor' })
  eq(validateThreadInput({ role: 'editor', title: 7 }).code, 'thread_invalid')
  eq(validateThreadInput({ role: 'editor', title: 'x'.repeat(THREAD_TITLE_MAX) }).ok, true)
  eq(validateThreadInput({ role: 'editor', title: 'x'.repeat(THREAD_TITLE_MAX + 1) }).code, 'thread_invalid')
})

test('ui.chat.error_messages_are_honest', () => {
  const cases = [
    [{ code: 'unauthorized', status: 401 }, /401 unauthorized/],
    [{ code: 'message_invalid', status: 422, message: 'Text fehlt' }, /422 message_invalid.*Text fehlt/],
    [{ code: 'thread_invalid', status: 422 }, /422 thread_invalid/],
    [{ status: 422, code: 'unprocessable' }, /422 unprocessable/],
    [{ code: 'bad_request', status: 400 }, /400 bad_request/],
    [{ code: 'thread_missing', status: 404 }, /404 thread_missing/],
    [{ code: 'thread_exists', status: 409 }, /409 thread_exists/],
    [{ code: 'message_exists', status: 409 }, /409 message_exists/],
    [{ code: 'internal_error', status: 500, message: 'Boom' }, /^Serverfehler \(500 internal_error\).*Boom/],
    [{ status: 503 }, /^Serverfehler \(503 internal_error\)/],
    [{ code: 'invalid_response', status: 201 }, /invalid_response/],
    [{ message: 'fetch failed' }, /Netzwerkfehler.*fetch failed/],
    [{ code: 'workspace_read_only', status: 409 }, /schreibgeschuetzt/],
    [{ code: 'irgendwas', status: 418 }, /418 irgendwas/],
  ]
  for (const [error, pattern] of cases) {
    const text = chatErrorMessage(error)
    ok(pattern.test(text), `${pattern} passt nicht auf ${text}`)
    notOk(/erfolg|ok\b/i.test(text), `Fehlermeldung darf keinen Erfolg behaupten: ${text}`)
  }
})

test('ui.chat.start_thread_success', async () => {
  const calls = []
  const api = {
    createThread: async (input) => {
      calls.push(input)
      return { thread: { id: 't1', title: input.title, role: input.role } }
    },
  }
  const out = await startThread(api, { title: '  Plan  ', role: ' editor ', workspace: ' default ' })
  eq(out.ok, true)
  eq(out.thread.id, 't1')
  eq(out.message, 'Thread t1 eroeffnet.')
  eq(calls, [{ title: 'Plan', role: 'editor', workspace: 'default' }])
  const plain = await startThread(api, { role: 'main' })
  eq(plain.ok, true)
  eq(calls[1], { title: 'Thread mit main', role: 'main' })
})

test('ui.chat.start_thread_rejects_invalid_without_api', async () => {
  let called = false
  const api = { createThread: async () => { called = true; return { thread: { id: 't1' } } } }
  const out = await startThread(api, { role: '   ' })
  eq(out.ok, false)
  eq(out.code, 'thread_invalid')
  eq(called, false)
})

test('ui.chat.start_thread_maps_api_error', async () => {
  const api = { createThread: async () => { throw apiError('unknown_role', 400, 'Rolle unbekannt') } }
  const out = await startThread(api, { role: 'gibtsnicht' })
  eq(out.ok, false)
  eq(out.code, 'unknown_role')
  eq(out.status, 400)
  ok(out.error.includes('400 bad_request'))
  const offline = await startThread({ createThread: async () => { throw new Error('fetch failed') } }, { role: 'main' })
  eq(offline.ok, false)
  eq(offline.code, 'unknown_error')
  ok(offline.error.includes('Netzwerkfehler'))
})

test('ui.chat.start_thread_rejects_invalid_response', async () => {
  for (const payload of [{}, { thread: {} }, { thread: { id: '   ' } }, { thread: { id: 7 } }]) {
    const out = await startThread({ createThread: async () => payload }, { role: 'main' })
    eq(out.ok, false)
    eq(out.code, 'invalid_response')
    eq(out.status, 201)
  }
})

test('ui.chat.send_message_success', async () => {
  const calls = []
  const api = {
    postMessage: async (threadId, input) => {
      calls.push({ threadId, input })
      return {
        thread: { id: threadId, messages: [] },
        userMessage: { id: 'm1', author: 'user', text: input.text },
        assistantMessage: { id: 'm2', author: 'assistant', text: 'Antwort' },
        job: { id: 'j1', state: 'complete' },
      }
    },
  }
  const out = await sendMessage(api, ' t1 ', '  Hallo  ', { workspace: ' default ' })
  eq(out.ok, true)
  eq(out.thread.id, 't1')
  eq(out.assistantMessage.text, 'Antwort')
  eq(out.job.id, 'j1')
  eq(out.message, 'Nachricht gesendet.')
  eq(calls, [{ threadId: 't1', input: { text: 'Hallo', workspace: 'default' } }])
  const plain = await sendMessage(api, 't1', 'Zweite')
  eq(plain.ok, true)
  eq(calls[1], { threadId: 't1', input: { text: 'Zweite' } })
})

test('ui.chat.send_message_rejects_invalid_without_api', async () => {
  let called = false
  const api = { postMessage: async () => { called = true; return { thread: { id: 't1' } } } }
  const noThread = await sendMessage(api, '   ', 'Hallo')
  eq(noThread.ok, false)
  eq(noThread.code, 'thread_missing')
  const empty = await sendMessage(api, 't1', '   ')
  eq(empty.ok, false)
  eq(empty.code, 'message_missing')
  const tooLong = await sendMessage(api, 't1', 'x'.repeat(MESSAGE_TEXT_MAX + 1))
  eq(tooLong.code, 'message_too_long')
  eq(called, false)
})

test('ui.chat.send_message_maps_api_error', async () => {
  const cases = [
    [apiError('unauthorized', 401), 'unauthorized', 401, /401 unauthorized/],
    [apiError('message_invalid', 422, 'zu leer'), 'message_invalid', 422, /422 message_invalid/],
    [apiError('thread_missing', 404), 'thread_missing', 404, /404 thread_missing/],
    [apiError('internal_error', 500, 'Boom'), 'internal_error', 500, /500 internal_error/],
  ]
  for (const [error, code, status, pattern] of cases) {
    const out = await sendMessage({ postMessage: async () => { throw error } }, 't1', 'Hallo')
    eq(out.ok, false)
    eq(out.code, code)
    eq(out.status, status)
    ok(pattern.test(out.error), `${pattern} passt nicht auf ${out.error}`)
  }
})

test('ui.chat.send_message_rejects_invalid_response', async () => {
  for (const payload of [{}, { thread: {} }, { thread: { id: '  ' } }, { thread: { id: 9 } }]) {
    const out = await sendMessage({ postMessage: async () => payload }, 't1', 'Hallo')
    eq(out.ok, false)
    eq(out.code, 'invalid_response')
    eq(out.status, 201)
  }
})

test('ui.chat.figure_state_for_role', () => {
  eq(figureStateForRole([], 'editor'), 'idle')
  eq(figureStateForRole(null, 'editor'), 'idle')
  eq(figureStateForRole([{ role: 'editor', state: 'queued' }], ''), 'idle')
  const jobs = [
    { role: 'editor', state: 'queued' },
    { role: 'main', state: 'running' },
    { role: 'editor', state: 'running' },
    { role: 'orchestrator', state: 'complete_with_warnings' },
    { role: 'evil-twin', state: 'blocked' },
    { role: 'crosscheck', state: 'partial' },
  ]
  eq(figureStateForRole(jobs, 'editor'), 'active', 'letzter Job der Rolle gewinnt')
  eq(figureStateForRole(jobs, 'main'), 'active')
  eq(figureStateForRole(jobs, 'orchestrator'), 'done')
  eq(figureStateForRole(jobs, 'evil-twin'), 'blocked')
  eq(figureStateForRole(jobs, 'crosscheck'), 'failed')
  eq(figureStateForRole([{ role: 'editor', state: 'complete' }], 'editor'), 'done')
  eq(figureStateForRole([{ role: 'editor', state: 'failed' }], 'editor'), 'failed')
  eq(figureStateForRole([{ role: 'editor', state: 'queued' }], 'editor'), 'waiting')
  eq(figureStateForRole([{ role: 'editor', state: 'erfunden' }], 'editor'), 'idle')
  eq(figureStateForRole({ a: { role: 'editor', state: 'running' } }, 'editor'), 'active')
})

test('ui.chat.author_label_and_preview', () => {
  eq(messageAuthorLabel({ author: 'user' }, 'Lhytaria'), 'Du')
  eq(messageAuthorLabel({ author: 'assistant' }, 'Lhytaria'), 'Lhytaria')
  eq(messageAuthorLabel({ author: 'assistant' }, '  '), 'Assistent')
  eq(messageAuthorLabel({ author: 'system' }, 'Lhytaria'), 'Unbekannt')
  eq(messageAuthorLabel(null, 'Lhytaria'), 'Unbekannt')
  eq(threadPreview({ messages: [] }), 'Noch keine Nachricht.')
  eq(threadPreview(null), 'Noch keine Nachricht.')
  eq(threadPreview({ messages: [{ text: '  Erste  ' }, { text: '  Letzte Antwort  ' }] }), 'Letzte Antwort')
  const long = threadPreview({ messages: [{ text: 'x'.repeat(100) }] })
  eq(long.length, 80)
  ok(long.endsWith('...'))
})

test('ui.store.thread_message_missing_thread_resync', () => {
  const state = applyEvent(idle(1), { seq: 2, type: 'thread.message', payload: { threadId: 'fehlt', messageId: 'm1', author: 'user', role: 'user', text: 'Hallo', status: 'ok' } })
  eq(state.needsResync, true)
  eq(state.lastSeq, 2)
  eq(state.threads, [])
})

test('ui.store.thread_event_invalid_and_duplicate', () => {
  let state = applyEvent(idle(1), { seq: 2, type: 'thread.created', payload: { threadId: 't1', title: 'Plan', role: 'editor' } })
  state = applyEvent(state, { seq: 3, type: 'thread.message', payload: { threadId: 't1', messageId: 'm1', author: 'user', role: 'user', text: 'Hallo', status: 'ok' } })
  const dup = applyEvent(state, { seq: 4, type: 'thread.message', payload: { threadId: 't1', messageId: 'm1', author: 'user', role: 'user', text: 'Duplikat', status: 'ok' } })
  eq(dup.lastSeq, 4)
  eq(listThreadMessages(dup, 't1').length, 1)
  const bad = applyEvent(dup, { seq: 5, type: 'thread.message', payload: { threadId: 't1', messageId: 'm2', author: 'user', role: 'user', text: 'Hallo', status: 'erfunden' } })
  eq(bad.skipped, 1)
  eq(listThreadMessages(bad, 't1').length, 1)
  eq(applyEvent(bad, { seq: 6, type: 'thread.created', payload: { threadId: '  ', title: 'Plan', role: 'editor' } }).skipped, 2)
})

test('ui.store.list_threads_copy_and_last_event', () => {
  let state = applyEvent(idle(1), { seq: 2, type: 'thread.created', at: 5, payload: { threadId: 't1', title: 'Plan', role: 'editor' } })
  state = applyEvent(state, { seq: 3, type: 'thread.message', payload: { threadId: 't1', messageId: 'm1', author: 'user', role: 'user', text: 'Hallo', status: 'ok' } })
  const threads = listThreads(state)
  threads[0].title = 'Mutiert'
  threads[0].messages[0].text = 'Mutiert'
  eq(listThreads(state)[0].title, 'Plan')
  eq(listThreadMessages(state, 't1')[0].text, 'Hallo')
  eq(state.lastEvent, { seq: 3, type: 'thread.message', payload: { threadId: 't1', messageId: 'm1', author: 'user', role: 'user', text: 'Hallo', status: 'ok' } })
  const unknown = applyEvent(state, { seq: 4, type: 'ambient.decor', payload: {} })
  eq(unknown.skipped, 1)
  eq(unknown.lastEvent.type, 'ambient.decor')
  eq(applyThreadEvent(state, { type: 'job.started' }, { state: 'running' }), null)
})
