// Pflichtfaelle fuer die stabile Buehnen-Geometrie und die Feder: feste Slots,
// stabile Kanten-Seeds, Geburt am Elternknoten, gedaempftes Einlaufen, WebGL-Farben.
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import { STAGE_VIEW, buildEdgeShape, buildStageLayout, stableSeed } from '../../factory/app/client/stage-graph.mjs'
import { createMotion, positionsOf, reshapeEdges, retarget, stepMotion } from '../../factory/app/client/stage-motion.mjs'
import { stageEdgeColor } from '../../factory/app/client/stage-webgl.mjs'

export const required = [
  'ui.stage_motion.layout_slots_stable',
  'ui.stage_motion.layout_height_fixed',
  'ui.stage_motion.edge_seed_independent_of_order',
  'ui.stage_motion.retarget_new_node_spawns_at_parent',
  'ui.stage_motion.retarget_chain_spawns_at_known_ancestor',
  'ui.stage_motion.step_converges_without_jump',
  'ui.stage_motion.reshape_keeps_seed_and_moves_curve',
  'ui.stage_motion.webgl_state_colors',
]

const baseNodes = () => ([
  { id: 'mission:m1', type: 'mission', label: 'Mission eins', state: 'active' },
  { id: 'job:j1', type: 'job', label: 'Job eins', state: 'running', role: 'editor', missionId: 'm1' },
  { id: 'thread:t1', type: 'thread', label: 'Thread eins', threadId: 't1', role: 'editor' },
  { id: 'role:editor', type: 'role', label: 'Editor', role: 'editor' },
  { id: 'role:main', type: 'role', label: 'Main', role: 'main' },
])

const baseEdges = () => ([
  { id: 'e-mj1', from: 'mission:m1', to: 'job:j1', type: 'mission_job' },
  { id: 'e-jr1', from: 'job:j1', to: 'role:editor', type: 'job_role' },
  { id: 'e-tj1', from: 'thread:t1', to: 'job:j1', type: 'thread_job' },
])

const graphOf = (extraNodes = [], extraEdges = []) => ({
  nodes: [...baseNodes(), ...extraNodes],
  edges: [...baseEdges(), ...extraEdges],
})

test('ui.stage_motion.layout_slots_stable', () => {
  const first = buildStageLayout(graphOf(), { baseRoles: ['editor', 'main', 'crosscheck'], slots: {} })
  const firstPos = new Map(first.nodes.map((node) => [node.id, `${node.x}:${node.y}`]))
  const extraNodes = [
    { id: 'job:j2', type: 'job', label: 'Job zwei', state: 'queued', role: 'editor', missionId: 'm1' },
    { id: 'role:a', type: 'role', label: 'Rolle A', role: 'a' },
    { id: 'deliverable:d1', type: 'deliverable', label: 'Beute', jobId: 'j2' },
  ]
  const extraEdges = [
    { id: 'e-mj2', from: 'mission:m1', to: 'job:j2', type: 'mission_job' },
    { id: 'e-jd2', from: 'job:j2', to: 'deliverable:d1', type: 'job_deliverable' },
  ]
  const second = buildStageLayout(graphOf(extraNodes, extraEdges), { baseRoles: ['editor', 'main', 'crosscheck'], slots: first.slots })
  for (const [id, pos] of firstPos) {
    const node = second.nodes.find((entry) => entry.id === id)
    ok(node, `Knoten ${id} bleibt vorhanden`)
    eq(`${node.x}:${node.y}`, pos, `Knoten ${id} bleibt auf seinem Slot`)
  }
  const gridSlots = second.nodes.filter((node) => node.ring === 'grid').map((node) => `${node.x}:${node.y}`)
  eq(new Set(gridSlots).size, gridSlots.length, 'keine zwei Detailknoten teilen sich einen Slot')
  eq(first.slots.roles.editor, second.slots.roles.editor)
  eq(first.nodes.find((n) => n.id === 'role:editor').x, second.nodes.find((n) => n.id === 'role:editor').x)
})

