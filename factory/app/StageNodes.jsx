import { figureForRole, roleName } from './cast.mjs'
import { figureStateForRole } from './client/chat.mjs'
import { latestJobForRole } from './client/leitstand.mjs'
import { figureMoodLabel } from './client/game-feel.mjs'
import { figureImageFor, visualStateForRoleState } from './assetMap.mjs'
import { nodeDetail, nodeTypeLabel } from './client/graph.mjs'
import { storyStateLabel } from './client/game-story.mjs'

// Knoten der Buehne: Rollen-Portraet (bleibt immer eine echte Figur) und
// Detailkarte. Cue-Ton und Ambient-Klassen sind reine Darstellung; sie
// veraendern keinen Zustand und keine echten Daten.
const STATE_LABEL = Object.freeze({
  idle: 'bereit', waiting: 'wartet', active: 'laeuft', review: 'prueft', done: 'fertig', failed: 'gescheitert',
})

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

export function RoleNode({ node, jobs, activeRole, onSelectRole, cueTone = '', dimmed = false, selected = false, onHover, onLeave }) {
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
  // Blockiert oder gescheitert: kleines klickbares Badge, der Grund steht im
  // Titel (echter blockedReason aus dem letzten Job) statt im Blinken.
  const lastJob = latestJobForRole(jobs, role)
  const blocker = visual === 'failed'
    ? String(lastJob?.result?.contract?.blockedReason || lastJob?.result?.error || '').trim()
    : ''
  const badgeTitle = blocker ? `Blocker: ${blocker.length > 90 ? `${blocker.slice(0, 89)}…` : blocker}` : ''
  return (
    <button
      type="button"
      className={`stage-figure stage-graph-node stage-graph-role is-${visual}${isActive ? ' is-speaking' : ''}${dimmed ? ' is-dimmed' : ''}${selected ? ' is-selected' : ''}${cueTone ? ` is-cue-${cueTone}` : ''}`}
      style={{ '--accent': figure.accent }}
      data-role={role}
      data-node-id={node.id}
      data-node-type="role"
      data-state={visual}
      data-runtime-state={runtimeState}
      data-active={isActive ? 'true' : 'false'}
      data-mood={mood}
      data-cue-tone={cueTone || undefined}
      data-selected={selected ? 'true' : 'false'}
      title={mood}
      aria-label={`${figureLabel} · ${role} · ${label}`}
      onClick={() => { onLeave?.(); onSelectRole?.(role) }}
      onMouseEnter={() => onHover?.(node)}
      onMouseLeave={() => onLeave?.(node)}
      onFocus={() => onHover?.(node)}
      onBlur={() => onLeave?.(node)}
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
      {badgeTitle ? <span className="stage-warn-badge" title={badgeTitle} aria-label={badgeTitle}>!</span> : null}
    </button>
  )
}

export function DetailNode({ node, width, height, cueTone = '', nodeRef = null, dimmed = false, compact = false, selected = false, enterDelay = 0, onSelect, onHover, onLeave }) {
  const detail = nodeDetail(node)
  const state = typeof node.state === 'string' && node.state ? node.state : ''
  const stateText = state ? storyStateLabel(state) : ''
  const label = clipLabel(node.label, 30)
  return (
    <article
      ref={nodeRef}
      className={`stage-graph-node stage-graph-detail${dimmed ? ' is-dimmed' : ''}${compact ? ' is-compact' : ''}${selected ? ' is-selected' : ''}${cueTone ? ` is-cue-${cueTone}` : ''}`}
      data-compact={compact ? 'true' : 'false'}
      style={{
        '--node-x': `${(node.x / width) * 100}%`,
        '--node-y': `${(node.y / height) * 100}%`,
        '--enter-delay': `${enterDelay}ms`,
      }}
      data-node-id={node.id}
      data-node-type={node.type}
      data-cue-tone={cueTone || undefined}
      data-selected={selected ? 'true' : 'false'}
      role="button"
      tabIndex={0}
      aria-label={`${nodeTypeLabel(node.type)}: ${node.label}${detail ? ` · ${detail}` : ''} · Kontext unten anzeigen`}
      title={`${nodeTypeLabel(node.type)}: ${node.label}${detail ? ` · ${detail}` : ''}`}
      onClick={() => { onLeave?.(); onSelect?.(node) }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        onSelect?.(node)
      }}
      onMouseEnter={() => onHover?.(node)}
      onMouseLeave={() => onLeave?.(node)}
      onFocus={() => onHover?.(node)}
      onBlur={() => onLeave?.(node)}
    >
      <span className="stage-graph-node-head">
        {node.glyph ? <span className="stage-graph-glyph" aria-hidden="true">{node.glyph}</span> : null}
        <span className="stage-graph-kind">{nodeTypeLabel(node.type)}</span>
        {state ? <span className={`stage-graph-state state-${state}`} title={state}>{stateText}</span> : null}
      </span>
      <strong className="stage-graph-label">{label}</strong>
      {detail ? <span className="stage-graph-detail-text">{detail}</span> : null}
    </article>
  )
}
