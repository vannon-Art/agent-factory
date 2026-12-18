import {
  edgeTypeLabel, graphSummary, graphTypeCounts, layoutGraph, nodeDetail,
  nodeTypeLabel, normalizeGraph,
} from './client/graph.mjs'
import './graph.css'

// Graph-Ansicht: zeigt ausschliesslich die echte Projektion aus Snapshot/API.
// Es werden keine Knoten oder Kanten ergaenzt; leere Daten bleiben sichtbar leer.
function clipLabel(value, max = 22) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return 'unbenannt'
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function GraphEmpty({ loading, error, onRetry }) {
  if (error) {
    return (
      <div className="graph-error" role="alert" data-testid="graph-error">
        <p>Graph nicht ladbar: {error}</p>
        {onRetry ? (
          <button type="button" className="graph-button" onClick={onRetry}>Erneut laden</button>
        ) : null}
      </div>
    )
  }
  if (loading) return <p className="graph-state" role="status">Graph wird geladen …</p>
  return (
    <div className="graph-empty" data-testid="graph-empty">
      <p>Noch keine Graph-Daten.</p>
      <p className="graph-hint">
        Sobald Jobs, Missionen, Threads oder Rollen existieren, erscheinen sie hier als echte Projektion.
      </p>
    </div>
  )
}

function NodeCard({ node }) {
  const detail = nodeDetail(node)
  return (
    <li className={`graph-node-card graph-node-${node.type}`} data-node-id={node.id} data-node-type={node.type}>
      <div className="graph-node-head">
        <span className={`graph-badge graph-badge-${node.type}`}>{nodeTypeLabel(node.type)}</span>
        <code className="graph-node-id">{node.id}</code>
      </div>
      <strong className="graph-node-label">{node.label}</strong>
      {detail ? <p className="graph-node-detail">{detail}</p> : null}
    </li>
  )
}

function EdgeList({ edges, byId }) {
  if (edges.length === 0) return <p className="graph-hint">Keine Kanten in den echten Daten.</p>
  return (
    <ol className="graph-edge-list">
      {edges.map((edge) => {
        const from = byId.get(edge.from)
        const to = byId.get(edge.to)
        return (
          <li key={edge.id} className="graph-edge-card" data-edge-id={edge.id} data-edge-type={edge.type}>
            <span className="graph-edge-label">{edgeTypeLabel(edge.type)}</span>
            <span className="graph-edge-route">
              <code title={from?.label || edge.from}>{from?.label || edge.from}</code>
              <span aria-hidden="true"> → </span>
              <code title={to?.label || edge.to}>{to?.label || edge.to}</code>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function GraphCanvas({ layout }) {
  const byId = new Map(layout.nodes.map((node) => [node.id, node]))
  return (
    <figure className="graph-figure" data-testid="graph-canvas">
      <div className="graph-canvas-scroll" tabIndex={0} aria-label="Graph-Diagramm, horizontal scrollbar">
        <svg
          className="graph-svg"
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          role="img"
          aria-label={`Graph mit ${layout.nodes.length} Knoten und ${layout.edges.length} Kanten`}
        >
          <g className="graph-svg-edges" aria-hidden="true">
            {layout.edges.map((edge) => {
              const from = byId.get(edge.from)
              const to = byId.get(edge.to)
              if (!from || !to) return null
              return (
                <line
                  key={edge.id}
                  className={`graph-svg-edge graph-svg-edge-${edge.type}`}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                />
              )
            })}
          </g>
          <g className="graph-svg-nodes" aria-hidden="true">
            {layout.nodes.map((node) => (
              <g key={node.id} transform={`translate(${node.x} ${node.y})`} className={`graph-svg-node graph-svg-node-${node.type}`}>
                <title>{`${nodeTypeLabel(node.type)}: ${node.label}`}</title>
                <circle r="16" />
                <text y="35" textAnchor="middle">{clipLabel(node.label, 18)}</text>
              </g>
            ))}
          </g>
        </svg>
      </div>
      <figcaption className="graph-caption">
        Echte Projektion aus Jobs, Missionen, Threads, Rollen und Lieferungen. Die Liste unten ist die barrierefreie
        Vollansicht; das Diagramm zeigt dieselben Daten.
      </figcaption>
    </figure>
  )
}

export function GraphView({ graph = null, loading = false, error = '', onRetry = null }) {
  const view = normalizeGraph(graph)
  const hasNodes = view.nodes.length > 0
  const typeCounts = graphTypeCounts(view)
  const layout = layoutGraph(view)
  const byId = new Map(view.nodes.map((node) => [node.id, node]))

  if (!hasNodes) {
    return (
      <section className="card graph-view" data-testid="graph-view" aria-label="Graph">
        <header className="graph-head">
          <div>
            <p className="graph-eyebrow">Projektion aus der Runtime</p>
            <h2>Graph</h2>
          </div>
          <span className="graph-count" data-testid="graph-summary">{graphSummary(view)}</span>
        </header>
        <GraphEmpty loading={loading} error={error} onRetry={onRetry} />
      </section>
    )
  }

  return (
    <section className="card graph-view" data-testid="graph-view" aria-label="Graph">
      <header className="graph-head">
        <div>
          <p className="graph-eyebrow">Projektion aus der Runtime</p>
          <h2>Graph</h2>
          <p className="graph-lead">
            Missionen, Jobs, Threads, Rollen und Lieferungen mit ihren echten Kanten. Keine erfundenen Knoten,
            keine unbelegten Delegationskanten.
          </p>
        </div>
        <span className="graph-count" data-testid="graph-summary">{graphSummary(view)}</span>
      </header>

      {loading ? <p className="graph-state" role="status">Graph wird aktualisiert …</p> : null}
      {error ? (
        <div className="graph-error" role="alert" data-testid="graph-error">
          <p>Graph nicht ladbar: {error}</p>
          {onRetry ? (
            <button type="button" className="graph-button" onClick={onRetry}>Erneut laden</button>
          ) : null}
        </div>
      ) : null}

      <div className="graph-stats" aria-label="Knoten nach Typ">
        {typeCounts.map((entry) => (
          <span key={entry.type} className={`graph-stat graph-stat-${entry.type}`}>
            {entry.label} <strong>{entry.count}</strong>
          </span>
        ))}
      </div>

      <GraphCanvas layout={layout} />

      <div className="graph-grid">
        <section className="graph-section" aria-label="Knoten">
          <div className="graph-section-head">
            <h3>Knoten</h3>
            <span className="graph-count">{view.nodes.length}</span>
          </div>
          <ul className="graph-node-list">
            {view.nodes.map((node) => <NodeCard key={node.id} node={node} />)}
          </ul>
        </section>
        <section className="graph-section" aria-label="Kanten">
          <div className="graph-section-head">
            <h3>Kanten</h3>
            <span className="graph-count">{view.edges.length}</span>
          </div>
          <EdgeList edges={view.edges} byId={byId} />
        </section>
      </div>
    </section>
  )
}
