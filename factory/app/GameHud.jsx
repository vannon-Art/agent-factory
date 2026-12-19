import { portraitForRole, figureImageFor } from './assetMap.mjs'
import { partyPresence, questFocus } from './client/game-story.mjs'

// Hauptquest-HUD ueber der Buehne: Mission oder letzter Auftrag, echte
// Etappen und die Figuren, die gerade unterwegs sind. Alles stammt aus
// Snapshot/Events; ohne echte Daten bleibt der Platz ehrlich leer.
function avatarFor(entry) {
  return entry?.role ? (portraitForRole(entry.role) || figureImageFor(entry.role, 'idle')) : null
}

export function GameHud({ missions = [], jobs = [], threads = [], onSelectRole }) {
  const focus = questFocus({ missions, jobs, threads })
  const party = partyPresence(jobs)
  if (!focus) {
    return (
      <section className="game-hud is-empty" data-testid="game-hud" data-kind="none" aria-label="Hauptquest">
        <div className="hud-quest">
          <span className="hud-kicker">Die Werkstatt wartet</span>
          <h3 className="hud-goal">Noch liegt kein Auftrag auf dem Tisch.</h3>
          <p className="hud-line">Sprich mit Shinon im Kommando oder starte eine Mission – dann nimmt die Geschichte ihren Lauf.</p>
        </div>
      </section>
    )
  }
  return (
    <section className={`game-hud kind-${focus.kind} state-${focus.state}`} data-testid="game-hud" data-kind={focus.kind} data-state={focus.state} aria-label="Hauptquest">
      <div className="hud-quest">
        <span className="hud-kicker">{focus.kind === 'mission' ? 'Hauptquest' : focus.kind === 'job' ? 'Auftrag' : 'Gespraech'}</span>
        <h3 className="hud-goal" title={focus.goal}>{focus.goal}</h3>
        <p className="hud-line">
          {focus.actor ? `${focus.actor} ${focus.stateLabel}` : focus.stateLabel}
          {focus.stageLabel ? ` · ${focus.stageLabel}` : ''}
        </p>
      </div>
      {focus.steps.length > 0 ? (
        <ol className="hud-track" aria-label="Quest-Etappen">
          {focus.steps.map((step) => (
            <li key={step.id} className={`hud-step is-${step.state}`} data-step={step.id} data-step-state={step.state}>
              <span className="hud-step-dot" aria-hidden="true" />
              <span>{step.label}</span>
            </li>
          ))}
        </ol>
      ) : null}
      <div className="hud-party" aria-label="Figuren unterwegs">
        <span className="hud-kicker">Unterwegs</span>
        {party.length === 0 ? (
          <p className="hud-line is-quiet">Gerade ist niemand am Werk.</p>
        ) : (
          <div className="hud-party-row">
            {party.slice(0, 5).map((entry) => {
              const image = avatarFor(entry)
              return (
                <button
                  key={entry.role}
                  type="button"
                  className={`hud-figure is-${entry.state}`}
                  title={`${entry.name} ${entry.stateLabel}`}
                  onClick={() => onSelectRole?.(entry.role)}
                >
                  <span className="hud-figure-avatar" aria-hidden="true">
                    {image ? <img src={image} alt="" width="22" height="22" loading="lazy" /> : entry.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="hud-figure-name">{entry.name}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
