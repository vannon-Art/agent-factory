// Pflichtfaelle fuer den Ausbau nach unten: Ebenen-Untermenue, Knoten-Fokus,
// ehrliche Lage-Uebersicht, Tooltip-Platzierung und die Verdrahtung in der UI.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes, notOk } from '../helpers/harness.mjs'
import {
  STAGE_FILTERS,
  stageLayerOptions,
  stageNodeMatches,
  stageEdgeVisible,
  stageFilterGraph,
  layerEntrance,
  stageFocusContext,
  relationLabel,
  stageOverview,
  stageTooltipPlacement,
} from '../../factory/app/client/stage-context.mjs'

export const required = [
  'ui.stage_context.layers_only_present_with_counts',
  'ui.stage_context.layer_filter_hides_non_matching',
  'ui.stage_context.layer_entrance_shuffle',
  'ui.stage_context.edge_visible_if_endpoint_matches',
  'ui.stage_context.focus_resolves_real_relations',
  'ui.stage_context.overview_lists_only_open_jobs',
  'ui.stage_context.tooltip_placement_and_sources',
  'ui.stage_context.ui_wires_layers_tooltip_subpanels_wide',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

const graph = {
  nodes: [
    { id: 'mission:m1', type: 'mission', label: 'Mission eins', state: 'active', missionId: 'm1' },
    { id: 'job:j1', type: 'job', label: 'Job eins', state: 'running', jobId: 'j1', missionId: 'm1', role: 'editor' },
    { id: 'role:editor', type: 'role', label: 'Editor', role: 'editor' },
    { id: 'thread:t1', type: 'thread', label: 'Thread eins', threadId: 't1', role: 'editor' },
    { id: 'deliverable:d1', type: 'deliverable', label: 'Lieferung', jobId: 'j1' },
  ],
  edges: [
    { id: 'e1', type: 'mission_job', from: 'mission:m1', to: 'job:j1' },
    { id: 'e2', type: 'job_role', from: 'job:j1', to: 'role:editor' },
    { id: 'e3', type: 'thread_job', from: 'thread:t1', to: 'job:j1' },
    { id: 'e4', type: 'job_deliverable', from: 'job:j1', to: 'deliverable:d1' },
  ],
}
const jobs = [
  { id: 'j1', role: 'editor', goal: 'Bauen', state: 'running', exit: null, missionId: 'm1' },
  { id: 'j2', role: 'main', goal: 'Fertig', state: 'complete' },
  { id: 'j3', role: 'crosscheck', goal: 'Wartet', state: 'blocked' },
]
const missions = [{ id: 'm1', goal: 'Ziel', state: 'active', stageIndex: 2, stage: 'implement' }]
const threads = [{ id: 't1', title: 'Thread eins', role: 'editor', jobIds: ['j1'], messages: [{ id: 'msg1', text: 'Hallo' }] }]

test('ui.stage_context.layers_only_present_with_counts', () => {
  eq(STAGE_FILTERS[0].id, 'all')
  const options = stageLayerOptions(graph)
  eq(options[0], { id: 'all', label: 'Alle', count: 5 })
  eq(options.map((entry) => entry.id), ['all', 'mission', 'job', 'role', 'thread', 'deliverable'])
  eq(options.find((entry) => entry.id === 'job').count, 1)
  eq(stageLayerOptions({ nodes: [graph.nodes[2]], edges: [] }).map((entry) => entry.id), ['all', 'role'])
  eq(stageLayerOptions(null), [{ id: 'all', label: 'Alle', count: 0 }])
})

test('ui.stage_context.layer_filter_hides_non_matching', () => {
  const all = stageFilterGraph(graph, 'all')
  eq(all.nodes.length, graph.nodes.length)
  eq(all.edges.length, graph.edges.length)
  const jobsOnly = stageFilterGraph(graph, 'job')
  eq(jobsOnly.nodes.map((node) => node.type).sort(), ['job', 'role'])
  eq(jobsOnly.edges.map((edge) => edge.type).sort(), ['job_role'])
  const rolesOnly = stageFilterGraph(graph, 'role')
  eq(rolesOnly.nodes.every((node) => node.type === 'role'), true)
  eq(rolesOnly.edges, [])
  const empty = stageFilterGraph(null, 'job')
  eq(empty.nodes, [])
  eq(empty.edges, [])
  const source = read('factory/app/StageGraph.jsx')
  includes(source, 'stageFilterGraph(graph, layer)')
  includes(source, "useState('role')")
  includes(source, 'is-dense')
  includes(read('factory/app/stage-graph.css'), '.stage-graph.is-dense')
})

test('ui.stage_context.layer_entrance_shuffle', () => {
  const plan = layerEntrance('job', 6)
  eq(plan.delays.length, 6)
  eq(new Set(plan.delays).size, 6, 'jede Position bekommt einen eigenen Versatz')
  eq(Math.max(...plan.delays), 5 * 34)
  eq(Math.min(...plan.delays), 0)
  eq(plan, layerEntrance('job', 6), 'deterministisch je Ebene und Anzahl')
  notOk(JSON.stringify(plan.delays) === JSON.stringify(layerEntrance('mob', 6).delays), 'andere Ebene, andere Welle')
  eq(layerEntrance('job', 0).delays, [])
  ok(typeof plan.wave === 'string' && plan.wave.length > 0)
  const graph = read('factory/app/StageGraph.jsx')
  includes(graph, 'layerEntrance(layer, layout.nodes.length)')
  includes(graph, 'data-enter-wave={entrance.wave}')
  includes(graph, 'data-testid="graph-zoom-in"')
  includes(graph, 'setZoom(1)')
  includes(read('factory/app/stage-graph-motion.css'), 'layer-enter-wave')
})

test('ui.stage_context.edge_visible_if_endpoint_matches', () => {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]))
  ok(stageNodeMatches(byId.get('role:editor'), 'all'))
  ok(stageNodeMatches(byId.get('role:editor'), 'role'))
  ok(!stageNodeMatches(byId.get('job:j1'), 'role'))
  ok(stageEdgeVisible(graph.edges[1], byId, 'all'))
  ok(stageEdgeVisible(graph.edges[1], byId, 'role'))
  ok(!stageEdgeVisible(graph.edges[0], byId, 'role'))
  ok(stageEdgeVisible(graph.edges[0], byId, 'mission'))
  ok(!stageEdgeVisible(graph.edges[0], null, 'mission'))
})

