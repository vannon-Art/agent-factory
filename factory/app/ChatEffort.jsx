import { effortModeLabel, effortProfile, effortSourceLabel, formatTimeout } from './client/effort.mjs'

// Kompakte Laufdauer-Zeile im Chat: alle vier Modi direkt umschaltbar, der
// aktuelle Stand und ein kurzer echter Profilhinweis. Kein Panel-Ballast.
export function ChatEffort({ effort = null, busy = false, feedback = null, onChange }) {
  if (!effort) {
    return (
      <div className="chat-effort is-unavailable" data-testid="effort-panel" aria-label="Laufdauer">
        <span className="chat-effort-title">Laufdauer</span>
        <span className="chat-effort-current" data-testid="effort-current">nicht verfuegbar</span>
      </div>
    )
  }
  const modes = Array.isArray(effort.modes) ? effort.modes : []
  const active = effort.mode === 'auto' ? null : effortProfile(effort, effort.mode)
  const hint = active
    ? `${active.maxSteps ?? '?'} Schritte · ${active.maxGenerations ?? '?'} Gen. · ${formatTimeout(active.timeoutMs)}`
    : `Auto schaetzt strukturell · Schnell ${effortProfile(effort, 'quick')?.maxSteps ?? '?'} / Ausgewogen ${effortProfile(effort, 'balanced')?.maxSteps ?? '?'} / Gruendlich ${effortProfile(effort, 'thorough')?.maxSteps ?? '?'} Schritte`
  return (
    <div
      className="chat-effort"
      data-testid="effort-panel"
      data-effort-mode={effort.mode}
      aria-label="Laufdauer"
      aria-busy={busy ? 'true' : 'false'}
    >
      <div className="chat-effort-head">
        <span className="chat-effort-title">Laufdauer</span>
        <span className="chat-effort-current" data-testid="effort-current">
          {effortModeLabel(effort.mode, effort)} · {effortSourceLabel(effort.source)}
        </span>
      </div>
      <div className="effort-modes" role="group" aria-label="Laufdauer waehlen">
        {modes.map((mode) => {
          const isActive = effort.mode === mode.id
          return (
            <button
              key={mode.id}
              type="button"
              className={`effort-mode${isActive ? ' is-active' : ''}`}
              data-testid={`effort-mode-${mode.id}`}
              aria-pressed={isActive}
              disabled={busy}
              title={mode.auto ? 'Auto schaetzt die Aufgabengroesse strukturell' : undefined}
              onClick={() => onChange?.(mode.id)}
            >
              {mode.label}
            </button>
          )
        })}
      </div>
      <span className="chat-effort-hint">{hint}</span>
      {feedback ? (
        <p
          className={`effort-feedback is-${feedback.kind || 'info'}`}
          data-testid="effort-feedback"
          role={feedback.kind === 'error' ? 'alert' : 'status'}
        >
          {feedback.text}
        </p>
      ) : null}
    </div>
  )
}
