import { portraitForRole, figureImageFor } from './assetMap.mjs'
import { roleName } from './cast.mjs'
import { chronicleBeats } from './client/game-story.mjs'
import { eventTime } from './client/leitstand.mjs'

// Chronik: echte Events als kurze Spielmomente, neueste zuerst. Die
// technische Zeile (Sequenz, Event-Typ, Detail) erscheint nur mit showWork;
// die Chronik selbst erfindet keine Zeile und laesst unbekannte Typen aus.
function beatImage(beat) {
  return beat.role ? (portraitForRole(beat.role) || figureImageFor(beat.role, 'idle')) : null
}

function beatInitial(beat) {
  const name = beat.actor && beat.actor !== 'Die Werkstatt' ? beat.actor : 'Werkstatt'
  return roleName(name).slice(0, 1).toUpperCase() || 'W'
}

export function ChronicleFeed({
  events = [], jobs = [], threads = [], missions = [], showWork = false,
  onSelectRole, limit = 12,
}) {
  const beats = chronicleBeats(events, { jobs, threads, missions, limit })
  return (
    <div className="game-chronicle" data-testid="game-chronicle">
      {beats.length === 0 ? (
        <p className="empty context-empty">Noch keine Geschichte geschrieben. Sobald ein Auftrag beginnt, haelt die Chronik den Moment fest.</p>
      ) : (
        <ol className="chronicle-list" aria-label="Chronik">
          {beats.map((beat) => {
            const time = eventTime(beat.at)
            const image = beatImage(beat)
            return (
              <li key={beat.seq} className={`chronicle-beat tone-${beat.tone}`} data-chronicle-seq={beat.seq} data-event-type={beat.type}>
                <span className="chronicle-pin" aria-hidden="true" />
                <span className="chronicle-avatar" aria-hidden="true">
                  {image ? <img src={image} alt="" loading="lazy" /> : <span>{beatInitial(beat)}</span>}
                </span>
                <span className="chronicle-copy">
                  <span className="chronicle-head">
                    <strong>{beat.actor}</strong>
                    <span className="chronicle-title">{beat.title}</span>
                    {time ? <time className="chronicle-time" dateTime={new Date(beat.at).toISOString()}>{time}</time> : null}
                  </span>
                  {beat.text ? <span className="chronicle-text">{beat.text}</span> : null}
                  {showWork ? (
                    <span className="chronicle-raw" data-testid="chronicle-raw">
                      #{beat.seq} · {beat.raw.label}{beat.raw.detail ? ` · ${beat.raw.detail}` : ''}
                    </span>
                  ) : null}
                  {beat.role && typeof onSelectRole === 'function' ? (
                    <button
                      type="button"
                      className="chronicle-open"
                      onClick={() => onSelectRole(beat.role)}
                      aria-label={`Details zu ${beat.actor} oeffnen`}
                    >
                      Figur ansehen
                    </button>
                  ) : null}
                </span>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
