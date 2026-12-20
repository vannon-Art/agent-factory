// Pflichtfaelle fuer die eine Zaehlquelle: Kopfzeile, Graph und Chronik kommen
// aus derselben Event-Log-Projektion. Jeder Knoten hat genau einen Zustand aus
// PROJECTION_STATES; Summe == Knotenzahl und Kopf == Graph werden geprueft,
// Verletzungen sind als Fehlerzustand sichtbar. Prozente nur mit Nenner.
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { buildGraph } from '../../factory/core/graph.mjs'
import {
  PROJECTION_STATES, canonicalState, jobStatesFromEvents, projectGraph,
  verifyProjection, percentWithDenominator,
} from '../../factory/core/projection.mjs'

export const required = [
  'core.projection.states_fixed_set',
  'core.projection.event_log_projection_is_single_source',
  'core.projection.invariant_holds_per_event',
  'core.projection.unknown_state_is_visible_error',
  'core.projection.tamper_detected',
  'core.projection.percent_requires_denominator',
]

const baseJobs = [
  { id: 'j1', role: 'editor', state: 'complete', updatedAt: 10 },
  { id: 'j2', role: 'gate', state: 'failed', updatedAt: 20 },
  { id: 'j3', role: 'crosscheck', state: 'running', updatedAt: 30 },
  { id: 'j4', role: 'editor', state: 'blocked', updatedAt: 40 },
]
const baseGraph = () => buildGraph({
  jobs: baseJobs,
  missions: [{ id: 'm1', goal: 'Mission', state: 'active', stageIndex: 1 }],
  threads: [{ id: 't1', title: 'Thread', role: 'orchestrator', messages: [] }],
  deliverables: [{ id: 'd1', jobId: 'j1', status: 'complete' }],
})
const jobEvents = [
  { seq: 1, type: 'job.assigned', jobId: 'j1', payload: { state: 'queued' } },
  { seq: 2, type: 'job.started', jobId: 'j1', payload: { state: 'running' } },
  { seq: 3, type: 'job.completed', jobId: 'j1', payload: { state: 'complete' } },
  { seq: 4, type: 'job.assigned', jobId: 'j2', payload: { state: 'queued' } },
  { seq: 5, type: 'job.failed', jobId: 'j2', payload: { state: 'failed' } },
  { seq: 6, type: 'job.assigned', jobId: 'j3', payload: { state: 'queued' } },
  { seq: 7, type: 'job.started', jobId: 'j3', payload: { state: 'running' } },
  { seq: 8, type: 'job.assigned', jobId: 'j4', payload: { state: 'queued' } },
  { seq: 9, type: 'job.blocked', jobId: 'j4', payload: { state: 'blocked' } },
  { seq: 10, type: 'job.waiting', jobId: 'j4', payload: { state: 'partial' } },
]

test('core.projection.states_fixed_set', () => {
  eq([...PROJECTION_STATES], ['active', 'review', 'waiting', 'blocked', 'failed', 'done', 'idle'])
  eq(canonicalState('running', { role: 'crosscheck' }), 'review')
  eq(canonicalState('running', { role: 'editor' }), 'active')
  eq(canonicalState('queued'), 'waiting')
  eq(canonicalState('complete_with_warnings'), 'done')
  eq(canonicalState('voellig-unbekannt'), null)
})

