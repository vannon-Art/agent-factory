// DOM-Schreibhelfer der Buehne: setzen nur Positionen, Cues und das gestrichelte
// Ambient-Bild auf bereits gerenderte Elemente. Kein React, keine Messungen,
// keine eigenen Zeitquellen; die Zeit kommt von aussen (oder als Fallback fuer
// bestehende Aufrufer). Fehlende Elemente und kaputte Frames duerfen nie crashen.
import { curvePath } from './stage-idle.mjs'
import { pillWidth } from './stage-labels.mjs'

const EDGE_PARTS = ['shadow', 'core', 'flow']
const roleId = (role) => `role:${String(role || '').trim()}`
const finite = (value, fallback = 0) => (Number.isFinite(value) ? value : fallback)

export function setEdgePart(dom, id, kind, el) {
  if (!dom?.edgeParts || typeof id !== 'string' || !kind) return
  const entry = dom.edgeParts.get(id) || {}
  entry[kind] = el || null
  dom.edgeParts.set(id, entry)
}

export function toneMaps(cues, edges) {
  const roleTone = {}
  const nodeTone = {}
  const list = Array.isArray(cues) ? cues.filter((cue) => cue && typeof cue === 'object') : []
  const edgeList = Array.isArray(edges) ? edges.filter((edge) => edge && typeof edge === 'object') : []
  if (!list.length) return { roleTone, nodeTone }
  const edgesById = new Map(edgeList.map((edge) => [edge.id, edge]))
  const assign = (id, tone) => {
    if (typeof id !== 'string' || !id) return
    if (id.startsWith('role:')) roleTone[id] = tone
    else nodeTone[id] = tone
  }
  for (const cue of list) {
    if (cue.kind === 'pulse') assign(cue.nodeId, cue.tone)
    else {
      const edge = edgesById.get(cue.edgeId)
      if (edge) { assign(edge.from, cue.tone); assign(edge.to, cue.tone) }
    }
  }
  return { roleTone, nodeTone }
}

export function uploadStageEdges(renderer, layout, edges, birthRef, firstLayout, nowSec = performance.now() / 1000) {
  if (!renderer || !layout) return
  const list = Array.isArray(edges) ? edges.filter((edge) => edge && typeof edge === 'object') : []
  const time = Number.isFinite(nowSec) ? nowSec : performance.now() / 1000
  const store = birthRef?.current instanceof Map ? birthRef.current : new Map()
  const births = list.map((edge) => {
    if (!store.has(edge.id)) store.set(edge.id, firstLayout ? time - 10 : time)
    return store.get(edge.id)
  })
  renderer.setEdges(list, layout.width || 1000, layout.height || 620, births)
}

export function applyStagePositions(dom, layout, positions, edges) {
  if (!dom || !layout || !positions?.get) return
  const width = layout.width || 1000
  const height = layout.height || 620
  for (const node of Array.isArray(layout.nodes) ? layout.nodes : []) {
    if (!node?.id) continue
    const at = positions.get(node.id)
    if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.y)) continue
    const roleEl = dom.roleSlots?.get?.(node.id)
    if (roleEl?.style) {
      roleEl.style.left = `${(at.x / width) * 100}%`
      roleEl.style.top = `${(at.y / height) * 100}%`
    }
    const detailEl = dom.details?.get?.(node.id)
    if (detailEl?.style?.setProperty) {
      detailEl.style.setProperty('--node-x', `${(at.x / width) * 100}%`)
      detailEl.style.setProperty('--node-y', `${(at.y / height) * 100}%`)
    }
  }
  const edgesById = new Map((Array.isArray(edges) ? edges : [])
    .filter((edge) => edge && typeof edge === 'object')
    .map((edge) => [edge.id, edge]))
  if (dom.edgeParts instanceof Map) {
    for (const [id, parts] of dom.edgeParts) {
      const edge = edgesById.get(id)
      if (!edge || !parts || typeof edge.d !== 'string') continue
      for (const kind of EDGE_PARTS) parts[kind]?.setAttribute?.('d', edge.d)
    }
  }
  if (dom.edgeTags instanceof Map) {
    for (const [id, tag] of dom.edgeTags) {
      const edge = edgesById.get(id)
      if (!edge || !tag?.setAttribute || !Number.isFinite(edge.labelX) || !Number.isFinite(edge.labelY)) continue
      tag.setAttribute('transform', `translate(${edge.labelX} ${edge.labelY})`)
    }
  }
}

export function clearAmbientSlot(dom, id) {
  const el = dom?.roleSlots?.get?.(id)
  if (!el) return
  el.classList?.remove?.('is-ambient-lunge', 'is-ambient-hit')
  el.style?.setProperty?.('--dx', '0px')
  el.style?.setProperty?.('--dy', '0px')
}

export function clearAmbientLunge(dom, prevLungeRef) {
  if (!prevLungeRef) return
  if (prevLungeRef.current) clearAmbientSlot(dom, prevLungeRef.current)
  prevLungeRef.current = ''
}

