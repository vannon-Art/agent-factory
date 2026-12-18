// Reiner UI-Zustand: Snapshot baut den Zustand, Events laufen streng in
// Sequenzreihenfolge. Luecken erzwingen Resync, Duplikate aendern nichts.
import { test, eq, ok, throws } from '../helpers/harness.mjs'
import {
  createUiState,
  applySnapshot,
  applyEvent,
  setConnected,
  needsSnapshotRefresh,
  listThreads,
  listThreadMessages,
} from '../../factory/app/client/store.mjs'

export const required = [
  'ui.store.initial_state',
  'ui.store.snapshot_builds_state',
  'ui.store.event_applies_in_order',
  'ui.store.duplicate_ignored',
  'ui.store.gap_requires_resync',
  'ui.store.unknown_event_counted',
  'ui.store.delivery_loot_lifecycle',
  'ui.store.skill_progress_updates_figure',
  'ui.store.resync_clears_gap',
  'ui.store.malformed_event_counted',
  'ui.store.connected_flag',
  'ui.store.event_state_from_payload',
  'ui.store.needs_refresh_after_delivery',
  'ui.store.snapshot_keeps_report_evidence',
  'ui.store.snapshot_applies_persisted_state',
  'ui.store.delivery_applied_event_fields',
  'ui.store.delivery_applied_refreshes_and_persists',
  'ui.store.snapshot_threads_normalized',
  'ui.store.thread_created_event',
  'ui.store.thread_message_event',
]

function idle(seq = 0) {
  return { ...createUiState(), lastSeq: seq }
}

test('ui.store.initial_state', () => {
  const state = createUiState()
  eq(state.lastSeq, 0)
  eq(state.needsResync, false)
  eq(state.connected, false)
  eq(state.applyReady, true)
  eq(state.jobs, {})
  eq(state.order, [])
  eq(state.loot, {})
  eq(state.figures, {})
  eq(state.threads, [])
  eq(state.lastEvent, null)
})

test('ui.store.snapshot_builds_state', () => {
  const snapshot = {
    lastSeq: 7,
    jobs: [
      { id: 'j1', state: 'complete', role: 'editor', goal: 'A', exit: 0 },
      { id: 'j2', state: 'queued', role: 'main', goal: 'B', exit: null },
    ],
    deliverables: [
      { id: 'd1', jobId: 'j1', status: 'complete', files: ['a.txt'], patch: '--- a/a.txt\n', createdAt: 't', report: { summary: 'Fertig geliefert.' } },
    ],
    progression: [
      { role: 'editor', skillId: 'diff-guard', xp: 40, level: 2 },
      { role: 'editor', skillId: 'paths-only', xp: 20, level: 1 },
    ],
  }
  const state = applySnapshot({ ...idle(3), needsResync: true }, snapshot)
  eq(state.lastSeq, 7)
  eq(state.needsResync, false)
  eq(state.order, ['j1', 'j2'])
  eq(state.jobs.j1.state, 'complete')
  eq(state.jobs.j2.role, 'main')
  eq(state.loot.d1.id, 'd1')
  eq(state.loot.d1.jobId, 'j1')
  eq(state.loot.d1.status, 'complete')
  eq(state.loot.d1.summary, 'Fertig geliefert.')
  eq(state.loot.d1.files, ['a.txt'])
  eq(state.loot.d1.applied, false)
  eq(state.loot.d1.appliedAt, null)
  eq(state.loot.d1.appliedTo, null)
  eq(state.applyReady, true)
  eq(state.figures.editor.xp, 60)
  eq(state.figures.editor.level, 1)
  eq(state.figures.editor.skills['diff-guard'], { xp: 40, level: 2 })
  eq(state.figures.editor.skills['paths-only'], { xp: 20, level: 1 })
  throws(() => applySnapshot(state, null), /Snapshot/i)
  throws(() => applySnapshot(state, { lastSeq: -1 }), /Snapshot/i)
})

