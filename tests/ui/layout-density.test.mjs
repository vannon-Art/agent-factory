// Pflichtfall fuer die Verdichtung: Kommando-Spalte klappt in anderen
// Ansichten ein, der Graph verdichtet dichte Kachelwaende bis Zoom 1.25, und
// die Werkstatt haelt Sektionskoepfe oben und kuerzt Karten auf zwei Zeilen.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes } from '../helpers/harness.mjs'

export const required = ['ui.layout_density.drawer_lod_and_werkstatt_clamps']

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

test('ui.layout_density.drawer_lod_and_werkstatt_clamps', () => {
  const app = read('factory/app/App.jsx')
  const topbar = read('factory/app/TopBar.jsx')
  const drawer = read('factory/app/client/use-chat-drawer.mjs')
  includes(app, 'useChatDrawer(tab)')
  includes(app, 'chat-rail${chatCollapsed ? \' is-collapsed\' : \'\'}')
  includes(app, 'workbench${chatCollapsed ? \' is-chat-collapsed\' : \'\'}')
  includes(topbar, 'data-testid="chat-drawer-toggle"')
  includes(topbar, 'onToggleChat')
  includes(drawer, 'setCollapsed(tab !== \'chat\')')
  const railCss = read('factory/app/chat-rail.css')
  includes(railCss, '.workbench.is-chat-collapsed')
  includes(railCss, '.chat-rail.is-collapsed')
  const graph = read('factory/app/StageGraph.jsx')
  includes(graph, 'const compactDetails = detailNodes.length > 6 && zoom < 1.25')
  includes(graph, "data-lod={compactDetails ? 'compact' : 'full'}")
  includes(graph, 'compact={compactDetails}')
  const nodes = read('factory/app/StageNodes.jsx')
  includes(nodes, "compact ? ' is-compact' : ''")
  includes(nodes, "data-compact={compact ? 'true' : 'false'}")
  const graphCss = read('factory/app/stage-graph.css')
  includes(graphCss, '.stage-graph-detail.is-compact .stage-graph-label')
  const evoCss = read('factory/app/evolution.css')
  includes(evoCss, 'position: sticky; top: 0; z-index: 2')
  includes(evoCss, '-webkit-line-clamp: 2')
  includes(evoCss, 'text-overflow: ellipsis')
  eq(read('factory/app/evolution.css').includes('.evo-section-head {\n  position: sticky'), true)
  ok(read('factory/app/TopBar.jsx').includes('throughputLabel(throughput)'))
  const deck = read('factory/app/deck.css')
  includes(deck, '.figure-card { align-content: start; }')
  includes(deck, 'grid-template-columns: repeat(auto-fill, minmax(112px, 1fr))')
  includes(deck, '.loot-grid { grid-auto-rows: 1fr; }')
  includes(deck, '.quest-tile.is-changed, .mission-board.is-changed')
  const missions = read('factory/app/MissionsView.jsx')
  includes(missions, 'useLiveDelta(missions, missionSignature)')
  includes(missions, "flash.has(mission.id) ? ' is-changed' : ''")
  includes(read('factory/app/views.jsx'), 'useLiveDelta(jobs, jobSignature)')
  includes(read('factory/app/BattleHud.jsx'), 'humanStatusText(entry.mob.reason)')
  includes(read('factory/app/ChatView.jsx'), 'ChatStartHint')
  includes(read('factory/app/StageColumn.jsx'), 'dock={hasPane}')
  includes(read('factory/app/GameStage.jsx'), "dock ? ' is-docked' : ''")
  const deckCss = read('factory/app/stage-deck.css')
  includes(deckCss, '.stage-graph-role.is-speaking .avatar-ring')
  includes(deckCss, '.game-stage.is-docked')
  includes(read('factory/app/MissionsView.jsx'), '<summary>Neue Mission</summary>')
  includes(read('factory/app/hub.css'), '-webkit-line-clamp: 2')
  includes(read('factory/app/style.css'), '.mission-form summary')
})
