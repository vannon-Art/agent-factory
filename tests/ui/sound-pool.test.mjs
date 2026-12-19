// Pflichtfaelle fuer den Sound-Pool: Tonlagen -> prozedurale WAV-Bausteine,
// Gegner-Sounds (Spawn/Defeat) und die UI-Verdrahtung (Schalter + Abspielen).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import {
  SOUND_TONES,
  SOUND_MOBS,
  soundForTone,
  soundForEvent,
  soundForMob,
  mobSoundPlan,
} from '../../factory/app/client/sound-pool.mjs'
import { createSoundPlayer } from '../../factory/app/client/sound-player.mjs'
import { useSound } from '../../factory/app/client/use-sound.mjs'

export const required = [
  'ui.sound_pool.tone_and_event_mapping',
  'ui.sound_pool.mob_sound_plan',
  'ui.sound_pool.player_respects_flag',
  'ui.sound_pool.ui_wiring',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

test('ui.sound_pool.tone_and_event_mapping', () => {
  eq(soundForTone('info'), 'tone-info')
  eq(soundForTone('good'), 'tone-good')
  eq(soundForTone('bad'), 'tone-bad')
  eq(soundForTone(' SKILL '), 'tone-skill')
  eq(soundForTone('unbekannt'), null)
  eq(soundForTone(''), null)
  eq(soundForTone(null), null)
  eq(Object.keys(SOUND_TONES).length, 7)
  eq(soundForEvent({ seq: 1, type: 'job.failed', payload: {} }), 'tone-bad')
  eq(soundForEvent({ seq: 2, type: 'job.completed', payload: {} }), 'tone-good')
  eq(soundForEvent({ seq: 3, type: 'skill.learned', payload: { skillId: 'review' } }), soundForTone('skill'))
  eq(soundForEvent({ seq: 4, type: 'custom.event' }), null)
  eq(soundForEvent(null), null)
  notOk(read('factory/app/client/sound-pool.mjs').includes('Math.random'), 'Sound-Pool wuerfelt nicht')
})

test('ui.sound_pool.mob_sound_plan', () => {
  eq(soundForMob({ id: 'mob:j1' }), SOUND_MOBS.spawn)
  eq(soundForMob({ id: 'mob:j1' }, { defeated: true }), SOUND_MOBS.defeat)
  eq(soundForMob(null), null)
  const prev = new Set(['mob:j1'])
  const mobs = [{ id: 'mob:j2' }, { id: 'mob:j3' }]
  const plan = mobSoundPlan(prev, mobs)
  eq(plan.spawns.map((entry) => entry.id), ['mob:j2', 'mob:j3'])
  eq(plan.spawns[0].sound, 'mob-spawn')
  eq(plan.defeats.map((entry) => entry.id), ['mob:j1'])
  eq(plan.defeats[0].sound, 'mob-defeat')
  eq(mobSoundPlan(mobs, mobs).spawns, [])
  eq(mobSoundPlan(null, null).spawns, [])
})

test('ui.sound_pool.player_respects_flag', () => {
  const original = globalThis.Audio
  const played = []
  globalThis.Audio = class {
    constructor(src) { this.src = src }
    play() { played.push(this.src); return Promise.resolve() }
  }
  try {
    const off = createSoundPlayer({ enabled: false })
    eq(off.play('tone-info'), false, 'ohne Schalter kein Ton')
    eq(played.length, 0)
    const on = createSoundPlayer({ enabled: true })
    eq(on.play('tone-info'), true)
    eq(played, ['/assets/audio/tone-info.wav'])
    eq(on.play('tone-info'), true, 'zweiter Ton nutzt den Cache')
    eq(played.length, 2)
    eq(on.play('nicht-da'), false)
    on.setEnabled(false)
    eq(on.play('tone-good'), false)
    on.setEnabled(true)
    eq(on.isEnabled(), true)
  } finally {
    if (original === undefined) delete globalThis.Audio
    else globalThis.Audio = original
  }
})

test('ui.sound_pool.ui_wiring', () => {
  const app = read('factory/app/App.jsx')
  const topbar = read('factory/app/TopBar.jsx')
  const stage = read('factory/app/GameStage.jsx')
  const column = read('factory/app/StageColumn.jsx')
  const feed = read('factory/app/ChronicleFeed.jsx')
  const deckCss = read('factory/app/stage-deck.css')
  const storyCss = read('factory/app/story.css')
  const hook = read('factory/app/client/use-sound.mjs')
  ok(typeof useSound === 'function', 'useSound exportiert den Hook')
  includes(app, 'useSound()')
  includes(app, 'soundOn')
  includes(app, 'sound={sound}')
  includes(hook, 'factory.sound')
  includes(hook, 'createSoundPlayer')
  includes(topbar, 'sound-toggle')
  includes(topbar, 'onToggleSound')
  includes(column, 'sound={sound}')
  includes(stage, 'soundForEvent(')
  includes(stage, 'mobSoundPlan(')
  includes(stage, 'sound.play(')
  includes(feed, 'fxForEvent(')
  includes(feed, 'chronicle-fx')
  includes(feed, 'data-fx-animation')
  includes(deckCss, 'data-fx-animation')
  includes(deckCss, 'fx-dash')
  includes(storyCss, '.chronicle-fx')
})