test('ui.store.event_applies_in_order', () => {
  let state = idle(1)
  state = applyEvent(state, { seq: 2, type: 'job.assigned', jobId: 'j9', payload: { state: 'queued' } })
  eq(state.lastSeq, 2)
  eq(state.order, ['j9'])
  eq(state.jobs.j9.state, 'queued')
  state = applyEvent(state, { seq: 3, type: 'job.started', jobId: 'j9', payload: { state: 'running' } })
  eq(state.jobs.j9.state, 'running')
  state = applyEvent(state, { seq: 4, type: 'job.completed', jobId: 'j9', payload: { state: 'complete', exit: 0 } })
  eq(state.jobs.j9.state, 'complete')
  eq(state.jobs.j9.exit, 0)
  eq(state.order, ['j9'], 'derselbe Job wird nicht doppelt eingeordnet')
  state = applyEvent(state, { seq: 5, type: 'job.failed', jobId: 'j10', payload: { state: 'failed', exit: 99 } })
  eq(state.jobs.j10.state, 'failed')
  eq(state.jobs.j10.exit, 99)
  eq(state.order, ['j9', 'j10'])
  state = applyEvent(state, { seq: 6, type: 'job.waiting', jobId: 'j9', payload: { state: 'partial' } })
  eq(state.jobs.j9.state, 'partial')
  state = applyEvent(state, { seq: 7, type: 'job.blocked', jobId: 'j9', payload: { state: 'blocked' } })
  eq(state.jobs.j9.state, 'blocked')
})

test('ui.store.duplicate_ignored', () => {
  const state = { ...idle(5), jobs: { j1: { id: 'j1', state: 'running' } }, order: ['j1'] }
  const same = applyEvent(state, { seq: 5, type: 'job.completed', jobId: 'j1', payload: { state: 'complete' } })
  eq(same, state)
  eq(same.jobs.j1.state, 'running')
  const older = applyEvent(state, { seq: 2, type: 'job.failed', jobId: 'j1', payload: { state: 'failed' } })
  eq(older, state)
})

test('ui.store.gap_requires_resync', () => {
  const state = idle(5)
  const next = applyEvent(state, { seq: 7, type: 'job.assigned', jobId: 'j1', payload: { state: 'queued' } })
  eq(next.needsResync, true)
  eq(next.lastSeq, 5, 'Luecke darf die Sequenz nicht springen lassen')
  eq(next.jobs, {}, 'Luecke darf das Ereignis nicht anwenden')
})

test('ui.store.unknown_event_counted', () => {
  const state = idle(3)
  const next = applyEvent(state, { seq: 4, type: 'ambient.decor', payload: {} })
  eq(next.lastSeq, 4)
  eq(next.skipped, 1)
  eq(next.needsResync, false)
  const again = applyEvent(next, { seq: 5, type: 'relation.confirmed', payload: {} })
  eq(again.skipped, 2)
})

test('ui.store.delivery_loot_lifecycle', () => {
  let state = idle(10)
  state = applyEvent(state, { seq: 11, type: 'delivery.created', jobId: 'j1', payload: { deliveryId: 'dlv-abc', status: 'complete' } })
  eq(state.loot['dlv-abc'], { id: 'dlv-abc', jobId: 'j1', status: 'complete', applied: false })
  state = applyEvent(state, { seq: 12, type: 'delivery.applied', jobId: 'j1', payload: { deliveryId: 'dlv-abc' } })
  eq(state.loot['dlv-abc'].applied, true)
})

test('ui.store.skill_progress_updates_figure', () => {
  let state = idle(20)
  state = applyEvent(state, { seq: 21, type: 'skill.learned', payload: { skillId: 'diff-guard', role: 'editor', xp: 10 } })
  eq(state.figures.editor.skills['diff-guard'], { xp: 10, level: 1 })
  eq(state.figures.editor.xp, 10)
  eq(state.figures.editor.level, 1)
  state = applyEvent(state, { seq: 22, type: 'skill.upgraded', payload: { skillId: 'diff-guard', role: 'editor', xp: 40, level: 2 } })
  eq(state.figures.editor.skills['diff-guard'], { xp: 40, level: 2 })
  eq(state.figures.editor.xp, 40)
  state = applyEvent(state, { seq: 23, type: 'progression.level_up', payload: { role: 'editor', level: 3 } })
  eq(state.figures.editor.level, 3)
  state = applyEvent(state, { seq: 24, type: 'skill.learned', payload: { skillId: 'x', role: 'neu', xp: 130 } })
  eq(state.figures.neu.xp, 130)
  eq(state.figures.neu.level, 2)
})

