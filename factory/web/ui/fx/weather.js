// Partikelfeld fuer Schnee, Staub und Regen — dieselbe Technik, drei Profile.
//
// Warum ein Feld statt drei Kopien: Bewegung, Tiefenstaffelung und Nachspawnen
// sind identisch; nur Fall, Groesse, Farbe und Mischmodus unterscheiden sich.
// Gezeichnet wird ausschliesslich in die Pufferflaeche; die Maske schneidet
// danach in `overlay.js`. Hier gibt es also keinen Wissenstand darueber, wo das
// Fenster ist — und damit auch keinen zweiten Ort, an dem man es vergessen kann.
import { DEPTH, createRng } from './wind.js'

const SPECS = Object.freeze({
  // fall in px/s bei Tiefe 1. Schnee treibt, Staub steigt leicht, Regen faellt.
  snow: { total: 460, fall: 42, sway: 0.9, alpha: 0.88, color: '#e8f3ff', additive: false, drift: 1, size: 1.0, streak: 0 },
  dust: { total: 260, fall: -7, sway: 1.5, alpha: 0.52, color: '#ffe3a8', additive: true, drift: 0.28, size: 0.9, streak: 0 },
  rain: { total: 320, fall: 460, sway: 0.22, alpha: 0.62, color: '#d5e6ff', additive: false, drift: 0.2, size: 1.0, streak: 14 },
})

const MAX_FACTOR = 3

export function createWeather(kind, { seed = 11 } = {}) {
  const spec = SPECS[kind]
  if (!spec) throw new Error(`createWeather: unbekannter Effekt "${kind}"`)
  const rng = createRng(seed)
  const buckets = DEPTH.map(() => [])
  let time = 0
  let density = 1
  let bounds = { x: 0, y: 0, w: 1, h: 1 }

  const spawn = (layer, list) => {
    const z = DEPTH[layer]
    list.push({
      x: bounds.x + rng() * bounds.w,
      // Ein Teil startet schon im Bild, sonst laeuft der Effekt erst leer voll.
      y: bounds.y + rng() * bounds.h,
      layer,
      r: 0.75 + rng() * 0.7,
      phase: rng() * Math.PI * 2,
      drift: 0.7 + rng() * 0.6,
      size: z.size,
    })
  }

  // Nach Dichte neu aufbauen: die Tiefenverteilung bleibt erhalten, statt bei
  // jeder Parameteraenderung alles nach vorne zu kippen.
  const refill = () => {
    const wanted = Math.round(spec.total * Math.min(MAX_FACTOR, Math.max(0, density)))
    const perLayer = DEPTH.map((z) => Math.round(wanted * z.share))
    for (let layer = 0; layer < buckets.length; layer += 1) {
      const list = buckets[layer]
      list.length = 0
      for (let i = 0; i < perLayer[layer]; i += 1) spawn(layer, list)
    }
  }

  refill()

  return {
    kind,
    spec,
    resize(nextBounds) {
      bounds = nextBounds || bounds
      // Ausserhalb der neuen Huelle liegt nichts mehr sichtbar; neu setzen ist
      // billiger als jede Position einzeln zu klemmen.
      refill()
    },
    setDensity(next) {
      const value = Number.isFinite(next) ? next : 1
      if (Math.abs(value - density) < 0.01) return
      density = value
      refill()
    },
    // dt in Sekunden, wind in px/s.
    step(dt, wind) {
      time += dt
      const { w, h } = bounds
      for (let layer = 0; layer < buckets.length; layer += 1) {
        const depth = DEPTH[layer].speed
        const list = buckets[layer]
        for (let i = 0; i < list.length; i += 1) {
          const p = list[i]
          const sway = Math.sin(time * 1.3 + p.phase) * spec.sway * 16
          p.x += (wind.x * 0.55 * spec.drift * p.drift + sway) * depth * dt
          p.y += (spec.fall * depth + Math.sin(time * 0.9 + p.phase * 1.7) * spec.sway * 5 + wind.y * 0.3) * dt
          // Nachspawnen am Rand statt neu zu erzeugen: kein Muell, keine Pause.
          if (p.y > bounds.y + h + 24) {
            p.y = bounds.y - 24 - rng() * 60
            p.x = bounds.x + rng() * w
          } else if (p.y < bounds.y - 80) {
            p.y = bounds.y + h + 16
            p.x = bounds.x + rng() * w
          }
          if (p.x < bounds.x - 60) p.x = bounds.x + w + 40
          else if (p.x > bounds.x + w + 60) p.x = bounds.x - 40
        }
      }
    },
    draw(ctx, sprites, intensity = 1) {
      const glow = 0.65 + 0.35 * Math.min(2, Math.max(0, intensity))
      for (let layer = 0; layer < buckets.length; layer += 1) {
        const depth = DEPTH[layer]
        const list = buckets[layer]
        if (!list.length) continue
        ctx.globalAlpha = Math.min(1, spec.alpha * depth.alpha * glow)
        ctx.globalCompositeOperation = spec.additive ? 'lighter' : 'source-over'
        for (let i = 0; i < list.length; i += 1) {
          const p = list[i]
          const size = spec.size * depth.size * p.r
          if (spec.streak) {
            const sprite = sprites.streak(spec.color)
            const drawW = Math.max(1, size * 1.4)
            const drawH = size * spec.streak
            ctx.drawImage(sprite, p.x - drawW / 2, p.y - drawH / 2, drawW, drawH)
          } else {
            const sprite = sprites.dot(spec.color, size)
            const drawW = size * 2.2
            ctx.drawImage(sprite, p.x - drawW / 2, p.y - drawW / 2, drawW, drawW)
          }
        }
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    },
    get count() {
      return buckets.reduce((sum, list) => sum + list.length, 0)
    },
  }
}

export const WEATHER_KINDS = Object.freeze(Object.keys(SPECS))
