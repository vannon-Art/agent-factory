// Pool- und Verbrauchssicht: globaler Projekt-Pool getrennt vom Routine-Modell.
// Alle Werte kommen aus GET /api/pool (Kielliste, Limits, Live-Zaehler,
// Verbrauch aus echten Job-Ergebnissen); nichts wird erfunden.
import { formatDuration, formatTokens } from './client/pool.mjs'

function Badge({ tone = 'neutral', children }) { return <span className={`evo-badge evo-badge-${tone}`}>{children}</span> }

export function PoolPanel({ pool }) {
  return (
    <section className="evo-section card" data-testid="evolution-pool" aria-label="Pool und Verbrauch">
      <div className="evo-section-head">
        <h3>Pool und Verbrauch</h3>
        <span className="evo-count">{pool.providers.length} Anbieter</span>
      </div>
      <p className="evo-hint">
        Der globale Projekt-Pool arbeitet unabhaengig vom Routine-Modell. Jeder Key ist eine eigene
        Route mit eigenem Budget; Zaehler kommen aus GET /api/pool, Verbrauch aus echten Job-Ergebnissen.
      </p>
      {pool.providers.length === 0 ? <p className="evo-empty">Keine Pool-Daten gemeldet.</p> : (
        <ul className="evo-card-list" data-testid="evolution-pool-providers">
          {pool.providers.map((provider) => (
            <li key={provider.id} className="evo-block">
              <div className="evo-block-head">
                <strong>{provider.name}</strong>
                <Badge tone={provider.available ? 'good' : 'neutral'}>
                  {provider.available ? (provider.free ? 'frei' : 'bereit') : 'kein Key'}
                </Badge>
              </div>
              <div className="evo-run-meta">
                <span>Keys {provider.totalKeys}</span>
                <span>RPM-Limit {provider.rpmLimit ?? '—'}</span>
                <span>belegt {provider.busy} · wartet {provider.waiting}</span>
                <span>Fenster-Slots {provider.slots}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {pool.models.length === 0 ? <p className="evo-empty">Noch kein Verbrauch aus Job-Ergebnissen.</p> : (
        <ul className="evo-card-list" data-testid="evolution-pool-usage">
          {pool.models.map((entry) => (
            <li key={`${entry.providerId}|${entry.model}`} className="evo-block">
              <div className="evo-block-head">
                <strong>{entry.label}</strong>
                <Badge tone={entry.failed > 0 ? 'warn' : 'good'}>{entry.jobs} {entry.jobs === 1 ? 'Job' : 'Jobs'}</Badge>
              </div>
              <div className="evo-run-meta">
                <span>bestanden {entry.ok}</span>
                <span>gescheitert {entry.failed}</span>
                <span>Tokens {formatTokens(entry.tokens)}</span>
                <span>Zeit {formatDuration(entry.durationMs)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
