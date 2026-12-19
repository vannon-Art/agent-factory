// Pflichtfaelle fuer das Pausenlager: echte Idle-Geschichte, Ambient-Takte
// walk/lunge/hit/say rein gerechnet, Bug auf einer bestehenden Kante, Lunge 20 px,
// Staub nach dem Treffer. Dazu Quellvertraege gegen Endlosschleifen und DOM-Messung.
import { readFileSync } from 'node:fs'
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import { STORY_BEAT_MS, STORY_SCENES, idleStoryFor, isStageIdle } from '../../factory/app/client/idle-story.mjs'
import { AMBIENT_FADE_MS, LUNGE_PX, ambientFrame, curvePath } from '../../factory/app/client/stage-idle.mjs'
import {
  applyStagePositions, clearAmbientLunge, clearAmbientSlot, paintAmbientFrame, paintCueFrame,
  setEdgePart, toneMaps, uploadStageEdges,
} from '../../factory/app/client/stage-dom.mjs'
import { createStageLineRenderer } from '../../factory/app/client/stage-webgl.mjs'

export const required = [
  'ui.stage_idle.idle_story_and_busy_gate',
  'ui.stage_idle.ambient_talk_bubble_between_roles',
  'ui.stage_idle.ambient_fight_walk_lunge_hit',
  'ui.stage_idle.ambient_without_edge_has_no_bug',
  'ui.stage_idle.source_has_no_endless_flow_or_dom_measure',
  'ui.stage_idle.ambient_and_idle_edge_cases',
  'ui.stage_idle.dom_helpers_guard_missing_and_nan',
  'ui.stage_idle.dom_upload_injected_time',
  'ui.stage_idle.webgl_clears_empty_and_disposed',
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
  const broken = ambientFrame(story, 900, {
    nodes: [...nodes, { id: 'mission:x', type: 'mission', x: 0, y: 0 }, { id: 'job:y', type: 'job', x: 30, y: 30 }],
    edges: [{ id: 'e3', type: 'mission_job', from: 'x', to: 'y', curve: [0, 0, Number.NaN, 10, 20, 20, 30, 30] }],
  })
  eq(broken.bug, null, 'nicht-finite Kurven werden nicht als Buggrenze benutzt')
})

test('ui.stage_idle.source_has_no_endless_flow_or_dom_measure', () => {
  const css = readSource('../../factory/app/stage-graph.css')
  const graph = readSource('../../factory/app/StageGraph.jsx')
  const director = readSource('../../factory/app/useStageDirector.js')
  const webgl = readSource('../../factory/app/client/stage-webgl.mjs')
  const nodes = readSource('../../factory/app/StageNodes.jsx')
  ok(css.includes('transition: opacity 300ms ease'), 'Ambient blendet in 300 ms aus')
  ok(css.includes('.stage-ambient.is-on'))
  ok(css.includes('prefers-reduced-motion: reduce'), 'Reduced Motion friert die Buehne ein')
  notOk(css.includes('stage-edge-packet'), 'keine dauerhaft kreisende Paket-Pille mehr')
  notOk(css.includes('stage-edge-flow 1.7s'), 'kein Dauer-Lauf der Kanten mehr')
  notOk(css.includes('stage-story-strike') || css.includes('stage-story-bob'), 'kein CSS-Huepfen der Portraets mehr')
  notOk(graph.includes('getTotalLength') || graph.includes('getPointAtLength'), 'keine DOM-Pfadmessung pro Frame')
  notOk(graph.includes('stage-edge-packet'))
  notOk(director.includes('setInterval'), 'kein Dauer-Timer in der Regie')
  notOk(director.includes('layout.dispose'), 'Renderer nicht pro Layout neu bauen')
  ok(director.includes('resetStageFeed'), 'Workspace-Wechsel setzt den Cue-Feed zurueck')
  notOk(director.includes('pendingRef'), 'Pending wird nicht pro Frame abgefragt')
  const rendererAt = director.indexOf('const renderer = createStageLineRenderer(canvas)')
  const uploadAt = director.indexOf('uploadStageEdges(rendererRef.current, layout, currentEdges')
  ok(rendererAt > 0 && uploadAt > rendererAt, 'Renderer steht vor dem ersten Layout-Upload')
  ok(director.includes('reshapeEdges(layout.edges, positions)'), 'Kanten folgen den Federpositionen')
  notOk(graph.includes('edge.innerTag'), 'keine tote Innen-Tag-Klasse mehr')
  notOk(css.includes('stage-edge-fade'), 'keine unbenutzte Keyframe-Regel')
  notOk(webgl.includes('fract(') || webgl.includes('packet = smoothstep'), 'Shader ohne Dauer-Lane und Paket')
  ok(webgl.includes('aFlow'), 'Shader kennt den Zustand')
  notOk(nodes.includes('is-story-speaking'), 'Portraet-Klassen kommen nicht mehr aus alten Story-Huepfern')
})

