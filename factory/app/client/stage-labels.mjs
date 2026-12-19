// Reine Text- und Kollisionshelfer fuer die Buehnen-Pillen: kuerzen an
// Wortgrenzen, Breite schaetzen und Etiketten um Detailkarten und Rollen
// herumfuehren. Keine Daten werden erfunden; alle Masse sind feste Slots.
import { figureForRole } from '../cast.mjs'

const STATE_STORY = Object.freeze({
  queued: 'wartet am Feuer', running: 'legt Hand an', waiting: 'haelt den Atem an',
  review: 'tritt zum Pruefstand', complete: 'uebergibt das Werkstueck',
  complete_with_warnings: 'uebergibt mit Narben', failed: 'wird von einem Bug gebissen',
  blocked: 'sitzt im Schatten fest', partial: 'birgt ein Teilwerk',
})

export function clipText(value, max) {
  const text = String(value ?? '').trim().replace(/\s+/g, ' ')
  if (!Number.isFinite(max) || max <= 1) return ''
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

// Kuerzt bevorzugt an einer Wortgrenze; wenn keine brauchbare bleibt, hart
// auf das Limit. Der volle Text bleibt fuer Tooltip und Detail erhalten.
export function truncatePillText(value, max = 18) {
  const clean = String(value ?? '').trim().replace(/\s+/g, ' ')
  const limit = Math.max(2, Math.trunc(max))
  if (clean.length <= limit) return clean
  const room = limit - 1
  const slice = clean.slice(0, room)
  const boundary = slice.lastIndexOf(' ')
  const soft = boundary >= Math.ceil(room * 0.55) ? slice.slice(0, boundary) : slice
  const trimmed = soft.replace(/[\s·,;:./-]+$/u, '').trim()
  return `${trimmed || slice}…`
}

export function pillWidth(value, { charWidth = 6.2, padding = 18, min = 46, max = 150 } = {}) {
  const text = typeof value === 'string' ? value : ''
  const raw = Math.round(text.length * charWidth + padding)
  return Math.max(min, Math.min(max, raw))
}

function figureName(role) {
  const clean = typeof role === 'string' ? role.trim() : ''
  if (!clean) return ''
  const figure = figureForRole(clean)
  return figure ? figure.name : clean
}

// Information, die sichtbar auf der Linie transportiert wird: Kantenart plus
// echter Zustand des beteiligten Knotens, nie ein erfundener Wert.
export function edgeCargo(edge, byId) {
  const from = byId?.get(edge.from)
  const to = byId?.get(edge.to)
  const join = (...parts) => truncatePillText(parts.filter(Boolean).join(' · '), 20)
  if (edge.type === 'mission_job') return join('Stufe', to?.state)
  if (edge.type === 'job_role') return join('Rolle', from?.state, to?.role)
  if (edge.type === 'thread_job') return join('Nachricht', to?.state)
  if (edge.type === 'job_deliverable') return join('Lieferung', from?.state)
  if (edge.type === 'job_mob') return join('Gegner', from?.state)
  return truncatePillText(edge.label || edge.type, 20)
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
  } else if (edge.type === 'job_mob') {
    sender = figureName(from?.role) || 'Werkstatt'
    receiver = clipText(to?.label || 'Gegner', 14)
    phrase = stateWord(from?.state)
  } else {
    sender = clipText(from?.label || 'Knoten', 14)
    receiver = clipText(to?.label || 'Knoten', 14)
    phrase = edge.label || edge.type
  }
  return { sender, receiver, message: clipText(`${sender} → ${receiver}: ${phrase}`, 64) }
}

export function cargoWidthFor(cargo) {
  return pillWidth(cargo, { charWidth: 6.2, padding: 18, min: 48, max: 148 })
}

// Feste Schutzrechtecke: Rollen sind groesser als ihr Portraet, Detailkarten
// bekommen sechs Einheiten Luft zum naechsten Etikett.
const ROLE_BOX = Object.freeze({ w: 140, h: 172 })
const DETAIL_BOX = Object.freeze({ w: 144, h: 60 })

export function nodeObstacles(nodes) {
  const out = []
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node || !Number.isFinite(node.x) || !Number.isFinite(node.y)) continue
    const box = node.type === 'role' ? ROLE_BOX : DETAIL_BOX
    out.push({ x: node.x - box.w / 2, y: node.y - box.h / 2, w: box.w, h: box.h, id: node.id })
  }
  return out
}

function overlapArea(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  return w > 0 && h > 0 ? w * h : 0
}

function outsideBounds(rect, bounds) {
  if (!bounds || !Number.isFinite(bounds.width) || !Number.isFinite(bounds.height)) return 0
  const left = Math.max(0, 6 - rect.x)
  const top = Math.max(0, 6 - rect.y)
  const right = Math.max(0, rect.x + rect.w - (bounds.width - 6))
  const bottom = Math.max(0, rect.y + rect.h - (bounds.height - 6))
  return (left + right) * rect.h + (top + bottom) * rect.w
}

function rectAt(anchor, size, dx = 0, dy = 0) {
  return { x: anchor.x + dx - size.w / 2, y: anchor.y + dy - size.h / 2, w: size.w, h: size.h }
}

function scoreCandidate(rect, obstacles, bounds) {
  let overlap = 0
  for (const obstacle of Array.isArray(obstacles) ? obstacles : []) overlap += overlapArea(rect, obstacle)
  const outside = outsideBounds(rect, bounds)
  return { overlap, outside, total: overlap + outside }
}

