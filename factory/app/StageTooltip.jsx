import { roleName } from './cast.mjs'
import { nodeTypeLabel } from './client/graph.mjs'
import { storyStateLabel } from './client/game-story.mjs'
import { stageFocusContext, stageTooltipPlacement } from './client/stage-context.mjs'

// Kurzer Kontext-Tooltip fuer Rollen und Detailknoten der Buehne. Alle Zeilen
// kommen aus dem echten Graphen und den echten Jobs; nichts wird erfunden.
export function StageTooltip({ node, width, height, graph, jobs = [] }) {
  if (!node) return null
  const focus = stageFocusContext({ nodeId: node.id, graph, jobs })
  const placement = stageTooltipPlacement(node, width, height)
  const kind = focus?.node?.typeLabel || nodeTypeLabel(node.type)
  const label = focus?.node?.label || node.label || node.id
  const detail = focus?.detail || ''
  const role = node.type === 'role' ? (node.role || String(node.id).replace(/^role:/, '')) : ''
  const state = focus?.job?.state || node.state || ''
  const relationCount = focus?.relations?.length || 0
  return (
    <div
      className={`stage-node-tip is-${placement.horizontal} is-${placement.vertical}`}
      style={{ left: `${(node.x / width) * 100}%`, top: `${(node.y / height) * 100}%` }}
      role="tooltip"
      data-tip-node={node.id}
      data-tip-kind={node.type}
    >
      <div className="stage-tip-head">
        <span className="stage-tip-kind">{kind}</span>
        {state ? <span className={`stage-graph-state state-${state}`} title={state}>{storyStateLabel(state)}</span> : null}
      </div>
      <strong className="stage-tip-label">{label}</strong>
      {role ? <p className="stage-tip-line">{roleName(role)} · {role}</p> : null}
      {!role && detail ? <p className="stage-tip-line">{detail}</p> : null}
      <p className="stage-tip-meta">
        {role ? 'Klick oeffnet die Akte' : 'Klick zeigt Kontext unten'}
        {relationCount > 0 ? ` · ${relationCount} Verbindung${relationCount === 1 ? '' : 'en'}` : ''}
      </p>
    </div>
  )
}