const mockEl = () => {
  const classes = new Set()
  return {
    style: { values: {}, setProperty(key, value) { this.values[key] = value } },
    attrs: {},
    setAttribute(key, value) { this.attrs[key] = String(value) },
    classList: {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      toggle: (name, on) => {
        if (on === undefined) { if (classes.has(name)) classes.delete(name); else classes.add(name) }
        else if (on) classes.add(name)
        else classes.delete(name)
      },
      contains: (name) => classes.has(name),
    },
    textContent: '',
  }
}

const mockDom = () => ({
  roleSlots: new Map(), details: new Map(), edgeParts: new Map(), edgeTags: new Map(), cues: new Map(), cueLabels: new Map(),
  ambient: {
    trail: mockEl(), bug: mockEl(), bubble: mockEl(), bubbleText: mockEl(), bubbleTitle: mockEl(), bubbleRect: mockEl(),
    dust: Array.from({ length: 6 }, () => mockEl()),
  },
})

test('ui.stage_idle.ambient_and_idle_edge_cases', () => {
  const story = {
    sceneId: TALK.id, kind: 'talk', actors: TALK.actors, speaker: TALK.actors[0],
    text: TALK.lines[0].text, lineIndex: 0, lineCount: 3, sceneIndex: 0,
  }
  const nodes = [roleNode(TALK.actors[0], 200, 300), roleNode(TALK.actors[1], 800, 300)]
  eq(ambientFrame(story, Number.NaN, { nodes, edges: [] }).localMs, 0, 'NaN-Zeit faellt auf 0')
  eq(ambientFrame(story, Infinity, { nodes, edges: [] }).localMs, 0, 'unendliche Zeit faellt auf 0')
  eq(ambientFrame(story, -100, { nodes, edges: [], beatMs: 1000 }).localMs, 900, 'negative Zeit laeuft im Takt weiter')
  eq(ambientFrame(story, 100, { nodes, edges: [], beatMs: 0 }).localMs, 100, 'beatMs 0 nutzt den Standardtakt')
  eq(ambientFrame(story, 100, { nodes, edges: [], beatMs: -50 }).localMs, 100)
  eq(ambientFrame(story, 100, { nodes, edges: [], beatMs: Infinity }).localMs, 100)
  eq(ambientFrame({ ...story, text: '   ' }, 100, { nodes, edges: [] }).bubble, null, 'leerer Text erfindet keine Blase')
  eq(ambientFrame({ ...story, text: '' }, 100, { nodes: [], edges: [] }).bubble, null)
  const solo = ambientFrame({ ...story, actors: null }, 100, { nodes: [nodes[0]], edges: [] })
  eq(solo.bubble.fromRole, TALK.actors[0])
  eq(solo.bubble.toRole, TALK.actors[0], 'ohne zweite Rolle spricht die Rolle mit sich selbst')
  eq(ambientFrame('kaputt', 100, {}).active, false)
  const badNode = { id: `role:${TALK.actors[0]}`, type: 'role', role: TALK.actors[0], x: 'x', y: 300 }
  eq(ambientFrame(story, 100, { nodes: [badNode], edges: [] }).bubble, null)
  eq(curvePath([0, 0, Number.NaN, 0, 0, 0, 0, 0]), '')
  eq(curvePath(null), '')
  eq(isStageIdle(null), true)
  eq(isStageIdle({ a: { state: 'running' } }), false)
  eq(isStageIdle('kaputt'), true)
  for (const bad of [Number.NaN, -50, Infinity]) {
    const idle = idleStoryFor([], bad)
    eq(idle.sceneId, STORY_SCENES[0].id)
    eq(idle.lineIndex, 0, `ungueltige Zeit ${bad} landet in der ersten Zeile`)
  }
})

