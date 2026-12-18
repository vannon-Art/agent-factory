// SSE-Refresh-Koaleszenz, Routine-Events im Store, Graph-Snapshot und Graph-API.
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import { createRefreshCoalescer } from '../../factory/app/client/sse.mjs'
import { createUiState, applySnapshot, applyEvent } from '../../factory/app/client/store.mjs'
import { createApiClient } from '../../factory/app/client/api.mjs'

export const required = [
  'ui.stream.coalesce_single_trailing',
  'ui.stream.coalesce_many_events_one_trailing',
  'ui.stream.coalesce_error_does_not_break',
  'ui.stream.coalesce_cancel_blocks_trailing',
  'ui.stream.evolution_events_no_skip',
  'ui.stream.catalog_neutral_events_no_skip',
  'ui.stream.snapshot_graph_preserved',
  'ui.stream.api_get_graph',
]

const ROUTINE_TYPES = [
  'evolution.routine.queued',
  'evolution.routine.completed',
  'evolution.routine.failed',
  'evolution.block.generated',
  'evolution.intent.updated',
  'evolution.model.changed',
]

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

test('ui.stream.coalesce_single_trailing', async () => {
  const gates = []
  let calls = 0
  const coalescer = createRefreshCoalescer(() => {
    calls += 1
    const gate = deferred()
    gates.push(gate)
    return gate.promise
  })
  const first = coalescer.trigger()
  eq(calls, 1)
  eq(coalescer.running, true)
  const second = coalescer.trigger()
  eq(calls, 1, 'waehrend des Laufs startet kein zweiter Refresh')
  eq(coalescer.queued, true)
  gates[0].resolve()
  await tick()
  eq(calls, 2, 'genau ein nachlaufender Refresh')
  eq(gates.length, 2)
  gates[1].resolve()
  await first
  await second
  eq(calls, 2)
  eq(coalescer.running, false)
  eq(coalescer.queued, false)
})

test('ui.stream.coalesce_many_events_one_trailing', async () => {
  let calls = 0
  const gates = []
  const coalescer = createRefreshCoalescer(() => {
    calls += 1
    const gate = deferred()
    gates.push(gate)
    return gate.promise
  })
  const current = coalescer.trigger()
  for (let index = 0; index < 10; index += 1) coalescer.trigger()
  eq(calls, 1)
  eq(coalescer.queued, true)
  gates[0].resolve()
  await tick()
  eq(calls, 2, 'zehn Replay-Ereignisse ergeben nur einen Trailing-Refresh')
  gates[1].resolve()
  await current
  eq(calls, 2)
})

test('ui.stream.coalesce_error_does_not_break', async () => {
  let calls = 0
  const coalescer = createRefreshCoalescer(async () => {
    calls += 1
    if (calls === 1) throw new Error('refresh kaputt')
  })
  await coalescer.trigger()
  eq(calls, 1)
  eq(coalescer.running, false)
  await coalescer.trigger()
  eq(calls, 2)
  ok(typeof coalescer.cancel === 'function')
})

test('ui.stream.coalesce_cancel_blocks_trailing', async () => {
  const gates = []
  let calls = 0
  const coalescer = createRefreshCoalescer(() => {
    calls += 1
    const gate = deferred()
    gates.push(gate)
    return gate.promise
  })
  const current = coalescer.trigger()
  coalescer.trigger()
  coalescer.cancel()
  gates[0].resolve()
  await current
  eq(calls, 1, 'cancel verhindert den Trailing-Refresh')
  coalescer.trigger()
  eq(calls, 1, 'nach cancel startet kein neuer Refresh')
  eq(coalescer.queued, false)
})

