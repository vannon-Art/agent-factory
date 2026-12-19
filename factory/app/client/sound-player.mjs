// Leichter Sound-Player: spielt nur bei aktiviertem Ton, cached Audio-Objekte
// und schluckt Autoplay-/Umgebungsfehler (Headless, kein Audio). Keine Pflicht.
import { audioSrcByName } from '../assetMap.mjs'

export function createSoundPlayer({ enabled = false } = {}) {
  const cache = new Map()
  let on = Boolean(enabled)
  function play(name) {
    if (!on) return false
    const src = audioSrcByName(name)
    if (!src || typeof Audio === 'undefined') return false
    try {
      let audio = cache.get(src)
      if (!audio) {
        audio = new Audio(src)
        audio.preload = 'auto'
        cache.set(src, audio)
      }
      audio.currentTime = 0
      const result = audio.play()
      if (result && typeof result.catch === 'function') result.catch(() => {})
      return true
    } catch {
      return false
    }
  }
  return {
    play,
    setEnabled: (value) => { on = Boolean(value) },
    isEnabled: () => on,
  }
}