test('ui.stage_idle.dom_helpers_guard_missing_and_nan', () => {
  eq(toneMaps(null, null), { roleTone: {}, nodeTone: {} })
  const tones = toneMaps([
    { kind: 'pulse', nodeId: 'role:editor', tone: 'good' },
    { kind: 'packet', edgeId: 'e1', tone: 'warn' },
    { kind: 'packet', edgeId: 'fehlt' },
    null,
  ], [{ id: 'e1', from: 'job:j1', to: 'role:main' }])
  eq(tones.roleTone['role:editor'], 'good')
  eq(tones.roleTone['role:main'], 'warn')
  eq(tones.nodeTone['job:j1'], 'warn')
  eq(Object.keys(tones.nodeTone).length, 1)
  const dom = mockDom()
  const root = mockEl()
  dom.cues.set('c1', root)
  paintCueFrame(dom, { id: 'c1', kind: 'pulse' }, { visible: true, x: 10, y: 20, opacity: 0.5, r: 28 })
  eq(root.style.opacity, '0.5')
  ok(root.attrs.transform.includes('translate(10.0 20.0)'))
  const cueLabel = mockEl()
  dom.cueLabels.set('c1', cueLabel)
  paintCueFrame(dom, { id: 'c1', kind: 'packet', label: 'fertig' }, { visible: true, x: 10, y: 20, opacity: 0.5, labelDx: 12, labelDy: -40 })
  eq(cueLabel.attrs.transform, 'translate(12.0 -40.0)')
  eq(root.style.pointerEvents, 'auto')
  paintCueFrame(dom, { id: 'c1', kind: 'packet', label: '' }, { visible: true, x: 10, y: 20, opacity: 0.5 })
  eq(root.style.pointerEvents, 'none')
  eq(cueLabel.attrs.transform, 'translate(0.0 -21.0)')
  paintCueFrame(dom, { id: 'c1', kind: 'packet' }, { visible: true, x: Number.NaN, y: 20, opacity: 1 })
  eq(root.style.opacity, '0', 'NaN-Frame blendet den Cue aus')
  paintCueFrame(dom, { id: 'fehlt' }, { visible: true })
  paintCueFrame(dom, { id: 'c1', kind: 'packet' }, null)
  eq(root.style.opacity, '0')
  setEdgePart(dom, 'e1', 'core', mockEl())
  setEdgePart(dom, null, 'core', null)
  const roleEl = mockEl()
  const detailEl = mockEl()
  dom.roleSlots.set('role:editor', roleEl)
  dom.details.set('job:j1', detailEl)
  const parts = { core: mockEl(), shadow: mockEl(), flow: null }
  dom.edgeParts.set('e1', parts)
  const tag = mockEl()
  dom.edgeTags.set('e1', tag)
  applyStagePositions(dom, {
    width: 1000, height: 620, nodes: [{ id: 'role:editor' }, { id: 'job:j1' }, { id: 'fehlt' }],
  }, new Map([['role:editor', { x: 250, y: 155 }], ['job:j1', { x: 500, y: 310 }]]), [
    { id: 'e1', d: 'M 1 2', labelX: 10, labelY: 20 },
  ])
  eq(roleEl.style.left, '25%')
  eq(roleEl.style.top, '25%')
  eq(detailEl.style.values['--node-x'], '50%')
  eq(detailEl.style.values['--node-y'], '50%')
  eq(parts.core.attrs.d, 'M 1 2')
  eq(parts.shadow.attrs.d, 'M 1 2')
  eq(tag.attrs.transform, 'translate(10 20)')
  applyStagePositions(dom, null, null, null)
  applyStagePositions(dom, { width: 1000, height: 620, nodes: [{ id: 'role:editor' }] }, new Map([['role:editor', { x: Number.NaN, y: 10 }]]), [])
  const lungeEl = mockEl()
  dom.roleSlots.set('role:evil-twin', lungeEl)
  const ref = { current: 'role:evil-twin' }
  paintAmbientFrame(dom, {
    beat: 'hit',
    lunge: { role: 'evil-twin', active: true, dx: 20, dy: 0 },
    bubble: { visible: true, x: 100, y: 50, opacity: 0.5, text: 'Hallo', detail: 'Hallo du', width: 144, curve: [0, 0, 1, 1, 2, 2, 3, 3] },
    bug: { visible: true, x: 10, y: 20, heading: 45, opacity: 1 },
    dust: [{ x: 1, y: 2, r: 3, opacity: 1 }],
  }, ref)
  eq(lungeEl.style.values['--dx'], '20px')
  ok(lungeEl.classList.contains('is-ambient-lunge'))
  ok(lungeEl.classList.contains('is-ambient-hit'))
  eq(dom.ambient.bubbleText.textContent, 'Hallo')
  eq(dom.ambient.bubbleTitle.textContent, 'Hallo du')
  eq(dom.ambient.bubbleRect.attrs.width, '144')
  ok(dom.ambient.trail.attrs.d.startsWith('M '))
  eq(dom.ambient.dust[0].style.opacity, '1')
  eq(dom.ambient.dust[1].style.opacity, '0')
  paintAmbientFrame(dom, { beat: 'say', lunge: { role: 'evil-twin', active: false, dx: Number.NaN, dy: 0 } }, ref)
  eq(lungeEl.style.values['--dx'], '0px')
  notOk(lungeEl.classList.contains('is-ambient-lunge'))
  paintAmbientFrame(dom, { bubble: { visible: true, x: Number.NaN, y: 0, opacity: 1, text: 'x' } }, ref)
  eq(dom.ambient.bubble.style.opacity, '0')
  paintAmbientFrame(null, null, null)
  clearAmbientLunge(dom, ref)
  eq(ref.current, '')
  notOk(lungeEl.classList.contains('is-ambient-hit'))
  clearAmbientSlot(null, null)
})

