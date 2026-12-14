// Einstellungen der Oberflaeche: Motion, Sound, Haptik. Reine Werte mit
// Speicher; die Wirkung (CSS-Klasse, Ton, Vibration) liest sie an einer
// Stelle. Standard ist ehrlich: Bewegung an (Systemwunsch gewinnt),
// Sound an aber erst nach Geste, Haptik aus.
const STORE_KEY = 'factory.ui.settings'

export const DEFAULT_SETTINGS = Object.freeze({
  motion: 'auto', // auto | reduced | full
  sound: true,
  haptik: false,
})

export function readSettings(storage = null) {
  try {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null)
    const raw = store?.getItem(STORE_KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    const parsed = JSON.parse(raw)
    return {
      motion: ['auto', 'reduced', 'full'].includes(parsed.motion) ? parsed.motion : 'auto',
      sound: parsed.sound !== false,
      haptik: parsed.haptik === true,
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function writeSettings(settings, storage = null) {
  const next = { ...DEFAULT_SETTINGS, ...settings }
  try {
    ;(storage || (typeof localStorage !== 'undefined' ? localStorage : null))?.setItem(STORE_KEY, JSON.stringify(next))
  } catch {
    // Privater Modus: gilt nur fuer diese Sitzung.
  }
  return next
}

// Effektive Bewegung: Systemwunsch schlaegt die Einstellung nur bei `auto`.
export function effectiveReduced(settings, systemReduced) {
  if (settings?.motion === 'reduced') return true
  if (settings?.motion === 'full') return false
  return Boolean(systemReduced)
}

export function vibrate(kind, settings) {
  if (!settings?.haptik || typeof navigator === 'undefined' || !navigator.vibrate) return false
  const pattern = kind === 'blocked' || kind === 'veto' ? [40, 30, 40] : kind === 'done' || kind === 'level' ? [25] : [12]
  try { return navigator.vibrate(pattern) } catch { return false }
}
