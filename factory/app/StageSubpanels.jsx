import { useEffect, useState } from 'react'
import { EventStream } from './EventStream.jsx'
import { MissionHistory } from './MissionHistory.jsx'
import { ChronicleFeed } from './ChronicleFeed.jsx'
import { roleName } from './cast.mjs'
import { stageFocusContext, stageOverview } from './client/stage-context.mjs'
import { storyStateLabel } from './client/game-story.mjs'

// Untermenues unter der Buehne: Kontext (Fokus oder echte Lage), Ereignisse
// und Missionsverlauf. Jede Zeile stammt aus Snapshot/SSE; fehlende Verweise
// bleiben ehrlich leer. Der aktive Knoten kommt aus dem Klick auf der Buehne.
const TABS = Object.freeze([
  Object.freeze({ id: 'chronik', label: 'Chronik' }),
  Object.freeze({ id: 'context', label: 'Kontext' }),
  Object.freeze({ id: 'events', label: 'Ereignisse', workOnly: true }),
  Object.freeze({ id: 'history', label: 'Verlauf', workOnly: true }),
])

function ContextRow({ label, value }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div className="context-row">
      <span>{label}</span>
      <strong>{String(value)}</strong>
    </div>
  )
}

function FocusPanel({ focus, onClear, showWork }) {
  return (
    <div className="context-panel" data-testid="stage-context-focus" data-focus-node={focus.node.id}>
      <div className="context-focus-head">
        <div className="context-focus-title">
          <span className="context-kind">{focus.node.typeLabel}</span>
          <h3 className="context-label">{focus.node.label}</h3>
        </div>
        <button type="button" className="context-close" onClick={onClear}>Auswahl loesen</button>
      </div>
      <div className="context-grid">
        {showWork ? <ContextRow label="Knoten-ID" value={focus.node.id} /> : null}
        <ContextRow label="Zustand" value={focus.node.state ? storyStateLabel(focus.node.state) : null} />
        {showWork ? <ContextRow label="Rolle" value={focus.node.role} /> : null}
        {focus.job && showWork ? <ContextRow label="Job" value={`${focus.job.id} · ${focus.job.state}`} /> : null}
        {focus.job?.goal ? <ContextRow label="Auftrag" value={focus.job.goal} /> : null}
        {Number.isInteger(focus.job?.exit) ? <ContextRow label="Exit" value={focus.job.exit} /> : null}
        {focus.thread ? <ContextRow label="Thread" value={`${focus.thread.title || focus.thread.id} · ${focus.thread.messages} Nachricht(en)`} /> : null}
        {focus.mission ? <ContextRow label="Mission" value={`${focus.mission.goal || focus.mission.id} · ${focus.mission.stateLabel} · ${focus.mission.stageLabel}`} /> : null}
      </div>
      {focus.relations.length > 0 ? (
        <div className="context-relations" aria-label="Verbindungen">
          {focus.relations.map((entry) => (
            <div className="context-relation" key={entry.edgeId} data-relation-id={entry.id}>
              <span>{entry.direction === 'out' ? '→' : '←'} {entry.edgeLabel}</span>
              <strong>{entry.label}</strong>
              <small>{entry.typeLabel}</small>
            </div>
          ))}
        </div>
      ) : (
        <p className="context-empty">Keine Verbindungen im Graphen.</p>
      )}
    </div>
  )
}

function OverviewPanel({ overview }) {
  const jobs = overview.openJobs.slice(0, 4)
  const missions = overview.missions.slice(0, 3)
  return (
    <div className="context-panel" data-testid="stage-context-overview">
      <p className="context-empty">Klick auf einen Knoten der Buehne zeigt seinen Kontext hier; ein Rollenportraet oeffnet die Detailakte.</p>
      <div className="context-overview">
        <div className="context-block">
          <h3>Aktiver Thread</h3>
          {overview.activeThread ? (
            <>
              <span className="context-item"><strong>{overview.activeThread.title || overview.activeThread.id}</strong></span>
              <span className="context-item"><span>{roleName(overview.activeThread.role) || 'unbekannt'} · {overview.activeThread.messages} Nachricht(en)</span></span>
              {overview.activeThread.lastText ? <p className="context-empty">{overview.activeThread.lastText}</p> : null}
            </>
          ) : <p className="context-empty">Kein Thread im Fokus.</p>}
        </div>
        <div className="context-block">
          <h3>Missionen · {overview.missions.length}</h3>
          {missions.length === 0 ? <p className="context-empty">Keine Mission.</p> : missions.map((mission) => (
            <div className="context-item" key={mission.id} data-mission-id={mission.id}>
              <span>{mission.goal || mission.id}</span>
              <small>{mission.stateLabel} · {mission.stageLabel}</small>
            </div>
          ))}
          {overview.missions.length > missions.length ? <p className="context-more">+{overview.missions.length - missions.length} weitere Mission(en)</p> : null}
        </div>
        <div className="context-block">
          <h3>Offene Auftraege · {overview.openJobs.length}</h3>
          {jobs.length === 0 ? <p className="context-empty">Kein offener Auftrag.</p> : jobs.map((job) => (
            <div className="context-item" key={job.id} data-job-id={job.id}>
              <span>{roleName(job.role) || job.role || 'unbekannt'} · {job.goal || job.id}</span>
              <small>{job.state}</small>
            </div>
          ))}
          {overview.openJobs.length > jobs.length ? <p className="context-more">+{overview.openJobs.length - jobs.length} weitere(r) Auftrag/Auftraege</p> : null}
        </div>
      </div>
    </div>
  )
}