test('ui.store.resync_clears_gap', () => {
  const gap = applyEvent(idle(5), { seq: 9, type: 'job.assigned', jobId: 'j1', payload: { state: 'queued' } })
  eq(gap.needsResync, true)
  const snapshot = {
    lastSeq: 12,
    jobs: [{ id: 'j7', state: 'running', role: 'editor', goal: 'Neu' }],
    deliverables: [],
    progression: [],
  }
  const state = applySnapshot(gap, snapshot)
  eq(state.needsResync, false)
  eq(state.lastSeq, 12)
  eq(state.jobs.j7.state, 'running')
  const after = applyEvent(state, { seq: 13, type: 'job.completed', jobId: 'j7', payload: { state: 'complete' } })
  eq(after.jobs.j7.state, 'complete')
})

test('ui.store.malformed_event_counted', () => {
  const state = idle(2)
  const noEvent = applyEvent(state, null)
  eq(noEvent.skipped, 1)
  eq(noEvent.lastSeq, 2)
  const badSeq = applyEvent(state, { seq: 'zwei', type: 'job.started', jobId: 'j1', payload: {} })
  eq(badSeq.skipped, 1)
  eq(badSeq.lastSeq, 2)
  const noType = applyEvent(state, { seq: 3, payload: {} })
  eq(noType.lastSeq, 3)
  eq(noType.skipped, 1)
})

test('ui.store.event_state_from_payload', () => {
  let state = idle(1)
  state = applyEvent(state, { seq: 2, type: 'job.completed', jobId: 'j1', payload: { state: 'complete_with_warnings', exit: 0 } })
  eq(state.jobs.j1.state, 'complete_with_warnings')
  state = applyEvent(state, { seq: 3, type: 'job.completed', jobId: 'j2', payload: { state: 'complete', exit: 0 } })
  eq(state.jobs.j2.state, 'complete')
  state = applyEvent(state, { seq: 4, type: 'job.waiting', jobId: 'j3', payload: { state: 'partial', exit: 96 } })
  eq(state.jobs.j3.state, 'partial')
  eq(state.jobs.j3.exit, 96)
  state = applyEvent(state, { seq: 5, type: 'job.completed', jobId: 'j4', payload: {} })
  eq(state.jobs.j4.state, 'complete')
  state = applyEvent(state, { seq: 6, type: 'job.waiting', jobId: 'j5', payload: {} })
  eq(state.jobs.j5.state, 'partial')
  state = applyEvent(state, { seq: 7, type: 'job.blocked', jobId: 'j6', payload: { state: '  ' } })
  eq(state.jobs.j6.state, 'blocked')
})

test('ui.store.needs_refresh_after_delivery', () => {
  ok(needsSnapshotRefresh({ type: 'delivery.created' }))
  ok(needsSnapshotRefresh({ type: 'job.completed' }))
  ok(needsSnapshotRefresh({ type: 'job.waiting' }))
  ok(needsSnapshotRefresh({ type: 'job.blocked' }))
  ok(needsSnapshotRefresh({ type: 'job.failed' }))
  eq(needsSnapshotRefresh({ type: 'job.started' }), true)
  eq(needsSnapshotRefresh({ type: 'thread.created' }), true)
  eq(needsSnapshotRefresh({ type: 'thread.message' }), true)
  eq(needsSnapshotRefresh({ type: 'skill.learned' }), false)
  eq(needsSnapshotRefresh(null), false)
  eq(needsSnapshotRefresh({}), false)
  let state = idle(4)
  const event = { seq: 5, type: 'delivery.created', jobId: 'j1', payload: { deliveryId: 'dlv-1', status: 'complete' } }
  eq(needsSnapshotRefresh(event), true)
  state = applyEvent(state, event)
  eq(state.loot['dlv-1'].status, 'complete')
  eq(needsSnapshotRefresh(event), true)
})

