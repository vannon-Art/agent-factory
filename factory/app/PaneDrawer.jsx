// Fachansichten als Schublade ueber der Buehne: der Hauptbildschirm bleibt
// Chat und Graph, eine Ansicht legt sich nur darueber und schliesst per Knopf
// oder Klick auf den Hintergrund. Keine Ansicht verdraengt die Buehne.
import { EvolutionView } from './EvolutionView.jsx'
import { HubView } from './HubView.jsx'
import { MissionsView } from './MissionsView.jsx'
import { WorkspacesView } from './WorkspacesView.jsx'
import { FiguresView, LootView, QuestsView } from './views.jsx'

const TITLES = Object.freeze({
  quests: 'Auftraege',
  missions: 'Missionen',
  hub: 'Gilde',
  figures: 'Gefaehrten',
  beute: 'Beute',
  evolution: 'Werkstatt',
  workspaces: 'Projekte',
})

export function PaneDrawer({ tab, onClose, state, jobs, missions, workspaces, workspaceId, api, admin, actions }) {
  if (!tab || tab === 'chat') return null
  const views = {
    quests: <QuestsView jobs={jobs} onCreate={actions.onCreate} busy={actions.busy} />,
    missions: (
      <MissionsView missions={missions} jobs={jobs} onStart={actions.onStartMission}
        busy={actions.missionBusy} feedback={actions.missionFeedback} />
    ),
    figures: <FiguresView figures={state.figures} jobs={jobs} />,
    beute: (
      <LootView loot={actions.loot} onApply={actions.onApply} applying={actions.applying}
        feedback={actions.feedback} applyReady={state.applyReady} />
    ),
    evolution: <EvolutionView api={api} workspaceId={workspaceId} />,
    hub: <HubView api={api} workspaceId={workspaceId} figures={state.figures} loot={actions.loot} onOpenTab={actions.onOpenTab} />,
    workspaces: (
      <WorkspacesView workspaces={workspaces} workspaceId={workspaceId} admin={admin}
        onSelect={actions.onSelectWorkspace} busy={actions.importBusy} api={api} />
    ),
  }
  return (
    <>
      <div className="pane-backdrop" data-testid="pane-backdrop" onClick={onClose} />
      <section className="pane-drawer" data-pane={tab} data-testid="pane-drawer" role="dialog" aria-label={TITLES[tab] || tab}>
        <header className="pane-drawer-head">
          <h2>{TITLES[tab] || tab}</h2>
          <button type="button" className="pane-close" onClick={onClose}>Zur Buehne</button>
        </header>
        <div className="pane-drawer-body">{views[tab] || null}</div>
      </section>
    </>
  )
}
