import { WorkspaceSelect } from './WorkspaceSelect.jsx'
import { WorkspaceManager } from './WorkspaceManager.jsx'

// Leitstand-Kopf: Marke, echte KPIs aus dem Snapshot und die bestehende
// Workspace-/SSE-Anzeige. Keine erfundenen Zahlen; fehlende Werte sind 0.
const KPIS = Object.freeze([
  Object.freeze({ key: 'queued', source: 'queued', label: 'In der Schlange' }),
  Object.freeze({ key: 'running', source: 'running', label: 'Am Werk' }),
  Object.freeze({ key: 'blocked', source: 'blocked', label: 'Stockt' }),
  Object.freeze({ key: 'failed', source: 'failed', label: 'Gescheitert' }),
  Object.freeze({ key: 'done', source: 'done', label: 'Vollbracht' }),
  Object.freeze({ key: 'missions', source: 'missionsActive', label: 'Missionen' }),
  Object.freeze({ key: 'threads', source: 'threads', label: 'Gespraeche' }),
])

function countValue(counts, source) {
  const value = counts && typeof counts === 'object' ? counts[source] : null
  return Number.isFinite(value) && value >= 0 ? value : 0
}

export function TopBar({
  counts = {},
  connected = false,
  lastSeq = 0,
  workspaces = [],
  workspaceId = 'default',
  onWorkspaceChange,
  workspaceAdmin = null,
  busy = false,
  showWork = false,
  onToggleWork,
}) {
  const seq = Number.isInteger(lastSeq) && lastSeq >= 0 ? lastSeq : 0
  return (
    <header className="top">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">▸</span>
        <div>
          <h1>Factory</h1>
          <p>Werkstatt · Live-Abenteuer</p>
        </div>
      </div>
      <div className="kpi-strip" aria-label="Lage">
        {KPIS.map((entry) => (
          <div key={entry.key} className={`kpi kpi-${entry.key}`} data-kpi={entry.key}>
            <strong className="kpi-value">{countValue(counts, entry.source)}</strong>
            <span className="kpi-label">{entry.label}</span>
          </div>
        ))}
      </div>
      <div className="top-status">
        <WorkspaceSelect
          workspaces={workspaces}
          value={workspaceId}
          onChange={onWorkspaceChange}
          busy={Boolean(busy)}
        />
        <WorkspaceManager admin={workspaceAdmin} />
        <span className={`live-dot ${connected ? 'is-live' : 'is-offline'}`} aria-hidden="true" />
        <span>{connected ? 'Strom verbunden' : 'Strom getrennt'}</span>
        <span className="seq">Sequenz {seq}</span>
        <button
          type="button"
          className={`work-toggle${showWork ? ' is-active' : ''}`}
          aria-pressed={showWork}
          data-testid="work-toggle"
          title={showWork ? 'Technische Arbeit und Rohdaten ausblenden' : 'Technische Arbeit, IDs und Rohdaten einblenden'}
          onClick={() => onToggleWork?.()}
        >
          {showWork ? 'Arbeit ausblenden' : 'Arbeit zeigen'}
        </button>
      </div>
    </header>
  )
}
