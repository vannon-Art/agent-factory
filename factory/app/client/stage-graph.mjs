// Reine Geometrie fuer die Buehne als Graph: dieselbe echte Projektion wie
// /api/graph. Rollen sitzen auf festen Ring-Slots, Detailknoten auf festen
// Raster-Slots; ein Knoten behaelt seinen Slot, solange er existiert. Kanten
// bekommen einen stabilen Seed aus ihrer ID, damit neue Kanten alte Kruemmungen
// nie umdrehen. Es werden keine Knoten oder Kanten erfunden.
import { figureForRole } from '../cast.mjs'
import { normalizeGraph } from './graph.mjs'

export const STAGE_VIEW = Object.freeze({ width: 1000, height: 620 })
const CENTER = Object.freeze({ x: 500, y: 310 })
const RING = Object.freeze({ rx: 385, ry: 210, slots: 12 })
const GRID = Object.freeze({ cols: 4, rows: 4, cellW: 150, cellH: 68 })
const GRID_SLOTS = GRID.cols * GRID.rows
// Feste Fuellreihenfolge: zuerst die Mitte, dann seitlich wachsen. So bleiben
// kleine Graphen zentriert und grosse fuellen dasselbe 4x4-Raster ohne Sprung.
const GRID_ORDER = Object.freeze([5, 6, 9, 10, 1, 2, 13, 14, 4, 7, 8, 11, 0, 3, 12, 15])

const STATE_STORY = Object.freeze({
  queued: 'wartet am Feuer', running: 'legt Hand an', waiting: 'haelt den Atem an',
  review: 'tritt zum Pruefstand', complete: 'uebergibt das Werkstueck',
  complete_with_warnings: 'uebergibt mit Narben', failed: 'wird von einem Bug gebissen',
  blocked: 'sitzt im Schatten fest', partial: 'birgt ein Teilwerk',
})
const RUNNING_STATES = new Set(['queued', 'running', 'waiting', 'review', 'active'])
const DONE_STATES = new Set(['complete', 'complete_with_warnings', 'partial', 'done'])
const FAILED_STATES = new Set(['failed', 'blocked'])

function pointOnRing(cx, cy, rx, ry, angle) {
  return { x: Math.round(cx + Math.cos(angle) * rx), y: Math.round(cy + Math.sin(angle) * ry) }
}

export function stableSeed(value) {
  const text = String(value ?? '')
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function unitFromSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    const mixed = Math.sin(seed * 12.9898 + 78.233) * 43758.5453
    return mixed - Math.floor(mixed)
  }
  return (stableSeed(seed) % 100000) / 100000
}

function figureName(role) {
  const clean = typeof role === 'string' ? role.trim() : ''
  if (!clean) return ''
  const figure = figureForRole(clean)
  return figure ? figure.name : clean
}

