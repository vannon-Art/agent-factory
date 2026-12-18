// Pflichtfaelle fuer die Graph-UI-Helfer: ehrliche Normalisierung, Zaehlung,
// Selektoren, Labels und deterministisches Layout ohne erfundene Knoten.
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import {
  normalizeGraph,
  graphCounts,
  graphNodes,
  graphEdges,
  graphTypeCounts,
  graphSummary,
  nodeDetail,
  nodeTypeLabel,
  edgeTypeLabel,
  layoutGraph,
} from '../../factory/app/client/graph.mjs'

export const required = [
  'ui.graph.normalize_empty_and_invalid',
  'ui.graph.normalize_nodes_and_edges',
  'ui.graph.counts_and_summary',
  'ui.graph.selectors_by_type',
  'ui.graph.labels_and_details',
  'ui.graph.layout_deterministic',
  'ui.graph.no_invented_data',
]

const GRAPH = {
  counts: { nodes: 99, edges: 99 },
  nodes: [
    { id: 'j2', type: 'job', label: 'Job zwei', state: 'queued', role: 'editor', missionId: 'm1' },
    { id: 'j1', type: 'job', label: 'Job eins', state: 'complete', role: 'editor', missionId: 'm1' },
    { id: 'm1', type: 'mission', label: 'Mission eins', state: 'active' },
    { id: 'r1', type: 'role', label: 'Editor', role: 'editor' },
    { id: 't1', type: 'thread', label: 'Thread eins', threadId: 't1' },
    { id: 'd1', type: 'deliverable', label: 'Lieferung eins', jobId: 'j1' },
    { id: 'm1', type: 'mission', label: 'Doppelter Knoten' },
    { id: 'x1', type: 'planet', label: 'Unbekannter Typ' },
    { id: '  ', type: 'job', label: 'Ohne ID' },
    { id: 'j3', type: 'job' },
    null,
    'kaputt',
  ],
  edges: [
    { id: 'e1', from: 'm1', to: 'j1', type: 'mission_job', label: 'Mission startet Job' },
    { from: 'j1', to: 'r1', type: 'job_role' },
    { id: 'e3', from: 't1', to: 'j2', type: 'thread_job' },
    { id: 'e4', from: 'j1', to: 'd1', type: 'job_deliverable' },
    { from: 'm1', to: 'j2' },
    { id: 'self', from: 'j1', to: 'j1', type: 'job_role' },
    { id: 'dangling', from: 'm1', to: 'fehlt', type: 'mission_job' },
    { id: 'e1', from: 'm1', to: 'j2', type: 'mission_job', label: 'Doppelte Kante' },
    null,
  ],
}

test('ui.graph.normalize_empty_and_invalid', () => {
  const empty = normalizeGraph(null)
  eq(empty.nodes, [])
  eq(empty.edges, [])
  eq(empty.counts, { nodes: 0, edges: 0 })
  eq(normalizeGraph(undefined).counts, { nodes: 0, edges: 0 })
  eq(normalizeGraph('kaputt').nodes, [])
  eq(normalizeGraph({ nodes: 'keine liste', edges: 7 }).edges, [])
  eq(normalizeGraph({ nodes: [null, 3, {}], edges: [null, {}] }).counts, { nodes: 0, edges: 0 })
  const wrapped = normalizeGraph({ graph: { nodes: [{ id: 'a', type: 'job' }] } })
  eq(wrapped.nodes.length, 1)
})

test('ui.graph.normalize_nodes_and_edges', () => {
  const view = normalizeGraph(GRAPH)
  eq(view.nodes.map((node) => `${node.type}:${node.id}`), [
    'mission:m1', 'job:j1', 'job:j2', 'job:j3', 'role:r1', 'thread:t1', 'deliverable:d1',
  ])
  eq(view.nodes[0].label, 'Mission eins', 'erster Knoten gewinnt bei doppelter ID')
  eq(view.nodes[3].label, 'j3', 'fehlendes Label faellt auf die ID zurueck')
  eq(view.nodes[2].state, 'queued')
  eq(view.nodes[0].role, null)
  eq(view.edges.map((edge) => edge.id), ['e1', 'job_role:j1->r1', 'e3', 'e4', 'relation:m1->j2'])
  eq(view.edges[0].label, 'Mission startet Job')
  eq(view.edges[1].label, 'Job → Rolle', 'fehlendes Kantenlabel wird aus dem Typ abgeleitet')
  eq(view.edges[2].from, 't1')
  eq(view.edges[2].to, 'j2')
  eq(view.edges[2].type, 'thread_job')
  eq(view.edges[3].type, 'job_deliverable')
  eq(view.edges[4].from, 'm1')
  eq(view.edges[4].to, 'j2')
  eq(view.edges[4].type, 'relation', 'fehlender Kantentyp wird als Beziehung gefuehrt')
  eq(view.edges[4].label, 'Beziehung')
  notOk(view.edges.some((edge) => edge.id === 'self'))
  notOk(view.edges.some((edge) => edge.id === 'dangling'))
  notOk(view.edges.some((edge) => edge.to === 'fehlt'))
  const direct = normalizeGraph({ graph: GRAPH })
  eq(direct, view)
})

