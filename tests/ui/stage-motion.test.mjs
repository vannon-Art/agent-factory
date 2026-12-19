// Pflichtfaelle fuer die stabile Buehnen-Geometrie und die Feder: feste Slots,
// stabile Kanten-Seeds, Geburt am Elternknoten, gedaempftes Einlaufen, WebGL-Farben.
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import { STAGE_VIEW, buildEdgeShape, buildStageLayout, stableSeed } from '../../factory/app/client/stage-graph.mjs'
import { createMotion, positionsOf, reshapeEdges, retarget, stepMotion } from '../../factory/app/client/stage-motion.mjs'
import { stageEdgeColor } from '../../factory/app/client/stage-webgl.mjs'
import { nodeObstacles, pillWidth, placeFloatingPill, tagObstacles, truncatePillText } from '../../factory/app/client/stage-labels.mjs'
import { cueFrame } from '../../factory/app/client/stage-cues.mjs'
import { ambientFrame } from '../../factory/app/client/stage-idle.mjs'
import { STORY_SCENES } from '../../factory/app/client/idle-story.mjs'

export const required = [
  'ui.stage_motion.layout_slots_stable',
  'ui.stage_motion.layout_height_fixed',
  'ui.stage_motion.layout_overflow_18_inside_and_17th_slot',
  'ui.stage_motion.layout_overflow_grows_after_18',
  'ui.stage_motion.layout_overflow_role_slot_conflict',
  'ui.stage_motion.edge_seed_independent_of_order',
  'ui.stage_motion.retarget_new_node_spawns_at_parent',
  'ui.stage_motion.retarget_chain_spawns_at_known_ancestor',
  'ui.stage_motion.step_converges_without_jump',
  'ui.stage_motion.reshape_keeps_seed_and_moves_curve',
  'ui.stage_motion.webgl_state_colors',
  'ui.stage_labels.pill_truncation_and_width',
  'ui.stage_labels.tags_avoid_cards_and_keep_bounds',
  'ui.stage_labels.floating_pills_avoid_cards',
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

const ROLES5 = ['editor', 'main', 'orchestrator', 'crosscheck', 'evil-twin']
const extraJobs = (count) => Array.from({ length: count }, (_, index) => ({
  id: `job:j${index + 2}`, type: 'job', label: `Job ${index + 2}`, state: 'complete', role: 'editor',
}))
const extraEdgesOf = (nodes) => nodes.map((node) => ({ id: `m-${node.id}`, from: 'mission:m1', to: node.id, type: 'mission_job' }))

test('ui.stage_motion.layout_height_fixed', () => {
  const extraNodes = extraJobs(15)
  const small = buildStageLayout(graphOf(), { baseRoles: ROLES5, slots: {} })
  const large = buildStageLayout(graphOf(extraNodes, extraEdgesOf(extraNodes)), { baseRoles: ROLES5, slots: small.slots })
  eq(small.width, STAGE_VIEW.width)
  eq(small.height, STAGE_VIEW.height)
  eq(large.width, STAGE_VIEW.width)
  eq(large.height, STAGE_VIEW.height, 'Buehne waechst bis 18 Innenknoten nicht')
  eq(large.nodes.filter((node) => node.type !== 'role').length, 18)
})

test('ui.stage_motion.layout_overflow_18_inside_and_17th_slot', () => {
  const few = extraJobs(14)
  const first = buildStageLayout(graphOf(few, extraEdgesOf(few)), { baseRoles: ROLES5, slots: {} })
  const inner17 = first.nodes.filter((node) => node.type !== 'role')
  eq(inner17.length, 17)
  const overflowEntry = Object.entries(first.slots.inner).find(([, slot]) => slot >= 16)
  eq(overflowEntry?.[1], 16, '17. Knoten bekommt Slot 16, nicht 32')
  const seventeenth = inner17.find((node) => node.id === overflowEntry[0])
  eq(seventeenth.x, 500, 'Ueberlauf sitzt mittig im Gang')
  ok(seventeenth.y > 430 && seventeenth.y < 620, '17. Karte bleibt in der festen Flaeche')
  const extra = extraJobs(15)
  const layout = buildStageLayout(graphOf(extra, extraEdgesOf(extra)), { baseRoles: ROLES5, slots: first.slots })
  const inner = layout.nodes.filter((node) => node.type !== 'role')
  const roles = layout.nodes.filter((node) => node.type === 'role')
  eq(inner.length, 18)
  eq(layout.height, STAGE_VIEW.height)
  eq(layout.width, STAGE_VIEW.width)
  for (const node of inner) {
    ok(node.x >= 0 && node.x <= layout.width, `${node.id} bleibt horizontal in der Flaeche`)
    ok(node.y >= 0 && node.y <= layout.height, `${node.id} bleibt vertikal in der Flaeche`)
  }
  const keys = inner.map((node) => `${node.x}:${node.y}`)
  eq(new Set(keys).size, keys.length, 'alle Innenknoten haben eigene Slots')
  const overflow = inner.filter((node) => layout.slots.inner[node.id] >= 16)
  eq(overflow.length, 2)
  for (const node of overflow) {
    for (const role of roles) {
      const apart = Math.abs(node.x - role.x) >= 66 + 64 || Math.abs(node.y - role.y) >= 26 + 80
      ok(apart, `${node.id} ueberdeckt Rolle ${role.id} nicht`)
    }
  }
  for (const node of first.nodes) {
    const kept = layout.nodes.find((entry) => entry.id === node.id)
    eq(`${kept.x}:${kept.y}`, `${node.x}:${node.y}`, `${node.id} behaelt seinen Slot`)
  }
})

test('ui.stage_motion.layout_overflow_grows_after_18', () => {
  const extra = extraJobs(17)
  const layout = buildStageLayout(graphOf(extra, extraEdgesOf(extra)), { baseRoles: ROLES5, slots: {} })
  const inner = layout.nodes.filter((node) => node.type !== 'role')
  eq(inner.length, 20)
  eq(layout.width, STAGE_VIEW.width)
  ok(layout.height > STAGE_VIEW.height, 'ab dem 19. Knoten waechst die Flaeche nach unten')
  for (const node of inner) {
    ok(node.x >= 0 && node.x <= layout.width, `${node.id} bleibt horizontal sichtbar`)
    ok(node.y >= 0 && node.y <= layout.height, `${node.id} bleibt vertikal sichtbar`)
  }
  const keys = inner.map((node) => `${node.x}:${node.y}`)
  eq(new Set(keys).size, keys.length)
  const role = layout.nodes.find((node) => node.type === 'role')
  eq(role.y <= STAGE_VIEW.height, true, 'Rollen bleiben im festen Ring')
})

test('ui.stage_motion.layout_overflow_role_slot_conflict', () => {
  const extraRoles = (count) => Array.from({ length: count }, (_, index) => ({
    id: `role:extra${index}`, type: 'role', role: `extra${index}`, label: `Extra ${index}`,
  }))
  const extra = extraJobs(14)
  const five = buildStageLayout(graphOf(), { baseRoles: ROLES5, slots: {} })
  const nine = buildStageLayout(graphOf([...extraRoles(4), ...extra], extraEdgesOf(extra)), {
    baseRoles: ROLES5, slots: five.slots,
  })
  const inner17 = nine.nodes.filter((node) => node.type !== 'role')
  eq(inner17.length, 17)
  const newRoles = Object.keys(nine.slots.roles).filter((role) => five.slots.roles[role] === undefined)
  eq(newRoles.length, 4, 'vier Rollen kommen spaeter hinzu')
  notOk(Object.values(nine.slots.roles).includes(6), 'Slot 6 bleibt bei 5->9 Rollen fuer den Ueberlauf frei')
  const overflow = inner17.filter((node) => nine.slots.inner[node.id] >= 16)
  for (const node of overflow) {
    for (const role of nine.nodes.filter((entry) => entry.type === 'role')) {
      const apart = Math.abs(node.x - role.x) >= 66 + 64 || Math.abs(node.y - role.y) >= 26 + 80
      ok(apart, `${node.id} ueberdeckt Rolle ${role.id} bei 9 Rollen nicht`)
    }
  }
  const twelve = buildStageLayout(graphOf([...extraRoles(7), ...extra], extraEdgesOf(extra)), {
    baseRoles: ROLES5, slots: {},
  })
  eq(Object.keys(twelve.slots.roles).length, 12)
  ok(Object.values(twelve.slots.roles).includes(6), 'bei vollem Ring ist Slot 6 belegt')
  ok(twelve.height > STAGE_VIEW.height, 'Ueberlauf rutscht bei belegtem Mittelgang unter die Flaeche')
  for (const node of twelve.nodes) {
    ok(node.x >= 0 && node.x <= twelve.width && node.y >= 0 && node.y <= twelve.height, `${node.id} bleibt sichtbar`)
  }
  const overflow12 = twelve.nodes.filter((node) => node.type !== 'role' && twelve.slots.inner[node.id] >= 16)
  for (const node of overflow12) {
    for (const role of twelve.nodes.filter((entry) => entry.type === 'role')) {
      const apart = Math.abs(node.x - role.x) >= 66 + 64 || Math.abs(node.y - role.y) >= 26 + 80
      ok(apart, `${node.id} ueberdeckt Rolle ${role.id} bei 12 Rollen nicht`)
    }
  }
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

const hitsRect = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0
const labelsGraph = {
  nodes: [
    { id: 'mission:m1', type: 'mission', label: 'Mission eins', state: 'active' },
    { id: 'job:j1', type: 'job', label: 'Job eins', state: 'running', role: 'editor', missionId: 'm1' },
    { id: 'job:j2', type: 'job', label: 'Job zwei', state: 'failed', role: 'main', missionId: 'm1' },
    { id: 'thread:t1', type: 'thread', label: 'Thread eins', threadId: 't1', role: 'editor' },
    { id: 'thread:t2', type: 'thread', label: 'Thread zwei mit sehr langem Namen', threadId: 't2', role: 'main' },
    { id: 'deliverable:d1', type: 'deliverable', label: 'Lieferung eins', jobId: 'j1' },
    { id: 'job:j3', type: 'job', label: 'Job drei', state: 'queued', role: 'editor', missionId: 'm1' },
    { id: 'job:j4', type: 'job', label: 'Job vier', state: 'queued', role: 'main', missionId: 'm1' },
    { id: 'role:editor', type: 'role', label: 'Editor', role: 'editor' },
    { id: 'role:main', type: 'role', label: 'Main', role: 'main' },
  ],
  edges: [
    { id: 'e1', from: 'mission:m1', to: 'job:j1', type: 'mission_job' },
    { id: 'e2', from: 'job:j1', to: 'role:editor', type: 'job_role' },
    { id: 'e3', from: 'thread:t1', to: 'job:j1', type: 'thread_job' },
    { id: 'e4', from: 'job:j1', to: 'deliverable:d1', type: 'job_deliverable' },
    { id: 'e5', from: 'mission:m1', to: 'job:j2', type: 'mission_job' },
    { id: 'e6', from: 'job:j2', to: 'role:main', type: 'job_role' },
    { id: 'e7', from: 'thread:t2', to: 'job:j2', type: 'thread_job' },
  ],
}

test('ui.stage_labels.pill_truncation_and_width', () => {
  eq(truncatePillText('legt Hand an', 16), 'legt Hand an')
  eq(truncatePillText('  Rolle   running  ', 20), 'Rolle running')
  eq(truncatePillText('Rolle · running · editor', 20), 'Rolle · running…')
  eq(truncatePillText('wird von einem Bug gebissen', 20), 'wird von einem Bug…')
  const hard = truncatePillText('x'.repeat(40), 12)
  ok(hard.length === 12 && hard.endsWith('…'))
  eq(pillWidth('', { min: 46 }), 46)
  eq(pillWidth('abcdef', { min: 46 }), 55)
  eq(pillWidth('x'.repeat(60), { max: 150 }), 150)
  eq(truncatePillText('', 16), '')
})
test('ui.stage_labels.tags_avoid_cards_and_keep_bounds', () => {
  const layout = buildStageLayout(labelsGraph, { baseRoles: ROLES5, slots: {} })
  const obstacles = nodeObstacles(layout.nodes); eq(obstacles.length, 13)
  const tags = tagObstacles(layout.edges)
  for (const edge of layout.edges) {
    ok(edge.cargo.length <= 20 && edge.cargoWidth <= 148, `${edge.id} traegt eine kurze Pille`)
    const rect = { x: edge.labelX - edge.cargoWidth / 2, y: edge.labelY - 9, w: edge.cargoWidth, h: 18 }
    ok(rect.x >= 0 && rect.x + rect.w <= layout.width, `${edge.id} bleibt horizontal in der Flaeche`)
    ok(rect.y >= 0 && rect.y + rect.h <= layout.height, `${edge.id} bleibt vertikal in der Flaeche`)
    for (const obstacle of obstacles) notOk(hitsRect(rect, obstacle), `${edge.id} ueberdeckt ${obstacle.id} nicht`)
    for (const tag of tags) if (tag.id !== `tag:${edge.id}`) notOk(hitsRect(rect, tag), `${edge.id} ueberdeckt ${tag.id} nicht`)
  }
  const roleEdge = layout.edges.find((edge) => edge.id === 'e2')
  ok(roleEdge.cargo.endsWith('…'), 'lange Fracht wird mit Ellipsis gekuerzt')
  ok(roleEdge.message.includes('→') && roleEdge.message.includes('legt Hand an'), 'Detailtext bleibt erhalten')
  const positions = new Map(layout.nodes.map((node) => [node.id, { x: node.x, y: node.y }]))
  const reshaped = reshapeEdges(layout.edges, positions)
  for (const edge of reshaped) {
    const original = layout.edges.find((entry) => entry.id === edge.id)
    eq(edge.labelX, original.labelX, `${edge.id} behaelt seine freie Stelle beim Nachfedern`)
    eq(edge.labelY, original.labelY)
  }
})
test('ui.stage_labels.floating_pills_avoid_cards', () => {
  const box = { x: 30, y: 40, w: 140, h: 80, id: 'card' }
  const size = { w: 120, h: 22 }
  const moved = placeFloatingPill({ x: 100, y: 79 }, size, {
    obstacles: [box], bounds: { width: 1000, height: 620 },
  })
  ok(moved.overlap === 0)
  notOk(hitsRect({ x: moved.x - size.w / 2, y: moved.y - size.h / 2, w: size.w, h: size.h }, box))
  const free = placeFloatingPill({ x: 500, y: 300 }, size, {
    obstacles: [box], bounds: { width: 1000, height: 620 },
  })
  eq(free.dx, 0)
  eq(free.dy, 0)
  const corner = placeFloatingPill({ x: 30, y: 15 }, size, {
    obstacles: [], bounds: { width: 1000, height: 620 },
  })
  ok(corner.x - size.w / 2 >= 5.9 && corner.y - size.h / 2 >= 5.9, 'Pille bleibt in der Flaeche')
  const edge = { id: 'e1', curve: [0, 100, 50, 100, 150, 100, 200, 100] }
  const cue = { id: 'c1', kind: 'packet', edgeId: 'e1', label: 'wird von einem Bug gebissen', detail: 'wird von einem Bug gebissen', t0: 0, dur: 1000 }
  const frame = cueFrame(cue, 500, new Map([['e1', edge]]), () => null, {
    obstacles: [box], bounds: { width: 1000, height: 620 },
  })
  const label = truncatePillText(cue.label, 16)
  const labelWidth = pillWidth(label, { charWidth: 5.8, padding: 16, min: 44, max: 118 })
  notOk(hitsRect({ x: frame.x + frame.labelDx - labelWidth / 2, y: frame.y + frame.labelDy - 10, w: labelWidth, h: 20 }, box))
  const plain = cueFrame(cue, 500, new Map([['e1', edge]]), () => null)
  eq(plain.labelDx, 0)
  eq(plain.labelDy, -21)
  const scene = STORY_SCENES.find((entry) => entry.kind === 'talk')
  const story = { sceneId: scene.id, kind: scene.kind, actors: scene.actors, speaker: scene.actors[0], text: scene.lines[0].text }
  const nodes = [
    { id: `role:${scene.actors[0]}`, type: 'role', role: scene.actors[0], x: 200, y: 300 },
    { id: `role:${scene.actors[1]}`, type: 'role', role: scene.actors[1], x: 800, y: 300 },
  ]
  const air = ambientFrame(story, 100, { nodes, edges: [], width: 1000, height: 620 })
  const roleBoxes = nodeObstacles(nodes)
  ok(air.bubble.text.length <= 20 && air.bubble.text.endsWith('…'))
  eq(air.bubble.detail, scene.lines[0].text, 'voller Text bleibt fuer Tooltip und Detail')
  notOk(hitsRect({ x: air.bubble.x - air.bubble.width / 2, y: air.bubble.y - 11, w: air.bubble.width, h: 22 }, roleBoxes[0]))
  notOk(hitsRect({ x: air.bubble.x - air.bubble.width / 2, y: air.bubble.y - 11, w: air.bubble.width, h: 22 }, roleBoxes[1]))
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
