// Leitstand-Helfer: echte Event-Historie, ehrliche Kennzahlen und Anzeige-
// texte. Die Historie dedupliziert, ordnet und begrenzt; sie erfindet nichts.
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import { EVENT_TYPES } from '../../factory/core/events.mjs'
import {
  EVENT_HISTORY_LIMIT,
  normalizeEvents,
  appendEventHistory,
  seedEvents,
  listEvents,
  kpiCounts,
  EVENT_LABELS,
  eventLabel,
  eventDetail,
  eventTime,
  latestJobForRole,
} from '../../factory/app/client/leitstand.mjs'
import { createUiState, applyEvent, applySnapshot, listEvents as storeListEvents } from '../../factory/app/client/store.mjs'

export const required = [
  'ui.leitstand.kpi_counts',
  'ui.leitstand.event_history_order_dedupe_limit',
  'ui.leitstand.seed_events_keeps_cursor',
  'ui.leitstand.append_history_rejects_invalid',
  'ui.leitstand.labels_and_details',
  'ui.leitstand.retry_event_detail',
  'ui.leitstand.event_time',
  'ui.leitstand.latest_job_for_role',
  'ui.leitstand.list_events_copy',
  'ui.leitstand.store_events_and_snapshot',
  'ui.leitstand.store_unknown_event_in_history',
  'ui.leitstand.labels_cover_catalog',
]

test('ui.leitstand.kpi_counts', () => {
  const jobs = [
    { id: 'j1', state: 'queued' },
    { id: 'j2', state: 'queued' },
    { id: 'j3', state: 'running' },
    { id: 'j4', state: 'blocked' },
    { id: 'j5', state: 'partial' },
    { id: 'j6', state: 'complete' },
    { id: 'j7', state: 'complete_with_warnings' },
    { id: 'j8', state: 'failed' },
    { id: 'j9', state: 'unbekannt' },
    null,
  ]
  const counts = kpiCounts(jobs, [{ id: 'm1', state: 'active' }, { id: 'm2', state: 'done' }], [{ id: 't1' }, { id: 't2' }, { id: '' }])
  eq(counts, { queued: 2, running: 1, blocked: 2, done: 2, failed: 1, missionsActive: 1, threads: 2 })
  eq(kpiCounts({ a: { state: 'running' }, b: { state: 'failed' } }, [], []), { queued: 0, running: 1, blocked: 0, done: 0, failed: 1, missionsActive: 0, threads: 0 })
  eq(kpiCounts(null, null, null), { queued: 0, running: 0, blocked: 0, done: 0, failed: 0, missionsActive: 0, threads: 0 })
})

test('ui.leitstand.event_history_order_dedupe_limit', () => {
  eq(EVENT_HISTORY_LIMIT, 40)
  const list = normalizeEvents([
    { seq: 3, type: 'job.started', jobId: 'j1', payload: { state: 'running' }, at: 300 },
    { seq: 1, type: 'job.assigned', jobId: 'j1', payload: { state: 'queued' } },
    { seq: 3, type: 'job.failed', jobId: 'j1', payload: { state: 'failed' } },
    { seq: -1, type: 'job.started' },
    { seq: 2, type: '' },
    { seq: 2, type: 'thread.message', threadId: 't1', payload: { text: 'Hallo' } },
    null,
    'x',
  ])
  eq(list.map((item) => item.seq), [1, 2, 3])
  eq(list[2].type, 'job.started', 'Duplikat-Sequenz gewinnt nicht')
  eq(list[2].at, 300)
  eq(list[2].jobId, 'j1')
  eq(list[1].threadId, 't1')
  eq(list[0].payload, { state: 'queued' })
  eq(normalizeEvents('keine liste'), [])
  const limited = normalizeEvents([{ seq: 1, type: 'a' }, { seq: 2, type: 'b' }, { seq: 3, type: 'c' }], 2)
  eq(limited.map((item) => item.seq), [2, 3])
})

