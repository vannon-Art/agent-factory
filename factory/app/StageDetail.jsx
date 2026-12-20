import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { figureForRole, roleName } from './cast.mjs'
import { figureStateForRole } from './client/chat.mjs'
import { jobEffort, jobErrorSummary, loopGuardSummary, stageJobForRole } from './client/leitstand.mjs'
import { figureImageFor, visualStateForRoleState } from './assetMap.mjs'
import { focusableIn, overlayKeyAction } from './client/overlay.mjs'
import { emptyPartsFor } from './client/stage-detail-parts.mjs'
import { StageDetailSpuren } from './StageDetailSpuren.jsx'
import { Row, Section, StageDetailSections } from './StageDetailSections.jsx'
import './stage-detail.css'

// Detailakte einer Figur: zeigt ausschliesslich echte Snapshot-/Thread-Werte.
// Fehlende Sektionen sagen das ehrlich; Key-Werte oder erfundene XP gibt es nie.
const STATE_LABEL = Object.freeze({
  idle: 'bereit',
  waiting: 'wartet',
  active: 'laeuft',
  review: 'prueft',
  done: 'fertig',
  failed: 'gescheitert',
  queued: 'wartet',
  running: 'laeuft',
  complete: 'fertig',
  complete_with_warnings: 'fertig mit Hinweis',
  blocked: 'blockiert',
  partial: 'teilweise',
})

const clean = (value) => (typeof value === 'string' ? value.trim() : '')

function providerFields(job) {
  const provider = job?.result?.provider ?? job?.provider ?? null
  if (typeof provider === 'string' && provider.trim()) return { providerId: provider.trim(), model: '', keyName: '' }
  if (!provider || typeof provider !== 'object' || Array.isArray(provider)) return null
  const fields = {
    providerId: clean(provider.providerId ?? provider.id ?? provider.provider),
    model: clean(provider.model),
    keyName: clean(provider.keyName ?? provider.keySlot),
  }
  return fields.providerId || fields.model || fields.keyName ? fields : null
}

function lastThreadForRole(threads, role, activeThreadId) {
  const list = Array.isArray(threads) ? threads : []
  const active = activeThreadId ? list.find((thread) => thread && thread.id === activeThreadId) : null
  if (active && active.role === role) return active
  for (let index = list.length - 1; index >= 0; index -= 1) {
    if (list[index] && list[index].role === role) return list[index]
  }
  return null
}

function lastMessageOf(thread) {
  const messages = Array.isArray(thread?.messages) ? thread.messages : []
  return messages.length > 0 ? messages[messages.length - 1] : null
}

export function StageDetail({
  role,
  jobId = '',
  jobs = [],
  threads = [],
  figures = {},
  activeThreadId = '',
  onClose,
}) {
  const dialogRef = useRef(null)
  const previousFocusRef = useRef(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!role) return undefined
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
  }, [role])

  if (!role) return null
  const figure = figureForRole(role)
  const name = figure ? figure.name : roleName(role)
  const accent = figure ? figure.accent : '#c9b8a0'
  const runtimeState = figureStateForRole(jobs, role)
  const job = stageJobForRole(jobs, role, jobId)
  const rawState = clean(job?.state)
  const visual = visualStateForRoleState(rawState || runtimeState, role)
  const image = figureImageFor(role, visual) || figureImageFor(role, 'idle')
  const provider = providerFields(job)
  const runEffort = jobEffort(job)
  const guard = loopGuardSummary(job)
  const errorInfo = jobErrorSummary(job)
  const deliverable = job?.deliverable && typeof job.deliverable === 'object' ? job.deliverable : null
  const independence = job?.result?.contract?.independence
  const independenceText = independence && typeof independence === 'object'
    ? (independence.diverse === true ? 'unabhängig' : `ohne Fremdmodell: ${clean(independence.note) || 'unbekannt'}`)
    : null
  const deliverableFiles = Array.isArray(deliverable?.files) ? deliverable.files.filter((file) => clean(file)) : []
  const thread = lastThreadForRole(threads, role, activeThreadId)
  const message = lastMessageOf(thread)
  const imageLabel = STATE_LABEL[rawState] || STATE_LABEL[runtimeState] || runtimeState || 'unbekannt'
  // Fehlende Sektionen werden nicht sechsmal einzeln betaurt, sondern in einer
  // kompakten Zeile gebuendelt; vorhandene Sektionen erscheinen voll.
  const emptyParts = emptyPartsFor({ job, provider, runEffort, errorInfo, deliverable, message })

  return createPortal((
    <div
      className="stage-detail-backdrop"
      data-testid="stage-detail-backdrop"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onCloseRef.current?.() }}
    >
      <aside
        ref={dialogRef}
        className="stage-detail stage-detail-overlay"
        role="dialog"
        aria-modal="true"
        aria-label={`Figur-Detail ${name}`}
        data-testid="stage-detail-dialog"
        data-role={role}
        data-job-id={job?.id || undefined}
        tabIndex={-1}
        style={{ '--accent': accent }}
      >
      <header className="stage-detail-head">
        <div className="stage-detail-figure">
          {image ? (
            <img className="stage-detail-portrait" src={image} alt={name} draggable="false" />
          ) : (
            <span className="stage-fallback" aria-hidden="true">{String(name).slice(0, 1).toUpperCase()}</span>
          )}
          <div>
            <h2>{name}</h2>
            <p className="stage-detail-role">{role} · {imageLabel}</p>
          </div>
        </div>
        <button type="button" className="stage-detail-close" aria-label="Schliessen" onClick={() => onClose?.()}>
          ×
        </button>
      </header>

      <div className="stage-detail-body">
        {emptyParts.length > 0 ? (
          <p className="detail-empty-line" data-testid="stage-detail-empty-line">Keine Daten: {emptyParts.join(', ')}.</p>
        ) : null}

        {job ? (
          <Section title={clean(jobId) ? 'Job' : 'Letzter Job'}>
            <div className="detail-grid">
              <Row label="Ziel" value={job.goal} clamp />
              <Row label="Zustand" value={job.state} />
            </div>
            <details className="detail-more">
              <summary>Details</summary>
              <div className="detail-grid">
                <Row label="Job" value={job.id} />
                <Row label="Exit" value={Number.isInteger(job.exit) ? job.exit : null} />
                <Row label="Stufe" value={clean(job.stage)} />
                <Row label="Mission" value={clean(job.missionId)} />
                <Row label="Fremdprüfung" value={independenceText} />
              </div>
            </details>
          </Section>
        ) : null}

        <StageDetailSections provider={provider} runEffort={runEffort} guard={guard} errorInfo={errorInfo}
          deliverable={deliverable} deliverableFiles={deliverableFiles} message={message} role={role} />
        <StageDetailSpuren progress={figures?.[role]} />
      </div>

      </aside>
    </div>
  ), document.body)
}
