// Dauerhafte Retry-/Job-Historie: persistierte Events, Snapshot-Seed,
// Live-SSE und Missionsansicht bleiben unabhaengig von der 40er-Eventgrenze.
import { test, eq, ok } from '../helpers/harness.mjs'
import {
  isRetryEvent,
  normalizeRetryEvents,
  mergeRetryHistory,
  missionHistoryView,
} from '../../factory/app/client/history.mjs'
import { createUiState, applySnapshot, applyEvent } from '../../factory/app/client/store.mjs'

export const required = [
  'ui.history.normalizes_persisted_retry_events',
  'ui.history.keeps_retry_history_beyond_40_events',
  'ui.history.mission_view_includes_retry_context',
  'ui.history.mission_view_keeps_orphan_retry_event',
  'ui.history.snapshot_seeds_persisted_retry_history',
  'ui.history.sse_retry_appears_live_and_survives_40_events',
]

function retryEvent(seq, jobId, over = {}) {
  return {
    seq,
    type: 'job.assigned',
    jobId,
    at: 1000 + seq,
    payload: {
      state: 'queued', retry: true, attempt: 2, maxAttempts: 3,
      replacesJobId: 'job-origin', reason: 'contract_invalid',
      ...over,
    },
  }
}

test('ui.history.normalizes_persisted_retry_events', () => {
  ok(isRetryEvent(retryEvent(1, 'job-r2')))
  eq(isRetryEvent({ type: 'job.assigned', payload: { state: 'queued' } }), false)
  eq(isRetryEvent({ type: 'job.started', payload: { retry: true } }), false)
  eq(isRetryEvent(null), false)
  const normalized = normalizeRetryEvents([
    retryEvent(2, 'job-r2', { attempt: 2, replacesJobId: 'job-a' }),
    retryEvent(1, 'job-r1', { attempt: 1, maxAttempts: 3, replacesJobId: 'job-a' }),
    { seq: 3, type: 'job.assigned', jobId: 'job-normal', payload: { state: 'queued' } },
    { seq: 4, type: 'job.started', jobId: 'job-sneaky', payload: { retry: true, attempt: 2, maxAttempts: 3, replacesJobId: 'x', reason: 'contract_invalid' } },
    { seq: 5, type: 'job.assigned', jobId: 'job-bad', payload: { retry: true, attempt: 4, maxAttempts: 3, replacesJobId: 'x', reason: 'contract_invalid' } },
    { seq: 6, type: 'job.assigned', jobId: 'job-bad2', payload: { retry: true, attempt: 2, maxAttempts: 3, replacesJobId: '', reason: 'contract_invalid' } },
    retryEvent(2, 'job-r2', { attempt: 2, replacesJobId: 'job-a' }),
    null,
  ])
  eq(normalized.map((entry) => entry.seq), [1, 2])
  eq(normalized[0].payload, { state: 'queued', retry: true, attempt: 1, maxAttempts: 3, replacesJobId: 'job-a', reason: 'contract_invalid' })
  eq(normalized[1].at, 1002)
  eq(normalizeRetryEvents('keine liste'), [])
})

test('ui.history.keeps_retry_history_beyond_40_events', () => {
  const retries = Array.from({ length: 45 }, (_, index) => retryEvent(index + 1, `job-r-${index + 1}`))
  const newer = Array.from({ length: 55 }, (_, index) => ({
    seq: 100 + index, type: index % 2 ? 'evolution.routine.queued' : 'evolution.routine.completed', payload: { runId: `run-${index}` },
  }))
  const history = normalizeRetryEvents([...retries, ...newer])
  eq(history.length, 45)
  eq(history[0].seq, 1)
  eq(history[44].jobId, 'job-r-45')
  const merged = mergeRetryHistory(history, [retryEvent(200, 'job-r-new')])
  eq(merged.length, 46)
  eq(merged[45].jobId, 'job-r-new')
  eq(mergeRetryHistory(history, [history[0]]).length, 45, 'Duplikat wird nicht doppelt gezaehlt')
})

test('ui.history.mission_view_includes_retry_context', () => {
  const missions = [{ id: 'm1', goal: 'Mission mit Retry' }]
  const jobs = [
    { id: 'job-1', missionId: 'm1', stage: 'plan', role: 'orchestrator', state: 'failed', generation: 1, replacesJobId: null, createdAt: 100 },
    { id: 'job-2', missionId: 'm1', stage: 'plan', role: 'orchestrator', state: 'failed', generation: 2, replacesJobId: 'job-1', createdAt: 200 },
    { id: 'job-3', missionId: 'm1', stage: 'plan', role: 'orchestrator', state: 'failed', generation: 3, replacesJobId: 'job-2', createdAt: 300 },
    { id: 'job-q', state: 'complete', role: 'editor', generation: 2, replacesJobId: 'job-x', createdAt: 150 },
  ]
  const retryEvents = [
    retryEvent(10, 'job-2', { attempt: 2, maxAttempts: 3, replacesJobId: 'job-1' }),
    retryEvent(11, 'job-3', { attempt: 3, maxAttempts: 3, replacesJobId: 'job-2' }),
  ]
  const entries = missionHistoryView(missions, jobs, retryEvents)
  eq(entries.map((entry) => entry.jobId), ['job-3', 'job-2', 'job-1'])
  const retry3 = entries[0]
  eq(retry3.goal, 'Mission mit Retry')
  eq(retry3.missionId, 'm1')
  eq(retry3.attempt, 3)
  eq(retry3.maxAttempts, 3)
  eq(retry3.retry, true)
  eq(retry3.reason, 'contract_invalid')
  eq(retry3.replacesJobId, 'job-2')
  eq(retry3.seq, 11)
  const retry2 = entries[1]
  eq([retry2.attempt, retry2.maxAttempts, retry2.retry, retry2.reason, retry2.replacesJobId], [2, 3, true, 'contract_invalid', 'job-1'])
  const origin = entries[2]
  eq([origin.attempt, origin.maxAttempts, origin.retry, origin.reason, origin.replacesJobId], [1, 3, false, null, null])
})