function clipText(value, max) {
  const text = String(value || '').trim().replace(/\s+/g, ' ')
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function roleOf(node) {
  return node.role || node.id.replace(/^role:/, '')
}

function sortedRoles(nodes, baseRoles) {
  const seen = new Set()
  const roles = []
  const add = (role) => {
    const clean = typeof role === 'string' ? role.trim() : ''
    if (!clean || seen.has(clean)) return
    seen.add(clean)
    roles.push(clean)
  }
  for (const node of nodes) if (node.type === 'role') add(roleOf(node))
  for (const node of nodes) if (node.type === 'thread' && node.role) add(node.role)
  for (const role of baseRoles) add(role)
  return roles.sort((a, b) => a.localeCompare(b))
}

function freeRingSlot(used, prev, freshCount) {
  for (let slot = 0; slot < RING.slots; slot += 1) {
    if (slot !== 6 && !used.has(slot)) return slot
  }
  for (let slot = 0; slot < RING.slots; slot += 1) if (!used.has(slot)) return slot
  return RING.slots + freshCount
}

function roleAngles(roles, prevRoles) {
  const used = new Set()
  const slots = {}
  for (const role of roles) {
    const kept = prevRoles && Number.isInteger(prevRoles[role]) ? prevRoles[role] : -1
    if (kept >= 0 && kept < RING.slots && !used.has(kept)) {
      slots[role] = kept
      used.add(kept)
    }
  }
  const fresh = roles.filter((role) => slots[role] === undefined)
  if (used.size === 0 && fresh.length > 0) {
    // Gerade Rollenzahlen drehen um halben Schritt; Slot 6 bleibt fuer Ueberlauf frei.
    const total = roles.length
    const base = roles.map((_, index) => Math.round((index * RING.slots) / total) % RING.slots)
    const shift = base.includes(6) && total < RING.slots ? 0.5 : 0
    roles.forEach((role, index) => {
      let slot = Math.round(((index + shift) * RING.slots) / total) % RING.slots
      while (used.has(slot)) slot = (slot + 1) % RING.slots
      slots[role] = slot
      used.add(slot)
    })
  } else {
    fresh.forEach((role, index) => {
      const slot = freeRingSlot(used, prevRoles, index)
      slots[role] = slot
      used.add(slot)
    })
  }
  const angleOf = (role) => {
    const slot = slots[role]
    if (slot < RING.slots) return -Math.PI / 2 + (slot * Math.PI * 2) / RING.slots
    const over = slot - RING.slots
    return -Math.PI / 2 + Math.PI * 2 * ((over + 0.5) / Math.max(1, fresh.length + 1))
  }
  return { slots, angleOf }
}

function innerSlots(ids, prevInner) {
  const used = new Set()
  const next = {}
  for (const id of ids) {
    const kept = prevInner && Number.isInteger(prevInner[id]) ? prevInner[id] : -1
    if (kept < 0 || used.has(kept)) continue
    next[id] = kept
    used.add(kept)
  }
  for (const id of ids) {
    if (next[id] !== undefined) continue
    let slot = 0
    while (used.has(slot)) slot += 1
    next[id] = slot
    used.add(slot)
  }
  return next
}

function gridPoint(slot, bottomBusy = false) {
  const over = slot - GRID_SLOTS
  if (over >= 0) {
    // Slots 16/17 sitzen im Mittelgang unten; ist er belegt, rutscht der Ueberlauf darunter.
    if (!bottomBusy && over < 2) return { x: CENTER.x, y: CENTER.y + 168 + over * 60 }
    const extra = bottomBusy ? over : over - 2
    return {
      x: Math.round(CENTER.x + ((extra % GRID.cols) - (GRID.cols - 1) / 2) * GRID.cellW),
      y: STAGE_VIEW.height + 40 + Math.floor(extra / GRID.cols) * 60,
    }
  }
  const cell = GRID_ORDER[slot]
  const col = cell % GRID.cols
  const row = Math.floor(cell / GRID.cols)
  return { x: Math.round(CENTER.x + (col - (GRID.cols - 1) / 2) * GRID.cellW), y: Math.round(CENTER.y + (row - (GRID.rows - 1) / 2) * GRID.cellH) }
}

// Feste Slots: Rollen auf dem Ring, Innenknoten im Raster/ueberlauf; die Flaeche
// bleibt bis 18 Innenknoten 1000x620 und waechst danach nur nach unten.
export function buildStageLayout(graph, { baseRoles = [], slots = {} } = {}) {
  const view = normalizeGraph(graph)
  const width = STAGE_VIEW.width
  const roles = sortedRoles(view.nodes, Array.isArray(baseRoles) ? baseRoles : [])
  const inner = view.nodes.filter((node) => node.type !== 'role')
  const prevRoles = slots && typeof slots.roles === 'object' ? slots.roles : {}
  const prevInner = slots && typeof slots.inner === 'object' ? slots.inner : {}
  const { slots: roleSlots, angleOf } = roleAngles(roles, prevRoles)
  const innerMap = innerSlots(inner.map((node) => node.id), prevInner)
  const bottomBusy = roles.some((role) => roleSlots[role] === 6)
  const nodes = []
  const roleById = new Map(view.nodes.filter((node) => node.type === 'role').map((node) => [roleOf(node), node]))
  roles.forEach((role, index) => {
    const point = pointOnRing(CENTER.x, CENTER.y, RING.rx, RING.ry, angleOf(role))
    const existing = roleById.get(role)
    nodes.push({
      ...(existing || {}), id: existing?.id || `role:${role}`, type: 'role', role,
      label: existing?.label || role, x: point.x, y: point.y, ring: 'role', index,
    })
  })
  let maxInnerY = 0
  inner.forEach((node, index) => {
    const slot = innerMap[node.id]
    const point = gridPoint(slot, bottomBusy)
    maxInnerY = Math.max(maxInnerY, point.y)
    nodes.push({ ...node, x: point.x, y: point.y, ring: 'grid', index })
  })
  // Bis 18 Innenknoten bleibt die Flaeche fix; erst danach waechst sie nach unten.
  const height = Math.max(STAGE_VIEW.height, maxInnerY + 70)
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const edges = view.edges.map((edge) => {
    const from = byId.get(edge.from)
    const to = byId.get(edge.to)
    if (!from || !to) return null
    const seed = stableSeed(edge.id)
    const jitter = (seed % 997) / 997
    const outer = from.type === 'role' || to.type === 'role'
    const labelT = outer ? (to.type === 'role' ? 0.76 + jitter * 0.1 : 0.14 + jitter * 0.1) : null
    const shape = buildEdgeShape(from, to, seed, labelT)
    const cargo = edgeCargo(edge, byId)
    const talk = edgeMessage(edge, byId)
    return {
      ...edge, ...shape, cargo, ...talk, seed, labelT, state: edgeState(edge, byId),
      cargoWidth: Math.max(50, Math.min(228, cargo.length * 6.4 + 20)),
    }
  }).filter(Boolean)
  return {
    view, width, height, nodes, edges, slots: { roles: roleSlots, inner: innerMap },
    counts: { nodes: nodes.length, edges: edges.length },
  }
}

export function buildEdgeShape(from, to, seed = 0, labelT = null) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const distance = Math.hypot(dx, dy) || 1
  const unit = unitFromSeed(seed)
  const side = unit < 0.5 ? 1 : -1
  const weight = 0.72 + ((unit * 11.73) % 1) * 0.5
  const bend = Math.min(86, distance * 0.16) * side * weight
  const nx = -dy / distance
  const ny = dx / distance
  const c1x = Math.round(from.x + dx * 0.33 + nx * bend)
  const c1y = Math.round(from.y + dy * 0.33 + ny * bend)
  const c2x = Math.round(from.x + dx * 0.67 + nx * bend)
  const c2y = Math.round(from.y + dy * 0.67 + ny * bend)
  const d = `M ${from.x} ${from.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${to.x} ${to.y}`
  // Fracht-Tags stabil auf der Kurve verteilen; nie von der Listenposition.
  // Rollenkanten setzen ihr Tag nahe am Portraet, damit die Mitte frei bleibt.
  const t = Number.isFinite(labelT) ? Math.min(0.92, Math.max(0.08, labelT)) : 0.22 + ((unit * 5.37) % 1) * 0.56
  const u = 1 - t
  const labelX = u ** 3 * from.x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t ** 3 * to.x
  const labelY = u ** 3 * from.y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t ** 3 * to.y
  return {
    d, labelX: Math.round(labelX), labelY: Math.round(labelY),
    curve: [from.x, from.y, c1x, c1y, c2x, c2y, to.x, to.y],
  }
}

