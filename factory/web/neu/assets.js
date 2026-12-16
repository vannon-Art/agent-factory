// Zentrale Asset-Quelle der Bühne: Zustandsbilder (state-<persona>-<pose>-cut.png)
// und Effekt-PNGs (fx-*.png) werden genau einmal geladen und danach
// wiederverwendet. Kein Ladevorgang pro Renderframe. Fehlt ein Zustandsbild
// (Rolle ohne Persona oder Ladefehler), fällt die Bühne auf Büste/Porträt
// zurück; erfundene Ersatzbilder gibt es nicht. Zustandsbilder sind nur für
// Personas gebunden, deren Dateien wirklich im Asset-Bestand liegen
// (siehe avatarPersonaFor in /ui/cast.js).
import { avatarPersonaFor, poolIdFor } from '../../ui/cast.js'

const images = new Map()
const failed = new Set()

function loadImage(src) {
  if (typeof Image === 'undefined' || failed.has(src)) return null
  if (images.has(src)) return images.get(src)
  const image = new Image()
  image.decoding = 'async'
  image.onerror = () => { failed.add(src) }
  image.src = src
  images.set(src, image)
  return image
}

export function stateAsset(role, pose) {
  // Jenova hat keine Kern-Persona, aber eigene Zustands-Cuts im Bestand
  // (Pose active statt work): Canvas und Charakterkarte zeigen dieselbe
  // Figur statt Bueste auf der Buehne und Cut in der Karte.
  if (pose && poolIdFor(role) === 'jenova') {
    const src = '/ui/state-jenova-' + (pose === 'work' ? 'active' : pose) + '-cut.png'
    return { src, image: loadImage(src) }
  }
  const persona = avatarPersonaFor(role)
  if (!persona || !pose) return null
  const src = `/ui/state-${persona.id}-${pose}-cut.png`
  return { src, image: loadImage(src) }
}

export function fxAsset(kind) {
  const name = kind === 'neon' ? 'neon-bloom' : kind === 'sparks' ? 'sparks' : null
  if (!name) return null
  const src = `/ui/fx-${name}.png`
  return { src, image: loadImage(src) }
}

// Ein Bild ist erst nutzbar, wenn es fertig dekodiert ist. Während des Ladens
// und bei einem Fehler zeichnet die Bühne den zulässigen Fallback.
export function imageReady(image) {
  return Boolean(image && image.complete && image.naturalWidth > 0)
}

export function assetFailed(src) {
  return failed.has(String(src || ''))
}
