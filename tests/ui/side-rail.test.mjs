// Pflichtfall Navigation: die Seitenleiste traegt genau acht Tabs mit den
// echten UI-Labels, und der Leitstand hat fuer jeden Tab eine eigene Ansicht.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, includes } from '../helpers/harness.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

export const required = ['ui.side_rail.eight_tabs_with_labels']

const EXPECTED_TABS = [
  ['chat', 'Kommando'],
  ['quests', 'Auftraege'],
  ['missions', 'Missionen'],
  ['hub', 'Gilde'],
  ['figures', 'Gefaehrten'],
  ['beute', 'Beute'],
  ['evolution', 'Werkstatt'],
  ['workspaces', 'Projekte'],
]

test('ui.side_rail.eight_tabs_with_labels', () => {
  const rail = read('factory/app/SideRail.jsx')
  const pairs = [...rail.matchAll(/\{ id: '([a-z]+)', label: '([^']+)' \}/g)].map((match) => [match[1], match[2]])
  eq(pairs, EXPECTED_TABS, 'acht Tabs mit echten UI-Labels')
  includes(rail, 'role="tab"')
  includes(rail, 'aria-selected={active}')
  includes(rail, 'data-tab={entry.id}')
  includes(rail, 'onClick={() => onTab?.(entry.id)}')
  const app = read('factory/app/App.jsx')
  includes(app, '<SideRail tab={tab} onTab={selectTab}')
  includes(app, "tab !== 'chat'")
  includes(app, '<PaneDrawer')
  const drawer = read('factory/app/PaneDrawer.jsx')
  for (const [id] of EXPECTED_TABS.filter(([entryId]) => entryId !== 'chat')) {
    includes(drawer, `    ${id}:`, `Ansicht fuer Tab ${id}`)
  }
})