test('ui.leitstand.seed_events_keeps_cursor', () => {
  const state = { ...createUiState(), lastSeq: 7, lastEvent: { seq: 7, type: 'job.started', payload: {} } }
  const next = seedEvents(state, [
    { seq: 6, type: 'job.assigned', payload: { state: 'queued' } },
    { seq: 5, type: 'thread.created', threadId: 't1', payload: { title: 'T', role: 'editor' } },
  ], { limit: 10 })
  eq(next.lastSeq, 7)
  eq(next.lastEvent, state.lastEvent)
  eq(next.events.map((item) => item.seq), [5, 6])
  ok(next !== state)
  eq(state.events, [], 'Original bleibt unveraendert')
  const capped = seedEvents(next, [1, 2, 3, 4].map((seq) => ({ seq, type: 'x' })), { limit: 2 })
  eq(capped.events.map((item) => item.seq), [3, 4])
  const refreshed = seedEvents({ ...createUiState(), lastSeq: 2 }, [
    { seq: 1, type: 'thread.created', payload: { threadId: 't1', title: 'T', role: 'editor' }, at: 100 },
    { seq: 2, type: 'thread.message', payload: { threadId: 't1', messageId: 'm1', author: 'user', role: 'user', text: 'Hallo', status: 'ok' }, at: 200 },
  ], { limit: 10 })
  eq(refreshed.lastSeq, 2)
  eq(refreshed.lastEvent, { seq: 2, type: 'thread.message', payload: { threadId: 't1', messageId: 'm1', author: 'user', role: 'user', text: 'Hallo', status: 'ok' }, at: 200 })
  eq(seedEvents({ ...createUiState() }, []).lastEvent, null)
})

test('ui.leitstand.append_history_rejects_invalid', () => {
  const base = [{ seq: 1, type: 'job.assigned', payload: { state: 'queued' } }]
  eq(appendEventHistory(base, null).map((item) => item.seq), [1])
  eq(appendEventHistory(base, { seq: 'zwei', type: 'job.started' }).map((item) => item.seq), [1])
  eq(appendEventHistory(base, { seq: 1, type: 'job.failed' }).map((item) => item.seq), [1])
  const appended = appendEventHistory(base, { seq: 2, type: 'job.started', payload: { state: 'running' } })
  eq(appended.map((item) => item.seq), [1, 2])
  eq(appended[1].payload, { state: 'running' })
  const limited = appendEventHistory([1, 2, 3].map((seq) => ({ seq, type: 'x' })), { seq: 4, type: 'y' }, 2)
  eq(limited.map((item) => item.seq), [3, 4])
})

test('ui.leitstand.labels_and_details', () => {
  eq(eventLabel('thread.created'), 'Thread eroeffnet')
  eq(eventLabel('thread.message'), 'Nachricht')
  eq(eventLabel('job.failed'), 'Gescheitert')
  eq(eventLabel('custom.event'), 'custom.event')
  eq(eventLabel(null), 'unbekannt')
  eq(eventDetail({ type: 'thread.message', payload: { role: 'editor', text: '  Ein langer Text  ' } }), 'editor · Ein langer Text')
  const long = eventDetail({ type: 'job.completed', payload: { role: 'editor', state: 'complete', summary: 'x'.repeat(120) } })
  ok(long.includes('editor · complete ·'))
  ok(long.length < 110, 'Detail wird gekuerzt')
  eq(eventDetail({ type: 'provider.resolved', payload: { providerId: 'nvidia', model: 'nemotron', keyName: 'KEY_1' } }), 'nvidia/nemotron')
  eq(eventDetail({ type: 'delivery.created', payload: { deliveryId: 'd1' } }), 'd1')
  eq(eventDetail({ type: 'skill.learned', payload: { role: 'editor', skillId: 'diff-guard', xp: 10, level: 2 } }), 'editor · diff-guard · Level 2 · 10 XP')
  eq(eventDetail(null), '')
})

test('ui.leitstand.retry_event_detail', () => {
  const detail = eventDetail({
    type: 'job.assigned', jobId: 'job-2',
    payload: { state: 'queued', retry: true, attempt: 2, maxAttempts: 3, replacesJobId: 'job-1', reason: 'contract_invalid' },
  })
  eq(detail, 'queued · Wiederholung 2/3 · Grund contract_invalid · ersetzt job-1 · Job job-2')
  eq(eventDetail({ type: 'job.assigned', jobId: 'job-1', payload: { state: 'queued' } }), 'queued · Job job-1')
})

