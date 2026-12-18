import { roleName } from './cast.mjs'
import { missionStageLabel, missionStateLabel } from './client/missions.mjs'
import { railThreadsVisible } from './client/trace.mjs'
import './mobile.css'

const TABS = [
  { id: 'chat', label: 'Chat' },
  { id: 'quests', label: 'Quests' },
  { id: 'missions', label: 'Missionen' },
  { id: 'figures', label: 'Figuren' },
  { id: 'beute', label: 'Beute' },
  { id: 'evolution', label: 'Evolution' },
  { id: 'graph', label: 'Graph' },
]

// Seitenleiste des Leitstands: Ansichten, echte Thread-Schnellwahl und
// Missionslage. Alles kommt aus Snapshot/SSE; leere Listen bleiben leer.
export function SideRail({
  tab = 'chat',
  onTab,
  threads = [],
  missions = [],
  jobs = [],
  activeThreadId = '',
  onSelectThread,
}) {
  const threadList = Array.isArray(threads) ? threads : []
  const missionList = Array.isArray(missions) ? missions : []
  const jobList = Array.isArray(jobs) ? jobs : []
  const activeMissions = missionList.filter((mission) => mission?.state === 'active').length
  const shownThreads = threadList.slice(0, 8)
  const shownMissions = missionList.slice(0, 6)

  return (
    <aside className="side-rail" aria-label="Navigation">
      <nav className="tabs rail-nav" role="tablist" aria-label="Ansichten">
        {TABS.map((entry) => {
          const active = tab === entry.id
          return (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`tab rail-tab${active ? ' is-active on' : ''}`}
              data-tab={entry.id}
              onClick={() => onTab?.(entry.id)}
            >
              {entry.label}
            </button>
          )
        })}
      </nav>

      <section className="card rail-card rail-projects" aria-label="Projekte">
        <h2>Projekte</h2>
        <p className="rail-meta">Threads {threadList.length} · Missionen {missionList.length}{activeMissions > 0 ? ` (${activeMissions} aktiv)` : ''} · Quests {jobList.length}</p>
      </section>

      {railThreadsVisible(tab) ? (
        <section className="card rail-card rail-threads" aria-label="Thread-Schnellwahl">
          <div className="list-head">
            <h2>Threads</h2>
            <span className="count">{threadList.length}</span>
          </div>
          {shownThreads.length === 0 ? (
            <p className="rail-empty">Noch kein Thread. Er erscheint hier nach dem ersten Anlegen.</p>
          ) : (
            <ul className="rail-list">
              {shownThreads.map((thread) => {
                const active = thread.id === activeThreadId
                return (
                  <li key={thread.id}>
                    <button
                      type="button"
                      className={`rail-thread${active ? ' is-active' : ''}`}
                      data-thread-id={thread.id}
                      aria-pressed={active}
                      onClick={() => onSelectThread?.(thread.id)}
                    >
                      <span>{thread.title || 'Ohne Titel'}</span>
                      <small>{roleName(thread.role)}</small>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {threadList.length > shownThreads.length ? (
            <p className="rail-empty">… und {threadList.length - shownThreads.length} weitere.</p>
          ) : null}
        </section>
      ) : null}

      <section className="card rail-card rail-missions" aria-label="Missionslage">
        <div className="list-head">
          <h2>Missionen</h2>
          <span className="count">{missionList.length}</span>
        </div>
        {shownMissions.length === 0 ? (
          <p className="rail-empty">Noch keine Mission. Der Start legt die erste an.</p>
        ) : (
          <ul className="rail-list">
            {shownMissions.map((mission) => (
              <li key={mission.id} className="rail-mission" data-mission-id={mission.id}>
                <span>{mission.goal || 'Ohne Ziel'}</span>
                <small>{missionStateLabel(mission.state || 'unbekannt')} · {missionStageLabel(mission)}</small>
              </li>
            ))}
          </ul>
        )}
        {missionList.length > shownMissions.length ? (
          <p className="rail-empty">… und {missionList.length - shownMissions.length} weitere.</p>
        ) : null}
      </section>
    </aside>
  )
}
