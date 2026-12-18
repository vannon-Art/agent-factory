// Pflichtfaelle fuer das Pausenlager: echte Idle-Geschichte, Ambient-Takte
// walk/lunge/hit/say rein gerechnet, Bug auf einer bestehenden Kante, Lunge 20 px,
// Staub nach dem Treffer. Dazu Quellvertraege gegen Endlosschleifen und DOM-Messung.
import { readFileSync } from 'node:fs'
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import { STORY_BEAT_MS, STORY_SCENES, idleStoryFor, isStageIdle } from '../../factory/app/client/idle-story.mjs'
import { AMBIENT_FADE_MS, LUNGE_PX, ambientFrame, curvePath } from '../../factory/app/client/stage-idle.mjs'

export const required = [
  'ui.stage_idle.idle_story_and_busy_gate',
  'ui.stage_idle.ambient_talk_bubble_between_roles',
  'ui.stage_idle.ambient_fight_walk_lunge_hit',
  'ui.stage_idle.ambient_without_edge_has_no_bug',
  'ui.stage_idle.source_has_no_endless_flow_or_dom_measure',
]

const readSource = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

const TALK = STORY_SCENES.find((scene) => scene.kind === 'talk')
const FIGHT = STORY_SCENES.find((scene) => scene.kind === 'fight')

const roleNode = (role, x, y) => ({ id: `role:${role}`, type: 'role', role, x, y })

test('ui.stage_idle.idle_story_and_busy_gate', () => {
  eq(isStageIdle([]), true)
  eq(isStageIdle([{ state: 'done' }, { state: 'failed' }]), true)
  eq(isStageIdle([{ state: 'running' }]), false)
  eq(isStageIdle([{ state: 'queued' }]), false)
  eq(isStageIdle([{ state: 'waiting' }]), false)
  eq(isStageIdle([{ state: 'review' }]), false)
  eq(idleStoryFor([{ state: 'running' }], 100), null)
  const zero = idleStoryFor([], 0)
  eq(zero.sceneId, STORY_SCENES[0].id)
  eq(zero.lineIndex, 0)
  eq(zero.speaker, STORY_SCENES[0].lines[0].role)
  ok(zero.ambient)
  eq(idleStoryFor([], STORY_BEAT_MS).lineIndex, 1)
  eq(idleStoryFor([], STORY_BEAT_MS * 3).sceneId, STORY_SCENES[1].id)
  eq(idleStoryFor([], STORY_BEAT_MS * 3).lineIndex, 0)
  const wrapped = idleStoryFor([], STORY_BEAT_MS * 3 * STORY_SCENES.length)
  eq(wrapped.sceneId, STORY_SCENES[0].id, 'Szenen laufen nur im Modulo der fuenf Pausenlager-Szenen')
  eq(ambientFrame(null, 0, {}).active, false)
  eq(ambientFrame(null, 0, {}).bug, null)
  eq(AMBIENT_FADE_MS, 300)
})

test('ui.stage_idle.ambient_talk_bubble_between_roles', () => {
  const story = {
    sceneId: TALK.id, kind: 'talk', actors: TALK.actors, speaker: TALK.actors[0],
    text: TALK.lines[0].text, lineIndex: 0, lineCount: 3, sceneIndex: 0,
  }
  const nodes = [roleNode(TALK.actors[0], 200, 300), roleNode(TALK.actors[1], 800, 300)]
  const early = ambientFrame(story, 100, { nodes, edges: [] })
  const later = ambientFrame(story, 1500, { nodes, edges: [] })
  eq(early.active, true)
  eq(early.beat, 'say')
  eq(early.bubble.visible, true)
  eq(early.bubble.fromRole, TALK.actors[0])
  eq(early.bubble.toRole, TALK.actors[1])
  ok(early.bubble.opacity === 1)
  ok(later.bubble.x > early.bubble.x, 'Sprechblase wandert zur Zielrolle')
  ok(later.bubble.x <= 800)
  ok(later.bubble.curve.length === 8)
  ok(curvePath(later.bubble.curve).startsWith('M '))
  eq(early.bug, null)
  eq(early.lunge, null)
  const fade = ambientFrame(story, STORY_BEAT_MS * 0.95, { nodes, edges: [] })
  ok(fade.bubble.opacity < 1, 'Sprechblase verblasst am Taktende')
  const silent = { ...story, actors: [], speaker: TALK.actors[0] }
  eq(ambientFrame(silent, 100, { nodes: [roleNode(TALK.actors[0], 200, 300)], edges: [] }).bubble.fromRole, TALK.actors[0])
})

