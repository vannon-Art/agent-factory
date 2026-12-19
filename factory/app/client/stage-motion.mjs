// Bewegungsschicht der Buehne: jeder Knoten hat eine Position, die per gedaempfter
// Feder auf sein Slot-Ziel laeuft. Neue Knoten starten am naechsten vorhandenen
// Elternknoten (Geburt aus dem Graphen), nicht aus dem Nichts und nicht auf einem
// Index-Sprung. Alles rein: die Zeit kommt von aussen.
import { buildEdgeShape } from './stage-graph.mjs'
import { placeEdgeTag } from './stage-labels.mjs'

const STIFF = 140
const DAMP = 2 * Math.sqrt(STIFF)
const MAX_STEP = 0.032
const REST_DIST = 0.35
const REST_SPEED = 3

export function createMotion() {
  return { items: new Map(), moving: false }
}

function isResting(item) {
  return Math.abs(item.tx - item.x) < REST_DIST && Math.abs(item.ty - item.y) < REST_DIST
    && Math.abs(item.vx) < REST_SPEED && Math.abs(item.vy) < REST_SPEED
}

// Neue Knoten erben die aktuelle Position eines bereits vorhandenen Nachbarn.
// Auch Ketten neuer Knoten haengen sich per BFS an den ersten bekannten Vorfahren.
function spawnPoints(items, nodes, edges) {
  const spawn = new Map()
  const unknown = new Set()
  const ids = new Set()
  for (const node of nodes) {
    ids.add(node.id)
    if (!items.has(node.id)) unknown.add(node.id)
  }
  if (!unknown.size) return spawn
  const neighbours = new Map()
  const link = (a, b) => {
    if (!ids.has(a) || !ids.has(b)) return
    if (!neighbours.has(a)) neighbours.set(a, [])
    if (!neighbours.has(b)) neighbours.set(b, [])
    neighbours.get(a).push(b)
    neighbours.get(b).push(a)
  }
  for (const edge of edges) link(edge.from, edge.to)
  for (const id of unknown) {
    const queue = [id]
    const seen = new Set([id])
    let origin = null
    while (queue.length && !origin) {
      const current = queue.shift()
      for (const next of neighbours.get(current) || []) {
        if (seen.has(next)) continue
        seen.add(next)
        if (!unknown.has(next) && items.has(next)) { origin = items.get(next); break }
        queue.push(next)
      }
    }
    if (origin) spawn.set(id, origin)
  }
  return spawn
}

// Setzt neue Ziele. Mit snap springen alle sofort ans Ziel (reduzierte Bewegung).
export function retarget(motion, nodes, edges = [], { snap = false } = {}) {
  const spawn = snap ? new Map() : spawnPoints(motion.items, nodes, edges)
  const keep = new Set()
  for (const node of nodes) {
    keep.add(node.id)
    const item = motion.items.get(node.id)
    if (!item) {
      const origin = spawn.get(node.id)
      motion.items.set(node.id, {
        x: origin ? origin.x : node.x, y: origin ? origin.y : node.y,
        vx: 0, vy: 0, tx: node.x, ty: node.y,
      })
    } else {
      item.tx = node.x
      item.ty = node.y
      if (snap) {
        item.x = node.x
        item.y = node.y
        item.vx = 0
        item.vy = 0
      }
    }
  }
  for (const id of [...motion.items.keys()]) if (!keep.has(id)) motion.items.delete(id)
  motion.moving = [...motion.items.values()].some((item) => !isResting(item))
  return motion.moving
}

// Ein Schritt in Sekunden; grosse Zeitspruenge werden gekappt, damit die Feder
// bei einem Tab-Wechsel nicht explodiert. Liefert, ob noch etwas laeuft.
export function stepMotion(motion, dtSeconds) {
  const dt = Math.min(Math.max(Number(dtSeconds) || 0, 0), MAX_STEP)
  let moving = false
  for (const item of motion.items.values()) {
    if (isResting(item)) {
      item.x = item.tx
      item.y = item.ty
      item.vx = 0
      item.vy = 0
      continue
    }
    item.vx += (STIFF * (item.tx - item.x) - DAMP * item.vx) * dt
    item.vy += (STIFF * (item.ty - item.y) - DAMP * item.vy) * dt
    item.x += item.vx * dt
    item.y += item.vy * dt
    moving = true
  }
  motion.moving = moving
  return moving
}

export function positionsOf(motion) {
  const map = new Map()
  for (const [id, item] of motion.items) map.set(id, { x: item.x, y: item.y })
  return map
}

// Kurven folgen den Knoten: gleiche Kanten, neue Geometrie aus den aktuellen
// Positionen. Der stabile Seed bleibt erhalten, damit keine Kante die Seite wechselt.
export function reshapeEdges(edges, positions) {
  return edges.map((edge) => {
    const from = positions.get(edge.from)
    const to = positions.get(edge.to)
    if (!from || !to) return edge
    const shape = buildEdgeShape(from, to, edge.seed ?? edge.id ?? 0, edge.labelT)
    const spot = edge.tagObstacles ? placeEdgeTag(edge, shape, edge.tagObstacles, edge.tagBounds) : shape
    return {
      ...edge, ...shape, labelX: spot.x, labelY: spot.y,
      tagLeaderX: shape.labelX - spot.x, tagLeaderY: shape.labelY - spot.y,
    }
  })
}
