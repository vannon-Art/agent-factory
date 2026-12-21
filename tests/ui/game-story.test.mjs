// Pflichtfaelle fuer die Spielschicht: echte Events als Chronik, Hauptquest-
// Fokus, Figuren unterwegs und die Arbeit-zeigen-Schranke (Standard: aus).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes, notOk } from '../helpers/harness.mjs'
import {
  chronicleBeats,
  groupBeats,
  latestStoryBeat,
  partyPresence,
  questFocus,
  storyBeatFor,
  storyStageLabel,
  storyStateLabel,
} from '../../factory/app/client/game-story.mjs'

export const required = [
  'ui.game_story.story_beat_known_events',
  'ui.game_story.beat_skips_internal_and_unknown',
  'ui.game_story.chronicle_sorted_deduped_limited',
  'ui.game_story.quest_focus_mission_and_job',
  'ui.game_story.party_presence_real',
  'ui.game_story.story_labels_honest',
  'ui.game_story.chronicle_groups_repeats',
  'ui.game_story.ui_progressive_disclosure_wiring',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

const jobs = [
  { id: 'j1', role: 'editor', goal: 'Kontrast erhoehen', state: 'running' },
  { id: 'j2', role: 'crosscheck', goal: 'Zweiten Blick', state: 'blocked' },
  { id: 'j3', role: 'main', goal: 'Fertig', state: 'complete' },
]

test('ui.game_story.story_beat_known_events', () => {
  const assigned = storyBeatFor({ seq: 1, type: 'job.assigned', jobId: 'j1', payload: { role: 'editor', goal: 'Kontrast erhoehen' } }, { jobs })
  eq(assigned.actor, 'Lhytaria')
  eq(assigned.tone, 'quest')
  eq(assigned.title, 'Neuer Auftrag')
  eq(assigned.text, 'Kontrast erhoehen')
  eq(assigned.raw.label, 'Auftrag eingereiht')
  ok(assigned.raw.detail.includes('editor'))
  eq(storyBeatFor({ seq: 2, type: 'job.completed', jobId: 'j1', payload: {} }, { jobs }).title, 'Hat abgeschlossen')
  eq(storyBeatFor({ seq: 3, type: 'job.failed', jobId: 'j1', payload: {} }, { jobs }).tone, 'bad')
  eq(storyBeatFor({ seq: 4, type: 'job.blocked', jobId: 'j2', payload: {} }, { jobs }).actor, 'Jenova')
  eq(storyBeatFor({ seq: 5, type: 'delivery.created', jobId: 'j1', payload: {} }, { jobs }).title, 'Beute eingegangen')
  eq(storyBeatFor({ seq: 6, type: 'thread.message', payload: { role: 'orchestrator', text: 'Hallo' } }).text, 'Hallo')
  eq(storyBeatFor({ seq: 7, type: 'thread.created', payload: { title: 'Neues Thema' } }).text, 'Neues Thema')
  eq(storyBeatFor({ seq: 8, type: 'skill.learned', payload: { role: 'editor', skillId: 'review' } }).text, 'review')
  const level = storyBeatFor({ seq: 9, type: 'progression.level_up', payload: { role: 'editor', level: 3 } })
  eq(level.tone, 'level')
  eq(level.text, 'Stufe 3')
})

test('ui.game_story.beat_skips_internal_and_unknown', () => {
  for (const type of ['evolution.routine.queued', 'evolution.routine.completed', 'evolution.block.generated', 'provider.resolved', 'skill.activated', 'custom.event', '']) {
    eq(storyBeatFor({ seq: 1, type, payload: {} }), null, `${type} darf nicht in der Chronik landen`)
  }
  eq(storyBeatFor(null), null)
  eq(storyBeatFor({ seq: -1, type: 'job.started' }), null)
  eq(storyBeatFor({ type: 'job.started' }), null)
  notOk(storyBeatFor({ seq: 1, type: 'job.started', payload: {} }).text.includes('undefined'))
})

test('ui.game_story.chronicle_sorted_deduped_limited', () => {
  const events = [
    { seq: 2, type: 'job.started', jobId: 'j1', payload: {} },
    { seq: 5, type: 'job.completed', jobId: 'j1', payload: {} },
    { seq: 1, type: 'job.assigned', jobId: 'j1', payload: {} },
    { seq: 2, type: 'job.started', jobId: 'j1', payload: {} },
    { seq: 3, type: 'evolution.routine.queued', payload: {} },
    { seq: 4, type: 'custom.event', payload: {} },
  ]
  const beats = chronicleBeats(events, { jobs, limit: 2 })
  eq(beats.map((beat) => beat.seq), [5, 2])
  eq(beats[0].text, 'Kontrast erhoehen')
  eq(latestStoryBeat(events, { jobs }).seq, 5)
  eq(chronicleBeats(null), [])
  eq(latestStoryBeat([], { jobs }), null)
})

test('ui.game_story.quest_focus_mission_and_job', () => {
  const missions = [
    { id: 'm1', goal: 'Alte Mission', state: 'done', stageIndex: 6, stage: 'push' },
    { id: 'm2', goal: 'Neue Mission', state: 'active', stageIndex: 2, stage: 'implement' },
  ]
  const focus = questFocus({ missions, jobs, threads: [] })
  eq(focus.kind, 'mission')
  eq(focus.goal, 'Neue Mission')
  eq(focus.stateLabel, 'ist unterwegs')
  eq(focus.stageLabel, 'Etappe 3/7 · Umsetzung')
  eq(focus.steps.map((step) => step.state), ['done', 'done', 'current', 'open', 'open', 'open', 'open'])
  const jobFocus = questFocus({ missions: [], jobs, threads: [] })
  eq(jobFocus.kind, 'job')
  eq(jobFocus.goal, 'Fertig')
  eq(jobFocus.actor, 'Vannon')
  const threadFocus = questFocus({ missions: [], jobs: [], threads: [{ id: 't1', title: 'Lage', role: 'editor' }] })
  eq(threadFocus.kind, 'thread')
  eq(threadFocus.title, undefined)
  eq(threadFocus.goal, 'Lage')
  eq(questFocus({}), null)
})

test('ui.game_story.party_presence_real', () => {
  const party = partyPresence([
    { id: 'j1', role: 'editor', state: 'running' },
    { id: 'j2', role: 'editor', state: 'complete' },
    { id: 'j3', role: 'crosscheck', state: 'blocked' },
    { id: 'j4', role: 'main', state: 'complete' },
    { id: 'j5', role: '', state: 'running' },
  ])
  eq(party.map((entry) => entry.role), ['crosscheck'])
  eq(party[0].name, 'Jenova')
  eq(party[0].stateLabel, 'kommt nicht weiter')
  eq(partyPresence(null), [])
  const timed = partyPresence([
    { id: 'a', role: 'editor', state: 'running', updatedAt: 200 },
    { id: 'b', role: 'editor', state: 'complete', updatedAt: 100 },
  ])
  eq(timed.map((entry) => entry.role), ['editor'], 'juengster aktiver Job gewinnt')
  const stale = partyPresence([
    { id: 'c', role: 'editor', state: 'running', updatedAt: 100 },
    { id: 'd', role: 'editor', state: 'complete', updatedAt: 200 },
  ])
  eq(stale, [], 'aelterer laufender Job wird nicht durch neuen fertigen ueberdeckt')
})

test('ui.game_story.story_labels_honest', () => {
  eq(storyStateLabel('queued'), 'wartet auf seinen Einsatz')
  eq(storyStateLabel('running'), 'ist am Werk')
  eq(storyStateLabel('complete_with_warnings'), 'hat mit Hinweis abgeschlossen')
  eq(storyStateLabel('erfunden'), 'unbekannt')
  eq(storyStageLabel('implement', 2), 'Etappe 3/7 · Umsetzung')
  eq(storyStageLabel('push'), 'Auslieferung')
  eq(storyStageLabel('', null), 'Etappe unbekannt')
  const source = read('factory/app/client/game-story.mjs')
  notOk(source.includes('Math.random'), 'keine erfundenen Momenten')
  notOk(source.includes('Date.now'), 'keine erfundenen Zeitstempel')
})

test('ui.game_story.chronicle_groups_repeats', () => {
  const beats = [
    { seq: 5, type: 'job.failed', actor: 'Lhytaria', title: 'Ist gescheitert', text: 'Bau', tone: 'bad' },
    { seq: 4, type: 'job.failed', actor: 'Lhytaria', title: 'Ist gescheitert', text: 'Bau', tone: 'bad' },
    { seq: 3, type: 'job.completed', actor: 'Vannon', title: 'Hat abgeschlossen', text: 'Fertig', tone: 'good' },
    { seq: 2, type: 'job.failed', actor: 'Lhytaria', title: 'Ist gescheitert', text: 'Bau', tone: 'bad' },
  ]
  const grouped = groupBeats(beats)
  eq(grouped.length, 3)
  eq(grouped[0].count, 2)
  eq(grouped[0].seqs, [5, 4])
  eq(grouped[0].seq, 5)
  eq(grouped[1].count, 1)
  eq(grouped[2].count, 1, 'nicht aufeinanderfolgende gleiche Momente bleiben getrennt')
  eq(groupBeats(null), [])
  eq(groupBeats([null, 'x']), [])
  notOk(read('factory/app/client/game-story.mjs').includes('Math.random'), 'Gruppierung wuerfelt nicht')
})

test('ui.game_story.ui_progressive_disclosure_wiring', () => {
  const app = read('factory/app/App.jsx')
  includes(app, 'data-work={showWork ?')
  includes(app, 'const [showWork, setShowWork] = useState(false)')
  includes(app, 'showWork={showWork}')
  const topBar = read('factory/app/TopBar.jsx')
  includes(topBar, 'data-testid="work-toggle"')
  includes(topBar, 'Arbeit zeigen')
  includes(topBar, 'Arbeit ausblenden')
  const rail = read('factory/app/SideRail.jsx')
  includes(rail, "id: 'evolution'")
  notOk(rail.includes('workOnly'), 'Werkstatt ist ohne Arbeit-zeigen erreichbar')
  const column = read('factory/app/StageColumn.jsx')
  includes(column, '<GameHud')
  includes(column, 'showWork={showWork}')
  const subpanels = read('factory/app/StageSubpanels.jsx')
  includes(subpanels, "id: 'chronik'")
  includes(subpanels, '<ChronicleFeed')
  includes(subpanels, 'visibleTabs')
  includes(subpanels, 'showWork || !entry.workOnly')
  includes(subpanels, 'Ereignisse')
  includes(subpanels, 'Verlauf')
  const feed = read('factory/app/ChronicleFeed.jsx')
  includes(feed, 'chronicleBeats(events')
  includes(feed, 'showWork ?')
  includes(feed, 'data-testid="chronicle-raw"')
  includes(feed, 'chronicle-source')
  includes(feed, 'groupBeats(')
  includes(feed, 'chronicle-count')
  notOk(feed.includes('Math.random'), 'Chronik erfindet nichts')
  const hud = read('factory/app/GameHud.jsx')
  includes(hud, 'questFocus(')
  includes(hud, 'partyPresence(')
  includes(hud, 'data-testid="game-hud"')
  const css = read('factory/app/story.css')
  includes(css, '.app[data-work="off"]')
  includes(css, '.game-hud')
  includes(css, '.chronicle-beat')
  includes(css, '.chronicle-source')
  includes(css, '.chronicle-count')
  includes(css, '.work-toggle')
  includes(css, 'prefers-reduced-motion: reduce')
  const stage = read('factory/app/GameStage.jsx')
  includes(stage, 'tickerText(lastEvent, showWork)')
  const chat = read('factory/app/ChatView.jsx')
  includes(chat, 'showWork = false')
  includes(chat, '<ChatMessage')
  includes(read('factory/app/ChatMessage.jsx'), 'storyStateLabel(jobRef.status)')
})
