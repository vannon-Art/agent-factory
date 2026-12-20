// Cluster-Leiste im Herauszoom: Typen mit echten Anzahlen statt einer Wand
// aus Mini-Kacheln. Ein Klick fokussiert genau diesen Knotentyp als Ebene.
import { nodeTypeLabel } from './client/graph.mjs'

export function StageClusters({ clusters = [], onFocus }) {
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
          title={`${cluster.count} ${nodeTypeLabel(cluster.type)} · Ebene oeffnen`}
          onClick={() => onFocus?.(cluster.type)}
        >
          {nodeTypeLabel(cluster.type)}<span>{cluster.count}</span>
        </button>
      ))}
      <span className="stage-graph-filter-note">Herausgezoomt: Details im Inspector</span>
    </div>
  )
}