test('ui.store.snapshot_keeps_report_evidence', () => {
  const snapshot = {
    lastSeq: 9,
    jobs: [{ id: 'j1', state: 'complete', role: 'editor', goal: 'A', exit: 0 }],
    deliverables: [{
      id: 'd1',
      jobId: 'j1',
      status: 'complete',
      files: ['a.txt'],
      patch: '--- a/a.txt\n+neu\n',
      report: {
        summary: 'Die Notiz wurde geaendert.',
        changes: [{ file: 'a.txt', reason: 'Neu.' }],
        tests: [
          { name: 'unit', status: 'passed', evidence: 'exit 0' },
          { name: 'lint', status: 'failed', evidence: '   ' },
        ],
        risks: ['Kein Browser-Test.'],
        nextActions: ['  Patch anwenden.  '],
      },
    }],
    progression: [],
  }
  const state = applySnapshot(idle(0), snapshot)
  const loot = state.loot.d1
  eq(loot.summary, 'Die Notiz wurde geaendert.')
  eq(loot.report.summary, 'Die Notiz wurde geaendert.')
  eq(loot.report.tests.length, 2)
  eq(loot.report.tests[0], { name: 'unit', status: 'passed', evidence: 'exit 0' })
  eq(loot.report.tests[1], { name: 'lint', status: 'failed', evidence: '' })
  eq(loot.report.risks, ['Kein Browser-Test.'])
  eq(loot.report.nextActions, ['Patch anwenden.'])
  const bare = applySnapshot(idle(0), {
    lastSeq: 1,
    jobs: [],
    deliverables: [{ id: 'd2', jobId: 'j2', status: 'partial' }],
    progression: [],
  })
  eq(bare.loot.d2.report, { summary: '', tests: [], risks: [], nextActions: [] })
  eq(bare.loot.d2.summary, '')
})

test('ui.store.snapshot_applies_persisted_state', () => {
  const snapshot = {
    lastSeq: 4,
    apply: { ready: false },
    jobs: [],
    deliverables: [
      { id: 'd1', jobId: 'j1', status: 'complete', files: ['a.txt'], applied: true, appliedAt: '2026-12-16T10:00:00.000Z', appliedTo: 'factory/targets/default' },
      { id: 'd2', jobId: 'j2', status: 'partial', applied: false, appliedAt: '   ', appliedTo: '' },
    ],
    progression: [],
  }
  const state = applySnapshot(idle(0), snapshot)
  eq(state.applyReady, false)
  eq(state.loot.d1.applied, true)
  eq(state.loot.d1.appliedAt, '2026-12-16T10:00:00.000Z')
  eq(state.loot.d1.appliedTo, 'factory/targets/default')
  eq(state.loot.d2.applied, false)
  eq(state.loot.d2.appliedAt, null)
  eq(state.loot.d2.appliedTo, null)
  eq(applySnapshot(state, { ...snapshot, apply: { ready: true } }).applyReady, true)
  eq(applySnapshot(state, { ...snapshot, apply: undefined }).applyReady, true)
})

test('ui.store.delivery_applied_event_fields', () => {
  let state = idle(10)
  state = applyEvent(state, { seq: 11, type: 'delivery.created', jobId: 'j1', payload: { deliveryId: 'dlv-1', status: 'complete' } })
  state = applyEvent(state, {
    seq: 12, type: 'delivery.applied', jobId: 'j1',
    payload: { deliveryId: 'dlv-1', appliedAt: '2026-12-16T11:00:00.000Z', target: 'factory/targets/e2e' },
  })
  eq(state.loot['dlv-1'].applied, true)
  eq(state.loot['dlv-1'].appliedAt, '2026-12-16T11:00:00.000Z')
  eq(state.loot['dlv-1'].appliedTo, 'factory/targets/e2e')
  state = applyEvent(state, { seq: 13, type: 'delivery.created', jobId: 'j2', payload: { deliveryId: 'dlv-2', status: 'complete' } })
  state = applyEvent(state, {
    seq: 14, type: 'delivery.applied', jobId: 'j2',
    payload: { deliveryId: 'dlv-2', appliedTo: 'override-pfad', appliedAt: 12 },
  })
  eq(state.loot['dlv-2'].appliedTo, 'override-pfad')
  eq(Object.prototype.hasOwnProperty.call(state.loot['dlv-2'], 'appliedAt'), false)
})

test('ui.store.delivery_applied_refreshes_and_persists', () => {
  eq(needsSnapshotRefresh({ type: 'delivery.applied' }), true)
  const event = {
    seq: 6, type: 'delivery.applied', jobId: 'j1',
    payload: { deliveryId: 'dlv-1', appliedAt: '2026-12-16T11:00:00.000Z', target: 'factory/targets/e2e' },
  }
  let state = applyEvent(idle(5), event)
  eq(state.needsResync, false)
  eq(state.loot['dlv-1'].applied, true)
  state = applySnapshot(state, {
    lastSeq: 6,
    apply: { ready: true },
    jobs: [],
    deliverables: [{
      id: 'dlv-1', jobId: 'j1', status: 'complete', applied: true,
      appliedAt: '2026-12-16T11:00:00.000Z', appliedTo: 'factory/targets/e2e',
    }],
    progression: [],
  })
  eq(state.loot['dlv-1'].applied, true)
  eq(state.loot['dlv-1'].appliedAt, '2026-12-16T11:00:00.000Z')
  eq(state.loot['dlv-1'].appliedTo, 'factory/targets/e2e')
})