test('ui.history.mission_view_keeps_orphan_retry_event', () => {
  const entries = missionHistoryView([], [], [retryEvent(20, 'job-live', { attempt: 2, maxAttempts: 3, replacesJobId: 'job-old' })])
  eq(entries.length, 1)
  eq(entries[0].jobId, 'job-live')
  eq(entries[0].state, 'queued')
  eq(entries[0].attempt, 2)
  eq(entries[0].maxAttempts, 3)
  eq(entries[0].retry, true)
  eq(entries[0].reason, 'contract_invalid')
  eq(entries[0].replacesJobId, 'job-old')
  eq(missionHistoryView([], [], null), [])
})

test('ui.history.snapshot_seeds_persisted_retry_history', () => {
  const snapshot = {
    lastSeq: 100,
    jobs: [{ id: 'job-2', missionId: 'm1', stage: 'plan', role: 'orchestrator', state: 'failed', generation: 2, replacesJobId: 'job-1', createdAt: 200 }],
    missions: [{ id: 'm1', goal: 'Mission', state: 'failed', stageIndex: 0, stage: 'plan', jobIds: ['job-1', 'job-2'] }],
    deliverables: [], progression: [],
    retryEvents: [retryEvent(90, 'job-2', { attempt: 2, maxAttempts: 3, replacesJobId: 'job-1' })],
  }
  const state = applySnapshot(createUiState(), snapshot)
  eq(state.retryHistory.length, 1)
  eq(state.retryHistory[0].jobId, 'job-2')
  eq(state.retryHistory[0].payload.reason, 'contract_invalid')
  eq(state.events, [], 'normaler Ereignisstrom startet nach Snapshot leer')
  const legacy = applySnapshot(createUiState(), { lastSeq: 1, jobs: [], deliverables: [], progression: [] })
  eq(legacy.retryHistory, [])
})

test('ui.history.sse_retry_appears_live_and_survives_40_events', () => {
  let state = applySnapshot(createUiState(), {
    lastSeq: 100,
    jobs: [{ id: 'job-1', missionId: 'm1', stage: 'plan', role: 'orchestrator', state: 'failed', generation: 1, createdAt: 100 }],
    missions: [{ id: 'm1', goal: 'Mission', state: 'active', stageIndex: 0, stage: 'plan', jobIds: ['job-1'] }],
    deliverables: [], progression: [], retryEvents: [],
  })
  state = applyEvent(state, retryEvent(101, 'job-2', { attempt: 2, maxAttempts: 3, replacesJobId: 'job-1' }))
  eq(state.retryHistory.length, 1, 'laufender Retry erscheint sofort aus SSE')
  eq(state.jobs['job-2'].state, 'queued')
  let entries = missionHistoryView(state.missions, Object.values(state.jobs), state.retryHistory)
  eq(entries.some((entry) => entry.jobId === 'job-2' && entry.retry && entry.reason === 'contract_invalid'), true, 'Retry ist ohne Neuladen sichtbar')
  for (let index = 0; index < 55; index += 1) {
    state = applyEvent(state, {
      seq: 102 + index,
      type: index % 2 ? 'evolution.routine.queued' : 'evolution.routine.completed',
      payload: { runId: `run-${index}`, status: 'complete' },
    })
  }
  eq(state.events.length, 40, 'normale Ereignisdarstellung bleibt bei 40 Events')
  eq(state.events.some((event) => event.seq === 101), false, 'Retry-Event ist aus dem 40er-Fenster gefallen')
  eq(state.retryHistory.map((event) => event.seq), [101])
  eq(missionHistoryView(state.missions, Object.values(state.jobs), state.retryHistory).some((entry) => entry.jobId === 'job-2'), true)
  state = applySnapshot(state, {
    lastSeq: 156,
    jobs: [{ id: 'job-2', missionId: 'm1', stage: 'plan', role: 'orchestrator', state: 'failed', generation: 2, replacesJobId: 'job-1', createdAt: 200 }],
    missions: [{ id: 'm1', goal: 'Mission', state: 'failed', stageIndex: 0, stage: 'plan', jobIds: ['job-1', 'job-2'] }],
    deliverables: [], progression: [],
    retryEvents: [retryEvent(101, 'job-2', { attempt: 2, maxAttempts: 3, replacesJobId: 'job-1' })],
  })
  entries = missionHistoryView(state.missions, Object.values(state.jobs), state.retryHistory)
  eq(entries.find((entry) => entry.jobId === 'job-2').state, 'failed', 'Snapshot liefert den echten Endzustand')
})
