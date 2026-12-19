import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { relationLabel, stageFocusContext } from './client/stage-context.mjs'
import { storyStateLabel } from './client/game-story.mjs'
import { focusableIn, overlayKeyAction } from './client/overlay.mjs'
import './inspector.css'

// Inspector-Drawer: Details eines gewaehlten Buehnen-Knotens (Mission, Job,
// Thread, Lieferung, Gegner) in einem fokussierten Seiten-Drawer. Alle Werte
// kommen aus stageFocusContext (echter Graph, echte Jobs/Threads/Missionen).
function Fact({ label, value }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div className="inspector-row">
      <dt>{label}</dt>
      <dd>{String(value)}</dd>
    </div>
  )
}

export function InspectorDrawer({
  nodeId = '', graph = null, jobs = [], threads = [], missions = [], onClose,
}) {
  const dialogRef = useRef(null)
  const previousFocusRef = useRef(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const focus = nodeId ? stageFocusContext({ nodeId, graph, jobs, threads, missions }) : null

  useEffect(() => {
    if (!nodeId) return undefined
    const dialog = dialogRef.current
    const previous = document.activeElement
    previousFocusRef.current = previous && typeof previous.focus === 'function' ? previous : null
    const initial = focusableIn(dialog)[0] || dialog
    initial?.focus?.()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function onKey(event) {
      const list = focusableIn(dialog)
      const action = overlayKeyAction(event.key, {
        shiftKey: event.shiftKey,
        activeIndex: list.indexOf(document.activeElement),
        count: list.length,
      })
      if (!action) return
      event.preventDefault()
      if (action.type === 'close') { onCloseRef.current?.(); return }
      if (list.length === 0) { dialog?.focus?.(); return }
      if (action.index >= 0) list[action.index]?.focus?.()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previousOverflow
      const target = previousFocusRef.current
      if (target && target.isConnected !== false && typeof target.focus === 'function') target.focus()
    }
  }, [nodeId])

  if (!nodeId || !focus) return null
  const node = focus.node
  return createPortal((
    <div
      className="inspector-backdrop"
      data-testid="inspector-backdrop"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onCloseRef.current?.() }}
    >
      <aside
        ref={dialogRef}
        className="inspector-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`Inspector ${node.typeLabel}`}
        data-testid="inspector-drawer"
        data-node-id={node.id}
        data-node-type={node.type}
        tabIndex={-1}
      >
        <header className="inspector-head">
          <div>
            <span className="inspector-kind">{node.typeLabel}</span>
            <h2 className="inspector-title">{node.label}</h2>
          </div>
          <button type="button" className="inspector-close" aria-label="Inspector schliessen" onClick={() => onCloseRef.current?.()}>
            ×
          </button>
        </header>
        <dl className="inspector-grid">
          <Fact label="Zustand" value={node.state ? storyStateLabel(node.state) : null} />
          <Fact label="Rolle" value={node.role} />
          <Fact label="Job" value={node.jobId} />
          <Fact label="Auftrag" value={focus.job?.goal} />
          <Fact label="Exit" value={Number.isInteger(focus.job?.exit) ? focus.job.exit : null} />
          <Fact label="Mission" value={focus.mission ? `${focus.mission.goal} · ${focus.mission.stateLabel} · ${focus.mission.stageLabel}` : null} />
          <Fact label="Thread" value={focus.thread ? `${focus.thread.title} · ${focus.thread.messages} Nachricht(en)` : null} />
          <Fact label="Detail" value={focus.detail} />
        </dl>
        <section className="inspector-relations">
          <h3>Verbindungen {focus.relations.length}</h3>
          {focus.relations.length === 0 ? (
            <p className="inspector-empty">Keine Verbindungen im Graphen.</p>
          ) : (
            <ul className="inspector-relation-list">
              {focus.relations.map((entry) => (
                <li key={entry.edgeId} className="inspector-relation" data-relation-id={entry.id}>
                  <span>{relationLabel(entry)}</span>
                  <strong>{entry.label}</strong>
                  <small>{entry.typeLabel}</small>
                </li>
              ))}
            </ul>
          )}
        </section>
      </aside>
    </div>
  ), document.body)
}