test('ui.leitstand.event_time', () => {
  const at = new Date(2026, 11, 17, 9, 5, 7).getTime()
  eq(eventTime(at), '09:05:07')
  eq(eventTime(null), null)
  eq(eventTime('2026'), null)
  eq(eventTime(Number.NaN), null)
})

test('ui.leitstand.latest_job_for_role', () => {
  const jobs = [
    { id: 'j1', role: 'editor', state: 'complete' },
    { id: 'j2', role: 'orchestrator', state: 'running' },
    { id: 'j3', role: 'editor', state: 'failed' },
  ]
  eq(latestJobForRole(jobs, 'editor').id, 'j3')
  const timed = [
    { id: 't1', role: 'editor', state: 'complete', updatedAt: 100 },
    { id: 't2', role: 'editor', state: 'running', updatedAt: 300 },
    { id: 't3', role: 'editor', state: 'failed', updatedAt: 200 },
  ]
  eq(latestJobForRole(timed, 'editor').id, 't2', 'juengster Job nach updatedAt gewinnt')
  eq(latestJobForRole({ a: jobs[0], b: jobs[1] }, 'orchestrator').id, 'j2')
  eq(latestJobForRole(jobs, 'unbekannt'), null)
  eq(latestJobForRole(jobs, '  '), null)
  eq(latestJobForRole(null, 'editor'), null)
})

test('ui.leitstand.list_events_copy', () => {
  const state = { ...createUiState(), events: [{ seq: 1, type: 'x', payload: { nested: { a: 1 } } }] }
  const copy = listEvents(state)
  eq(copy[0].seq, 1)
  copy[0].payload.nested.a = 9
  eq(state.events[0].payload.nested.a, 1)
  eq(listEvents(null), [])
  eq(storeListEvents(state)[0].seq, 1)
})

test('ui.leitstand.store_events_and_snapshot', () => {
  let state = createUiState()
  eq(state.events, [])
  state = applyEvent(state, { seq: 1, type: 'thread.created', threadId: 't1', payload: { threadId: 't1', title: 'T', role: 'editor' }, at: 100 })
  state = applyEvent(state, { seq: 2, type: 'job.assigned', jobId: 'j1', payload: { state: 'queued', role: 'editor' } })
  eq(state.events.map((item) => item.seq), [1, 2])
  eq(state.events[0].type, 'thread.created')
  eq(state.events[1].jobId, 'j1')
  eq(state.lastEvent.seq, 2)
  const duplicate = applyEvent(state, { seq: 2, type: 'job.started', jobId: 'j1', payload: { state: 'running' } })
  eq(duplicate, state)
  eq(duplicate.events.length, 2)
  const gap = applyEvent(state, { seq: 5, type: 'job.started', jobId: 'j1', payload: { state: 'running' } })
  eq(gap.needsResync, true)
  eq(gap.events.length, 2, 'Luecke wird nicht als Event gespeichert')
  const snap = applySnapshot(state, { lastSeq: 5, jobs: [], missions: [], deliverables: [], progression: [], threads: [] })
  eq(snap.events, [])
  eq(snap.lastSeq, 5)
})

test('ui.leitstand.store_unknown_event_in_history', () => {
  let state = createUiState()
  state = applyEvent(state, { seq: 1, type: 'custom.event', payload: { note: 'echt' } })
  eq(state.skipped, 1)
  eq(state.events.length, 1)
  eq(state.events[0].type, 'custom.event')
  eq(state.events[0].payload, { note: 'echt' })
  const malformed = applyEvent(state, { seq: 'zwei', type: 'job.started' })
  eq(malformed.events.length, 1, 'ungueltiges Event landet nicht in der Historie')
  notOk(malformed.events.includes(null))
})

test('ui.leitstand.labels_cover_catalog', () => {
  // Jeder Katalogtyp hat ein deutsches Label; keine rohen Typen im Strom.
  for (const type of EVENT_TYPES) {
    ok(typeof EVENT_LABELS[type] === 'string' && EVENT_LABELS[type].trim(), `Label fehlt fuer ${type}`)
  }
  eq(EVENT_TYPES.length, 24)
  eq(Object.keys(EVENT_LABELS).length, EVENT_TYPES.length, 'keine toten Labels')
})