test('ui.store.connected_flag', () => {
  const state = idle(1)
  const on = setConnected(state, true)
  eq(on.connected, true)
  eq(state.connected, false, 'Zustand bleibt unveraenderlich')
  eq(setConnected(on, false).connected, false)
})

test('ui.store.snapshot_threads_normalized', () => {
  const raw = { lastSeq: 4, jobs: [], deliverables: [], progression: [], threads: [
    { id: ' t1 ', title: ' Plan ', role: ' editor ', createdAt: 10, updatedAt: 20, messages: [
      { id: ' m1 ', threadId: ' t1 ', author: 'user', role: 'user', text: ' Hallo ', status: 'ok', createdAt: 11 },
      { id: 'm1', threadId: 't1', author: 'user', text: 'Duplikat' },
      { id: 'm2', author: 'assistant', role: 'editor', text: 'Antwort', status: 'error', jobId: ' j1 ', createdAt: 12 },
      { id: 'm3', author: 'system', text: 'ungueltig' }, null,
    ] },
    { id: 't1', title: 'Duplikat' }, { id: '  ', title: 'ohne ID' }, null,
  ] }
  const before = JSON.stringify(raw)
  const state = applySnapshot(idle(0), raw)
  eq(JSON.stringify(raw), before, 'Snapshot darf nicht mutiert werden')
  eq(listThreads(state), [{ id: 't1', title: 'Plan', role: 'editor', createdAt: 10, updatedAt: 20, messages: [
    { id: 'm1', threadId: 't1', author: 'user', role: 'user', text: 'Hallo', jobId: null, status: 'ok', createdAt: 11 },
    { id: 'm2', threadId: 't1', author: 'assistant', role: 'editor', text: 'Antwort', jobId: 'j1', status: 'error', createdAt: 12 },
  ] }])
  eq(applySnapshot(idle(0), { lastSeq: 1, jobs: [], deliverables: [], progression: [] }).threads, [])
})

test('ui.store.thread_created_event', () => {
  let state = applyEvent(idle(1), { seq: 2, type: 'thread.created', threadId: 't1', at: 100, payload: { threadId: 't1', title: 'Plan', role: 'editor' } })
  eq(state.lastEvent, { seq: 2, type: 'thread.created', payload: { threadId: 't1', title: 'Plan', role: 'editor' }, at: 100 })
  eq(listThreads(state), [{ id: 't1', title: 'Plan', role: 'editor', createdAt: 100, updatedAt: 100, messages: [] }])
  state = applyEvent(state, { seq: 3, type: 'thread.created', payload: { threadId: 't1', title: 'Neu', role: 'main' } })
  eq(listThreads(state), [{ id: 't1', title: 'Neu', role: 'main', createdAt: 100, updatedAt: 100, messages: [] }])
})

test('ui.store.thread_message_event', () => {
  let state = applyEvent(idle(1), { seq: 2, type: 'thread.created', at: 10, payload: { threadId: 't1', title: 'Plan', role: 'editor' } })
  state = applyEvent(state, { seq: 3, type: 'thread.message', at: 11, payload: { threadId: 't1', messageId: 'm1', author: 'user', role: 'user', text: 'Hallo', status: 'ok' } })
  state = applyEvent(state, { seq: 4, type: 'thread.message', at: 12, payload: { threadId: 't1', messageId: 'm2', author: 'assistant', role: 'editor', text: 'Antwort', status: 'error', jobId: 'j1' } })
  eq(listThreadMessages(state, 't1'), [
    { id: 'm1', threadId: 't1', author: 'user', role: 'user', text: 'Hallo', jobId: null, status: 'ok', createdAt: 11 },
    { id: 'm2', threadId: 't1', author: 'assistant', role: 'editor', text: 'Antwort', jobId: 'j1', status: 'error', createdAt: 12 },
  ])
  eq(listThreads(state)[0].updatedAt, 12)
  eq(state.lastEvent.type, 'thread.message')
  eq(listThreadMessages(state, 'fehlt'), [])
})
