import { effortModeLabel, effortProfile, effortProfileRows, effortSourceLabel, formatTimeout } from './client/effort.mjs'

// Laufdauer-Panel: zeigt die echte Runtime-Einstellung (auto/quick/balanced/
// thorough), ihre Quelle und Profilwerte. Aenderungen gehen erst nach PUT 200
// in den Zustand; Fehler bleiben sichtbar, nichts wird erfunden.
export function EffortPanel({ effort = null, busy = false, feedback = null, onChange }) {
  if (!effort) {
    return (
      <section className="card effort-panel is-unavailable" data-testid="effort-panel" aria-label="Laufdauer">
        <div className="effort-head">
          <div>
            <h2>Laufdauer</h2>
            <p className="effort-hint">Die Runtime liefert keine Laufdauer-Daten. Die Einstellung bleibt deaktiviert.</p>
          </div>
          <span className="effort-current" data-testid="effort-current">nicht verfuegbar</span>
        </div>
      </section>
    )
  }
  const modes = Array.isArray(effort.modes) ? effort.modes : []
  const activeProfile = effort.mode === 'auto' ? null : effortProfile(effort, effort.mode)
  const autoSizes = Array.isArray(effort.auto?.sizes) ? effort.auto.sizes : []
  const thresholds = effort.auto?.thresholds
  const compactProfiles = ['quick', 'balanced', 'thorough']
    .map((id) => effortProfile(effort, id))
    .filter(Boolean)

  return (
    <section className="card effort-panel" data-testid="effort-panel" data-effort-mode={effort.mode} aria-label="Laufdauer" aria-busy={busy ? 'true' : 'false'}>
      <div className="effort-head">
        <div>
          <h2>Laufdauer</h2>
          <p className="effort-hint">
            Laenger heisst mehr Schritte, Generationen und Zeit. Auto schaetzt die Aufgabengroesse strukturell:
            einfache Ziele laufen schneller, komplexe bekommen mehr Raum. Der Loop-Guard bleibt immer aktiv.
          </p>
        </div>
        <span className="effort-current" data-testid="effort-current">
          {effortModeLabel(effort.mode, effort)} · {effortSourceLabel(effort.source)}
        </span>
      </div>

      <div className="effort-modes" role="group" aria-label="Laufdauer waehlen">
        {modes.map((mode) => {
          const active = effort.mode === mode.id
          return (
            <button
              key={mode.id}
              type="button"
              className={`effort-mode${active ? ' is-active' : ''}`}
              data-testid={`effort-mode-${mode.id}`}
              aria-pressed={active}
              disabled={busy}
              onClick={() => onChange?.(mode.id)}
            >
              {mode.label}{mode.auto ? ' · schaetzt' : ''}
            </button>
          )
        })}
      </div>

      <div className="effort-details">
        {effort.mode === 'auto' ? (
          <p className="effort-auto">
            Auto: klein → Schnell, mittel → Ausgewogen, gross → Gruendlich
            {thresholds ? ` (Score bis ${thresholds.smallMax} klein, bis ${thresholds.mediumMax} mittel)` : ''}.
            {autoSizes.length > 0 ? ` ${autoSizes.map((entry) => `${entry.label}: ${effortModeLabel(entry.profile, effort)}`).join(' · ')}` : ''}
          </p>
        ) : activeProfile ? (
          <ul className="effort-profile" aria-label="Profilwerte">
            {effortProfileRows(activeProfile).map((row) => (
              <li key={row.label}><span>{row.label}</span><strong>{row.value}</strong></li>
            ))}
          </ul>
        ) : null}
        {effort.mode === 'auto' && compactProfiles.length > 0 ? (
          <ul className="effort-profile is-compact" aria-label="Profile">
            {compactProfiles.map((profile) => (
              <li key={profile.id}>
                <span>{profile.label}</span>
                <strong>
                  {profile.maxSteps} Schritte · {profile.maxGenerations} Gen. · {formatTimeout(profile.timeoutMs)}
                </strong>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {feedback ? (
        <p
          className={`effort-feedback is-${feedback.kind || 'info'}`}
          data-testid="effort-feedback"
          role={feedback.kind === 'error' ? 'alert' : 'status'}
        >
          {feedback.text}
        </p>
      ) : null}
    </section>
  )
}
