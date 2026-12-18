import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { figureForRole, roleName } from './cast.mjs'
import { figureStateForRole } from './client/chat.mjs'
import { jobEffort, jobErrorSummary, loopGuardSummary, stageJobForRole } from './client/leitstand.mjs'
import { figureImageFor, visualStateForRoleState } from './assetMap.mjs'
import { focusableIn, overlayKeyAction } from './client/overlay.mjs'
import { StageDetailSpuren } from './StageDetailSpuren.jsx'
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

function Section({ title, children }) {
  return (
    <section className="detail-section">
      <h3>{title}</h3>
      {children}
    </section>
  )
}

function Row({ label, value }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div className="detail-row">
      <span className="detail-label">{label}</span>
      <span className="detail-value">{String(value)}</span>
    </div>
  )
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
  const deliverableFiles = Array.isArray(deliverable?.files) ? deliverable.files.filter((file) => clean(file)) : []
  const thread = lastThreadForRole(threads, role, activeThreadId)
  const message = lastMessageOf(thread)
  const imageLabel = STATE_LABEL[rawState] || STATE_LABEL[runtimeState] || runtimeState || 'unbekannt'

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

      <Section title={clean(jobId) ? 'Job' : 'Letzter Job'}>
        {!job ? (
          <p className="detail-empty">Kein Job fuer diese Rolle.</p>
        ) : (
          <div className="detail-grid">
            <Row label="Ziel" value={job.goal} />
            <Row label="Job" value={job.id} />
            <Row label="Zustand" value={job.state} />
            <Row label="Exit" value={Number.isInteger(job.exit) ? job.exit : null} />
            <Row label="Stufe" value={clean(job.stage)} />
            <Row label="Mission" value={clean(job.missionId)} />
          </div>
        )}
      </Section>

      <Section title="Provider / Modell">
        {!provider ? (
          <p className="detail-empty">Keine Provider-Daten.</p>
        ) : (
          <div className="detail-grid">
            <Row label="Provider" value={provider.providerId} />
            <Row label="Modell" value={provider.model} />
            <Row label="Key-Slot" value={provider.keyName} />
          </div>
        )}
      </Section>

      <Section title="Laufdauer">
        {!runEffort ? (
          <p className="detail-empty">Keine Laufdauer-Daten.</p>
        ) : (
          <div className="detail-grid" data-testid="stage-detail-effort">
            <Row label="Profil" value={runEffort.label} />
            <Row label="Modus" value={runEffort.mode} />
            <Row label="Groesse" value={runEffort.size} />
            <Row label="Schritte" value={runEffort.steps !== null ? `${runEffort.steps}${runEffort.maxSteps !== null ? ` / ${runEffort.maxSteps}` : ''}` : null} />
            <Row label="Generationen" value={runEffort.maxGenerations} />
            <Row label="Kettenbudget" value={runEffort.chainSteps} />
            <Row label="Geerbt von" value={runEffort.inheritedFrom} />
          </div>
        )}
      </Section>

      {guard ? (
        <Section title="Loop-Guard">
          <div className="detail-grid" data-testid="stage-detail-loop-guard">
            <Row label="Grund" value={guard.label} />
            <Row label="Schritte" value={guard.usedSteps !== null && guard.budget !== null ? `${guard.usedSteps} / ${guard.budget}` : guard.usedSteps} />
            <Row label="Belege" value={guard.evidence.length > 0 ? guard.evidence.join(', ') : null} />
          </div>
        </Section>
      ) : null}

      <Section title="Fehler">
        {!errorInfo.hasError ? (
          <p className="detail-empty">Kein Fehlertext.</p>
        ) : (
          <div className="detail-grid" data-testid="stage-detail-error">
            <Row label="Code" value={errorInfo.code} />
            <Row label="Fehlertext" value={errorInfo.error} />
          </div>
        )}
        {errorInfo.attempts.length > 0 ? (
          <div className="detail-grid" data-testid="stage-detail-attempts">
            {errorInfo.attempts.map((attempt, index) => (
              <Row
                key={`${attempt.keyName || 'slot'}-${index}`}
                label={`Versuch ${index + 1}`}
                value={[attempt.keyName, attempt.code, attempt.status !== null ? String(attempt.status) : null].filter(Boolean).join(' · ')}
              />
            ))}
          </div>
        ) : null}
      </Section>

      <Section title="Lieferung">
        {!deliverable ? (
          <p className="detail-empty">Keine Lieferung.</p>
        ) : (
          <div className="detail-grid">
            <Row label="Status" value={clean(deliverable.status)} />
            <Row label="Angewendet" value={deliverable.applied ? 'ja' : 'nein'} />
            <Row label="Dateien" value={deliverableFiles.length > 0 ? deliverableFiles.join(', ') : 'keine Datei'} />
          </div>
        )}
      </Section>

      <Section title="Letzte Nachricht">
        {!message ? (
          <p className="detail-empty">Keine Nachricht.</p>
        ) : (
          <div className="detail-message">
            <Row label="Autor" value={message.author === 'user' ? 'Du' : (message.role || role)} />
            <Row label="Status" value={message.status === 'error' ? 'Fehler' : 'ok'} />
            <p>{message.text}</p>
          </div>
        )}
      </Section>

      <StageDetailSpuren progress={figures?.[role]} />
      </aside>
    </div>
  ), document.body)
}