test('ui.stage_context.focus_resolves_real_relations', () => {
  eq(stageFocusContext({ nodeId: 'fehlt', graph, jobs }), null)
  const focus = stageFocusContext({ nodeId: 'job:j1', graph, jobs, threads, missions })
  eq(focus.node.typeLabel, 'Job')
  eq(focus.job.id, 'j1')
  eq(focus.job.goal, 'Bauen')
  eq(focus.mission.id, 'm1')
  eq(focus.mission.stageLabel, 'Etappe 3/7 · Umsetzung')
  eq(relationLabel({ edgeLabel: 'Mission → Job', direction: 'out' }), 'Mission → Job')
  eq(relationLabel({ edgeLabel: 'Beziehung', direction: 'in' }), '← Beziehung')
  eq(relationLabel(null), '')
  eq(focus.thread.id, 't1')
  eq(focus.thread.messages, 1)
  eq(focus.relations.length, 4)
  eq(focus.relations.map((entry) => entry.direction).sort(), ['in', 'in', 'out', 'out'])
  const roleFocus = stageFocusContext({ role: 'editor', graph, jobs, threads, missions })
  eq(roleFocus.node.id, 'role:editor')
  eq(roleFocus.job.id, 'j1')
  eq(roleFocus.relations.length, 1)
  ok(roleFocus.relations[0].direction === 'in')
  const ghost = stageFocusContext({ role: 'neu', graph, jobs, threads, missions })
  eq(ghost.node.id, 'role:neu')
  eq(ghost.node.type, 'role')
  eq(ghost.relations.length, 0)
})

