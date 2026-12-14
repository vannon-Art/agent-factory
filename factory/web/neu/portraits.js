// Portraet-Vorrat fuer die Canvas-Buehne: jedes Bild wird einmal geladen und
// wiederverwendet. Keine neuen Objekte pro Frame, kein Flackern beim Wechsel.
import { portraitSrc } from '/ui/cast.js'

const cache = new Map()

export const portraitCache = {
  get(role) {
    const src = portraitSrc(role)
    if (cache.has(src)) return cache.get(src)
    const image = new Image()
    image.decoding = 'async'
    image.src = src
    cache.set(src, image)
    return image
  },
  // Vorladen der Figuren, die gleich auf der Buehne stehen.
  warm(roles = []) {
    for (const role of roles) this.get(role)
  },
}
