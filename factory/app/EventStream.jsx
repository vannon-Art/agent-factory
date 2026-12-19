import { eventTime } from './client/leitstand.mjs'
import { eventDisplay } from './client/honest.mjs'
import { eventCorrelation } from './client/trace.mjs'
import { MissionHistory } from './MissionHistory.jsx'

// Ereignisstrom: zeigt ausschliesslich echte Runtime-Events aus dem
// UI-Store (SSE + Snapshot-Historie). Neueste zuerst, keine erfundenen Zeilen.
export function EventStream({ events = [], lastSeq = 0, jobs = [], missions = [], retryHistory = [], showHistory = true }) {
  const list = Array.isArray(events) ? events : []
  const ordered = [...list].sort((a, b) => (b.seq || 0) - (a.seq || 0))
  const latestSeq = ordered.length > 0 ? ordered[0].seq : null
  return (
    <>
      {showHistory ? <MissionHistory history={retryHistory} jobs={jobs} missions={missions} /> : null}
      <section className="card event-stream" aria-label="Ereignisstrom">
      <div className="stream-head">
        <h2>Ereignisstrom</h2>
        <span className="count">{list.length}</span>
      </div>
      <p className="stream-sequence rail-meta">Sequenz {Number.isInteger(lastSeq) ? lastSeq : 0}</p>
      {ordered.length === 0 ? (
        <p className="empty small">Noch kein Ereignis empfangen. Der Strom startet mit der naechsten echten Aktion.</p>
      ) : (
        <ol className="stream-list" role="log" aria-live="polite" aria-label="Ereignisse">
          {ordered.map((event) => {
            const time = eventTime(event.at)
            const display = eventDisplay(event)
            const correlation = eventCorrelation(event)
            const isEvolution = typeof event.type === 'string' && event.type.startsWith('evolution.')
            return (
              <li
                key={event.seq}
                className={`stream-item${event.seq === latestSeq ? ' is-fresh' : ''}${isEvolution ? ' is-evolution' : ''}`}
                data-event-type={event.type}
                data-seq={event.seq}
                data-routine={isEvolution ? 'true' : undefined}
                data-known={display.known ? 'true' : 'false'}
                data-job-id={correlation.jobId || undefined}
                data-thread-id={correlation.threadId || undefined}
              >
                <span className="stream-seq">#{event.seq}</span>
                <strong className="stream-type">
                  {display.label}
                  {isEvolution ? <span className="stream-badge">Routine</span> : null}
                  {!display.known && display.type ? <span className="stream-badge">unbekannt</span> : null}
                </strong>
                {time ? <time className="stream-time">{time}</time> : null}
                {display.detail ? <p className="stream-detail">{display.detail}</p> : null}
              </li>
            )
          })}
        </ol>
      )}
      </section>
    </>
  )
}
