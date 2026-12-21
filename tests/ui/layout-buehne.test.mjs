// Pflichtfaelle fuer Layout und Buehne: klarer Name samt Favicon, Sticky-
// Abstaende folgen der Kopfzeile (kein Ueberlappen bei Umbruch/Zoom), die
// Erklaerkarte nennt die Fabrik in einem Ort und die Subpanels bleiben begrenzt.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes, notOk } from '../helpers/harness.mjs'
import { HELP_SECTIONS } from '../../factory/app/client/help.mjs'

export const required = [
  'ui.layout.title_and_favicon',
  'ui.layout.sticky_offsets_follow_topbar',
  'ui.layout.help_sections_explain_factory',
  'ui.layout.subpanels_bounded',
  'ui.layout.main_screen_chat_and_graph',
  'ui.layout.jsx_components_resolve',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

test('ui.layout.title_and_favicon', () => {
  const html = read('factory/app/index.html')
  includes(html, '<title>Agent Factory · Leitstand</title>')
  notOk(html.includes('Live-RPG'), 'kein Live-RPG im Titel')
  includes(html, 'rel="icon" type="image/svg+xml" href="data:image/svg+xml,')
  includes(html, 'name="theme-color"')
  const topbar = read('factory/app/TopBar.jsx')
  notOk(topbar.includes('Live-Abenteuer'), 'Kopfzeile traegt keinen Abenteuer-Titel')
  includes(topbar, 'Leitstand · echte Laeufe')
})

test('ui.layout.sticky_offsets_follow_topbar', () => {
  const theme = read('factory/app/theme.css')
  includes(theme, '--top-h: 56px;')
  includes(theme, '@media (max-width: 1480px) {\n  :root { --top-h: 86px; }')
  includes(theme, 'top: calc(var(--top-h) + 6px); z-index: 24;')
  const rail = read('factory/app/chat-rail.css')
  includes(rail, 'top: calc(var(--top-h) + 82px);')
  includes(rail, 'height: calc(100dvh - var(--top-h) - 98px);')
  includes(rail, '@media (max-width: 900px) {\n  .workbench { grid-template-columns: 1fr; }\n  .chat-rail { position: static; height: auto;')
  includes(read('factory/app/mobile.css'), ':root { --top-h: 0px; }')
})

test('ui.layout.help_sections_explain_factory', () => {
  ok(Array.isArray(HELP_SECTIONS) && HELP_SECTIONS.length >= 6)
  const ids = HELP_SECTIONS.map((section) => section.id)
  eq(new Set(ids).size, ids.length, 'jede Sektion genau einmal')
  for (const id of ['chat', 'quest', 'mission', 'delivery', 'status', 'workshop']) ok(ids.includes(id), `Sektion ${id} fehlt`)
  for (const section of HELP_SECTIONS) {
    ok(section.title.length >= 3, `Titel fehlt bei ${section.id}`)
    ok(section.text.length >= 40, `Erklaerung zu kurz bei ${section.id}`)
  }
  const delivery = HELP_SECTIONS.find((section) => section.id === 'delivery')
  ok(delivery.text.includes('Ziel'), 'Lieferung erklaert das getrennte Ziel')
  ok(delivery.text.includes('Anwenden'), 'Lieferung erklaert das Anwenden')
  const panel = read('factory/app/HelpPanel.jsx')
  includes(panel, 'HELP_SECTIONS')
  includes(panel, 'data-testid="help-panel"')
  includes(panel, '<details')
  includes(read('factory/app/App.jsx'), '<HelpPanel />')
  includes(read('factory/app/theme.css'), '.help-panel > summary')
})

test('ui.layout.subpanels_bounded', () => {
  const css = read('factory/app/stage-deck.css')
  includes(css, '.inspector-panel { min-width: 0; max-height: min(340px, 38vh); overflow-y: auto; }')
})

// Hauptbildschirm bleibt Chat und Graph: Fachansichten legen sich als
// Schublade darueber, statt die Buehne zu ersetzen; Spuren starten eingeklappt.
// Jede im JSX benutzte Komponente muss im selben File definiert oder importiert
// sein; sonst crasht der Tab erst zur Laufzeit (Werkstatt-Klick ReferenceError).
test('ui.layout.jsx_components_resolve', () => {
  const dir = path.join(ROOT, 'factory', 'app')
  const files = fs.readdirSync(dir).filter((name) => name.endsWith('.jsx'))
  ok(files.length > 10)
  for (const file of files) {
    const src = fs.readFileSync(path.join(dir, file), 'utf8')
    const imported = new Set()
    for (const match of src.matchAll(/import\s+(?:([A-Za-z0-9_$]+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from/g)) {
      if (match[1]) imported.add(match[1])
      if (match[2]) {
        for (const part of match[2].split(',')) {
          const name = part.trim().split(/\s+as\s+/).pop().trim()
          if (name) imported.add(name)
        }
      }
    }
    const defined = new Set([...src.matchAll(/(?:function|const|let|class)\s+([A-Z][A-Za-z0-9_$]*)/g)].map((m) => m[1]))
    const used = new Set([...src.matchAll(/<([A-Z][A-Za-z0-9_$]*)\b/g)].map((m) => m[1]))
    const missing = [...used].filter((name) => !imported.has(name) && !defined.has(name))
    eq(missing, [], `${file} nutzt unbekannte JSX-Komponenten`)
  }
})

test('ui.layout.main_screen_chat_and_graph', () => {
  const app = read('factory/app/App.jsx')
  const column = read('factory/app/StageColumn.jsx')
  const drawer = read('factory/app/PaneDrawer.jsx')
  const css = read('factory/app/theme.css')
  const stageAt = app.indexOf('<StageColumn')
  const drawerAt = app.indexOf('<PaneDrawer')
  ok(stageAt > 0 && drawerAt > stageAt, 'die Buehne steht im Hauptbildschirm, die Schublade danach')
  ok(app.indexOf('</StageColumn>') < 0, 'die Buehne traegt keine Fachansicht mehr als Kind')
  includes(app, 'onCloseRole={() => { setSelectedRole(\'\'); setSelectedJobId(\'\') }} />')
  includes(app, "{tab !== 'chat' ? (") 
  includes(drawer, 'className="pane-drawer"')
  includes(drawer, 'data-testid="pane-backdrop"')
  includes(drawer, 'onClick={onClose}')
  includes(drawer, 'Zur Buehne')
  for (const view of ['QuestsView', 'MissionsView', 'FiguresView', 'LootView', 'EvolutionView', 'HubView', 'WorkspacesView']) {
    includes(drawer, view, `Ansicht ${view} liegt in der Schublade`)
  }
  includes(css, '.pane-drawer {')
  includes(css, '.pane-backdrop {')
  includes(css, '.stage-spuren > summary')
  includes(column, '<details className="stage-spuren"')
  includes(column, '<StageSubpanels')
})
