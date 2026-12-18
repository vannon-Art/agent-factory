import { useEffect, useMemo, useRef, useState } from 'react'
import { CAST, figureForRole, roleName } from './cast.mjs'
import { figureStateForRole } from './client/chat.mjs'
import { latestJobForRole } from './client/leitstand.mjs'
import { figureMoodLabel } from './client/game-feel.mjs'
import { figureImageFor, visualStateForRoleState } from './assetMap.mjs'
import { edgeTypeLabel, graphSummary, nodeDetail, nodeTypeLabel } from './client/graph.mjs'
import { buildStageLayout } from './client/stage-graph.mjs'
import './stage-graph.css'

// Die Buehne ist der Graph: Rollen-Portraets, Auftraege, Missionen, Threads und
// Lieferungen aus der echten Projektion. Linien wachsen beim Erscheinen, tragen
// ihre Information sichtbar mit und verschwinden mit ihren echten Daten.
const STATE_LABEL = Object.freeze({
  idle: 'bereit', waiting: 'wartet', active: 'laeuft', review: 'prueft', done: 'fertig', failed: 'gescheitert',
})
const CAST_ROLES = Object.freeze(CAST.map((figure) => figure.role))

function roleInitial(name) {
  const clean = String(name || '').trim()
  return clean ? clean.slice(0, 1).toUpperCase() : '?'
}

function stateLabel(runtimeState, visualState) {
  if (runtimeState === 'blocked') return 'blockiert'
  if (runtimeState === 'partial') return 'teilweise'
  return STATE_LABEL[visualState] || visualState
}

function clipLabel(value, max = 30) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return 'unbenannt'
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function usePrefersReducedMotion() {
  const query = () => (typeof window !== 'undefined' && window.matchMedia
    ? Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    : false)
  const [reduced, setReduced] = useState(query)
  useEffect(() => {
    const media = typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null
    if (!media) return undefined
    const onChange = () => setReduced(Boolean(media.matches))
    media.addEventListener?.('change', onChange)
    return () => media.removeEventListener?.('change', onChange)
  }, [])
  return reduced
}

function RoleNode({ node, jobs, activeRole, onSelectRole }) {
  const role = node.role
  const runtimeState = figureStateForRole(jobs, role)
  const rawState = latestJobForRole(jobs, role)?.state
  const visual = visualStateForRoleState(rawState || runtimeState, role)
  const label = stateLabel(runtimeState, visual)
  const figure = figureForRole(role) || { id: role, role, name: roleName(role), accent: '#c9b8a0', perspective: '' }
  const image = figureImageFor(role, visual)
  const mood = figureMoodLabel(rawState || runtimeState)
  const isActive = Boolean(activeRole) && activeRole === role
  const figureLabel = figure.name || roleName(role)
  return (
    <button
      type="button"
      className={`stage-figure stage-graph-node stage-graph-role is-${visual}${isActive ? ' is-speaking' : ''}`}
      style={{ '--accent': figure.accent }}
      data-role={role}
      data-node-id={node.id}
      data-node-type="role"
      data-state={visual}
      data-runtime-state={runtimeState}
      data-active={isActive ? 'true' : 'false'}
      data-mood={mood}
      title={mood}
      aria-label={`${figureLabel} · ${role} · ${label}`}
      onClick={() => onSelectRole?.(role)}
    >
      <span className="stage-avatar">
        {image ? (
          <img
            key={`${role}-${visual}-${runtimeState}`}
            className="stage-portrait"
            src={image}
            alt={figureLabel}
            draggable="false"
          />
        ) : (
          <span className="stage-fallback" aria-hidden="true">{roleInitial(figureLabel)}</span>
        )}
        <span className="avatar-ring" aria-hidden="true" />
      </span>
      <span className="stage-nameplate">
        <strong className="stage-name">{figureLabel}</strong>
        <span className="stage-role">{role}</span>
        <span className={`stage-state state-${visual}`}>{label}</span>
      </span>
    </button>
  )
}

function DetailNode({ node, width, height }) {
  const detail = nodeDetail(node)
  const state = typeof node.state === 'string' && node.state ? node.state : ''
  const label = clipLabel(node.label, 30)
  return (
    <article
      className="stage-graph-node stage-graph-detail"
      style={{
        '--node-x': `${(node.x / width) * 100}%`,
        '--node-y': `${(node.y / height) * 100}%`,
      }}
      data-node-id={node.id}
      data-node-type={node.type}
      title={`${nodeTypeLabel(node.type)}: ${node.label}${detail ? ` · ${detail}` : ''}`}
    >
      <span className="stage-graph-node-head">
        <span className="stage-graph-kind">{nodeTypeLabel(node.type)}</span>
        {state ? <span className={`stage-graph-state state-${state}`}>{state}</span> : null}
      </span>
      <strong className="stage-graph-label">{label}</strong>
      {detail ? <span className="stage-graph-detail-text">{detail}</span> : null}
    </article>
  )
}

