// Pflichtfaelle fuer die reine Graph-Projektion: leer, gefuellt, deterministisch,
// dedupliziert, nur echte Daten und stabile Labels/IDs.
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { buildGraph, GRAPH_NODE_TYPES, GRAPH_EDGE_TYPES } from '../../factory/core/graph.mjs'

export const required = [
  'core.graph.empty',
  'core.graph.filled_projection',
  'core.graph.deterministic_and_dedup',
  'core.graph.real_data_only',
  'core.graph.deliverable_from_jobs',
  'core.graph.label_clip',
  'core.graph.retry_attempt_visible',
]

const FIXTURE = Object.freeze({
  missions: [{ id: 'm1', goal: 'Mission eins', state: 'active' }],
  jobs: [
    { id: 'j2', state: 'queued', role: 'editor', goal: 'Zweiter Job', missionId: 'm1', stage: 'build' },
    { id: 'j1', state: 'complete', role: 'editor', goal: 'Erster Job', missionId: 'm1', stage: 'plan',
      deliverable: { id: 'd1', summary: 'Bericht fertig', files: ['a.txt'] } },
    { id: 'j3', state: 'failed', role: 'reviewer', goal: 'Review', missionId: null, stage: null },
  ],
  threads: [
    { id: 't1', title: 'Thread eins', role: 'editor', messages: [
      { id: 'msg1', jobId: 'j1' }, { id: 'msg2', jobId: 'j1' }, { id: 'msg3', jobId: 'missing-job' },
    ] },
  ],
  deliverables: [
    { id: 'd1', jobId: 'j1', summary: 'Bericht fertig' },
    { id: 'd-orphan', jobId: 'missing', summary: '' },
  ],
})

const cloneFixture = () => JSON.parse(JSON.stringify(FIXTURE))

test('core.graph.empty', () => {
  const empty = buildGraph({})
  eq(empty.nodes, [])
  eq(empty.edges, [])
  eq(empty.counts, { nodes: 0, edges: 0 })
  const arrays = buildGraph({ jobs: [], missions: [], threads: [], deliverables: [] })
  eq(arrays.nodes, [])
  eq(arrays.edges, [])
  eq(arrays.counts, { nodes: 0, edges: 0 })
})

test('core.graph.filled_projection', () => {
  const graph = buildGraph(cloneFixture())
  eq(graph.nodes.map((node) => node.id), [
    'deliverable:d-orphan', 'deliverable:d1', 'job:j1', 'job:j2', 'job:j3',
    'mission:m1', 'role:editor', 'role:reviewer', 'thread:t1',
  ])
  eq(graph.counts, { nodes: 9, edges: 7 })
  eq(graph.edges.map((edge) => edge.id), [
    'job_deliverable:job:j1->deliverable:d1',
    'job_role:job:j1->role:editor',
    'job_role:job:j2->role:editor',
    'job_role:job:j3->role:reviewer',
    'mission_job:mission:m1->job:j1',
    'mission_job:mission:m1->job:j2',
    'thread_job:thread:t1->job:j1',
  ])
  const keys = ['id', 'type', 'label', 'state', 'role', 'missionId', 'jobId', 'threadId']
  for (const node of graph.nodes) eq(Object.keys(node), keys)
  const byId = new Map(graph.nodes.map((node) => [node.id, node]))
  eq(byId.get('mission:m1').label, 'Mission eins')
  eq(byId.get('mission:m1').state, 'active')
  eq(byId.get('mission:m1').missionId, 'm1')
  eq(byId.get('job:j1').label, 'Erster Job')
  eq(byId.get('job:j1').role, 'editor')
  eq(byId.get('job:j1').state, 'complete')
  eq(byId.get('job:j1').jobId, 'j1')
  eq(byId.get('role:editor').label, 'editor')
  eq(byId.get('role:editor').state, null)
  eq(byId.get('thread:t1').label, 'Thread eins')
  eq(byId.get('thread:t1').threadId, 't1')
  eq(byId.get('deliverable:d1').label, 'Bericht fertig')
  eq(byId.get('deliverable:d1').jobId, 'j1')
  eq(byId.get('deliverable:d-orphan').label, 'Lieferung d-orphan')
  const edges = new Map(graph.edges.map((edge) => [edge.id, edge]))
  eq(edges.get('mission_job:mission:m1->job:j1').type, 'mission_job')
  eq(edges.get('job_role:job:j1->role:editor').type, 'job_role')
  eq(edges.get('thread_job:thread:t1->job:j1').type, 'thread_job')
  eq(edges.get('job_deliverable:job:j1->deliverable:d1').type, 'job_deliverable')
  for (const edge of graph.edges) {
    ok(Object.keys(edge).sort().join(',') === 'from,id,label,to,type')
    ok(byId.has(edge.from) && byId.has(edge.to))
  }
})