export function edgeState(edge, byId) {
  const from = byId?.get(edge.from)
  const to = byId?.get(edge.to)
  const node = edge.type === 'mission_job' || edge.type === 'thread_job' ? to : from
  const state = typeof node?.state === 'string' ? node.state : ''
  if (FAILED_STATES.has(state)) return 'failed'
  if (DONE_STATES.has(state)) return 'done'
  if (RUNNING_STATES.has(state)) return 'running'
  return 'idle'
}

// Information, die sichtbar auf der Linie transportiert wird: Kantenart plus
// echter Zustand des beteiligten Knotens, nie ein erfundener Wert.
export function edgeCargo(edge, byId) {
  const from = byId?.get(edge.from)
  const to = byId?.get(edge.to)
  const join = (...parts) => clipText(parts.filter(Boolean).join(' · '), 34)
  if (edge.type === 'mission_job') return join('Stufe', to?.state)
  if (edge.type === 'job_role') return join('Rolle', from?.state, to?.role)
  if (edge.type === 'thread_job') return join('Nachricht', to?.state)
  if (edge.type === 'job_deliverable') return join('Lieferung', from?.state)
  return clipText(edge.label || edge.type, 34)
}

// Botschaft in der Universumssprache: Absender, Empfaenger und ein Bild fuer
// den echten Zustand. Die Richtung folgt immer der echten Kante from -> to.
export function edgeMessage(edge, byId) {
  const from = byId?.get(edge.from)
  const to = byId?.get(edge.to)
  const stateWord = (state) => STATE_STORY[state] || (state ? `Zustand ${state}` : 'ist unterwegs')
  let sender = ''
  let receiver = ''
  let phrase = ''
  if (edge.type === 'mission_job') {
    sender = clipText(from?.label || 'Auftrag', 14)
    receiver = figureName(to?.role) || 'Stufe'
    phrase = stateWord(to?.state)
  } else if (edge.type === 'job_role') {
    sender = 'Auftrag'
    receiver = figureName(to?.role || from?.role) || 'Rolle'
    phrase = stateWord(from?.state)
  } else if (edge.type === 'thread_job') {
    sender = figureName(from?.role) || clipText(from?.label || 'Thread', 14)
    receiver = figureName(to?.role) || 'Rolle'
    phrase = stateWord(to?.state)
  } else if (edge.type === 'job_deliverable') {
    sender = figureName(from?.role) || 'Werkstatt'
    receiver = 'Beute'
    phrase = stateWord(from?.state)
  } else {
    sender = clipText(from?.label || 'Knoten', 14)
    receiver = clipText(to?.label || 'Knoten', 14)
    phrase = edge.label || edge.type
  }
  return { sender, receiver, message: clipText(`${sender} → ${receiver}: ${phrase}`, 42) }
}

