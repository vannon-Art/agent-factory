// DOM-Schreibhelfer der Buehne: setzen nur Positionen, Cues und das gestrichelte
// Ambient-Bild auf bereits gerenderte Elemente. Kein React, keine Messungen,
// keine eigenen Zeitquellen. Der Aufrufer liefert Layout, Positionen und Frames.
import { curvePath } from './stage-idle.mjs'

const EDGE_PARTS = ['shadow', 'core', 'flow']
const roleId = (role) => `role:${String(role || '').trim()}`

export function setEdgePart(dom, id, kind, el) {
  const entry = dom.edgeParts.get(id) || {}
  entry[kind] = el
  dom.edgeParts.set(id, entry)
}

export function toneMaps(cues, edges) {
  const roleTone = {}
  const nodeTone = {}
  if (!cues.length) return { roleTone, nodeTone }
  const edgesById = new Map(edges.map((edge) => [edge.id, edge]))
  const assign = (id, tone) => {
    if (!id) return
    if (id.startsWith('role:')) roleTone[id] = tone
    else nodeTone[id] = tone
  }
  for (const cue of cues) {
    if (cue.kind === 'pulse') assign(cue.nodeId, cue.tone)
    else {
      const edge = edgesById.get(cue.edgeId)
      if (edge) { assign(edge.from, cue.tone); assign(edge.to, cue.tone) }
    }
  }
  return { roleTone, nodeTone }
}

export function uploadStageEdges(renderer, layout, edges, birthRef, firstLayout) {
  if (!renderer || !layout) return
  const nowSec = performance.now() / 1000
  const births = edges.map((edge) => {
    if (!birthRef.current.has(edge.id)) {
      birthRef.current.set(edge.id, firstLayout ? nowSec - 10 : nowSec)
    }
    return birthRef.current.get(edge.id)
  })
  renderer.setEdges(edges, layout.width, layout.height, births)
}

export function applyStagePositions(dom, layout, positions, edges) {
  for (const node of layout.nodes) {
    const at = positions.get(node.id)
    if (!at) continue
    const roleEl = dom.roleSlots.get(node.id)
    if (roleEl) {
      roleEl.style.left = `${(at.x / layout.width) * 100}%`
      roleEl.style.top = `${(at.y / layout.height) * 100}%`
    }
    const detailEl = dom.details.get(node.id)
    if (detailEl) {
      detailEl.style.setProperty('--node-x', `${(at.x / layout.width) * 100}%`)
      detailEl.style.setProperty('--node-y', `${(at.y / layout.height) * 100}%`)
    }
  }
  const edgesById = new Map(edges.map((edge) => [edge.id, edge]))
  for (const [id, parts] of dom.edgeParts) {
    const edge = edgesById.get(id)
    if (!edge) continue
    for (const kind of EDGE_PARTS) parts[kind]?.setAttribute('d', edge.d)
  }
  for (const [id, tag] of dom.edgeTags) {
    const edge = edgesById.get(id)
    if (edge && tag) tag.setAttribute('transform', `translate(${edge.labelX} ${edge.labelY})`)
  }
}

export function clearAmbientSlot(dom, id) {
  const el = dom.roleSlots.get(id)
  if (!el) return
  el.classList.remove('is-ambient-lunge', 'is-ambient-hit')
  el.style.setProperty('--dx', '0px')
  el.style.setProperty('--dy', '0px')
}

export function clearAmbientLunge(dom, prevLungeRef) {
  if (prevLungeRef.current) clearAmbientSlot(dom, prevLungeRef.current)
  prevLungeRef.current = ''
}

export function paintCueFrame(dom, cue, frame) {
  const root = dom.cues.get(cue.id)
  if (!root) return
  if (!frame.visible) { root.style.opacity = '0'; return }
  root.style.opacity = String(frame.opacity ?? 1)
  if (cue.kind === 'pulse') {
    root.setAttribute('transform', `translate(${frame.x.toFixed(1)} ${frame.y.toFixed(1)}) scale(${(frame.r / 28).toFixed(3)})`)
  } else {
    root.setAttribute('transform', `translate(${frame.x.toFixed(1)} ${frame.y.toFixed(1)})`)
  }
}

export function paintAmbientFrame(dom, frame, prevLungeRef) {
  const lungeId = frame.lunge?.role ? roleId(frame.lunge.role) : ''
  if (prevLungeRef.current && prevLungeRef.current !== lungeId) clearAmbientSlot(dom, prevLungeRef.current)
  if (lungeId) {
    const slot = dom.roleSlots.get(lungeId)
    if (slot && frame.lunge) {
      slot.style.setProperty('--dx', `${frame.lunge.dx || 0}px`)
      slot.style.setProperty('--dy', `${frame.lunge.dy || 0}px`)
      slot.classList.toggle('is-ambient-lunge', Boolean(frame.lunge.active))
      slot.classList.toggle('is-ambient-hit', frame.beat === 'hit')
    }
  }
  prevLungeRef.current = lungeId
  const amb = dom.ambient
  const bubble = frame.bubble
  if (amb.bubble) {
    const visible = Boolean(bubble?.visible)
    amb.bubble.style.opacity = visible ? String(bubble.opacity) : '0'
    if (visible) {
      amb.bubble.setAttribute('transform', `translate(${bubble.x.toFixed(1)} ${bubble.y.toFixed(1)})`)
      if (amb.bubbleText) amb.bubbleText.textContent = bubble.text
      if (amb.bubbleRect) {
        const width = Math.max(64, Math.min(196, bubble.text.length * 5.6 + 20))
        amb.bubbleRect.setAttribute('width', width)
        amb.bubbleRect.setAttribute('x', -width / 2)
      }
    }
  }
  if (amb.trail) {
    amb.trail.style.opacity = bubble?.visible ? String(0.65 * bubble.opacity) : '0'
    if (bubble?.visible && bubble.curve) amb.trail.setAttribute('d', curvePath(bubble.curve))
  }
  if (amb.bug) {
    const bug = frame.bug
    amb.bug.style.opacity = bug?.visible ? '1' : '0'
    if (bug?.visible) {
      amb.bug.setAttribute('transform', `translate(${bug.x.toFixed(1)} ${bug.y.toFixed(1)}) rotate(${bug.heading.toFixed(1)})`)
    }
  }
  const dust = Array.isArray(frame.dust) ? frame.dust : []
  for (let i = 0; i < 6; i += 1) {
    const el = amb.dust[i]
    if (!el) continue
    const part = dust[i]
    if (part && part.opacity > 0) {
      el.setAttribute('cx', part.x)
      el.setAttribute('cy', part.y)
      el.setAttribute('r', part.r)
      el.style.opacity = String(part.opacity)
    } else el.style.opacity = '0'
  }
}
