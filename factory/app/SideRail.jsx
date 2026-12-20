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
  { id: 'evolution', label: 'Werkstatt' },
  { id: 'workspaces', label: 'Projekte' },
]

function latestStateFor(jobs, role) {
  const list = Array.isArray(jobs) ? jobs : []
  let state = 'idle'
  let latestAt = -Infinity
  for (const job of list) {
    if (!job || job.role !== role) continue
    const at = Number.isFinite(job.updatedAt) ? job.updatedAt : -Infinity
    if (at >= latestAt) { state = job.state || 'idle'; latestAt = at }
  }
  return state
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
                {image ? <img src={image} alt="" width="30" height="30" loading="lazy" /> : (figure.name || '?').slice(0, 1)}
              </button>
            )
          })}
        </div>
      </section>

      <footer className="rail-credits">
        Bilder: Vannon (vannon-Art), CC BY 4.0 · Schriften: SIL OFL 1.1 · Belege in THIRD-PARTY.md
      </footer>
    </aside>
  )
}