test('ui.stage_motion.layout_height_fixed', () => {
  const extraNodes = Array.from({ length: 15 }, (_, index) => ({
    id: `job:j${index + 2}`, type: 'job', label: `Job ${index + 2}`, state: 'complete', role: 'editor',
  }))
  const extraEdges = extraNodes.map((node) => ({ id: `m-${node.id}`, from: 'mission:m1', to: node.id, type: 'mission_job' }))
  const small = buildStageLayout(graphOf(), { baseRoles: ['editor', 'main'], slots: {} })
  const large = buildStageLayout(graphOf(extraNodes, extraEdges), { baseRoles: ['editor', 'main'], slots: small.slots })
  eq(small.width, STAGE_VIEW.width)
  eq(small.height, STAGE_VIEW.height)
  eq(large.width, STAGE_VIEW.width)
  eq(large.height, STAGE_VIEW.height, 'Buehne waechst nicht mit der Knotenzahl')
  eq(large.nodes.filter((node) => node.type !== 'role').length, 18)
})

test('ui.stage_motion.edge_seed_independent_of_order', () => {
  const graph = graphOf()
  const before = buildStageLayout(graph, { baseRoles: ['editor', 'main'], slots: {} })
  const oldEdge = before.edges.find((edge) => edge.id === 'e-jr1')
  eq(oldEdge.seed, stableSeed('e-jr1'))
  eq(oldEdge.d, buildEdgeShape(
    before.nodes.find((n) => n.id === 'job:j1'),
    before.nodes.find((n) => n.id === 'role:editor'),
    oldEdge.seed,
  ).d)
  const extra = { id: 'a-first', from: 'mission:m1', to: 'job:j1', type: 'mission_job' }
  const sortedGraph = { nodes: baseNodes(), edges: [extra, ...baseEdges()] }
  const after = buildStageLayout(sortedGraph, { baseRoles: ['editor', 'main'], slots: before.slots })
  const still = after.edges.find((edge) => edge.id === 'e-jr1')
  eq(still.d, oldEdge.d, 'neue Kante dreht alte Kruemmung nicht um')
  eq(still.seed, oldEdge.seed)
  eq(still.labelX, oldEdge.labelX)
  const other = after.edges.find((edge) => edge.id === 'a-first')
  notOk(other.d === oldEdge.d)
})

test('ui.stage_motion.retarget_new_node_spawns_at_parent', () => {
  const motion = createMotion()
  const base = buildStageLayout(graphOf(), { baseRoles: ['editor', 'main'], slots: {} })
  retarget(motion, base.nodes, base.edges)
  eq(motion.moving, false, 'Erststart sitzt sofort auf den Slots')
  const parent = positionsOf(motion).get('mission:m1')
  const next = buildStageLayout(graphOf(
    [{ id: 'job:j2', type: 'job', label: 'Job zwei', state: 'queued', role: 'editor', missionId: 'm1' }],
    [{ id: 'e-mj2', from: 'mission:m1', to: 'job:j2', type: 'mission_job' }],
  ), { baseRoles: ['editor', 'main'], slots: base.slots })
  retarget(motion, next.nodes, next.edges)
  const job2 = motion.items.get('job:j2')
  const target = next.nodes.find((node) => node.id === 'job:j2')
  ok(job2, 'neuer Knoten hat ein Feder-Item')
  eq(job2.x, parent.x, 'neuer Knoten startet am Elternknoten (x)')
  eq(job2.y, parent.y, 'neuer Knoten startet am Elternknoten (y)')
  notOk(job2.x === target.x && job2.y === target.y, 'startet nicht auf dem Zielslot')
  eq(motion.moving, true)
})

test('ui.stage_motion.retarget_chain_spawns_at_known_ancestor', () => {
  const motion = createMotion()
  const base = buildStageLayout(graphOf(), { baseRoles: ['editor', 'main'], slots: {} })
  retarget(motion, base.nodes, base.edges)
  const parent = positionsOf(motion).get('mission:m1')
  const next = buildStageLayout(graphOf(
    [
      { id: 'job:j2', type: 'job', label: 'Job zwei', state: 'queued', role: 'editor', missionId: 'm1' },
      { id: 'deliverable:d2', type: 'deliverable', label: 'Beute zwei', jobId: 'j2' },
    ],
    [
      { id: 'e-mj2', from: 'mission:m1', to: 'job:j2', type: 'mission_job' },
      { id: 'e-jd2', from: 'job:j2', to: 'deliverable:d2', type: 'job_deliverable' },
    ],
  ), { baseRoles: ['editor', 'main'], slots: base.slots })
  retarget(motion, next.nodes, next.edges)
  const job2 = motion.items.get('job:j2')
  const d2 = motion.items.get('deliverable:d2')
  eq(job2.x, parent.x, 'Kette startet am bekannten Vorfahren')
  eq(d2.x, parent.x, 'auch das Enkelkind startet am bekannten Vorfahren')
})

