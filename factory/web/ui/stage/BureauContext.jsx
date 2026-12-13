import React from 'react'
import { portraitArtSrc } from '/ui/agent-visuals.js'

const STATE_TEXT = {
  idle: 'bereit', work: 'arbeitet', walk: 'unterwegs', talk: 'im Gespräch',
  review: 'prüft', cheer: 'abgeschlossen', waiting: 'wartet', failed: 'Problem', done: 'fertig',
}

function timeOf(value) {
  const date = new Date(value || '')
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
}

// Kontextpanel: zeigt nur, was zur Auswahl oder zur Lage gehört. Es liest die
// fertige Szene und Runtime-Ereignisse; es schreibt nichts und erfindet nichts.
export function BureauContext({ scene, selected, open, onClose, onOpenAgent, onOpenJob, recentEvents = [], progression = null }) {
  if (!open) return null
  const active = scene.agents.filter((agent) => ['work', 'review', 'waiting', 'failed', 'talk'].includes(agent.state) && (!scene.focus || agent.zone === scene.focus.id))
  const impulses = (progression?.recentImpulses || [])
    .filter((entry) => !selected || entry.agentId === selected.id || entry.role === selected.role)
    .slice(0, 4)
  const events = (recentEvents || []).slice(-6).reverse()

  return (
    <aside className="bureau-context" aria-label="Büro-Lage">
      <header className="bureau-context-head">
        <div>
          <span className="bureau-context-kicker">{selected ? 'Agent' : 'Lage'}</span>
          <h3>{selected ? selected.name : 'Was gerade läuft'}</h3>
        </div>
        <button type="button" className="bureau-context-close" onClick={onClose} aria-label="Kontext schließen">×</button>
      </header>

      {selected ? (
        <div className="bureau-context-body">
          <div className="bureau-context-hero" data-state={selected.state}>
            <img src={portraitArtSrc(selected.pool)} alt="" draggable="false" />
          </div>
          <div className="bureau-context-state" data-state={selected.state}>
            <span className="bureau-state-dot" data-state={selected.state} aria-hidden="true" />
            <b>{STATE_TEXT[selected.state] || selected.state}</b>
            <span>{selected.roomLabel}</span>
          </div>
          <p className="bureau-context-task">{selected.task || 'Kein laufender Auftrag. Die Figur steht an ihrem Platz.'}</p>
          <dl className="bureau-context-facts">
            <div><dt>Rolle</dt><dd>{selected.role}</dd></div>
            <div><dt>Platz</dt><dd>{selected.stationId}</dd></div>
            {selected.jobId ? <div><dt>Job</dt><dd>{selected.jobId}</dd></div> : null}
            {selected.lockMissing ? <div><dt>Lock</dt><dd className="is-warn">fehlt</dd></div> : null}
          </dl>
          <div className="bureau-context-actions">
            <button type="button" onClick={() => onOpenAgent?.(selected.id)}>Akte öffnen</button>
            {selected.jobId ? <button type="button" className="ghost" onClick={() => onOpenJob?.(selected.jobId)}>Job ansehen</button> : null}
          </div>
          {impulses.length ? (
            <section className="bureau-context-section">
              <h4>Lernen</h4>
              {impulses.map((entry, index) => (
                <p key={(entry.at || '') + index}><b>{entry.skillName || entry.skillKey || 'Skill'}</b> {entry.summary || entry.action || ''}</p>
              ))}
            </section>
          ) : null}
        </div>
      ) : (
        <div className="bureau-context-body">
          <div className="bureau-context-counts">
            {['work', 'review', 'waiting', 'failed', 'done'].map((state) => (
              <span key={state} data-state={state}><b>{scene.counts[state] || 0}</b>{STATE_TEXT[state]}</span>
            ))}
          </div>
          <section className="bureau-context-section">
            <h4>Im Raum</h4>
            {active.length ? active.slice(0, 7).map((agent) => (
              <button key={agent.id} type="button" className="bureau-context-row" onClick={() => onOpenAgent?.(agent.id)}>
                <span className="bureau-state-dot" data-state={agent.state} aria-hidden="true" />
                <b>{agent.name}</b>
                <span>{agent.task || STATE_TEXT[agent.state]}</span>
              </button>
            )) : <p>Keine laufende Arbeit. Die Figuren sind bereit.</p>}
          </section>
          <section className="bureau-context-section">
            <h4>Zuletzt</h4>
            {events.length ? events.map((event, index) => (
              <p key={(event.id || '') + index} className="bureau-context-event">
                <span>{timeOf(event.t || event.at)}</span>
                <b>{String(event.type || 'Ereignis')}</b>
                {event.role ? <em>{event.role}</em> : null}
              </p>
            )) : <p>Keine neuen Ereignisse.</p>}
          </section>
        </div>
      )}
    </aside>
  )
}
