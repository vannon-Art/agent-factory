// Sound-Katalog: Ereignis -> Ton. Nur Synthese (WebAudio), keine Dateien.
// Kein Autoplay: der erste Ton entsteht erst nach einer Geste des Nutzers
// (Klick/Tastatur). Jede Sound-Info hat eine sichtbare Entsprechung in der
// UI (Symbol + Wort im Ereignis-Katalog); der Ton traegt nie allein.
const STORE_KEY = 'factory.ui.sound'

export const SOUND_EVENTS = Object.freeze({
  tap: { freq: 660, ms: 60, gain: 0.05 },
  send: { freq: 520, ms: 90, gain: 0.06 },
  start: { freq: 440, ms: 120, gain: 0.06 },
  done: { freq: 784, ms: 180, gain: 0.07 },
  blocked: { freq: 220, ms: 200, gain: 0.07 },
  failed: { freq: 180, ms: 220, gain: 0.07 },
  level: { freq: 880, ms: 260, gain: 0.08 },
  vote: { freq: 587, ms: 110, gain: 0.06 },
  approve: { freq: 659, ms: 160, gain: 0.07 },
  veto: { freq: 196, ms: 240, gain: 0.08 },
  fusion: { freq: 740, ms: 300, gain: 0.08 },
  ping: { freq: 990, ms: 80, gain: 0.05 },
})

let context = null
let unlocked = false

export function soundEnabled(storage = null) {
  try {
    const raw = (storage || (typeof localStorage !== 'undefined' ? localStorage : null))?.getItem(STORE_KEY)
    return raw === null || raw === undefined ? true : raw === '1'
  } catch {
    return true
  }
}

export function setSoundEnabled(enabled, storage = null) {
  try {
    ;(storage || (typeof localStorage !== 'undefined' ? localStorage : null))?.setItem(STORE_KEY, enabled ? '1' : '0')
  } catch {
    // Privater Modus: Einstellung gilt nur fuer diese Sitzung.
  }
  return enabled
}

// Erst nach einer Geste freischalten. Ohne Geste bleibt alles stumm.
export function unlockSound() {
  unlocked = true
  return unlocked
}

export function playSound(kind, { enabled = soundEnabled(), reduced = false } = {}) {
  if (!enabled || !unlocked || reduced) return false
  const tone = SOUND_EVENTS[kind]
  if (!tone || typeof window === 'undefined') return false
  const AudioCtor = window.AudioContext || window.webkitAudioContext
  if (!AudioCtor) return false
  try {
    context = context || new AudioCtor()
    if (context.state === 'suspended') void context.resume()
    const osc = context.createOscillator()
    const gain = context.createGain()
    const now = context.currentTime
    osc.type = 'sine'
    osc.frequency.value = tone.freq
    gain.gain.setValueAtTime(tone.gain, now)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.ms / 1000)
    osc.connect(gain).connect(context.destination)
    osc.start(now)
    osc.stop(now + tone.ms / 1000)
    return true
  } catch {
    return false
  }
}
