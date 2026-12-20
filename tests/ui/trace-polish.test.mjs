// Trace-Polish: SideRail-Threads nicht doppelt auf dem Chat-Tab, Fehler-Notices
// als Alert mit Retry, Event-Korrelation nur aus echten Feldern.
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { eventCorrelation, graphErrorFromNotice, noticeNeedsToken, noticeRetryable, noticeTone, railThreadsVisible } from '../../factory/app/client/trace.mjs'
import { readToken, requestToken, saveToken } from '../../factory/app/client/token.mjs'

export const required = [
  'ui.trace_polish.rail_threads_visibility',
  'ui.trace_polish.notice_tone_error',
  'ui.trace_polish.notice_tone_info',
  'ui.trace_polish.event_correlation',
  'ui.trace_polish.event_correlation_missing',
  'ui.trace_polish.notice_retryable',
  'ui.trace_polish.graph_error_from_notice',
  'ui.trace_polish.notice_needs_token',
  'ui.trace_polish.token_cleaned_from_url',
]

test('ui.trace_polish.rail_threads_visibility', () => {
  eq(railThreadsVisible('chat'), false)
  eq(railThreadsVisible('  Chat  '), false)
  eq(railThreadsVisible('quests'), true)
  eq(railThreadsVisible('graph'), true)
  eq(railThreadsVisible(''), true)
  eq(railThreadsVisible(null), true)
})

test('ui.trace_polish.notice_tone_error', () => {
  eq(noticeTone('Snapshot nicht ladbar: HTTP 500'), 'error')
  eq(noticeTone('Ereignisstrom nicht ladbar: Netzwerk'), 'error')
  eq(noticeTone('Workspaces nicht ladbar: HTTP 401'), 'error')
  eq(noticeTone('Quest nicht angelegt: workspace_read_only 409'), 'error')
  eq(noticeTone('Nicht angewendet: Ziel fehlt'), 'error')
  eq(noticeTone('Thread nicht erstellt: Fehler'), 'error')
})

test('ui.trace_polish.notice_tone_info', () => {
  eq(noticeTone('Quest job-1 eingereiht.'), 'info')
  eq(noticeTone('Mission m-1 gestartet.'), 'info')
  eq(noticeTone(''), 'info')
  eq(noticeTone('   '), 'info')
  eq(noticeTone(null), 'info')
  notOk(noticeTone('Quest job-1 eingereiht.') === 'error')
})

test('ui.trace_polish.notice_needs_token', () => {
  eq(noticeNeedsToken('Nicht autorisiert (401 unauthorized): Token fehlt oder ist ungueltig.'), true)
  eq(noticeNeedsToken('Fehler (401 unauthorized)'), true)
  eq(noticeNeedsToken('Snapshot nicht ladbar: HTTP 500'), false)
  eq(noticeNeedsToken(''), false)
  eq(noticeNeedsToken(null), false)
  eq(readToken(), '', 'ohne Browser kein erfundener Token')
  eq(saveToken('abc'), false, 'ohne Speicher ehrlich false')
  eq(requestToken(), false, 'ohne Dialog ehrlich false')
})

test('ui.trace_polish.notice_retryable', () => {
  eq(noticeRetryable('Snapshot nicht ladbar: HTTP 500'), true)
  eq(noticeRetryable('Ereignisstrom nicht ladbar: Netzwerk'), true)
  eq(noticeRetryable('Workspaces nicht ladbar: HTTP 401'), false)
  eq(noticeRetryable(''), false)
  eq(noticeRetryable(null), false)
})

test('ui.trace_polish.graph_error_from_notice', () => {
  eq(graphErrorFromNotice('Snapshot nicht ladbar: HTTP 500'), 'Snapshot nicht ladbar: HTTP 500')
  eq(graphErrorFromNotice('Ereignisstrom nicht ladbar: Netzwerk'), 'Ereignisstrom nicht ladbar: Netzwerk')
  eq(graphErrorFromNotice('Graph nicht ladbar: kaputt'), 'Graph nicht ladbar: kaputt')
  eq(graphErrorFromNotice('Quest nicht angelegt: workspace_read_only'), '')
  eq(graphErrorFromNotice('Workspaces nicht ladbar: HTTP 401'), '')
  eq(graphErrorFromNotice(''), '')
  eq(graphErrorFromNotice(null), '')
})

test('ui.trace_polish.event_correlation', () => {
  eq(eventCorrelation({ jobId: ' j1 ', threadId: ' t1 ', payload: {} }), { jobId: 'j1', threadId: 't1' })
  eq(eventCorrelation({ payload: { jobId: 'j2', threadId: 't2' } }), { jobId: 'j2', threadId: 't2' })
  eq(eventCorrelation({ jobId: 'top', payload: { jobId: 'payload' } }), { jobId: 'top', threadId: null })
  eq(eventCorrelation({ jobId: 'j1', payload: { apiKey: 'SECRET', threadId: 't1' } }), { jobId: 'j1', threadId: 't1' })
  const serialized = JSON.stringify(eventCorrelation({ jobId: 'j1', payload: { apiKey: 'SECRET' } }))
  notOk(serialized.includes('SECRET'))
})

test('ui.trace_polish.event_correlation_missing', () => {
  eq(eventCorrelation(null), { jobId: null, threadId: null })
  eq(eventCorrelation('kaputt'), { jobId: null, threadId: null })
  eq(eventCorrelation({ type: 'job.started', payload: {} }), { jobId: null, threadId: null })
  eq(eventCorrelation({ jobId: '   ', threadId: 42, payload: { jobId: null } }), { jobId: null, threadId: null })
  ok(eventCorrelation({ payload: { jobId: 'j1' } }).jobId === 'j1')
})

test('ui.trace_polish.token_cleaned_from_url', () => {
  // Entscheidung: ?token= wandert einmal in den Speicher und verlaesst die Adresszeile.
  const store = new Map()
  const replaced = []
  const previous = globalThis.window
  globalThis.window = {
    location: { search: '?token=geheim&tab=chat', href: 'http://127.0.0.1:7717/?token=geheim&tab=chat', pathname: '/', hash: '' },
    localStorage: { setItem: (k, v) => store.set(k, v), getItem: (k) => (store.has(k) ? store.get(k) : null), removeItem: (k) => store.delete(k) },
    history: { replaceState: (_state, _title, url) => { replaced.push(url); globalThis.window.location.search = url.includes('?') ? url.slice(url.indexOf('?')) : '' } },
  }
  try {
    eq(readToken(), 'geheim')
    eq(store.size, 1, 'Token liegt lokal')
    eq(replaced.length, 1)
    includes(replaced[0], 'tab=chat')
    notOk(replaced[0].includes('token='), 'Token verlaesst die Adresszeile')
    eq(readToken(), 'geheim', 'zweiter Aufruf liest aus dem Speicher')
    eq(replaced.length, 1, 'kein zweites Umschreiben')
  } finally { globalThis.window = previous }
})
