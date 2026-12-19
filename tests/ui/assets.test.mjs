// F2-Buehnen-Assets: Paket vollstaendig, Pfadwahrheit korrekt, keine
// erfundenen Zustaende oder geliehenen Gesichter. Reine Datei-/Mapping-Tests.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import {
  ASSET_ROOT,
  ROOMS,
  ROOM_LABELS,
  STAGE_PROPS,
  STAGE_STATES,
  CORE_STATE_AGENTS,
  PORTRAIT_ROLES,
  FONT_FILES,
  FX_FILES,
  AUDIO_FILES,
  portraitForRole,
  stateCutForRole,
  visualStateForRoleState,
  figureImageFor,
  roomSrc,
  roomFullSrc,
  situationFor,
  fxSrcForEvent,
  fxSrcByName,
  audioSrcByName,
  propSrc,
  assetPaths,
  assetRelativePaths,
} from '../../factory/app/assetMap.mjs'

export const required = [
  'ui.assets.core_state_files_exist',
  'ui.assets.portrait_files_exist',
  'ui.assets.rooms_props_fx_fonts_exist',
  'ui.assets.licenses_and_attribution_exist',
  'ui.assets.role_mapping_and_fallbacks',
  'ui.assets.visual_state_mapping',
  'ui.assets.situation_clock_and_storm',
  'ui.assets.fx_and_props_whitelist',
  'ui.assets.asset_paths_exist_and_safe',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const PUBLIC = path.join(ROOT, 'factory', 'app', 'public')
const fileFor = (url) => path.join(PUBLIC, 'assets', url.slice(`${ASSET_ROOT}/`.length))
const exists = (file) => fs.existsSync(file) && fs.statSync(file).isFile()
const nonEmpty = (file) => exists(file) && fs.statSync(file).size > 0

test('ui.assets.core_state_files_exist', () => {
  eq(CORE_STATE_AGENTS, ['shinon', 'vannon', 'lhytaria', 'lillith', 'jenova'])
  eq(STAGE_STATES, ['idle', 'active', 'review', 'waiting', 'failed', 'done'])
  for (const id of CORE_STATE_AGENTS) {
    for (const state of STAGE_STATES) {
      const url = `${ASSET_ROOT}/agents/state-${id}-${state}-cut.png`
      ok(nonEmpty(fileFor(url)), `State-Datei fehlt: ${url}`)
    }
  }
})

test('ui.assets.portrait_files_exist', () => {
  for (const id of [...CORE_STATE_AGENTS, ...PORTRAIT_ROLES]) {
    const url = `${ASSET_ROOT}/agents/agent-${id}-cut.png`
    ok(nonEmpty(fileFor(url)), `Portraet fehlt: ${url}`)
  }
  eq(new Set([...CORE_STATE_AGENTS, ...PORTRAIT_ROLES]).size, 30)
})

test('ui.assets.rooms_props_fx_fonts_exist', () => {
  eq(ROOMS, ['morning', 'midday', 'dusk', 'night', 'storm', 'deepnight'])
  for (const room of ROOMS) {
    ok(typeof ROOM_LABELS[room] === 'string' && ROOM_LABELS[room].length > 0, `Label fehlt: ${room}`)
    ok(nonEmpty(fileFor(roomSrc(room))), `Buehnenraum fehlt: ${room}`)
    ok(nonEmpty(fileFor(roomFullSrc(room))), `Vollraum fehlt: ${room}`)
  }
  eq(STAGE_PROPS.length, 5)
  for (const prop of STAGE_PROPS) ok(nonEmpty(fileFor(propSrc(prop.id))), `Requisite fehlt: ${prop.id}`)
  for (const type of ['job.failed', 'job.blocked', 'job.completed', 'delivery.created', 'skill.activated']) {
    ok(nonEmpty(fileFor(fxSrcForEvent(type))), `FX fehlt fuer ${type}`)
  }
  for (const file of FONT_FILES) {
    ok(nonEmpty(path.join(PUBLIC, 'assets', 'fonts', file)), `Schrift fehlt: ${file}`)
  }
})

test('ui.assets.licenses_and_attribution_exist', () => {
  ok(nonEmpty(path.join(PUBLIC, 'assets', 'README.md')), 'Asset-README fehlt')
  ok(nonEmpty(path.join(PUBLIC, 'assets', 'LICENSES', 'CC-BY-4.0.txt')), 'CC-BY-4.0-Text fehlt')
  for (const name of ['cinzel', 'jetbrains-mono', 'plus-jakarta-sans']) {
    ok(nonEmpty(path.join(PUBLIC, 'assets', 'fonts', `${name}.OFL.txt`)), `OFL-Text fehlt: ${name}`)
  }
  const readme = fs.readFileSync(path.join(PUBLIC, 'assets', 'README.md'), 'utf8')
  ok(readme.includes('CC BY 4.0') && readme.includes('Vannon'), 'Attribution nennt Lizenz und Urheber')
  ok(readme.includes('vannon-Art/factory-assets'), 'Herkunft des Asset-Stores genannt')
})

test('ui.assets.role_mapping_and_fallbacks', () => {
  eq(portraitForRole('orchestrator'), '/assets/agents/agent-shinon-cut.png')
  eq(portraitForRole('main'), '/assets/agents/agent-vannon-cut.png')
  eq(portraitForRole('editor'), '/assets/agents/agent-lhytaria-cut.png')
  eq(portraitForRole('evil-twin'), '/assets/agents/agent-lillith-cut.png')
  eq(portraitForRole('crosscheck'), '/assets/agents/agent-jenova-cut.png')
  eq(portraitForRole('thinker'), '/assets/agents/agent-thinker-cut.png')
  eq(portraitForRole('  thinker  '), '/assets/agents/agent-thinker-cut.png')
  eq(portraitForRole('art-director'), null)
  eq(portraitForRole('git-scout'), null)
  eq(portraitForRole(''), null)
  eq(portraitForRole(null), null)
  eq(stateCutForRole('orchestrator', 'active'), '/assets/agents/state-shinon-active-cut.png')
  eq(stateCutForRole('editor', 'idle'), '/assets/agents/state-lhytaria-idle-cut.png')
  eq(stateCutForRole('thinker', 'active'), null)
  eq(figureImageFor('orchestrator', 'active'), '/assets/agents/state-shinon-active-cut.png')
  eq(figureImageFor('thinker', 'active'), '/assets/agents/agent-thinker-cut.png')
  eq(figureImageFor('art-director', 'active'), null)
  eq(figureImageFor('', 'active'), null)
})

test('ui.assets.visual_state_mapping', () => {
  eq(visualStateForRoleState('queued', 'editor'), 'waiting')
  eq(visualStateForRoleState('running', 'editor'), 'active')
  eq(visualStateForRoleState('running', 'evil-twin'), 'review')
  eq(visualStateForRoleState('running', 'test-agent'), 'review')
  eq(visualStateForRoleState('running', 'gate'), 'review')
  eq(visualStateForRoleState('running', 'red-team'), 'review')
  eq(visualStateForRoleState('running', 'crosscheck'), 'review')
  eq(visualStateForRoleState('blocked', 'editor'), 'failed')
  eq(visualStateForRoleState('partial', 'editor'), 'failed')
  eq(visualStateForRoleState('failed', 'editor'), 'failed')
  eq(visualStateForRoleState('complete', 'editor'), 'done')
  eq(visualStateForRoleState('complete_with_warnings', 'editor'), 'done')
  eq(visualStateForRoleState('irgendwas', 'editor'), 'idle')
  eq(visualStateForRoleState('', 'editor'), 'idle')
  eq(visualStateForRoleState('review', 'editor'), 'review')
  eq(visualStateForRoleState('waiting', 'editor'), 'waiting')
  eq(stateCutForRole('editor', 'running'), '/assets/agents/state-lhytaria-active-cut.png')
  eq(stateCutForRole('editor', 'blocked'), '/assets/agents/state-lhytaria-failed-cut.png')
  eq(stateCutForRole('editor', 'complete'), '/assets/agents/state-lhytaria-done-cut.png')
  eq(stateCutForRole('editor', 'queued'), '/assets/agents/state-lhytaria-waiting-cut.png')
  eq(stateCutForRole('evil-twin', 'running'), '/assets/agents/state-lillith-review-cut.png')
  eq(stateCutForRole('unknown', 'running'), null)
})

test('ui.assets.situation_clock_and_storm', () => {
  const at = (hour) => new Date(2026, 11, 17, hour, 0, 0, 0).getTime()
  eq(situationFor(at(3), []), 'deepnight')
  eq(situationFor(at(5), []), 'morning')
  eq(situationFor(at(9), []), 'morning')
  eq(situationFor(at(10), []), 'midday')
  eq(situationFor(at(15), []), 'midday')
  eq(situationFor(at(16), []), 'dusk')
  eq(situationFor(at(19), []), 'dusk')
  eq(situationFor(at(20), []), 'night')
  eq(situationFor(at(23), []), 'night')
  eq(situationFor(new Date(at(12)), []), 'midday')
  eq(situationFor(at(12), { j1: { state: 'failed', exit: 1, finishedAt: at(12) - 1000 } }), 'storm')
  eq(situationFor(at(12), [{ state: 'failed', updatedAt: at(12) - 89999 }]), 'storm')
  eq(situationFor(at(12), [{ state: 'failed', exit: 2, finishedAt: at(12) - 90000 }]), 'midday')
  eq(situationFor(at(12), [{ state: 'failed', exit: 2, finishedAt: at(12) - 90001 }]), 'midday')
  eq(situationFor(at(12), [{ state: 'complete', exit: 0, finishedAt: at(12) - 1000 }]), 'midday')
  eq(situationFor(at(12), [{ state: 'failed', exit: 0, finishedAt: at(12) - 1000 }]), 'midday')
  eq(situationFor(at(12), [{ state: 'failed', exit: 1, finishedAt: at(12) + 1000 }]), 'midday')
  eq(situationFor(at(12), [null, 'x', { state: 'complete', finishedAt: 'kaputt' }]), 'midday')
  eq(roomSrc('unbekannt'), '/assets/rooms/room-morning-stage.png')
  eq(roomFullSrc('storm'), '/assets/rooms/room-storm.png')
})

test('ui.assets.fx_and_props_whitelist', () => {
  eq(fxSrcForEvent('job.failed'), '/assets/fx/rain-heavy.png')
  eq(fxSrcForEvent('job.blocked'), '/assets/fx/fog-vignette.png')
  eq(fxSrcForEvent('job.completed'), '/assets/fx/fx-sparks.png')
  eq(fxSrcForEvent('delivery.created'), '/assets/fx/fx-sparks.png')
  eq(fxSrcForEvent('skill.activated'), '/assets/fx/scanlines.png')
  eq(fxSrcForEvent('thread.message'), null)
  eq(fxSrcForEvent(''), null)
  eq(fxSrcForEvent(null), null)
  ok(FX_FILES.length === 13, 'dreizehn FX-Bausteine')
  for (const name of ['fx-shards', 'fx-bolt', 'fx-bloom', 'fx-smoke', 'fx-rune', 'fx-crown', 'fx-ember', 'fx-frost', 'fx-ward']) {
    eq(fxSrcByName(name), `/assets/fx/${name}.png`)
    ok(nonEmpty(fileFor(`/assets/fx/${name}.png`)), `FX-Baustein fehlt: ${name}`)
  }
  eq(fxSrcByName('nicht-da'), null)
  eq(fxSrcByName(''), null)
  ok(AUDIO_FILES.length === 9, 'neun Sound-Bausteine')
  for (const name of AUDIO_FILES) {
    eq(audioSrcByName(name), `/assets/audio/${name}.wav`)
    ok(nonEmpty(fileFor(`/assets/audio/${name}.wav`)), `Sound-Baustein fehlt: ${name}`)
  }
  eq(audioSrcByName('nicht-da'), null)
  eq(propSrc('pendant'), '/assets/props/prop-pendant.png')
  eq(propSrc('toolbox'), '/assets/props/prop-toolbox.png')
  eq(propSrc('../README'), null)
  eq(propSrc('lamp'), null)
  eq(propSrc(''), null)
})

test('ui.assets.asset_paths_exist_and_safe', () => {
  const urls = assetPaths()
  const rels = assetRelativePaths()
  eq(urls.length, 102)
  eq(new Set(urls).size, urls.length)
  eq(rels.length, urls.length)
  for (const url of urls) {
    ok(url.startsWith(`${ASSET_ROOT}/`), `URL ausserhalb des Asset-Roots: ${url}`)
    notOk(url.includes('..'), `Pfadausbruch: ${url}`)
    ok(nonEmpty(fileFor(url)), `Asset fehlt: ${url}`)
  }
  for (const rel of rels) {
    ok(rel.startsWith('assets/'), `relativer Pfad falsch: ${rel}`)
    ok(nonEmpty(path.join(PUBLIC, rel)), `Public-Datei fehlt: ${rel}`)
  }
  ok(rels.includes('assets/fonts/cinzel.woff2'), 'Font fehlt in assetRelativePaths')
  ok(rels.includes('assets/fx/rain-heavy.png'), 'FX fehlt in assetRelativePaths')
})