export function StageSubpanels({
  events = [], lastSeq = 0, jobs = [], threads = [], missions = [], graph = null,
  retryHistory = [], activeThreadId = '', selectedNodeId = '', selectedRole = '', onClearNode,
  showWork = false, onSelectRole,
}) {
  const [tab, setTab] = useState('chronik')
  const visibleTabs = TABS.filter((entry) => showWork || !entry.workOnly)
  useEffect(() => {
    if (!visibleTabs.some((entry) => entry.id === tab)) setTab('chronik')
  }, [showWork, tab])
  // Knoten-Klicks oeffnen den Inspector-Drawer; das Chronik-Subpanel bleibt
  // stehen (kein Tab-Sprung, keine doppelte Kontextanzeige).
  const eventList = Array.isArray(events) ? events : []
  const focus = stageFocusContext({ nodeId: selectedNodeId, role: selectedRole || '', graph, jobs, threads, missions })
  const overview = stageOverview({ jobs, threads, missions, activeThreadId })
  return (
    <section className="card stage-subpanels" aria-label="Buehnen-Kontext" data-testid="stage-subpanels">
      <div className="stage-subpanels-head">
        <div className="inspector-tabs" role="tablist" aria-label="Subpanels">
          {visibleTabs.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              id={`stage-tab-${entry.id}`}
              aria-selected={tab === entry.id}
              aria-controls={`stage-panel-${entry.id}`}
              className={`inspector-tab${tab === entry.id ? ' is-active' : ''}`}
              data-panel-tab={entry.id}
              onClick={() => setTab(entry.id)}
            >
              {entry.label}
              {entry.id === 'events' ? <small>{eventList.length}</small> : null}
            </button>
          ))}
        </div>
        <span className="stage-subpanels-hint">
          {tab === 'chronik' ? 'Echte Ereignisse als Geschichte, mit Herkunft im System' : tab === 'context' ? (focus ? 'Knoten im Fokus' : 'Lage aus echten Daten') : tab === 'events' ? 'Neueste zuerst' : 'Echte Versuche'}
        </span>
      </div>
      {tab === 'chronik' ? (
        <div id="stage-panel-chronik" role="tabpanel" aria-labelledby="stage-tab-chronik" className="inspector-panel">
          <ChronicleFeed events={events} jobs={jobs} threads={threads} missions={missions} showWork={showWork} onSelectRole={onSelectRole} />
        </div>
      ) : null}
      {tab === 'context' ? (
        <div id="stage-panel-context" role="tabpanel" aria-labelledby="stage-tab-context" className="inspector-panel">
          {focus ? <FocusPanel focus={focus} onClear={() => onClearNode?.()} showWork={showWork} /> : <OverviewPanel overview={overview} />}
        </div>
      ) : null}
      {tab === 'events' ? (
        <div id="stage-panel-events" role="tabpanel" aria-labelledby="stage-tab-events" className="inspector-panel">
          <EventStream events={events} lastSeq={lastSeq} jobs={jobs} missions={missions} retryHistory={retryHistory} showHistory={false} />
        </div>
      ) : null}
      {tab === 'history' ? (
        <div id="stage-panel-history" role="tabpanel" aria-labelledby="stage-tab-history" className="inspector-panel">
          <MissionHistory history={retryHistory} jobs={jobs} missions={missions} />
        </div>
      ) : null}
    </section>
  )
}