test('ui.stream.evolution_events_no_skip', () => {
  let state = { ...createUiState(), lastSeq: 100 }
  ROUTINE_TYPES.forEach((type, index) => {
    const payload = { runId: `run-${index}`, status: index === 2 ? 'failed' : 'complete' }
    state = applyEvent(state, { seq: 101 + index, type, at: 5000 + index, payload })
  })
  eq(state.skipped, 0, 'Routine-Events duerfen nicht als unbekannt gezaehlt werden')
  eq(state.lastSeq, 106)
  eq(state.events.length, ROUTINE_TYPES.length)
  eq(state.lastEvent.type, ROUTINE_TYPES[ROUTINE_TYPES.length - 1])
  eq(state.lastRoutineEvent.type, 'evolution.model.changed')
  eq(state.lastRoutineEvent.seq, 106)
  eq(state.lastRoutineEvent.payload.runId, 'run-5')
  eq(state.jobs, {})
  eq(state.threads, [])
  eq(state.loot, {})
})

test('ui.stream.catalog_neutral_events_no_skip', () => {
  let state = createUiState()
  state = applyEvent(state, { seq: 1, type: 'provider.resolved', payload: { providerId: 'agnes' } })
  state = applyEvent(state, { seq: 2, type: 'skill.activated', payload: { skillId: 'diff-guard' } })
  eq(state.skipped, 0)
  eq(state.lastEvent.type, 'skill.activated')
  eq(state.events.length, 2)
  const unknown = applyEvent(state, { seq: 3, type: 'ambient.decor', payload: {} })
  eq(unknown.skipped, 1, 'wirklich unbekannte Ereignisse bleiben ehrlich gezaehlt')
  const gap = applyEvent(state, { seq: 5, type: 'evolution.routine.queued', payload: { runId: 'r' } })
  eq(gap.needsResync, true)
  eq(gap.lastSeq, 2)
})

test('ui.stream.snapshot_graph_preserved', () => {
  const graph = {
    nodes: [
      { id: 'job:j1', type: 'job', label: 'Job j1', state: 'complete' },
      { id: 'role:editor', type: 'role', label: 'editor' },
    ],
    edges: [{ id: 'job_role:j1:editor', from: 'job:j1', to: 'role:editor', type: 'job_role' }],
    counts: { nodes: 2, edges: 1 },
  }
  const state = applySnapshot({ ...createUiState(), lastSeq: 3 }, { lastSeq: 3, jobs: [], deliverables: [], progression: [], graph })
  eq(state.graph, graph)
  eq(state.lastRoutineEvent, null)
  const noGraph = applySnapshot(createUiState(), { lastSeq: 0, jobs: [], deliverables: [], progression: [] })
  eq(noGraph.graph, null)
  const badGraph = applySnapshot(createUiState(), { lastSeq: 0, jobs: [], graph: 'kaputt' })
  eq(badGraph.graph, null)
  notOk(noGraph.graph)
})

test('ui.stream.api_get_graph', async () => {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, init })
    if (url.includes('/api/graph') && !url.includes('fehlt')) {
      return new Response(JSON.stringify({ graph: { nodes: [], edges: [], counts: { nodes: 0, edges: 0 } } }), {
        status: 200, headers: { 'content-type': 'application/json' },
      })
    }
    return new Response(JSON.stringify({ error: 'nicht gefunden', code: 'not_found' }), {
      status: 404, headers: { 'content-type': 'application/json' },
    })
  }
  const api = createApiClient({ fetchImpl, baseUrl: 'http://127.0.0.1:7717', token: 'secret-token' })
  const out = await api.getGraph('alpha')
  eq(calls[0].url, 'http://127.0.0.1:7717/api/graph?workspace=alpha')
  eq(calls[0].init.method, 'GET')
  eq(calls[0].init.headers.authorization, 'Bearer secret-token')
  eq(out.graph.counts, { nodes: 0, edges: 0 })
  await api.getGraph()
  eq(calls[1].url, 'http://127.0.0.1:7717/api/graph')
  let error = null
  try { await api.getGraph('fehlt') } catch (caught) { error = caught }
  ok(error)
  eq(error.status, 404)
  eq(error.code, 'not_found')
})