test('core.projection.event_log_projection_is_single_source', () => {
  const states = jobStatesFromEvents(jobEvents)
  eq(states.get('j1'), 'complete')
  eq(states.get('j2'), 'failed')
  eq(states.get('j3'), 'running')
  eq(states.get('j4'), 'partial')
  const graph = projectGraph(baseGraph(), { jobs: baseJobs, events: jobEvents })
  eq(verifyProjection(graph), { ok: true, errors: [] })
  eq(graph.projection.source, 'event-log')
  eq(graph.projection.total, graph.nodes.length)
  eq(graph.projection.sum, graph.nodes.length)
  const nodeState = Object.fromEntries(graph.nodes.map((node) => [node.id, node.state]))
  eq(nodeState['job:j1'], 'done')
  eq(nodeState['job:j2'], 'failed')
  eq(nodeState['job:j3'], 'review')
  eq(nodeState['job:j4'], 'waiting')
  eq(graph.projection.header.done, 1)
  eq(graph.projection.header.failed, 1)
  eq(graph.projection.header.running, 1)
  eq(graph.projection.header.blocked, 0)
  eq(graph.projection.header.queued, 1)
  eq(graph.projection.header.missionsActive, 1)
  eq(graph.projection.header.threads, 1)
  const jobNodes = graph.nodes.filter((node) => node.type === 'job')
  const count = (state) => jobNodes.filter((node) => node.state === state).length
  eq(graph.projection.header.done, count('done'), 'Kopf = Graph')
  eq(graph.projection.header.failed, count('failed'), 'Kopf = Graph')
  eq(graph.projection.header.running, count('active') + count('review'), 'Kopf = Graph')
  eq(graph.projection.header.blocked, count('blocked'), 'Kopf = Graph')
  eq(graph.projection.header.queued, count('waiting'), 'Kopf = Graph')
})

test('core.projection.invariant_holds_per_event', () => {
  for (let index = 1; index <= jobEvents.length; index += 1) {
    const events = jobEvents.slice(0, index)
    const graph = projectGraph(baseGraph(), { jobs: baseJobs, events })
    const check = verifyProjection(graph)
    ok(check.ok, `Event ${index}: ${JSON.stringify(check.errors)}`)
    const states = graph.projection.states
    for (const state of PROJECTION_STATES) ok(Number.isInteger(states[state]) && states[state] >= 0, `${state} fehlt`)
    eq(PROJECTION_STATES.reduce((sum, state) => sum + states[state], 0), graph.nodes.length)
    for (const node of graph.nodes) ok(PROJECTION_STATES.includes(node.state), `${node.id}: ${node.state}`)
  }
})

test('core.projection.unknown_state_is_visible_error', () => {
  const events = [...jobEvents, { seq: 11, type: 'job.failed', jobId: 'j4', payload: { state: 'total-kaputt' } }]
  const graph = projectGraph(baseGraph(), { jobs: baseJobs, events })
  eq(graph.nodes.find((node) => node.id === 'job:j4').state, 'failed')
  eq(graph.projection.invariant.ok, false)
  eq(graph.projection.errorState.code, 'projection_invalid')
  eq(graph.projection.errorState.violations[0].nodeId, 'job:j4')
  eq(graph.projection.errorState.violations[0].rawState, 'total-kaputt')
  notOk(verifyProjection(graph).ok)
  const direct = projectGraph({
    nodes: [{ type: 'job', id: 'job:x', jobId: 'x', state: 'irgendwas' }], edges: [],
  }, { jobs: [{ id: 'x', role: 'editor', state: 'soundso' }] })
  eq(direct.nodes[0].state, 'failed')
  eq(direct.projection.invariant.ok, false)
})

test('core.projection.tamper_detected', () => {
  const graph = projectGraph(baseGraph(), { jobs: baseJobs, events: jobEvents })
  const tampered = {
    ...graph,
    nodes: graph.nodes.map((node) => (node.id === 'job:j1' ? { ...node, state: 'failed' } : node)),
  }
  const check = verifyProjection(tampered)
  notOk(check.ok)
  ok(check.errors.some((entry) => entry.includes('Zaehler done')))
  ok(check.errors.some((entry) => entry.includes('Kopf failed')))
  const badState = {
    ...graph,
    nodes: graph.nodes.map((node) => (node.id === 'job:j1' ? { ...node, state: 'schwebezustand' } : node)),
  }
  notOk(verifyProjection(badState).ok)
})

test('core.projection.percent_requires_denominator', () => {
  includes(percentWithDenominator(3, 0), 'Nenner fehlt')
  includes(percentWithDenominator(1, 0, 'fertig'), 'Nenner fehlt')
  eq(percentWithDenominator(1, 4), '1/4 (25 %)')
  eq(percentWithDenominator(3, 4, 'fertig'), '3/4 (75 %) fertig')
  notOk(percentWithDenominator(2, Number.NaN).includes('%'))
})