export function paintCueFrame(dom, cue, frame) {
  const root = cue?.id ? dom?.cues?.get?.(cue.id) : null
  if (!root?.style) return
  if (!frame || frame.visible !== true || !Number.isFinite(frame.x) || !Number.isFinite(frame.y)) {
    root.style.opacity = '0'
    root.style.pointerEvents = 'none'
    return
  }
  root.style.opacity = String(Number.isFinite(frame.opacity) ? frame.opacity : 1)
  root.style.pointerEvents = cue.kind === 'packet' && cue.label ? 'auto' : 'none'
  if (typeof root.setAttribute !== 'function') return
  if (cue.kind === 'pulse') {
    const radius = Number.isFinite(frame.r) && frame.r > 0 ? frame.r : 28
    root.setAttribute('transform', `translate(${frame.x.toFixed(1)} ${frame.y.toFixed(1)}) scale(${(radius / 28).toFixed(3)})`)
  } else {
    root.setAttribute('transform', `translate(${frame.x.toFixed(1)} ${frame.y.toFixed(1)})`)
    const labelEl = dom?.cueLabels?.get?.(cue.id)
    if (labelEl?.setAttribute) {
      const dx = Number.isFinite(frame.labelDx) ? frame.labelDx : 0
      const dy = Number.isFinite(frame.labelDy) ? frame.labelDy : -21
      labelEl.setAttribute('transform', `translate(${dx.toFixed(1)} ${dy.toFixed(1)})`)
    }
  }
}

export function paintAmbientFrame(dom, frame, prevLungeRef) {
  if (!dom || !frame || typeof frame !== 'object') return
  const lunge = frame.lunge && typeof frame.lunge === 'object' ? frame.lunge : null
  const lungeId = typeof lunge?.role === 'string' && lunge.role.trim() ? roleId(lunge.role) : ''
  if (prevLungeRef) {
    if (prevLungeRef.current && prevLungeRef.current !== lungeId) clearAmbientSlot(dom, prevLungeRef.current)
    prevLungeRef.current = lungeId
  }
  if (lungeId && lunge) {
    const slot = dom.roleSlots?.get?.(lungeId)
    if (slot) {
      slot.style?.setProperty?.('--dx', `${finite(lunge.dx)}px`)
      slot.style?.setProperty?.('--dy', `${finite(lunge.dy)}px`)
      slot.classList?.toggle?.('is-ambient-lunge', Boolean(lunge.active))
      slot.classList?.toggle?.('is-ambient-hit', frame.beat === 'hit')
    }
  }
  const amb = dom.ambient
  if (!amb || typeof amb !== 'object') return
  const bubble = frame.bubble && typeof frame.bubble === 'object' ? frame.bubble : null
  if (amb.bubble) {
    const visible = Boolean(bubble?.visible) && Number.isFinite(bubble.x) && Number.isFinite(bubble.y)
    const opacity = visible ? finite(bubble.opacity, 0) : 0
    if (amb.bubble.style) {
      amb.bubble.style.opacity = String(opacity)
      amb.bubble.style.pointerEvents = visible ? 'auto' : 'none'
    }
    if (visible) {
      amb.bubble.setAttribute?.('transform', `translate(${bubble.x.toFixed(1)} ${bubble.y.toFixed(1)})`)
      const text = typeof bubble.text === 'string' ? bubble.text : ''
      if (amb.bubbleText) amb.bubbleText.textContent = text
      if (amb.bubbleTitle) amb.bubbleTitle.textContent = typeof bubble.detail === 'string' && bubble.detail ? bubble.detail : text
      if (amb.bubbleRect) {
        const width = Number.isFinite(bubble.width)
          ? bubble.width
          : pillWidth(text, { charWidth: 5.6, padding: 20, min: 64, max: 168 })
        amb.bubbleRect.setAttribute?.('width', width)
        amb.bubbleRect.setAttribute?.('x', -width / 2)
      }
    }
  }
  if (amb.trail) {
    if (amb.trail.style) amb.trail.style.opacity = bubble?.visible ? String(0.65 * finite(bubble.opacity, 0)) : '0'
    if (bubble?.visible && amb.trail.setAttribute) {
      const path = curvePath(bubble.curve)
      if (path) amb.trail.setAttribute('d', path)
    }
  }
  const bug = frame.bug && typeof frame.bug === 'object' ? frame.bug : null
  if (amb.bug) {
    const visible = Boolean(bug?.visible) && Number.isFinite(bug.x) && Number.isFinite(bug.y)
    if (amb.bug.style) amb.bug.style.opacity = visible ? '1' : '0'
    if (visible) {
      amb.bug.setAttribute?.('transform', `translate(${bug.x.toFixed(1)} ${bug.y.toFixed(1)}) rotate(${finite(bug.heading).toFixed(1)})`)
    }
  }
  const dust = Array.isArray(frame.dust) ? frame.dust : []
  if (Array.isArray(amb.dust)) {
    for (let i = 0; i < Math.min(6, amb.dust.length); i += 1) {
      const el = amb.dust[i]
      if (!el) continue
      const part = dust[i]
      const valid = part && Number.isFinite(part.x) && Number.isFinite(part.y) && Number.isFinite(part.r)
        && Number.isFinite(part.opacity)
      if (valid && part.opacity > 0) {
        el.setAttribute?.('cx', part.x)
        el.setAttribute?.('cy', part.y)
        el.setAttribute?.('r', part.r)
        if (el.style) el.style.opacity = String(part.opacity)
      } else if (el.style) el.style.opacity = '0'
    }
  }
}
