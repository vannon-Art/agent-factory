// Ambient-Skript fuer das Pausenlager: derselbe Graph, aber klar als Theater
// markiert. Takte: walk (Bug krabbelt eine echte Kante entlang), lunge (Portraet
// stossen 20 px in Bug-Richtung), hit (Bug zerfaellt zu Staub), say (Sprechblase
// wandert zwischen Rollen). Keine erfundenen Events, keine Jobs, keine Drops.
// Alles rein; Story, lokale Zeit und aktuelle Geometrie kommen von aussen.
import { STORY_BEAT_MS } from './idle-story.mjs'
import { bezierAt, easeInOut } from './stage-cues.mjs'
import { nodeObstacles, placeFloatingPill, pillWidth, tagObstacles, truncatePillText } from './stage-labels.mjs'

export const AMBIENT_FADE_MS = 300
export const AMBIENT_MUTE_MS = 900
export const LUNGE_PX = 20
const WALK_END = 0.52
const LUNGE_END = 0.68
const HIT_END = 0.86

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

function roleNode(role) {
  return String(role || '').trim() ? `role:${String(role).trim()}` : ''
}

function nodePoint(nodes, positions, id) {
  if (!id) return null
  const at = positions?.get?.(id)
  if (at && Number.isFinite(at.x) && Number.isFinite(at.y)) return at
  const node = (Array.isArray(nodes) ? nodes : []).find((entry) => entry && entry.id === id)
  return node && Number.isFinite(node.x) && Number.isFinite(node.y) ? { x: node.x, y: node.y } : null
}

function roleOfNode(node) {
  if (!node) return ''
  if (typeof node.role === 'string' && node.role.trim()) return node.role.trim()
  return typeof node.id === 'string' && node.id.startsWith('role:') ? node.id.slice(5) : ''
}

function bendCurve(from, to) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const dist = Math.hypot(dx, dy) || 1
  const bow = Math.min(26, dist * 0.12)
  return [
    from.x, from.y,
    from.x + dx * 0.33, from.y + dy * 0.33 - bow,
    from.x + dx * 0.67, from.y + dy * 0.67 - bow,
    to.x, to.y,
  ]
}

export function curvePath(curve) {
  if (!Array.isArray(curve) || curve.length !== 8 || !curve.every((value) => Number.isFinite(value))) return ''
  return `M ${curve[0]} ${curve[1]} C ${curve[2]} ${curve[3]}, ${curve[4]} ${curve[5]}, ${curve[6]} ${curve[7]}`
}

function positionedNodes(nodes, positions) {
  const map = positions && typeof positions.get === 'function' ? positions : null
  return (Array.isArray(nodes) ? nodes : []).map((node) => {
    if (!node || typeof node !== 'object') return node
    const at = map?.get?.(node.id)
    return at && Number.isFinite(at.x) && Number.isFinite(at.y) ? { ...node, x: at.x, y: at.y } : node
  })
}

function speechPacket(story, localMs, beatMs, nodes, positions, bounds, edges) {
  const actors = Array.isArray(story.actors) ? story.actors : []
  const speaker = (typeof story.speaker === 'string' && story.speaker.trim()) || actors[0] || ''
  const listener = actors.find((role) => role && role !== speaker) || speaker
  const from = nodePoint(nodes, positions, roleNode(speaker))
  const to = nodePoint(nodes, positions, roleNode(listener))
  const text = truncatePillText(story.text, 20)
  if (!from || !to || !text) return null
  const curve = bendCurve(from, to)
  const travel = clamp(localMs / (beatMs * 0.78), 0, 1)
  const at = bezierAt(curve, easeInOut(travel))
  const fadeAt = beatMs * 0.82
  const opacity = localMs <= fadeAt ? 1 : clamp(1 - (localMs - fadeAt) / (beatMs * 0.18), 0, 1)
  const width = pillWidth(text, { charWidth: 5.6, padding: 20, min: 64, max: 168 })
  const obstacles = [...nodeObstacles(positionedNodes(nodes, positions)), ...tagObstacles(edges)]
  const spot = placeFloatingPill({ x: at.x, y: at.y }, { w: width, h: 22 }, { obstacles, bounds })
  const detail = typeof story.text === 'string' ? story.text.trim() : text
  return {
    visible: opacity > 0.01, x: spot.x, y: spot.y, opacity, text, detail, width,
    fromRole: speaker, toRole: listener, curve,
  }
}

function chooseBugEdge(edges, nodes) {
  const list = (Array.isArray(edges) ? edges : []).filter((edge) => Array.isArray(edge?.curve)
    && edge.curve.length === 8 && edge.curve.every((value) => Number.isFinite(value)))
  if (!list.length) return null
  const roleIds = new Map()
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node || node.type !== 'role') continue
    const role = roleOfNode(node)
    if (role) roleIds.set(node.id, role)
  }
  const connected = list.filter((edge) => roleIds.has(edge.from) || roleIds.has(edge.to))
  if (connected.length) {
    const edge = connected[0]
    const roleId = roleIds.has(edge.to) ? edge.to : edge.from
    return { edge, reverse: edge.from === roleId, role: roleIds.get(roleId) }
  }
  const edge = list[0]
  const end = bezierAt(edge.curve, 1)
  let best = null
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node || node.type !== 'role') continue
    const dist = Math.hypot(node.x - end.x, node.y - end.y)
    if (!best || dist < best.dist) best = { role: roleOfNode(node), dist }
  }
  return best && best.role ? { edge, reverse: false, role: best.role } : null
}