function chooseCandidate(anchor, size, offsets, obstacles, bounds) {
  let best = null
  offsets.forEach(([dx, dy], index) => {
    const rect = rectAt(anchor, size, dx, dy)
    const scored = scoreCandidate(rect, obstacles, bounds)
    const candidate = { ...scored, dx, dy, index, x: anchor.x + dx, y: anchor.y + dy }
    if (!best || scored.total < best.total - 1e-6
      || (Math.abs(scored.total - best.total) <= 1e-6 && index < best.index)) best = candidate
  })
  return best
}

// Etikett einer laufenden Botschaft oder Blase: bleibt am Anker, wenn frei;
// sonst weicht es schrittweise nach oben/unten und danach zur Seite aus.
export function tagObstacles(edges = [], pad = 4) {
  const boxes = []
  for (const edge of Array.isArray(edges) ? edges : []) {
    if (!Number.isFinite(edge?.labelX) || !Number.isFinite(edge?.labelY)) continue
    const w = Math.max(1, Number(edge.cargoWidth) || 96)
    boxes.push({ x: edge.labelX - w / 2 - pad, y: edge.labelY - 9 - pad, w: w + pad * 2, h: 18 + pad * 2, id: `tag:${edge.id}` })
  }
  return boxes
}

export function placeFloatingPill(anchor, size, { obstacles = [], bounds = null, gap = 6 } = {}) {
  if (!anchor || !Number.isFinite(anchor.x) || !Number.isFinite(anchor.y)) {
    return { x: 0, y: 0, dx: 0, dy: 0, overlap: 0, outside: 0 }
  }
  const w = Math.max(1, Number(size?.w) || 1)
  const h = Math.max(1, Number(size?.h) || 1)
  const stepY = h + gap
  const stepX = w / 2 + 10
  const offsets = [[0, 0]]
  for (const k of [1, 2, 3, 4]) offsets.push([0, -k * stepY], [0, k * stepY])
  for (const k of [1, 2, 3, 4]) offsets.push([-k * stepX, 0], [k * stepX, 0])
  for (const k of [1, 2]) {
    for (const j of [1, 2, 3]) {
      offsets.push([k * stepX, -j * stepY], [-k * stepX, -j * stepY], [k * stepX, j * stepY], [-k * stepX, j * stepY])
    }
  }
  return chooseCandidate(anchor, { w, h }, offsets, obstacles, bounds)
}

function bezierPoint(curve, t) {
  const u = 1 - t
  return {
    x: u ** 3 * curve[0] + 3 * u * u * t * curve[2] + 3 * u * t * t * curve[4] + t ** 3 * curve[6],
    y: u ** 3 * curve[1] + 3 * u * u * t * curve[3] + 3 * u * t * t * curve[5] + t ** 3 * curve[7],
  }
}

function curveNormal(curve, t) {
  const u = 1 - t
  const tx = 3 * u * u * (curve[2] - curve[0]) + 6 * u * t * (curve[4] - curve[2]) + 3 * t * t * (curve[6] - curve[4])
  const ty = 3 * u * u * (curve[3] - curve[1]) + 6 * u * t * (curve[5] - curve[3]) + 3 * t * t * (curve[7] - curve[5])
  const len = Math.hypot(tx, ty) || 1
  return { x: -ty / len, y: tx / len }
}

// Fracht-Tag auf der Kurve: sucht nahe dem bevorzugten T eine freie Stelle
// ausserhalb der Karten, erst seitlich der Kurve, dann entlang der Kurve.
export function placeEdgeTag(edge, shape, obstacles = [], bounds = null) {
  const curve = Array.isArray(shape?.curve) && shape.curve.length === 8 ? shape.curve : null
  if (!curve) return { x: Number(shape?.labelX) || 0, y: Number(shape?.labelY) || 0 }
  const baseT = Number.isFinite(edge?.labelT) ? edge.labelT : 0.5
  const w = Math.max(1, Number(edge?.cargoWidth) || 96)
  const size = { w, h: 18 }
  const step = size.h + 6
  let best = null
  let index = 0
  const consider = (x, y) => {
    const scored = scoreCandidate(rectAt({ x, y }, size), obstacles, bounds)
    const candidate = { ...scored, x, y, index: index++ }
    if (!best || scored.total < best.total - 1e-6
      || (Math.abs(scored.total - best.total) <= 1e-6 && candidate.index < best.index)) best = candidate
    return scored.total <= 1e-6
  }
  for (const delta of [0, 0.06, -0.06, 0.14, -0.14, 0.24, -0.24, 0.36, -0.36, 0.46, -0.46]) {
    const t = Math.min(0.94, Math.max(0.06, baseT + delta))
    const point = bezierPoint(curve, t)
    const normal = curveNormal(curve, t)
    if (consider(point.x, point.y)) return { x: Math.round(best.x), y: Math.round(best.y) }
    for (let k = 1; k <= 12; k += 1) {
      for (const sign of [1, -1]) {
        if (consider(point.x + normal.x * sign * k * step, point.y + normal.y * sign * k * step)
          || consider(point.x + sign * k * step, point.y)
          || consider(point.x, point.y + sign * k * step)) {
          return { x: Math.round(best.x), y: Math.round(best.y) }
        }
      }
    }
  }
  return { x: Math.round(best.x), y: Math.round(best.y) }
}
