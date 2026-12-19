// Sound-Pool: jede FX-Tonlage hat genau eine prozedural erzeugte WAV-Datei.
// Rein und deterministisch; unbekannte Tonlagen liefern null (kein Ton ohne Erzeuger).
import { AUDIO_FILES } from '../assetMap.mjs'
import { fxForEvent } from './fx-pool.mjs'

const clean = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '')

export const SOUND_TONES = Object.freeze({
  info: 'tone-info',
  good: 'tone-good',
  warn: 'tone-warn',
  bad: 'tone-bad',
  loot: 'tone-loot',
  level: 'tone-level',
  skill: 'tone-skill',
})

export const SOUND_MOBS = Object.freeze({ spawn: 'mob-spawn', defeat: 'mob-defeat' })

export function soundForTone(tone) {
  const name = SOUND_TONES[clean(tone)]
  return name && AUDIO_FILES.includes(name) ? name : null
}

export function soundForEvent(event) {
  const fx = fxForEvent(event)
  return fx ? soundForTone(fx.tone) : null
}

export function soundForMob(mob, { defeated = false } = {}) {
  if (!mob || typeof mob !== 'object') return null
  return defeated ? SOUND_MOBS.defeat : SOUND_MOBS.spawn
}

// Diff zweier Mob-Listen: was neu ist spawnt, was verschwunden ist besiegt.
export function mobSoundPlan(previousIds, mobs) {
  const prev = previousIds instanceof Set
    ? previousIds
    : new Set((Array.isArray(previousIds) ? previousIds : [])
      .map((entry) => (entry && typeof entry === 'object' ? entry.id : entry))
      .filter((id) => typeof id === 'string'))
  const current = Array.isArray(mobs) ? mobs.filter((mob) => mob && typeof mob.id === 'string') : []
  const ids = new Set(current.map((mob) => mob.id))
  const spawns = current.filter((mob) => !prev.has(mob.id)).map((mob) => ({ id: mob.id, sound: soundForMob(mob) }))
  const defeats = [...prev].filter((id) => !ids.has(id)).map((id) => ({ id, sound: soundForMob({ id }, { defeated: true }) }))
  return { spawns, defeats }
}
