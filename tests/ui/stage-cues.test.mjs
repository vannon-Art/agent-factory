// Pflichtfaelle fuer echte Event-Cues: Ereignis zu Spezifikation, Aufloesung an
// echten Kanten, begrenztes Warten auf den Snapshot, Replay-Deckel und ein Ende
// nach Ablauf. Keine Cues ohne Erzeuger, keine Endlosschleife.
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import {
  CUE_MAX, CUE_PENDING_MS, baselineSeq, bezierAt, capCues, cueFrame, cueKey, cueSpecsFor, ease, easeInOut,
  enqueueSpecs, eventForJobState, initialSeenSeq, liveCues, resolvePending, resolveSpec, spreadBurst,
} from '../../factory/app/client/stage-cues.mjs'

export const required = [
  'ui.stage_cues.event_specs_and_directions',
  'ui.stage_cues.event_for_job_state_and_key',
  'ui.stage_cues.initial_seen_seq_ignores_history',
  'ui.stage_cues.pending_waits_and_expires',
  'ui.stage_cues.burst_cap_and_live_window',
  'ui.stage_cues.cue_frame_packet_and_pulse',
  'ui.stage_cues.no_cue_for_unknown_event',
]

const EDGES = [
  { id: 'mj', type: 'mission_job', from: 'mission:m1', to: 'job:j1', curve: [0, 0, 30, 20, 60, 20, 100, 0] },
  { id: 'jr', type: 'job_role', from: 'job:j1', to: 'role:editor', curve: [100, 0, 130, -20, 170, -20, 200, 0] },
  { id: 'tj', type: 'thread_job', from: 'thread:t1', to: 'job:j1', curve: [50, 100, 70, 80, 90, 60, 100, 0] },
  { id: 'jd', type: 'job_deliverable', from: 'job:j1', to: 'deliverable:d1', curve: [100, 0, 120, 30, 160, 30, 190, 0] },
]
const ctx = (edges = EDGES) => ({
  edges,
  nodeIds: new Set(['mission:m1', 'job:j1', 'role:editor', 'role:main', 'thread:t1', 'deliverable:d1']),
})
const ids = () => { let n = 0; return () => `c${++n}` }

test('ui.stage_cues.event_specs_and_directions', () => {
  const makeId = ids()
  const assigned = cueSpecsFor({ type: 'job.assigned', jobId: 'j1' })
  eq(assigned.length, 2)
  const mission = resolveSpec(assigned[0], ctx(), 100, makeId)
  eq(mission.length, 1)
  eq(mission[0].edgeId, 'mj')
  eq(mission[0].t0, 100)
  const role = resolveSpec(assigned[1], ctx(), 100, makeId)
  eq(role[0].edgeId, 'jr')
  eq(role[0].t0, 600, 'zweite Uebergabe startet verzoegert')
  const started = resolveSpec(cueSpecsFor({ type: 'job.started', jobId: 'j1' })[0], ctx(), 0, makeId)
  eq(started[0].edgeId, 'jr')
  eq(started[0].reverse, true, 'Rolle arbeitet zurueck zum Job')
  const failed = cueSpecsFor({ type: 'job.failed', jobId: 'j1' })
  eq(failed[0].tone, 'bad')
  eq(failed[1].kind, 'pulse')
  eq(failed[1].nodeId, 'job:j1')
  const completed = cueSpecsFor({ type: 'job.completed', jobId: 'j1', payload: { state: 'complete_with_warnings' } })
  eq(completed[0].tone, 'warn')
  eq(completed[1].edgeType, 'job_deliverable')
  const msg = cueSpecsFor({ type: 'thread.message', threadId: 't1', payload: { text: 'Bitte den Rand pruefen, danke sehr' } })
  eq(msg[0].limit, 2)
  eq(msg[0].nodeId, 'thread:t1')
  ok(msg[0].label.length <= 18)
  const delivery = cueSpecsFor({ type: 'delivery.created', payload: { deliveryId: 'd1' } })
  eq(resolveSpec(delivery[0], ctx(), 0, makeId)[0].edgeId, 'jd')
  eq(cueSpecsFor({ type: 'progression.level_up', payload: { role: 'editor' } })[0].dur, 1400)
  eq(cueSpecsFor({ type: 'skill.learned', payload: { role: 'editor' } })[0].tone, 'skill')
  eq(resolveSpec(cueSpecsFor({ type: 'skill.learned', payload: { role: 'main' } })[0], ctx(), 0, makeId)[0].nodeId, 'role:main')
})

