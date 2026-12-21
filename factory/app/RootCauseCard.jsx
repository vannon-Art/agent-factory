import { rootCauseFor } from './client/root-cause.mjs'
import './inspector.css'

// Root-Cause-Karte: genau eine angepinnte Ursache statt Fehler-Spam. Alle
// Werte stammen aus echten Job-/Missionsdaten; nichts wird erfunden.
export function RootCauseCard({ jobs = [], missions = [] }) {
  const cause = rootCauseFor({ jobs, missions })
  if (!cause) return null
  return (
    <section
      className="root-cause"
      data-testid="root-cause"
      data-job-id={cause.jobId}
      data-code={cause.code}
      data-state={cause.state}
      aria-label="Ursache der Stoerung"
    >
      <div className="root-cause-main">
        <span className="root-cause-kicker">
          <span aria-hidden="true">{cause.glyph || '!'}</span> STOERUNG · {cause.mobName || cause.stateLabel}
        </span>
        <h3 className="root-cause-title">{cause.goal}</h3>
        <p className="root-cause-reason"><code>{cause.code}</code> · {cause.reason}</p>
      </div>
      <dl className="root-cause-facts">
        <div><dt>Wo</dt><dd>{cause.where}{cause.steps ? ` · ${cause.steps} Schritte` : ''}</dd></div>
        <div><dt>Figur</dt><dd>{cause.roleLabel} · {cause.stateLabel}{cause.isRetry ? ` · Wiederholung${cause.attempt ? ` Nr. ${cause.attempt}` : ''}` : ''}</dd></div>
        {cause.when ? <div><dt>Wann</dt><dd>{cause.when}</dd></div> : null}
        <div><dt>Naechster Schritt</dt><dd>{cause.action}</dd></div>
      </dl>
      <code className="root-cause-id" title="Job-ID">{cause.jobId}</code>
    </section>
  )
}
