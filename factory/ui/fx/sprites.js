// Vorgefertigte Stempel statt pro Frame gezeichneter Kreise.
//
// Warum: `ctx.arc` plus `fill` fuer 900 Partikel kostet mehr als 900 mal
// `drawImage` eines kleinen Bildes. Die Bilder entstehen einmal und liegen im
// Cache; ein Radialverlauf pro Frame waere der teuerste Teil des Layers.

function rgba(hex, alpha) {
  const value = String(hex).replace('#', '')
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value
  const r = parseInt(full.slice(0, 2), 16) || 0
  const g = parseInt(full.slice(2, 4), 16) || 0
  const b = parseInt(full.slice(4, 6), 16) || 0
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export function createSprites() {
  const cache = new Map()
  const get = (key, w, h, paint) => {
    let canvas = cache.get(key)
    if (!canvas) {
      canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      paint(canvas.getContext('2d'), w, h)
      cache.set(key, canvas)
    }
    return canvas
  }
  return {
    // Weicher Punkt. Radius in CSS-Pixeln, der Stempel wird etwas groesser
    // gepuffert, damit die Kante nicht hart wirkt.
    dot(color, radius) {
      const px = Math.max(6, Math.ceil(radius * 4))
      return get(`dot:${color}:${px}`, px, px, (c, size) => {
        const half = size / 2
        const gradient = c.createRadialGradient(half, half, 0, half, half, half)
        gradient.addColorStop(0, rgba(color, 1))
        gradient.addColorStop(0.42, rgba(color, 0.85))
        gradient.addColorStop(1, rgba(color, 0))
        c.fillStyle = gradient
        c.fillRect(0, 0, size, size)
      })
    },
    // Senkrechter Streifen fuer Regen, oben und unten ausgeblendet.
    streak(color) {
      return get(`streak:${color}`, 6, 48, (c, w, h) => {
        const gradient = c.createLinearGradient(0, 0, 0, h)
        gradient.addColorStop(0, rgba(color, 0))
        gradient.addColorStop(0.35, rgba(color, 0.9))
        gradient.addColorStop(1, rgba(color, 0))
        c.fillStyle = gradient
        c.fillRect(w / 2 - 1, 0, 2, h)
      })
    },
    // Weicher Lichtbalken fuer die Reflexe an der Scheibe.
    bar(color) {
      return get(`bar:${color}`, 32, 256, (c, w, h) => {
        const gradient = c.createLinearGradient(0, 0, w, 0)
        gradient.addColorStop(0, rgba(color, 0))
        gradient.addColorStop(0.5, rgba(color, 0.9))
        gradient.addColorStop(1, rgba(color, 0))
        c.fillStyle = gradient
        c.fillRect(0, 0, w, h)
      })
    },
    clear() {
      cache.clear()
    },
  }
}
