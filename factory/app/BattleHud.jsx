import { battleFromJobs, spawnsFromEvents } from './client/battle.mjs'
import { humanStatusText } from './client/status-text.mjs'

// Kampf-HUD: echte Gegner aus Jobs (aktiv/besiegt ueber die replacesJobId-Kette)
// und Spawns aus echten Fehler-Ereignissen; jede Zeile traegt Grund und Treffer.
export default function BattleHud({ jobs = [], events = [] } = {}) {
  const battle = battleFromJobs(jobs)
  const spawns = spawnsFromEvents(events)
  if (battle.entries.length === 0 && spawns.length === 0) return null
  return (
    <section className="battle-hud" data-testid="battle-hud" aria-label="Kampf aus echten Fehlern">
      <div className="battle-head">
        <strong>Gegnerwellen</strong>
        <span className="battle-counts">{battle.active} aktiv · {battle.defeated} besiegt</span>
      </div>
      {battle.entries.length > 0 ? (
        <ol className="battle-rounds">
          {battle.entries.map((entry) => (
            <li
              key={entry.mob.id}
              className={`battle-entry tone-${entry.mob.tone} is-${entry.status}`}
              data-battle-status={entry.status}
              data-archetype={entry.mob.archetype}
              data-job-id={entry.mob.jobId}
              data-blows={entry.blows}
            >
              <span className="battle-glyph" aria-hidden="true">{entry.mob.glyph}</span>
              <span className="battle-copy">
                <strong>{entry.mob.name}</strong>
                <small>
                  {entry.status === 'defeated'
                    ? `besiegt nach ${entry.blows} ${entry.blows === 1 ? 'Treffer' : 'Treffern'} durch ${entry.winner?.role || 'Job'}`
                    : `aktiv · ${humanStatusText(entry.mob.reason)}`}
                </small>
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      {spawns.length > 0 ? (
        <ul className="battle-spawns" aria-label="Spawns aus Fehlerereignissen">
          {spawns.map((spawn) => (
            <li key={spawn.id} className={`battle-entry tone-${spawn.tone} is-active`} data-archetype={spawn.id} data-source={spawn.source}>
              <span className="battle-glyph" aria-hidden="true">{spawn.glyph}</span>
              <span className="battle-copy">
                <strong>{spawn.name}</strong>
                <small>{spawn.detail}</small>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
