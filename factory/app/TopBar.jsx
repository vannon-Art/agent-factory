import { WorkspaceSelect } from './WorkspaceSelect.jsx'
import { eventTime } from './client/leitstand.mjs'
import { throughputLabel } from './client/throughput.mjs'

// Leitstand-Kopf: Marke, vier Kern-KPIs aus dem Snapshot und die bestehende
// Workspace-/SSE-Anzeige. Keine erfundenen Zahlen; fehlende Werte sind 0.
// Vollbracht/Schlange/Gespraeche stehen in den Ansichten (Auftraege, Missionen).
const KPIS = Object.freeze([
  Object.freeze({ key: 'running', source: 'running', label: 'Am Werk' }),
  Object.freeze({ key: 'blocked', source: 'blocked', label: 'Stockt' }),
  Object.freeze({ key: 'failed', source: 'failed', label: 'Gescheitert' }),
  Object.freeze({ key: 'missions', source: 'missionsActive', label: 'Missionen aktiv' }),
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
  busy = false,
  chatCollapsed = false,
  onToggleChat,
  throughput = null,
  showWork = false,
  onToggleWork,
  soundOn = false,
  onToggleSound,
  lastEventAt = null,
}) {
  const seq = Number.isInteger(lastSeq) && lastSeq >= 0 ? lastSeq : 0
  const stamp = eventTime(lastEventAt)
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
        <button
          type="button"
          className={`work-toggle${chatCollapsed ? '' : ' is-active'}`}
          aria-pressed={!chatCollapsed}
          data-testid="chat-drawer-toggle"
          title={chatCollapsed ? 'Kommando-Spalte einblenden' : 'Kommando-Spalte einklappen'}
          onClick={() => onToggleChat?.()}
        >
          {chatCollapsed ? 'Kommando zeigen' : 'Kommando einklappen'}
        </button>
        <span className={`live-dot ${connected ? 'is-live' : 'is-offline'}`} aria-hidden="true" />
        <span>{connected ? 'Strom verbunden' : 'Strom getrennt'}</span>
        <span className={`last-event${stamp ? '' : ' is-quiet'}`} title="Zeitpunkt des letzten echten Ereignisses">
          {stamp ? `Letztes Ereignis ${stamp}` : 'Noch kein Ereignis'}
        </span>
        <span className="seq">Sequenz {seq}</span>
        <span className={`throughput${throughput ? '' : ' is-quiet'}`} data-testid="throughput" title="Tokens pro Sekunde des letzten Laufs mit echten Anbieter-Zahlen">
          {throughputLabel(throughput)}
        </span>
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
        <button
          type="button"
          className={`work-toggle${soundOn ? ' is-active' : ''}`}
          aria-pressed={soundOn}
          data-testid="sound-toggle"
          title={soundOn ? 'Ereignis- und Gegner-Toene ausschalten' : 'Ereignis- und Gegner-Toene einschalten'}
          onClick={() => onToggleSound?.()}
        >
          {soundOn ? 'Ton an' : 'Ton aus'}
        </button>
      </div>
    </header>
  )
}