test('core.graph.deterministic_and_dedup', () => {
  const base = buildGraph(cloneFixture())
  const shuffled = cloneFixture()
  shuffled.jobs.reverse()
  shuffled.missions.push({ ...shuffled.missions[0] })
  shuffled.jobs.push({ ...shuffled.jobs[0] })
  shuffled.threads.push({ ...shuffled.threads[0] })
  shuffled.deliverables.push({ ...shuffled.deliverables[0] })
  eq(buildGraph(shuffled), base)
  eq(buildGraph(cloneFixture()), base)
  const first = buildGraph(cloneFixture())
  first.nodes.push({ id: 'x' })
  const second = buildGraph(cloneFixture())
  eq(second.counts, { nodes: 9, edges: 7 })
  notOk(second.nodes.some((node) => node.id === 'x'))
})

test('core.graph.real_data_only', () => {
  const graph = buildGraph({
    jobs: [
      { id: 'j1', role: 'editor', goal: 'Ohne Mission', missionId: 'fehlt' },
      { id: '', role: 'editor', goal: 'Ohne ID' },
      null,
    ],
    missions: [{ id: 'm1', goal: 'Echt' }],
    threads: [{ id: 't1', title: 'T', messages: [{ jobId: 'fehlt' }, null, { jobId: '' }] }],
    deliverables: [{ id: '', jobId: 'j1' }, { id: 'd1', jobId: 'j1' }],
  })
  notOk(graph.nodes.some((node) => node.type === 'mission' && node.missionId === 'fehlt'))
  notOk(graph.nodes.some((node) => node.id.includes('fehlt')))
  notOk(graph.edges.some((edge) => edge.type === 'mission_job'))
  notOk(graph.edges.some((edge) => edge.type === 'thread_job'))
  eq(graph.edges.map((edge) => edge.type), ['job_deliverable', 'job_role'])
  for (const node of graph.nodes) includes(GRAPH_NODE_TYPES, node.type)
  for (const edge of graph.edges) includes(GRAPH_EDGE_TYPES, edge.type)
  eq(new Set(graph.nodes.map((node) => node.id)).size, graph.nodes.length)
  eq(new Set(graph.edges.map((edge) => edge.id)).size, graph.edges.length)
})

test('core.graph.deliverable_from_jobs', () => {
  const graph = buildGraph({
    jobs: [{ id: 'j1', role: 'editor', goal: 'Mit Lieferung', deliverable: { id: 'd1', summary: 'Fertig' } }],
    missions: [],
    threads: [],
  })
  ok(graph.nodes.some((node) => node.id === 'deliverable:d1' && node.jobId === 'j1'))
  ok(graph.edges.some((edge) => edge.id === 'job_deliverable:job:j1->deliverable:d1'))
  eq(graph.counts.edges, 2)
  const explicit = buildGraph({
    jobs: [{ id: 'j1', role: 'editor', goal: 'Mit Lieferung', deliverable: { id: 'd-from-job' } }],
    deliverables: [{ id: 'd-explicit', jobId: 'j1' }],
  })
  ok(explicit.nodes.some((node) => node.id === 'deliverable:d-explicit'))
  notOk(explicit.nodes.some((node) => node.id === 'deliverable:d-from-job'))
})

test('core.graph.retry_attempt_visible', () => {
  const graph = buildGraph({
    missions: [{ id: 'm1', goal: 'Mission', state: 'active' }],
    jobs: [
      { id: 'j1', role: 'orchestrator', goal: 'Stufe plan', missionId: 'm1', stage: 'plan', state: 'failed', generation: 1 },
      { id: 'j2', role: 'orchestrator', goal: 'Stufe plan', missionId: 'm1', stage: 'plan', state: 'queued', generation: 2, replacesJobId: 'j1' },
    ],
  })
  const first = graph.nodes.find((node) => node.id === 'job:j1')
  const retry = graph.nodes.find((node) => node.id === 'job:j2')
  eq(first.label, 'Stufe plan')
  eq(retry.label, 'Versuch 2 · Stufe plan')
  ok(graph.edges.some((edge) => edge.id === 'mission_job:mission:m1->job:j2'))
})

test('core.graph.label_clip', () => {
  const long = 'A'.repeat(180)
  const graph = buildGraph({
    jobs: [{ id: 'j1', role: 'editor', goal: long }],
    missions: [{ id: 'm1', goal: long }],
  })
  const mission = graph.nodes.find((node) => node.id === 'mission:m1')
  const job = graph.nodes.find((node) => node.id === 'job:j1')
  eq(mission.label.length, 80)
  eq(job.label.length, 80)
  ok(mission.label.endsWith('…'))
  eq(buildGraph({ jobs: [{ id: 'j1', role: 'editor', goal: '  kurz  ' }] }).nodes.find((n) => n.id === 'job:j1').label, 'kurz')
})
