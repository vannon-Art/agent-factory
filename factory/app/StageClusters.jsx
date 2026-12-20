// Cluster-Leiste im Herauszoom: Typen mit echten Anzahlen statt einer Wand
// aus Mini-Kacheln. Ein Klick zoomt heran, Details gehoeren in den Inspector.
import { nodeTypeLabel } from './client/graph.mjs'

export function StageClusters({ clusters = [], onZoomIn }) {
  const list = Array.isArray(clusters) ? clusters : []
  if (list.length === 0) return null
  return (
    <div className="stage-cluster-strip" data-testid="stage-cluster-strip" aria-label="Cluster im Herauszoom">
      <span className="stage-toolbar-label">Cluster</span>
      {list.map((cluster) => (
        <button
          key={cluster.type}
          type="button"
          className="stage-cluster-chip"
          title={`${cluster.count} ${nodeTypeLabel(cluster.type)} · Zoom heran fuer Details`}
          onClick={() => onZoomIn?.()}
        >
          {nodeTypeLabel(cluster.type)}<span>{cluster.count}</span>
        </button>
      ))}
      <span className="stage-graph-filter-note">Herausgezoomt: Details im Inspector</span>
    </div>
  )
}