test('ui.stage_idle.ambient_fight_walk_lunge_hit', () => {
  const story = {
    sceneId: FIGHT.id, kind: 'fight', actors: FIGHT.actors, speaker: FIGHT.actors[0],
    text: FIGHT.lines[0].text, lineIndex: 0, lineCount: 3, sceneIndex: 1,
  }
  const nodes = [
    roleNode(FIGHT.actors[0], 200, 300), roleNode(FIGHT.actors[1], 800, 300),
    { id: 'job:j1', type: 'job', x: 60, y: 300 },
  ]
  const edges = [{ id: 'e1', type: 'job_role', from: 'job:j1', to: `role:${FIGHT.actors[0]}`, curve: [60, 300, 100, 260, 160, 260, 200, 300] }]
  const opts = { nodes, edges }
  const walkA = ambientFrame(story, 100, opts)
  const walkB = ambientFrame(story, 900, opts)
  eq(walkA.beat, 'walk')
  eq(walkA.bug.visible, true)
  eq(walkA.lunge.active, false)
  ok(walkB.bug.x > walkA.bug.x, 'Bug krabbelt die Kante zum Portraet')
  ok(walkB.bug.x <= 200)
  const lunge = ambientFrame(story, STORY_BEAT_MS * 0.6, opts)
  eq(lunge.beat, 'lunge')
  eq(lunge.lunge.role, FIGHT.actors[0])
  eq(lunge.lunge.active, true)
  ok(lunge.lunge.dx < 0, 'Portraet stuerzt sich in Bug-Richtung (Bug kommt von links)')
  const length = Math.hypot(lunge.lunge.dx, lunge.lunge.dy)
  ok(length > 0 && length <= LUNGE_PX + 0.01, 'Lunge bleibt bei 20 px')
  const hit = ambientFrame(story, STORY_BEAT_MS * 0.76, opts)
  eq(hit.beat, 'hit')
  eq(hit.bug.visible, false, 'Treffer laesst den Bug verschwinden')
  eq(hit.dust.length, 6)
  ok(hit.dust.every((part) => part.opacity > 0 && part.opacity <= 1))
  const rest = ambientFrame(story, STORY_BEAT_MS * 0.95, opts)
  eq(rest.beat, 'say')
  eq(rest.dust.length, 0)
  eq(rest.lunge.active, false)
  ok(rest.bubble?.visible, 'Sprechblase bleibt auch im Kampf sichtbar')
  const moved = ambientFrame(story, 600, { nodes, edges, positions: new Map([['role:evil-twin', { x: 240, y: 300 }]]) })
  ok(moved.lunge !== null)
  eq(ambientFrame(story, 600, { nodes, edges, beatMs: 1000 }).localMs, 600)
})

test('ui.stage_idle.ambient_without_edge_has_no_bug', () => {
  const story = {
    sceneId: FIGHT.id, kind: 'fight', actors: FIGHT.actors, speaker: FIGHT.actors[0],
    text: FIGHT.lines[0].text, lineIndex: 0, lineCount: 3, sceneIndex: 1,
  }
  const nodes = [roleNode(FIGHT.actors[0], 200, 300), roleNode(FIGHT.actors[1], 800, 300)]
  const none = ambientFrame(story, 900, { nodes, edges: [] })
  eq(none.active, true)
  eq(none.bug, null, 'ohne bestehende Kante wird kein Bug erfunden')
  eq(none.lunge, null)
  eq(none.dust, [])
  const disconnected = [{ id: 'e2', type: 'mission_job', from: 'x', to: 'y', curve: [0, 0, 10, 10, 20, 20, 30, 30] }]
  const fallback = ambientFrame(story, 900, { nodes: [...nodes, { id: 'mission:x', type: 'mission', x: 0, y: 0 }, { id: 'job:y', type: 'job', x: 30, y: 30 }], edges: disconnected })
  eq(fallback.bug.visible, true, 'entfernte Kante wird mit der naechsten Rolle verbunden')
  eq(fallback.lunge.role, FIGHT.actors[0])
})

test('ui.stage_idle.source_has_no_endless_flow_or_dom_measure', () => {
  const css = readSource('../../factory/app/stage-graph.css')
  const graph = readSource('../../factory/app/StageGraph.jsx')
  const director = readSource('../../factory/app/useStageDirector.js')
  const webgl = readSource('../../factory/app/client/stage-webgl.mjs')
  const nodes = readSource('../../factory/app/StageNodes.jsx')
  ok(css.includes('transition: opacity 300ms ease'), 'Ambient blendet in 300 ms aus')
  ok(css.includes('.stage-ambient.is-on'))
  notOk(css.includes('stage-edge-packet'), 'keine dauerhaft kreisende Paket-Pille mehr')
  notOk(css.includes('stage-edge-flow 1.7s'), 'kein Dauer-Lauf der Kanten mehr')
  notOk(css.includes('stage-story-strike') || css.includes('stage-story-bob'), 'kein CSS-Huepfen der Portraets mehr')
  notOk(graph.includes('getTotalLength') || graph.includes('getPointAtLength'), 'keine DOM-Pfadmessung pro Frame')
  notOk(graph.includes('stage-edge-packet'))
  notOk(director.includes('setInterval'), 'kein Dauer-Timer in der Regie')
  notOk(director.includes('useEffect(() => {\n    const canvas') && director.includes('layout.dispose'), 'Renderer nicht pro Layout neu bauen')
  notOk(webgl.includes('fract(') || webgl.includes('packet = smoothstep'), 'Shader ohne Dauer-Lane und Paket')
  ok(webgl.includes('aFlow'), 'Shader kennt den Zustand')
  notOk(nodes.includes('is-story-speaking'), 'Portraet-Klassen kommen nicht mehr aus alten Story-Huepfern')
})