test('ui.stage_context.overview_lists_only_open_jobs', () => {
  const overview = stageOverview({ jobs, threads, missions, activeThreadId: 't1' })
  eq(overview.activeThread.id, 't1')
  eq(overview.activeThread.messages, 1)
  eq(overview.activeThread.lastText, 'Hallo')
  eq(overview.openJobs.map((job) => job.id), ['j1', 'j3'])
  eq(overview.missions.length, 1)
  eq(overview.missions[0].stateLabel, 'aktiv')
  eq(overview.missions[0].stageLabel, 'Etappe 3/7 · Umsetzung')
  const empty = stageOverview({})
  eq(empty.activeThread, null)
  eq(empty.openJobs, [])
  eq(empty.missions, [])
})

test('ui.stage_context.tooltip_placement_and_sources', () => {
  eq(stageTooltipPlacement({ x: 900, y: 100 }, 1000, 620), { horizontal: 'left', vertical: 'below' })
  eq(stageTooltipPlacement({ x: 150, y: 500 }, 1000, 620), { horizontal: 'right', vertical: 'above' })
  eq(stageTooltipPlacement({ x: 500, y: 310 }, 1000, 620), { horizontal: 'center', vertical: 'above' })
  eq(stageTooltipPlacement(null), { horizontal: 'center', vertical: 'above' })
  const tooltip = read('factory/app/StageTooltip.jsx')
  includes(tooltip, 'stageFocusContext(')
  includes(tooltip, 'stageTooltipPlacement(')
  includes(tooltip, 'role="tooltip"')
  includes(tooltip, 'data-tip-node')
  const context = read('factory/app/client/stage-context.mjs')
  notOk(context.includes('Math.random'), 'Keine erfundenen Werte im Kontext')
})

test('ui.stage_context.ui_wires_layers_tooltip_subpanels_wide', () => {
  const stageGraph = read('factory/app/StageGraph.jsx')
  includes(stageGraph, 'stage-graph-toolbar')
  includes(stageGraph, 'stageLayerOptions(graph)')
  includes(stageGraph, 'stageEdgeVisible(edge, nodesById, layer)')
  includes(stageGraph, 'stageNodeMatches(node, layer)')
  includes(stageGraph, '<StageTooltip')
  includes(stageGraph, 'selectedNodeId')
  includes(stageGraph, 'onSelectNode')
  const nodes = read('factory/app/StageNodes.jsx')
  includes(nodes, 'role="button"')
  includes(nodes, 'tabIndex={0}')
  includes(nodes, 'onKeyDown')
  includes(nodes, 'onMouseEnter')
  includes(nodes, 'dimmed')
  includes(nodes, 'selected')
  const subpanels = read('factory/app/StageSubpanels.jsx')
  includes(subpanels, 'role="tablist"')
  includes(subpanels, 'Kontext')
  includes(subpanels, 'Ereignisse')
  includes(subpanels, 'Verlauf')
  includes(subpanels, 'stageFocusContext(')
  includes(subpanels, 'stageOverview(')
  includes(subpanels, '<EventStream')
  includes(subpanels, '<MissionHistory')
  includes(subpanels, 'aria-controls')
  const column = read('factory/app/StageColumn.jsx')
  includes(column, '<GameStage')
  includes(column, '<StageSubpanels')
  includes(column, '<StageDetail')
  includes(column, 'is-wide')
  const gameStage = read('factory/app/GameStage.jsx')
  includes(gameStage, 'stage-view-toggle')
  includes(gameStage, 'onToggleWide')
  const app = read('factory/app/App.jsx')
  includes(app, '<StageColumn')
  const stream = read('factory/app/EventStream.jsx')
  includes(stream, 'showHistory = true')
  includes(stream, 'showHistory ? <MissionHistory')
  const css = read('factory/app/stage-deck.css')
  includes(css, '.stage-node-tip')
  includes(css, '.stage-subpanels')
  includes(css, '.stage-graph-toolbar')
  includes(css, '.stage-column.is-wide')
  includes(css, 'prefers-reduced-motion: reduce')
})
