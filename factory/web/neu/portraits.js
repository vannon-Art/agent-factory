// Bildvorrat für die Bühne: Büste (rund) und Ganzkörper (Cutout). Jedes Bild
// wird einmal geladen und wiederverwendet. Keine neuen Objekte pro Frame.
import { portraitSrc, poolIdFor } from '/ui/cast.js'

// Nur diese Rollen haben freigegebene Zustandsposen im Store. Jenova hat
// keinen Lock; sie bleibt bei ihrer Büste (und wird nicht geliehen).
const FIGURE_ART = new Set(['shinon', 'vannon', 'lhytaria', 'lillith'])
// Pose folgt dem echten Zustand: kein Bild zeigt etwas, das nicht gilt.
const POSE = {
  laeuft: 'work', wartet: 'waiting', blockiert: 'review', fehler: 'failed',
  fertig: 'done', idle: 'idle', sonstig: 'idle',
}

const makeCache = () => {
  const rows = new Map()
  return {
    get(role, state = 'idle') {
      const src = this.src(role, state)
      if (!src) return null
      if (rows.has(src)) return rows.get(src)
      const image = new Image()
      image.decoding = 'async'
      image.src = src
      rows.set(src, image)
      return image
    },
  }
}

export const portraitCache = {
  ...makeCache(),
  src: (role) => portraitSrc(role),
  // Vorladen der Figuren, die gleich auf der Buehne stehen.
  warm(roles = []) {
    for (const role of roles) this.get(role)
  },
}

export const hasFigureArt = (role) => FIGURE_ART.has(poolIdFor(role))

export function figureSrc(role, state = 'idle') {
  // Der Rollenname (orchestrator) ist nicht die Pool-ID (shinon): erst
  // aufloesen, sonst bekommt Shinon nie ihr Cutout.
  const id = poolIdFor(role)
  if (!FIGURE_ART.has(id)) return portraitSrc(role)
  const pose = POSE[state] || 'idle'
  return '/ui/state-' + id + '-' + pose + '-cut.png'
}

export const figureCache = {
  ...makeCache(),
  src: figureSrc,
  warm(roles = []) {
    for (const role of roles) this.get(role)
  },
}