test('ui.stage_motion.step_converges_without_jump', () => {
  const motion = createMotion()
  const base = buildStageLayout(graphOf(), { baseRoles: ['editor', 'main'], slots: {} })
  retarget(motion, base.nodes, base.edges)
  const next = buildStageLayout(graphOf(
    [{ id: 'job:j2', type: 'job', label: 'Job zwei', state: 'queued', role: 'editor', missionId: 'm1' }],
    [{ id: 'e-mj2', from: 'mission:m1', to: 'job:j2', type: 'mission_job' }],
  ), { baseRoles: ['editor', 'main'], slots: base.slots })
  retarget(motion, next.nodes, next.edges)
  const item = motion.items.get('job:j2')
  const startX = item.x
  stepMotion(motion, 1 / 60)
  ok(Math.abs(item.x - startX) < 20, 'erster Feder-Schritt springt nicht')
  let steps = 1
  while (motion.moving && steps < 600) { stepMotion(motion, 1 / 60); steps += 1 }
  ok(steps < 600, 'Feder kommt zur Ruhe')
  eq(motion.moving, false)
  const target = next.nodes.find((node) => node.id === 'job:j2')
  ok(Math.abs(item.x - target.x) < 1 && Math.abs(item.y - target.y) < 1, 'Knoten landet am Slot')
  const fresh = { items: new Map([['x', { x: 0, y: 0, vx: 0, vy: 0, tx: 100, ty: 0 }]]), moving: true }
  stepMotion(fresh, 999)
  ok(fresh.items.get('x').x > 0 && fresh.items.get('x').x < 20, 'riesiger dt wird gekappt')
})

test('ui.stage_motion.reshape_keeps_seed_and_moves_curve', () => {
  const layout = buildStageLayout(graphOf(), { baseRoles: ['editor', 'main'], slots: {} })
  const edge = layout.edges.find((entry) => entry.id === 'e-jr1')
  const from = layout.nodes.find((node) => node.id === 'job:j1')
  const to = layout.nodes.find((node) => node.id === 'role:editor')
  const positions = new Map(layout.nodes.map((node) => [node.id, { x: node.x, y: node.y }]))
  positions.set('job:j1', { x: from.x + 40, y: from.y - 15 })
  const reshaped = reshapeEdges(layout.edges, positions)
  const moved = reshaped.find((entry) => entry.id === edge.id)
  eq(moved.seed, edge.seed)
  eq(moved.state, edge.state)
  eq(moved.cargo, edge.cargo)
  eq(moved.curve[0], from.x + 40)
  eq(moved.curve[1], from.y - 15)
  eq(moved.curve[6], to.x)
  eq(moved.d, buildEdgeShape({ x: from.x + 40, y: from.y - 15 }, to, edge.seed).d)
  notOk(moved.d === edge.d)
})

test('ui.stage_motion.webgl_state_colors', () => {
  const base = { type: 'job_role' }
  const running = stageEdgeColor({ ...base, state: 'running' })
  const done = stageEdgeColor({ ...base, state: 'done' })
  const idle = stageEdgeColor({ ...base, state: 'idle' })
  const failed = stageEdgeColor({ ...base, state: 'failed' })
  ok(done.every((value, index) => value < running[index]), 'fertige Kante ist gedimmt')
  ok(idle.every((value, index) => value < running[index]))
  eq(failed, [0.64, 0.14, 0.14], 'gescheiterte Kante ist dunkelrot')
  eq(stageEdgeColor({ type: 'unbekannt' }).length, 3)
})
