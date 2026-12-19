// Pflichtfaelle fuer den visuellen Leitstand: Chat zentral, Graph als Buehne,
// Missionen/Quests/Figuren/Beute als Bildflaechen mit echten Assets und Credits.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, ok, includes, notOk } from '../helpers/harness.mjs'

export const required = [
  'ui.deck.views_use_assets_and_credits',
  'ui.deck.chat_is_center_stage_is_visual',
  'ui.deck.missions_use_real_stages_and_rooms',
  'ui.deck.motion_and_mobile_stage_readable',
  'ui.deck.lazy_images_have_dimensions',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const views = read('factory/app/views.jsx')
const missions = read('factory/app/MissionsView.jsx')
const sideRail = read('factory/app/SideRail.jsx')
const app = read('factory/app/App.jsx')
const chat = read('factory/app/ChatView.jsx')
const stage = read('factory/app/GameStage.jsx')
const stageGraph = read('factory/app/StageGraph.jsx')
const stageCss = read('factory/app/stage-graph.css')
const deck = read('factory/app/deck.css')
const APP_DIR = path.join(ROOT, 'factory', 'app')

test('ui.deck.views_use_assets_and_credits', () => {
  includes(views, "from './assetMap.mjs'")
  includes(views, 'figureImageFor(')
  includes(views, 'portraitForRole(')
  includes(views, 'propSrc(')
  includes(views, 'quest-grid')
  includes(views, 'quest-art')
  includes(views, 'figure-card')
  includes(views, 'figure-stage')
  includes(views, 'loot-card')
  includes(views, 'relic-art')
  includes(views, 'loading="lazy"')
  includes(sideRail, 'CC BY 4.0')
  includes(sideRail, 'SIL OFL')
  includes(sideRail, 'THIRD-PARTY.md')
  notOk(views.includes('<ul'), 'Quests, Figuren und Beute bleiben Bildflaechen statt Listen')
  includes(deck, '.quest-tile')
  includes(deck, '.mission-board')
  includes(deck, '.figure-card')
  includes(deck, '.loot-card')
})

test('ui.deck.chat_is_center_stage_is_visual', () => {
  const chatAt = app.indexOf('<aside className="chat-rail"')
  const stageAt = app.indexOf('<StageColumn')
  ok(chatAt > 0 && stageAt > chatAt, 'Chat steht als erste Spalte vor der Buehne')
  includes(chat, 'Kommando')
  includes(chat, 'Zentrale Interaktion')
  includes(chat, 'message-avatar')
  includes(stage, 'SPIELBUEHNE')
  includes(chat, 'chat-thread-list')
  includes(stageGraph, 'stage-graph-pan')
})

test('ui.deck.missions_use_real_stages_and_rooms', () => {
  includes(missions, "from './assetMap.mjs'")
  includes(missions, 'roomSrc(')
  includes(missions, 'figureImageFor(')
  includes(missions, 'MISSION_STAGES')
  includes(missions, 'MISSION_ROOM_BY_STATE')
  includes(missions, 'missionJobRefs(')
  includes(missions, 'mission-step ${cls}')
  includes(missions, "'is-done'")
  includes(missions, 'role="progressbar"')
  notOk(missions.includes('Math.random'), 'keine erfundenen Fortschrittswerte')
  notOk(missions.includes('Date.now'), 'keine erfundenen Zeitstempel')
})

test('ui.deck.lazy_images_have_dimensions', () => {
  const files = fs.readdirSync(APP_DIR).filter((name) => name.endsWith('.jsx'))
  let lazy = 0
  for (const name of files) {
    const source = fs.readFileSync(path.join(APP_DIR, name), 'utf8')
    const tags = source.match(/<img\b[^>]*>/g) || []
    for (const tag of tags) {
      if (!tag.includes('loading="lazy"')) continue
      lazy += 1
      ok(/\bwidth="[0-9]+"/.test(tag) && /\bheight="[0-9]+"/.test(tag), `${name}: lazy img ohne width/height: ${tag.slice(0, 80)}`)
    }
  }
  ok(lazy >= 8, 'lazy-Bilder werden geprueft')
})

test('ui.deck.motion_and_mobile_stage_readable', () => {
  includes(deck, 'prefers-reduced-motion: reduce')
  includes(stageCss, '@media (max-width: 760px)')
  includes(stageCss, '.stage-graph { min-width: 620px; }')
  includes(stageCss, '.stage-graph-pan')
  includes(stageCss, 'container-type: inline-size')
})
