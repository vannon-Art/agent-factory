import { eventTime } from './client/leitstand.mjs'
import { missionHistoryView } from './client/history.mjs'
import './history.css'

// Dauerhafter Missionsverlauf: alle echten Missionsjobs mit ihren Versuchen,
// Retry-Grund und ersetztem Job. Die Quelle sind persistierte Events und der
// Snapshot; der normale Ereignisstrom bleibt davon unberuehrt.
function clip(value, max = 76) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

export function MissionHistory({ history = [], jobs = [], missions = [] }) {
  const entries = missionHistoryView(missions, jobs, history)
  return (
    <section className="card mission-history" aria-label="Missionsverlauf" data-testid="mission-history">
      <div className="stream-head">
        <h2>Missionsverlauf</h2>
        <span className="count">{entries.length}</span>
      </div>
      {entries.length === 0 ? (
        <p className="empty small">Noch kein Missionsjob verzeichnet. Jobs erscheinen mit ihrem echten Versuch.</p>
      ) : (
        <ol className="mission-history-list" aria-label="Missions- und Job-Versuche" data-testid="mission-history-list">
          {entries.map((entry) => {
            const time = eventTime(entry.createdAt)
            const meta = [
              entry.role,
              entry.stage,
              `Job ${entry.jobId}`,
              entry.missionId ? `Mission ${entry.missionId}` : '',
              time || '',
            ].filter(Boolean).join(' · ')
            return (
              <li
                key={`${entry.jobId}:${entry.seq ?? 'job'}`}
                className={`mission-history-item${entry.retry ? ' is-retry' : ''}`}
                data-job-id={entry.jobId}
                data-retry={entry.retry ? 'true' : 'false'}
                data-mission-id={entry.missionId || undefined}
                data-attempt={entry.attempt}
              >
                <div className="mission-history-head">
                  <strong>Versuch {entry.attempt}{entry.maxAttempts ? `/${entry.maxAttempts}` : ''}</strong>
                  {entry.retry ? <span className="mission-history-badge">Wiederholung</span> : null}
                  <span className={`badge mission-history-state state-${entry.state}`}>{entry.state}</span>
                </div>
                <p className="mission-history-goal">{clip(entry.goal) || 'Ohne Ziel'}</p>
                <p className="mission-history-meta">{meta}</p>
                {entry.retry ? (
                  <p className="mission-history-retry" data-testid="mission-history-retry">
                    Grund {entry.reason} · ersetzt {entry.replacesJobId}
                  </p>
                ) : null}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