test('ui.stage_idle.dom_upload_injected_time', () => {
  const calls = []
  const renderer = { setEdges(edges, width, height, births) { calls.push({ edges, width, height, births: [...births] }) } }
  const birthRef = { current: new Map() }
  uploadStageEdges(renderer, { width: 1000, height: 620 }, [{ id: 'e1' }], birthRef, true, 100)
  eq(calls[0].births[0], 90, 'erste Kante startet mit Reveal-Rueckstand')
  uploadStageEdges(renderer, { width: 1000, height: 620 }, [{ id: 'e1' }, { id: 'e2' }], birthRef, false, 105)
  eq(calls[1].births[0], 90, 'bestehende Kante behaelt ihre Geburtszeit')
  eq(calls[1].births[1], 105, 'neue Kante bekommt die injizierte Zeit')
  uploadStageEdges(renderer, { width: 1000, height: 620 }, [{ id: 'e1' }, { id: 'e2' }], birthRef, false, 110)
  eq(calls[2].births[0], 90)
  eq(calls[2].births[1], 105)
  uploadStageEdges(null, null, null, null, false, 1)
  const local = []
  uploadStageEdges({ setEdges(...args) { local.push(args) } }, { width: 1000, height: 620 }, null, null, true, Number.NaN)
  eq(local[0][0].length, 0)
  eq(local[0][3].length, 0)
})

test('ui.stage_idle.webgl_clears_empty_and_disposed', () => {
  const state = { uploads: 0, draws: 0, clears: 0, lost: false, deleted: 0 }
  const gl = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4, ARRAY_BUFFER: 5,
    ELEMENT_ARRAY_BUFFER: 6, DYNAMIC_DRAW: 7, FLOAT: 8, DEPTH_TEST: 9, BLEND: 10, SRC_ALPHA: 11,
    ONE_MINUS_SRC_ALPHA: 12, COLOR_BUFFER_BIT: 13, TRIANGLES: 14, UNSIGNED_INT: 15, UNSIGNED_SHORT: 16,
    createShader: () => ({}), shaderSource() {}, compileShader() {}, getShaderParameter: () => true, deleteShader() {},
    createProgram: () => ({}), attachShader() {}, linkProgram() {}, getProgramParameter: () => true, deleteProgram() {},
    getAttribLocation: (_, name) => ({ aPos: 0, aNormal: 1, aCorner: 2, aProgress: 3, aColor: 4, aBirth: 5, aFlow: 6 }[name] ?? -1),
    getUniformLocation: (_, name) => ({ name }), createBuffer: () => ({}), bindBuffer() {},
    bufferData() { state.uploads += 1 }, getExtension: () => ({}), useProgram() {}, enableVertexAttribArray() {},
    vertexAttribPointer() {}, viewport() {}, disable() {}, enable() {}, blendFunc() {}, clearColor() {},
    clear() { state.clears += 1 }, uniform2f() {}, uniform1f() {}, drawElements() { state.draws += 1 },
    deleteBuffer() { state.deleted += 1 }, isContextLost: () => state.lost,
  }
  const canvas = { clientWidth: 500, clientHeight: 310, width: 0, height: 0, getContext: (kind) => (kind === 'webgl' ? gl : null) }
  const renderer = createStageLineRenderer(canvas)
  ok(renderer, 'WebGL-Renderer baut mit Fake-Kontext')
  const edge = { id: 'e1', type: 'job_role', state: 'running', curve: [0, 0, 10, 0, 20, 0, 30, 0] }
  ok(renderer.setEdges([edge], 1000, 620, [1]))
  eq(state.uploads, 2, 'beide Puffer werden befuellt')
  eq(renderer.draw(1), true)
  eq(state.draws, 1)
  eq(state.clears, 1)
  const uploads = state.uploads
  ok(renderer.setEdges([edge], 1000, 620, [1]))
  eq(state.uploads, uploads, 'gleiche Signatur laedt nicht erneut hoch')
  renderer.setEdges([], 1000, 620, [])
  eq(renderer.draw(2), true, 'leere Kantenliste zeichnet leeres Canvas')
  eq(state.clears, 2)
  eq(state.draws, 1, 'kein alter drawElements-Aufruf nach leeren Kanten')
  state.lost = true
  eq(renderer.draw(3), false, 'Contextverlust zeichnet nicht')
  state.lost = false
  renderer.dispose()
  eq(renderer.draw(4), false)
  eq(renderer.setEdges([edge], 1000, 620, [1]), false)
  eq(state.deleted, 2)
})