function bugScript(localMs, beatMs, chosen, nodes, positions) {
  if (!chosen) return { beat: 'say', bug: null, dust: [], lunge: null }
  const { edge, reverse, role } = chosen
  const hitT = 0.94
  let tBug = 0
  let beat = 'say'
  if (localMs < beatMs * WALK_END) {
    beat = 'walk'
    tBug = 0.04 + 0.72 * easeInOut(localMs / (beatMs * WALK_END))
  } else if (localMs < beatMs * LUNGE_END) {
    beat = 'lunge'
    const p = (localMs - beatMs * WALK_END) / (beatMs * (LUNGE_END - WALK_END))
    tBug = 0.76 + (hitT - 0.76) * p
  } else if (localMs < beatMs * HIT_END) {
    beat = 'hit'
    tBug = hitT
  } else {
    beat = 'say'
    tBug = hitT
  }
  const edgeT = reverse ? 1 - tBug : tBug
  const point = bezierAt(edge.curve, edgeT)
  const aheadT = clamp(edgeT + (reverse ? -0.012 : 0.012), 0, 1)
  const ahead = bezierAt(edge.curve, aheadT)
  const heading = (Math.atan2(ahead.y - point.y, ahead.x - point.x) * 180) / Math.PI
  const hitPoint = bezierAt(edge.curve, reverse ? 1 - hitT : hitT)
  const portrait = nodePoint(nodes, positions, roleNode(role))
  let lunge = null
  if (portrait) {
    const dx = point.x - portrait.x
    const dy = point.y - portrait.y
    const dist = Math.hypot(dx, dy) || 1
    const power = beat === 'lunge'
      ? Math.sin(clamp((localMs - beatMs * WALK_END) / (beatMs * (LUNGE_END - WALK_END)), 0, 1) * Math.PI)
      : 0
    lunge = {
      role, active: power > 0.02,
      dx: Math.round((dx / dist) * LUNGE_PX * power * 100) / 100,
      dy: Math.round((dy / dist) * LUNGE_PX * power * 100) / 100,
    }
  }
  const bug = localMs < beatMs * LUNGE_END
    ? { visible: true, x: point.x, y: point.y, heading, opacity: 1 }
    : { visible: false, x: hitPoint.x, y: hitPoint.y, heading, opacity: 0 }
  const dust = []
  if (beat === 'hit') {
    const phase = clamp((localMs - beatMs * LUNGE_END) / (beatMs * (HIT_END - LUNGE_END)), 0, 1)
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2 + 0.35
      const radius = 5 + 22 * phase
      dust.push({
        x: Math.round((hitPoint.x + Math.cos(angle) * radius) * 10) / 10,
        y: Math.round((hitPoint.y + Math.sin(angle) * radius - 6 * phase) * 10) / 10,
        r: Math.round((2.6 * (1 - phase * 0.45)) * 100) / 100,
        opacity: Math.round((1 - phase) ** 1.4 * 100) / 100,
      })
    }
  }
  return { beat, bug, dust, lunge }
}

export function ambientFrame(story, localMs, { nodes = [], edges = [], positions = null, beatMs = STORY_BEAT_MS, width = 1000, height = 620 } = {}) {
  if (!story || typeof story !== 'object') return { active: false, beat: '', bubble: null, bug: null, dust: [], lunge: null }
  const rawBeat = Number(beatMs)
  const beat = Number.isFinite(rawBeat) && rawBeat > 0 ? rawBeat : STORY_BEAT_MS
  const rawLocal = Number(localMs)
  const safeLocal = Number.isFinite(rawLocal) ? rawLocal : 0
  const local = ((safeLocal % beat) + beat) % beat
  const bounds = {
    width: Number.isFinite(Number(width)) && Number(width) > 0 ? Number(width) : 1000,
    height: Number.isFinite(Number(height)) && Number(height) > 0 ? Number(height) : 620,
  }
  const bubble = speechPacket(story, local, beat, nodes, positions, bounds, edges)
  if (story.kind !== 'fight') {
    return { active: true, sceneId: story.sceneId || '', beat: 'say', localMs: local, bubble, bug: null, dust: [], lunge: null }
  }
  const chosen = chooseBugEdge(edges, nodes)
  const fight = bugScript(local, beat, chosen, nodes, positions)
  return { active: true, sceneId: story.sceneId || '', beat: fight.beat, localMs: local, bubble, bug: fight.bug, dust: fight.dust, lunge: fight.lunge }
}
