import { CAST } from './cast.mjs'
import { figureImageFor, portraitForRole } from './assetMap.mjs'
import './mobile.css'

const TABS = [
  { id: 'chat', label: 'Kommando' },
  { id: 'quests', label: 'Auftraege' },
  { id: 'missions', label: 'Missionen' },
  { id: 'hub', label: 'Gilde' },
  { id: 'figures', label: 'Gefaehrten' },
  { id: 'beute', label: 'Beute' },
  { id: 'evolution', label: 'Werkstatt', workOnly: true },
]

function latestStateFor(jobs, role) {
  const list = Array.isArray(jobs) ? jobs : []
  for (let index = list.length - 1; index >= 0; index -= 1) {
    if (list[index]?.role === role) return list[index].state || 'idle'
  }
  return 'idle'
}

// Seitenleiste des Leitstands: Ansichten, Besetzung als Portraetstreifen und
// ein ehrlicher Bildnachweis. Die frueheren Thread-/Mission-Listen sind weg;
// Geschichten leben im Chat, die Missionen im Etappenbrett.
export function SideRail({
  tab = 'chat',
  onTab,
  threads = [],
  missions = [],
  jobs = [],
  showWork = false,
}) {
  const threadList = Array.isArray(threads) ? threads : []
  const missionList = Array.isArray(missions) ? missions : []
  const jobList = Array.isArray(jobs) ? jobs : []
  const activeMissions = missionList.filter((mission) => mission?.state === 'active').length

  return (
    <aside className="side-rail" aria-label="Navigation">
      <nav className="tabs rail-nav" role="tablist" aria-label="Ansichten">
        {TABS.filter((entry) => showWork || !entry.workOnly).map((entry) => {
          const active = tab === entry.id
          return (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls="leitstand-pane"
              className={`tab rail-tab${active ? ' is-active on' : ''}`}
              data-tab={entry.id}
              onClick={() => onTab?.(entry.id)}
            >
              {entry.label}
            </button>
          )
        })}
      </nav>

      <section className="card rail-card rail-cast-card" aria-label="Besetzung">
        <h2>Besetzung</h2>
        <div className="rail-cast">
          {CAST.map((figure) => {
            const image = figureImageFor(figure.role, latestStateFor(jobs, figure.role)) || portraitForRole(figure.role)
            return (
              <button
                key={figure.id}
                type="button"
                title={`${figure.name} · ${figure.role}`}
                aria-label={figure.name}
                style={{ '--accent': figure.accent }}
                onClick={() => onTab?.('figures')}
              >
                {image ? <img src={image} alt="" loading="lazy" /> : (figure.name || '?').slice(0, 1)}
              </button>
            )
          })}
        </div>
      </section>

      <section className="card rail-card rail-projects" aria-label="Projekte">
        <h2>Lage</h2>
        <p className="rail-meta">Gespraeche {threadList.length} · Missionen {missionList.length}{activeMissions > 0 ? ` (${activeMissions} unterwegs)` : ''} · Auftraege {jobList.length}</p>
      </section>

      <footer className="rail-credits">
        Bilder: Vannon (vannon-Art), CC BY 4.0 · Schriften: SIL OFL 1.1 · Belege in THIRD-PARTY.md
      </footer>
    </aside>
  )
}
