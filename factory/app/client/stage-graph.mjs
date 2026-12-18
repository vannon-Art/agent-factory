// Reine Geometrie fuer die Buehne als Graph: dieselbe echte Projektion wie
// /api/graph, deterministisch auf die Buehnenflaeche gelegt. Es werden keine
// Knoten oder Kanten erfunden; Absender, Empfaenger und Botschaft stammen aus
// den echten Endknoten und ihrem Zustand in der Universumssprache.
import { figureForRole } from '../cast.mjs'
import { normalizeGraph, nodeDetail } from './graph.mjs'

export const STAGE_VIEW = Object.freeze({ width: 1000, height: 620 })
const CENTER = Object.freeze({ x: 500, y: 300 })

const STATE_STORY = Object.freeze({
  queued: 'wartet am Feuer',
  running: 'legt Hand an',
  waiting: 'haelt den Atem an',
  review: 'tritt zum Pruefstand',
  complete: 'uebergibt das Werkstueck',
  complete_with_warnings: 'uebergibt mit Narben',
  failed: 'wird von einem Bug gebissen',
  blocked: 'sitzt im Schatten fest',
  partial: 'birgt ein Teilwerk',
})

function pointOnRing(cx, cy, rx, ry, angle) {
  return {
    x: Math.round(cx + Math.cos(angle) * rx),
    y: Math.round(cy + Math.sin(angle) * ry),
  }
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

function sortedRoles(nodes, baseRoles) {
  const seen = new Set()
  const roles = []
  const add = (role) => {
    const clean = typeof role === 'string' ? role.trim() : ''
    if (!clean || seen.has(clean)) return
    seen.add(clean)
    roles.push({ role: clean })
  }
  for (const node of nodes) {
    if (node.type === 'role') add(node.role || node.id.replace(/^role:/, ''))
  }
  for (const node of nodes) {
    if (node.type === 'thread' && node.role) add(node.role)
  }
  for (const role of baseRoles) add(role)
  return roles.sort((a, b) => a.role.localeCompare(b.role))
}

// Rollen-Portraets stehen auf dem aeusseren Ring, alle anderen Knoten in einem
// ueberlappungsfreien Raster in der Mitte. Die Reihenfolge haengt nur von Typ
// und ID ab; bei vielen Knoten waechst die Buehne nach unten mit.
export function buildStageLayout(graph, { baseRoles = [] } = {}) {
  const view = normalizeGraph(graph)
  const width = STAGE_VIEW.width
  const roles = sortedRoles(view.nodes, Array.isArray(baseRoles) ? baseRoles : [])
  const inner = view.nodes.filter((node) => node.type !== 'role')
  const cols = inner.length <= 1 ? 1 : inner.length <= 4 ? 2 : inner.length <= 9 ? 3 : inner.length <= 16 ? 4 : 5
  const rows = Math.max(1, Math.ceil(inner.length / cols))
  const cellW = 150
  const cellH = 62
  const gridHalf = ((rows - 1) * cellH) / 2 + 30
  const ry = Math.max(210, gridHalf + 165)
  const height = Math.max(STAGE_VIEW.height, Math.round(ry * 2 + 230))
  const center = { x: CENTER.x, y: height / 2 }
  const nodes = []
  roles.forEach((entry, index) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / Math.max(1, roles.length)
    const point = pointOnRing(center.x, center.y, 385, ry, angle)
    nodes.push({
      id: `role:${entry.role}`, type: 'role', role: entry.role, label: entry.role,
      x: point.x, y: point.y, ring: 'role',
    })
  })
  inner.forEach((node, index) => {
    const col = index % cols
    const row = Math.floor(index / cols)
    const x = Math.round(center.x + (col - (cols - 1) / 2) * cellW)
    const y = Math.round(center.y + (row - (rows - 1) / 2) * cellH)
    nodes.push({ ...node, x, y, ring: 'grid' })
  })
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const edges = view.edges.map((edge, index) => {
    const from = byId.get(edge.from)
    const to = byId.get(edge.to)
    if (!from || !to) return null
    const shape = buildEdgeShape(from, to, index)
    const cargo = edgeCargo(edge, byId)
    const talk = edgeMessage(edge, byId)
    return {
      ...edge, ...shape, cargo, ...talk, index,
      cargoWidth: Math.max(50, Math.min(228, cargo.length * 6.4 + 20)),
      messageWidth: Math.max(66, Math.min(226, talk.message.length * 5.4 + 16)),
    }
  }).filter(Boolean)
  return { view, width, height, nodes, edges, counts: { nodes: nodes.length, edges: edges.length } }
}

export function buildEdgeShape(from, to, index = 0) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const distance = Math.hypot(dx, dy) || 1
  const bend = Math.min(86, distance * 0.16) * (index % 2 === 0 ? 1 : -1)
  const nx = -dy / distance
  const ny = dx / distance
  const c1x = Math.round(from.x + dx * 0.33 + nx * bend)
  const c1y = Math.round(from.y + dy * 0.33 + ny * bend)
  const c2x = Math.round(from.x + dx * 0.67 + nx * bend)
  const c2y = Math.round(from.y + dy * 0.67 + ny * bend)
  const d = `M ${from.x} ${from.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${to.x} ${to.y}`
  // Fracht-Tags golden verteilt auf der Kurve, damit sie sich nicht stapeln.
  const t = 0.24 + ((index * 0.6180339887) % 1) * 0.52
  const u = 1 - t
  const labelX = u * u * u * from.x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * to.x
  const labelY = u * u * u * from.y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * to.y
  return {
    d,
    labelX: Math.round(labelX),
    labelY: Math.round(labelY),
    curve: [from.x, from.y, c1x, c1y, c2x, c2y, to.x, to.y],
  }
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

export function stageNodeDetail(node) {
  return nodeDetail(node)
}