test('ui.graph.counts_and_summary', () => {
  const view = normalizeGraph(GRAPH)
  eq(view.counts, { nodes: 7, edges: 5 })
  eq(graphCounts(GRAPH), { nodes: 7, edges: 5 })
  eq(graphCounts(null), { nodes: 0, edges: 0 })
  eq(graphSummary(null), 'Noch keine Graph-Daten.')
  eq(graphSummary({ nodes: [], edges: [] }), 'Noch keine Graph-Daten.')
  eq(graphSummary({ nodes: [{ id: 'j1', type: 'job' }] }), '1 Knoten · 0 Kanten')
  eq(graphSummary({ nodes: [{ id: 'j1', type: 'job' }], edges: [{ id: 'e1', from: 'j1', to: 'j1' }] }), '1 Knoten · 0 Kanten')
  const oneEdge = {
    nodes: [{ id: 'm1', type: 'mission' }, { id: 'j1', type: 'job' }],
    edges: [{ id: 'e1', from: 'm1', to: 'j1', type: 'mission_job' }],
  }
  eq(graphSummary(oneEdge), '2 Knoten · 1 Kante')
  eq(graphSummary(view), '7 Knoten · 5 Kanten')
})

test('ui.graph.selectors_by_type', () => {
  eq(graphNodes(GRAPH).length, 7)
  eq(graphNodes(GRAPH, 'job').map((node) => node.id), ['j1', 'j2', 'j3'])
  eq(graphNodes(GRAPH, 'JOB').length, 3)
  eq(graphNodes(GRAPH, 'mission').length, 1)
  eq(graphNodes(GRAPH, 'planet'), [])
  eq(graphNodes(null), [])
  eq(graphEdges(GRAPH).length, 5)
  eq(graphEdges(GRAPH, 'mission_job').map((edge) => edge.id), ['e1'])
  eq(graphEdges(GRAPH, 'JOB_ROLE').map((edge) => edge.id), ['job_role:j1->r1'])
  eq(graphEdges(GRAPH, 'fehlt'), [])
  eq(graphEdges(null), [])
  eq(graphNodes(null).length, 0, 'null liefert keine erfundenen Knoten')
  eq(graphTypeCounts(GRAPH), [
    { type: 'mission', label: 'Mission', count: 1 },
    { type: 'job', label: 'Job', count: 3 },
    { type: 'role', label: 'Rolle', count: 1 },
    { type: 'thread', label: 'Thread', count: 1 },
    { type: 'deliverable', label: 'Lieferung', count: 1 },
  ])
  eq(graphTypeCounts(null), [])
})

test('ui.graph.labels_and_details', () => {
  eq(nodeTypeLabel('job'), 'Job')
  eq(nodeTypeLabel('ROLE'), 'Rolle')
  eq(nodeTypeLabel('planet'), 'planet')
  eq(nodeTypeLabel(''), 'unbekannt')
  eq(edgeTypeLabel('job_role'), 'Job → Rolle')
  eq(edgeTypeLabel('relation'), 'Beziehung')
  eq(edgeTypeLabel('custom'), 'custom')
  eq(edgeTypeLabel(''), 'unbekannt')
  eq(nodeDetail({ state: 'failed', role: 'editor', missionId: 'm1', jobId: 'j1', threadId: 't1' }),
    'failed · Rolle editor · Mission m1 · Job j1 · Thread t1')
  eq(nodeDetail({}), '')
  eq(nodeDetail(null), '')
})

test('ui.graph.layout_deterministic', () => {
  const view = normalizeGraph(GRAPH)
  const a = layoutGraph(GRAPH)
  const b = layoutGraph({ nodes: [...view.nodes].reverse(), edges: [...view.edges].reverse() })
  eq(a, b, 'Reihenfolge der Eingabe darf das Layout nicht veraendern')
  eq(a.counts, { nodes: 7, edges: 5 })
  const byId = new Map(a.nodes.map((node) => [node.id, node]))
  eq(byId.get('m1').column, 0)
  eq(byId.get('t1').column, 0)
  eq(byId.get('j1').column, 1)
  eq(byId.get('r1').column, 2)
  eq(byId.get('d1').column, 2)
  eq(byId.get('j1').x, 340)
  eq(byId.get('m1').x, 90)
  eq(byId.get('r1').x, 590)
  eq(byId.get('j1').y, 70)
  ok(byId.get('j2').y > byId.get('j1').y)
  ok(byId.get('j3').y > byId.get('j2').y)
  ok(byId.get('t1').y > byId.get('m1').y, 'Thread liegt in derselben Spalte unter der Mission')
  eq(a.width, 680)
  eq(a.height, 70 * 2 + 2 * 78)
  ok(a.width >= 520 && a.height >= 220)
  const empty = layoutGraph(null)
  eq(empty.nodes, [])
  eq(empty.edges, [])
  eq(empty.width, 680)
  eq(empty.height, 220)
  eq(empty.counts, { nodes: 0, edges: 0 })
  includes(a.nodes.map((node) => node.id), 'j1')
  notOk(a.nodes.some((node) => node.id === 'erfunden'))
})

test('ui.graph.no_invented_data', () => {
  const source = { nodes: [{ id: 'j1', type: 'job', label: 'Nur ein Job' }], edges: [], counts: { nodes: 50, edges: 50 } }
  const view = normalizeGraph(source)
  eq(view.nodes.length, 1)
  eq(view.edges.length, 0)
  eq(view.counts, { nodes: 1, edges: 0 })
  eq(graphSummary(source), '1 Knoten · 0 Kanten')
  const layout = layoutGraph(source)
  eq(layout.nodes.length, 1)
  eq(layout.edges.length, 0)
  ok(layout.nodes[0].label === 'Nur ein Job')
})