test('ui.stage_cues.event_for_job_state_and_key', () => {
  eq(eventForJobState('j1', 'queued'), { type: 'job.assigned', jobId: 'j1', payload: { state: 'queued' }, seq: null })
  eq(eventForJobState('j1', 'running').type, 'job.started')
  eq(eventForJobState('j1', 'complete_with_warnings').type, 'job.completed')
  eq(eventForJobState('j1', 'partial').type, 'job.completed')
  eq(eventForJobState('j1', 'failed').type, 'job.failed')
  eq(eventForJobState('j1', 'idle'), null)
  eq(eventForJobState('', 'failed'), null)
  eq(cueKey({ type: 'job.failed', jobId: 'j1', seq: 9 }), 'j:j1:job.failed')
  eq(cueKey(eventForJobState('j1', 'failed')), 'j:j1:job.failed', 'Snapshot und SSE teilen den Schluessel')
  eq(cueKey({ type: 'thread.message', seq: 12 }), 'e:12')
  eq(cueKey({ type: 'delivery.created' }), null)
  eq(cueKey(null), null)
})

test('ui.stage_cues.initial_seen_seq_ignores_history', () => {
  eq(initialSeenSeq([], null, 0), 0)
  eq(initialSeenSeq([{ seq: 4 }, { seq: 7 }], { seq: 9 }, 2), 9)
  eq(initialSeenSeq([{ seq: 4 }, { seq: 7 }], null, 0), 7)
  eq(initialSeenSeq(null, { seq: 'x' }, -5), 0)
  eq(initialSeenSeq([{ seq: 11 }], { seq: 10 }, 12), 12)
  eq(baselineSeq(0, 101, [], null), 101, 'Snapshot-Baseline hebt Altbestand auf lastSeq')
  eq(baselineSeq(101, 101, [{ seq: 99 }], { seq: 101 }), 101, 'Historie mit lastEvent toest nicht')
  eq(baselineSeq(101, 102, [{ seq: 102 }], { seq: 102 }), 101, 'frisches Event wird nicht uebersprungen')
  eq(baselineSeq(101, 51, [], null), 101, 'Baseline laeuft nie rueckwaerts')
  eq(baselineSeq(101, 'x', [], null), 101)
})

test('ui.stage_cues.pending_waits_and_expires', () => {
  const makeId = ids()
  const specs = cueSpecsFor({ type: 'delivery.created', payload: { deliveryId: 'd9' } })
  const emptyCtx = { edges: EDGES.filter((edge) => edge.to !== 'deliverable:d9'), nodeIds: ctx().nodeIds }
  const first = enqueueSpecs(specs, emptyCtx, 1000, makeId)
  eq(first.cues.length, 0)
  eq(first.pending.length, 1)
  eq(first.pending[0].expiresAt, 1000 + CUE_PENDING_MS)
  const stillMissing = resolvePending(first.pending, emptyCtx, 1500, makeId)
  eq(stillMissing.cues.length, 0)
  eq(stillMissing.pending.length, 1)
  const lateCtx = { edges: [...EDGES, { id: 'jd9', type: 'job_deliverable', from: 'job:j1', to: 'deliverable:d9', curve: [0, 0, 1, 1, 2, 2, 3, 3] }], nodeIds: ctx().nodeIds }
  const arrived = resolvePending(stillMissing.pending, lateCtx, 2000, makeId)
  eq(arrived.cues.length, 1)
  eq(arrived.cues[0].edgeId, 'jd9')
  eq(arrived.pending.length, 0)
  const expired = resolvePending(first.pending, lateCtx, 1000 + CUE_PENDING_MS + 1, makeId)
  eq(expired.cues.length, 0)
  eq(expired.pending.length, 0, 'haengende Spezifikation verfaellt')
})

