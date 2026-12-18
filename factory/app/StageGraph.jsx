import { useEffect, useMemo, useRef, useState } from 'react'
import { CAST } from './cast.mjs'
import { edgeTypeLabel, graphSummary } from './client/graph.mjs'
import { buildStageLayout } from './client/stage-graph.mjs'
import { createStageLineRenderer } from './client/stage-webgl.mjs'
import { DetailNode, RoleNode } from './StageNodes.jsx'
import './stage-graph.css'

// Die Buehne ist der Graph: Rollen-Portraets, Auftraege, Missionen, Threads und
// Lieferungen aus der echten Projektion. WebGL zeichnet die Linien als
// leuchtende Baender mit Lauflinien und Skalierung; SVG/CSS bleiben als Fallback
// und tragen Fracht-Tags sowie Botschaften in der Universumssprache.
const CAST_ROLES = Object.freeze(CAST.map((figure) => figure.role))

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

export function StageGraph({ graph = null, jobs = [], activeRole = '', onSelectRole, story = null }) {
  const reduced = usePrefersReducedMotion()
  const layout = useMemo(
    () => buildStageLayout(graph, { baseRoles: [...CAST_ROLES, activeRole].filter(Boolean) }),
    [graph, activeRole],
  )
  const glCanvasRef = useRef(null)
  const rendererRef = useRef(null)
  const [glActive, setGlActive] = useState(false)
  const pathRefs = useRef(new Map())
  const packetRefs = useRef(new Map())
  const startRef = useRef(0)
  const birthRef = useRef(new Map())

  // WebGL-Layer an die echten Kanten binden; jede Kante erhaelt ihre Geburtszeit
  // fuer das Wachsen vom Absender zum Empfaenger. Ohne WebGL bleibt SVG/CSS.
  useEffect(() => {
    const canvas = glCanvasRef.current
    if (!canvas) return undefined
    const renderer = createStageLineRenderer(canvas)
    if (!renderer) {
      rendererRef.current = null
      setGlActive(false)
      return undefined
    }
    const nowSec = performance.now() / 1000
    const births = layout.edges.map((edge) => {
      if (!birthRef.current.has(edge.id)) birthRef.current.set(edge.id, nowSec)
      return birthRef.current.get(edge.id)
    })
    const ready = renderer.setEdges(layout.edges, layout.width, layout.height, births)
    rendererRef.current = ready ? renderer : null
    setGlActive(Boolean(ready))
    const onLost = (event) => {
      event.preventDefault()
      rendererRef.current = null
      setGlActive(false)
    }
    canvas.addEventListener('webglcontextlost', onLost)
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost)
      rendererRef.current = null
      renderer.dispose()
    }
  }, [layout])

  // Ein rAF-Lauf treibt WebGL-Zeit und die Botschafts-Pillen entlang der Kurve;
  // reduced motion zeichnet einen statischen WebGL-Frame ohne Pakete.
  useEffect(() => {
    if (reduced) {
      rendererRef.current?.draw(performance.now() / 1000 + 5)
      return undefined
    }
    if (!startRef.current) startRef.current = performance.now()
    let raf = 0
    const tick = (now) => {
      rendererRef.current?.draw(now / 1000)
      for (const edge of layout.edges) {
        const pathEl = pathRefs.current.get(edge.id)
        const packetEl = packetRefs.current.get(edge.id)
        if (!pathEl || !packetEl || typeof pathEl.getTotalLength !== 'function') continue
        const length = pathEl.getTotalLength()
        if (!length) continue
        const duration = 3600 + (edge.index % 5) * 650
        const phase = ((now - startRef.current + edge.index * 617) % duration) / duration
        const point = pathEl.getPointAtLength(phase * length)
        packetEl.setAttribute('transform', `translate(${point.x.toFixed(1)} ${point.y.toFixed(1)})`)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [layout, reduced, glActive])

  const roleNodes = layout.nodes.filter((node) => node.type === 'role')
  const detailNodes = layout.nodes.filter((node) => node.type !== 'role')
  return (
    <div className="stage-graph-scroll">
      <section
        className={`stage-graph${glActive ? ' has-webgl' : ''}`}
        data-testid="stage-graph"
        data-nodes={layout.counts.nodes}
        data-edges={layout.counts.edges}
        data-renderer={glActive ? 'webgl' : 'css'}
        data-story-kind={story?.kind || ''}
        aria-label="Buehnen-Graph"
      >
        <div className="stage-graph-meta">
          <span className="stage-graph-summary">{graphSummary(layout.view)}</span>
          <span className="stage-graph-hint">Buehne ist Graph: echte Knoten, wachsende Linien, sichtbare Botschaften.</span>
        </div>
        <div className="stage-graph-canvas" style={{ aspectRatio: `${layout.width} / ${layout.height}` }}>
          <canvas ref={glCanvasRef} className="stage-graph-gl" aria-hidden="true" />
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
                      data-from={edge.sender}
                      data-to={edge.receiver}
                      aria-hidden="true"
                    >
                      <rect
                        x={-edge.messageWidth / 2}
                        y="-9"
                        width={edge.messageWidth}
                        height="18"
                        rx="9"
                      />
                      <text textAnchor="middle" y="3.6">{edge.message}</text>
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
          {roleNodes.map((node) => (
            <div
              key={node.id}
              className="stage-graph-role-slot"
              style={{
                left: `${(node.x / layout.width) * 100}%`,
                top: `${(node.y / layout.height) * 100}%`,
              }}
            >
              <RoleNode node={node} jobs={jobs} activeRole={activeRole} onSelectRole={onSelectRole} story={story} />
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
