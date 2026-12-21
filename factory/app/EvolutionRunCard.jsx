// Bausteine der Werkstatt-Ansicht: Badge und Laufkarte. Aus EvolutionView
// ausgelagert, damit beide Dateien unter dem LOC-Cap bleiben.
import { formatTimestamp, phaseSummary, statusLabel } from './client/evolution.mjs'
import { modelLabel } from './client/pool.mjs'

export function Badge({ tone = 'neutral', children }) { return <span className={`evo-badge evo-badge-${tone}`}>{children}</span> }
export function Empty({ children }) { return <p className="evo-empty">{children}</p> }

export function RunCard({ run }) {
  const summary = phaseSummary(run)
  const created = formatTimestamp(run.createdAt), updated = formatTimestamp(run.updatedAt)
  const tone = run.status === 'failed' ? 'bad' : (run.status === 'complete' ? 'good' : 'warn')
  return (
    <li className={`evo-run evo-run-${run.status}`} data-run-id={run.id}>
      <div className="evo-run-head">
        <Badge tone={tone}>{statusLabel(run.status)}</Badge>
        <code className="evo-id">{run.id}</code>
        {created ? <time className="evo-time">{created}</time> : null}
      </div>
      <p className="evo-run-task">{run.task || 'Noch kein Auftrag formuliert.'}</p>
      {run.error ? <p className="evo-run-error" role="alert">{run.error}</p> : null}
      <div className="evo-run-meta">
        <span>{run.providerId || run.model ? modelLabel(run.providerId || 'unbekannt', run.model || 'unbekannt') : 'kein Modell vermerkt'}</span>
        {run.triggerJobId ? <span>Job <code>{run.triggerJobId}</code></span> : null}
        {updated && updated !== created ? <span>aktualisiert {updated}</span> : null}
      </div>
      {summary ? (
        <details className="evo-details">
          <summary>Phasen ansehen</summary>
          <p>{summary}</p>
        </details>
      ) : null}
    </li>
  )
}