test('ui.stage_cues.burst_cap_and_live_window', () => {
  const many = Array.from({ length: 8 }, (_, index) => ({ id: `c${index}`, t0: 1000, dur: 1000 }))
  const spread = spreadBurst(many)
  eq(spread[0].t0, 1000)
  eq(spread[1].t0, 1070)
  eq(spread[1].dur, 700, 'Burst wird kuerzer und gestaffelt')
  eq(spreadBurst(many.slice(0, 4))[0].dur, 1000)
  const capped = capCues(Array.from({ length: 20 }, (_, index) => ({ id: index })))
  eq(capped.length, CUE_MAX)
  eq(capped[0].id, 8, 'Replay-Deckel behaelt die neuesten Cues')
  const live = liveCues([{ t0: 0, dur: 500 }, { t0: 800, dur: 500 }, { t0: 1200, dur: 500 }], 1000)
  eq(live.length, 2, 'abgelaufene Cues fallen raus, verzoegerte bleiben')
  eq(liveCues([{ t0: 0, dur: 500 }], 501).length, 0)
})

test('ui.stage_cues.cue_frame_packet_and_pulse', () => {
  const edges = new Map(EDGES.map((edge) => [edge.id, edge]))
  const packet = { id: 'p', kind: 'packet', edgeId: 'mj', reverse: false, tone: 'info', label: 'Stufe', t0: 100, dur: 1000 }
  const before = cueFrame(packet, 50, edges, () => null)
  eq(before.visible, false)
  eq(before.done, false)
  const start = cueFrame(packet, 100, edges, () => null)
  eq(start.visible, true)
  eq(start.opacity, 0)
  const mid = cueFrame(packet, 600, edges, () => null)
  eq(mid.visible, true)
  eq(mid.opacity, 1)
  eq(mid.x, bezierAt(EDGES[0].curve, 0.5).x)
  const back = { ...packet, reverse: true, t0: 100 }
  eq(cueFrame(back, 100, edges, () => null).x, 100)
  const done = cueFrame(packet, 1100, edges, () => null)
  eq(done.visible, false)
  eq(done.done, true)
  const pulse = { id: 'u', kind: 'pulse', nodeId: 'job:j1', tone: 'good', t0: 0, dur: 1000 }
  const at = (id) => (id === 'job:j1' ? { x: 10, y: 20 } : null)
  const early = cueFrame(pulse, 100, edges, at)
  const late = cueFrame(pulse, 900, edges, at)
  eq(early.x, 10)
  ok(late.r > early.r, 'Puls waechst')
  ok(late.opacity < early.opacity, 'Puls verblasst')
  eq(cueFrame({ ...pulse, nodeId: 'fehlt' }, 100, edges, at).visible, false)
  eq(cueFrame({ ...packet, edgeId: 'fehlt' }, 500, edges, at).visible, false)
  ok(liveCues([packet], 1101).length === 0, 'nach Ablauf kein Cue mehr')
  eq(bezierAt([0, 0, 0, 0, 10, 10, 10, 10], 0), { x: 0, y: 0 })
  eq(bezierAt(EDGES[0].curve, 1), { x: 100, y: 0 })
  eq(ease(0), 0)
  eq(ease(1), 1)
  eq(easeInOut(0.5), 0.5)
})

test('ui.stage_cues.no_cue_for_unknown_event', () => {
  eq(cueSpecsFor({ type: 'evolution.routine.queued' }), [])
  eq(cueSpecsFor({ type: 'job.assigned' }), [], 'Job-Events ohne jobId erfinden nichts')
  eq(cueSpecsFor({ type: 'thread.message' }), [])
  eq(cueSpecsFor({ type: 'delivery.created', payload: {} }), [])
  eq(cueSpecsFor(null), [])
  eq(cueSpecsFor('kaputt'), [])
  const unresolved = resolveSpec({ kind: 'packet', edgeType: 'mission_job', side: 'to', nodeId: 'job:fehlt', delay: 0, dur: 900, limit: 1, label: '', tone: 'info' }, ctx(), 0, () => 'x')
  eq(unresolved, null)
  notOk(cueSpecsFor({ type: 'progression.level_up', payload: { level: 3 } }).length)
})
