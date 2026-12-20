import { useEffect, useMemo, useState } from 'react'
import { edgeTypeLabel, graphSummary } from './client/graph.mjs'
import { setEdgePart } from './client/stage-dom.mjs'
import { useStageDirector } from './useStageDirector.js'
import { pillWidth, truncatePillText } from './client/stage-labels.mjs'
import { DetailNode, RoleNode } from './StageNodes.jsx'
import { StageTooltip } from './StageTooltip.jsx'
import { layerEntrance, stageEdgeVisible, stageFilterGraph, stageLayerOptions, stageNodeMatches } from './client/stage-context.mjs'
import { clusterCounts, stageNodeMatchesState, stageStateChips } from './client/stage-states.mjs'
import { StageStateChips } from './StageStateChips.jsx'; import { StageClusters } from './StageClusters.jsx'
import './stage-graph.css'
import './stage-graph-motion.css'

// Die Buehne ist der Graph: feste Slots fuer echte Knoten, Federn fuer Bewegung,
// kurze Cues aus echten Events und ein klar getrenntes Ambient-Skript im
// Leerlauf. WebGL zeichnet die Kanten nach Zustand; SVG traegt Tags, Cues und
// das gestrichelte Pausenlager. Reduced Motion friert alles ein.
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

export function StageGraph({
  graph = null, jobs = [], activeRole = '', onSelectRole, story = null,
  events = [], lastEvent = null, lastSeq = 0, workspaceId = 'default',
  selectedNodeId = '', onSelectNode,
}) {
  const reduced = usePrefersReducedMotion()
  // Standard: nur Figuren + Status; Details ueber Ebenen-Chips, nicht als Wand.
  const [layer, setLayer] = useState('role')
  const filteredGraph = useMemo(() => stageFilterGraph(graph, layer), [graph, layer])
  const { layout, cues, glActive, glCanvasRef, dom, roleTone, nodeTone, ambientOn } = useStageDirector({
    graph: filteredGraph, jobs, activeRole, story, events, lastEvent, lastSeq, reduced, workspaceId,
  })
  const [pinnedEdgeId, setPinnedEdgeId] = useState(''); const [hoveredId, setHoveredId] = useState('')
  const [zoom, setZoom] = useState(1); const [stateFilter, setStateFilter] = useState('')
  const layers = stageLayerOptions(graph); const chips = stageStateChips(graph, jobs, events)
  const entrance = useMemo(() => layerEntrance(layer, layout.nodes.length), [layer, layout.nodes.length])
  const zoomBy = (delta) => setZoom((prev) => Math.min(1.8, Math.max(0.7, Math.round((prev + delta) * 100) / 100)))
  const nodesById = new Map(layout.nodes.map((node) => [node.id, node])); const hovered = layout.nodes.find((node) => node.id === hoveredId) || null
  const roleNodes = layout.nodes.filter((node) => node.type === 'role'); const detailNodes = layout.nodes.filter((node) => node.type !== 'role'); const compactDetails = detailNodes.length > 6 && zoom < 1.25
  const clusterMode = detailNodes.length > 6 && zoom < 0.95; const clusters = clusterCounts(detailNodes)
  const pinnedEdge = layout.edges.find((edge) => edge.id === pinnedEdgeId) || null; void pinnedEdge
  const hoverNode = (node) => setHoveredId(node.id); const leaveNode = (node) => setHoveredId((prev) => (prev === node?.id ? '' : prev))
  const selectNode = (node) => { setHoveredId(''); onSelectNode?.(node) }
  return (
    <div className="stage-graph-scroll">
      <section
        className={`stage-graph${glActive ? ' has-webgl' : ''}${ambientOn ? ' has-ambient' : ''}${detailNodes.length > 6 ? ' is-dense' : ''}`}
        data-testid="stage-graph"
        data-nodes={layout.counts.nodes}
        data-edges={layout.counts.edges}
        data-renderer={glActive ? 'webgl' : 'css'}
        data-story-kind={story?.kind || ''}
        data-ambient={ambientOn ? 'on' : 'off'}
        data-cues={cues.length}
        data-enter-wave={entrance.wave}
        data-lod={compactDetails ? 'compact' : 'full'}
        aria-label="Buehnen-Graph"
      >
        <div className="stage-graph-meta">
          <span className={`stage-graph-summary${layout.counts.nodes === 0 ? ' is-empty' : ''}`}>{graphSummary(graph)}</span>
          {layer === 'role' ? <span className="stage-graph-filter-note">Nur Figuren · Ebene waehlen zeigt Auftraege, Missionen und Gegner</span> : null}
          <span className="stage-graph-pan">Seitlich wischen fuer alle Knoten</span>
          <span className="stage-graph-zoom" role="group" aria-label="Graph-Zoom">
            <button type="button" className="stage-zoom-btn" onClick={() => zoomBy(-0.15)} aria-label="Graph verkleinern" data-testid="graph-zoom-out">−</button>
            <button type="button" className="stage-zoom-btn stage-zoom-value" onClick={() => setZoom(1)} title="Zoom zuruecksetzen" data-testid="graph-zoom-reset">{Math.round(zoom * 100)}% (Basis 1)</button>
            <button type="button" className="stage-zoom-btn" onClick={() => zoomBy(0.15)} aria-label="Graph vergroessern" data-testid="graph-zoom-in">+</button>
          </span>
          {pinnedEdge ? (
            <button type="button" className="stage-graph-pinned" title={`${pinnedEdge.message} · Klick schliesst das Detail`} onClick={() => setPinnedEdgeId('')}>
              <span className="stage-graph-pinned-kind">{edgeTypeLabel(pinnedEdge.type)}</span>
              <span className="stage-graph-pinned-text">{pinnedEdge.message}</span>
            </button>
          ) : null}
        </div>
        <StageStateChips chips={chips} value={stateFilter} onChange={setStateFilter} />
        {clusterMode ? <StageClusters clusters={clusters} onFocus={(type) => { setLayer(type); setZoom(1) }} /> : null}
        {layers.length > 1 ? (
          <div className="stage-graph-toolbar" role="group" aria-label="Buehnen-Ebenen">
            <span className="stage-toolbar-label">Ebenen</span>
            {layers.map((option) => (
              <button
                key={option.id}
                type="button"
                className={`stage-layer-chip${layer === option.id ? ' is-active' : ''}`}
                aria-pressed={layer === option.id}
                data-layer={option.id}
                onClick={() => setLayer(option.id)}
              >
                {option.label}<span>{option.count}</span>
              </button>
            ))}
          </div>
        ) : null}
        <div className="stage-graph-canvas" data-hover-active={hoveredId ? 'true' : 'false'} style={{ aspectRatio: `${layout.width} / ${layout.height}`, zoom }}>
          <canvas ref={glCanvasRef} className="stage-graph-gl" aria-hidden="true" />
          <svg
            className="stage-graph-svg"
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            role="img"
            aria-label={`Buehnen-Graph mit ${layout.nodes.length} Knoten und ${layout.edges.length} Kanten`}
          >
            <g className="stage-graph-edges">
              {layout.edges.map((edge) => {
                const state = edge.state || 'idle'
                const pinned = pinnedEdgeId === edge.id
                const visible = stageEdgeVisible(edge, nodesById, layer) && (!stateFilter || [nodesById.get(edge.from), nodesById.get(edge.to)].some((entry) => stageNodeMatchesState(entry, stateFilter, jobs, events))) && (!clusterMode || (nodesById.get(edge.from)?.type === 'role' && nodesById.get(edge.to)?.type === 'role'))
                const togglePinned = () => setPinnedEdgeId((prev) => (prev === edge.id ? '' : edge.id))
                return (
                  <g
                    key={edge.id}
                    className={`stage-edge-group stage-edge-${edge.type} stage-edge-state-${state}${pinned ? ' is-pinned' : ''}${visible ? '' : ' is-layer-off'}${hoveredId && (edge.from === hoveredId || edge.to === hoveredId) ? ' is-hover-near' : ''}`}
                    data-edge-id={edge.id}
                    data-edge-type={edge.type}
                    data-edge-state={state}
                    tabIndex={0}
                    role="button"
                    aria-label={`${edgeTypeLabel(edge.type)}: ${edge.cargo} · ${edge.message}`}
                    onClick={togglePinned}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' && event.key !== ' ') return
                      event.preventDefault()
                      togglePinned()
                    }}
                  >
                    <title>{`${edgeTypeLabel(edge.type)}: ${edge.cargo} · ${edge.message}`}</title>
                    <path
                      ref={(el) => setEdgePart(dom, edge.id, 'shadow', el)}
                      className="stage-edge-shadow" d={edge.d} pathLength="1"
                    />
                    <path
                      ref={(el) => setEdgePart(dom, edge.id, 'core', el)}
                      className="stage-edge-core" d={edge.d} pathLength="1"
                    />
                    <path
                      ref={(el) => setEdgePart(dom, edge.id, 'flow', el)}
                      className="stage-edge-flow" d={edge.d}
                    />
                    <g
                      ref={(el) => { if (el) dom.edgeTags.set(edge.id, el); else dom.edgeTags.delete(edge.id) }}
                      className="stage-edge-tag"
                      transform={`translate(${edge.labelX} ${edge.labelY})`}
                    >
                      <title>{`${edge.cargo} · ${edge.message}`}</title>
                      {Math.hypot(edge.tagLeaderX || 0, edge.tagLeaderY || 0) > 24 ? (
                        <line
                          className="stage-edge-tag-leader"
                          x1={edge.tagLeaderX} y1={edge.tagLeaderY} x2="0" y2="0"
                        />
                      ) : null}
                      <rect x={-edge.cargoWidth / 2} y="-9" width={edge.cargoWidth} height="18" rx="9" />
                      <text textAnchor="middle" y="3.5">{edge.cargo}</text>
                    </g>
                  </g>
                )
              })}
            </g>
            <g
              className={`stage-ambient${ambientOn ? ' is-on' : ''}`}
              data-ambient={ambientOn ? 'on' : 'off'}
              aria-hidden="true"
            >
              <path ref={(el) => { dom.ambient.trail = el }} className="stage-ambient-trail" d="" />
              <g ref={(el) => { dom.ambient.bug = el }} className="stage-ambient-bug">
                <ellipse rx="10" ry="6" />
                <path d="M -6 -5 L -11 -9 M -6 5 L -11 9 M 0 -6 L 1 -11 M 0 6 L 1 11" />
                <circle cx="-8" cy="-1.8" r="1.4" />
                <circle cx="-8" cy="1.8" r="1.4" />
              </g>
              {Array.from({ length: 6 }, (_, index) => (
                <circle
                  key={index}
                  ref={(el) => { dom.ambient.dust[index] = el }}
                  className="stage-ambient-dust" cx="0" cy="0" r="2" style={{ opacity: 0 }}
                />
              ))}
              <g ref={(el) => { dom.ambient.bubble = el }} className="stage-ambient-bubble">
                <title ref={(el) => { dom.ambient.bubbleTitle = el }}>…</title>
                <rect ref={(el) => { dom.ambient.bubbleRect = el }} x="-46" y="-11" width="92" height="22" rx="11" />
                <text ref={(el) => { dom.ambient.bubbleText = el }} textAnchor="middle" y="3.5">…</text>
              </g>
            </g>
            <g className="stage-cues">
              {cues.map((cue) => {
                const rawLabel = typeof cue.label === 'string' ? cue.label : ''
                const label = truncatePillText(rawLabel, 16)
                const width = pillWidth(label, { charWidth: 5.8, padding: 16, min: 44, max: 118 })
                if (cue.kind === 'pulse') {
                  return (
                    <g
                      key={cue.id}
                      ref={(el) => { if (el) dom.cues.set(cue.id, el); else dom.cues.delete(cue.id) }}
                      className={`stage-cue stage-cue-pulse tone-${cue.tone}`}
                      data-cue-id={cue.id} data-cue-kind="pulse" data-cue-tone={cue.tone}
                      style={{ opacity: 0 }}
                    >
                      <circle className="stage-cue-ring" r="28" />
                    </g>
                  )
                }
                return (
                  <g
                    key={cue.id}
                    ref={(el) => { if (el) dom.cues.set(cue.id, el); else dom.cues.delete(cue.id) }}
                    className={`stage-cue stage-cue-packet tone-${cue.tone}`}
                    data-cue-id={cue.id} data-cue-kind="packet" data-cue-tone={cue.tone}
                    style={{ opacity: 0 }}
                  >
                    <circle className="stage-cue-dot" r="7" />
                    {label ? (
                      <g
                        ref={(el) => { if (el) dom.cueLabels.set(cue.id, el); else dom.cueLabels.delete(cue.id) }}
                        className="stage-cue-label"
                        transform="translate(0 -21)"
                      >
                        <title>{cue.detail || rawLabel}</title>
                        <rect x={-width / 2} y="-10" width={width} height="20" rx="10" />
                        <text textAnchor="middle" y="3.4">{label}</text>
                      </g>
                    ) : null}
                  </g>
                )
              })}
            </g>
          </svg>
          {clusterMode ? null : detailNodes.map((node, index) => {
            const dimmed = !stageNodeMatches(node, layer) || !stageNodeMatchesState(node, stateFilter, jobs, events)
            return (
              <DetailNode
                key={node.id}
                node={node}
                width={layout.width}
                height={layout.height}
                enterDelay={entrance.delays[index] || 0}
                cueTone={nodeTone[node.id] || ''}
                nodeRef={(el) => { if (el) dom.details.set(node.id, el); else dom.details.delete(node.id) }}
                dimmed={dimmed} compact={compactDetails}
                selected={!dimmed && selectedNodeId === node.id}
                onSelect={selectNode}
                onHover={hoverNode}
                onLeave={leaveNode}
              />
            )
          })}
          {roleNodes.map((node, index) => {
            const dimmed = !stageNodeMatches(node, layer) || !stageNodeMatchesState(node, stateFilter, jobs, events)
            const selected = !dimmed && !stateFilter && selectedNodeId === node.id
            return (
              <div
                key={node.id}
                ref={(el) => { if (el) dom.roleSlots.set(node.id, el); else dom.roleSlots.delete(node.id) }}
                className={`stage-graph-role-slot${dimmed ? ' is-dimmed' : ''}`}
                data-role-node={node.id}
                style={{
                  left: `${(node.x / layout.width) * 100}%`,
                  top: `${(node.y / layout.height) * 100}%`,
                  '--enter-delay': `${entrance.delays[index] || 0}ms`,
                }}
              >
                <RoleNode
                  node={node}
                  jobs={jobs}
                  activeRole={activeRole}
                  onSelectRole={onSelectRole}
                  cueTone={roleTone[node.id] || ''}
                  dimmed={dimmed}
                  selected={selected}
                  onHover={hoverNode}
                  onLeave={leaveNode}
                />
              </div>
            )
          })}
          {hovered ? (
            <StageTooltip
              node={hovered}
              width={layout.width}
              height={layout.height}
              graph={graph}
              jobs={jobs}
            />
          ) : null}
        </div>
      </section>
    </div>
  )
}