export function StageGraph({ graph = null, jobs = [], activeRole = '', onSelectRole }) {
  const reduced = usePrefersReducedMotion()
  const layout = useMemo(
    () => buildStageLayout(graph, { baseRoles: [...CAST_ROLES, activeRole].filter(Boolean) }),
    [graph, activeRole],
  )
  const pathRefs = useRef(new Map())
  const packetRefs = useRef(new Map())
  const startRef = useRef(0)
  // Fracht-Pakete wandern per rAF entlang der echten Kante; reduced motion
  // blendet sie aus, die sichtbaren Fracht-Tags bleiben stehen.
  useEffect(() => {
    if (reduced) return undefined
    if (!startRef.current) startRef.current = performance.now()
    let raf = 0
    const tick = (now) => {
      for (const edge of layout.edges) {
        const pathEl = pathRefs.current.get(edge.id)
        const packetEl = packetRefs.current.get(edge.id)
        if (!pathEl || !packetEl || typeof pathEl.getTotalLength !== 'function') continue
        const length = pathEl.getTotalLength()
        if (!length) continue
        const duration = 3400 + (edge.index % 5) * 600
        const phase = ((now - startRef.current + edge.index * 617) % duration) / duration
        const point = pathEl.getPointAtLength(phase * length)
        packetEl.setAttribute('transform', `translate(${point.x.toFixed(1)} ${point.y.toFixed(1)})`)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [layout, reduced])
  const roleNodes = layout.nodes.filter((node) => node.type === 'role')
  const detailNodes = layout.nodes.filter((node) => node.type !== 'role')
  return (
    <div className="stage-graph-scroll">
      <section className="stage-graph" data-testid="stage-graph" data-nodes={layout.counts.nodes} data-edges={layout.counts.edges} aria-label="Buehnen-Graph">
        <div className="stage-graph-meta">
          <span className="stage-graph-summary">{graphSummary(layout.view)}</span>
          <span className="stage-graph-hint">Buehne ist Graph: echte Knoten, wachsende Linien, sichtbare Informationen.</span>
        </div>
        <div className="stage-graph-canvas" style={{ aspectRatio: `${layout.width} / ${layout.height}` }}>
          <svg
            className="stage-graph-svg"
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            role="img"
            aria-label={`Buehnen-Graph mit ${layout.nodes.length} Knoten und ${layout.edges.length} Kanten`}
          >
            <g className="stage-graph-edges">
              {layout.edges.map((edge) => (
                <g
                  key={edge.id}
                  className={`stage-edge-group stage-edge-${edge.type}`}
                  data-edge-id={edge.id}
                  data-edge-type={edge.type}
                >
                  <path className="stage-edge-shadow" d={edge.d} pathLength="1" />
                  <path className="stage-edge-core" d={edge.d} pathLength="1" />
                  <path
                    ref={(el) => { if (el) pathRefs.current.set(edge.id, el) }}
                    className="stage-edge-flow"
                    d={edge.d}
                  />
                  {reduced ? null : (
                    <g
                      ref={(el) => { if (el) packetRefs.current.set(edge.id, el) }}
                      className="stage-edge-packet"
                      aria-hidden="true"
                    >
                      <circle className="packet-halo" r="7.5" />
                      <circle className="packet-core" r="3.2" />
                    </g>
                  )}
                  <g className="stage-edge-tag" transform={`translate(${edge.labelX} ${edge.labelY})`}>
                    <rect x={-edge.cargoWidth / 2} y="-9" width={edge.cargoWidth} height="18" rx="9" />
                    <text textAnchor="middle" y="3.5">{edge.cargo}</text>
                    <title>{`${edgeTypeLabel(edge.type)}: ${edge.cargo}`}</title>
                  </g>
                </g>
              ))}
            </g>
          </svg>
          {detailNodes.map((node) => (
            <DetailNode key={node.id} node={node} width={layout.width} height={layout.height} />
          ))}
          {roleNodes.map((node) => {
            const role = node.role
            const style = {
              '--accent': (figureForRole(role) || {}).accent || '#c9b8a0',
              left: `${(node.x / layout.width) * 100}%`,
              top: `${(node.y / layout.height) * 100}%`,
            }
            return (
              <div key={node.id} className="stage-graph-role-slot" style={style}>
                <RoleNode node={node} jobs={jobs} activeRole={activeRole} onSelectRole={onSelectRole} />
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
