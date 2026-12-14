// Zwei Zusaetze auf derselben Technik: Lichtreflexe an der Scheibe und Funken
// bei Ereignissen.
//
// Warum getrennt von `weather.js`: Das Wetter faellt von aussen herein und wird
// beschnitten. Funken entstehen im Raum an einem Ereignis und werden bewusst
// nicht beschnitten; Reflexe sind kein Partikelstrom, sondern wandernde Flächen.
// Drei verschiedene Verhalten gehoeren nicht in eine Schleife.
import { createRng } from './wind.js'

// Reflexe: drei bis fuenf weiche Balken, die langsam ueber die Scheibe ziehen.
// Sie leben nur in der Maske und werden additiv gezeichnet.
export function createReflections({ seed = 23, count = 4 } = {}) {
  const rng = createRng(seed)
  const bars = Array.from({ length: count }, () => ({
    x: rng(),
    w: 0.06 + rng() * 0.12,
    speed: 0.008 + rng() * 0.016,
    tilt: -0.5 + rng() * 0.35,
    phase: rng() * Math.PI * 2,
    alpha: 0.06 + rng() * 0.08,
  }))

  return {
    draw(ctx, { time, width, height, intensity = 1, sprites }) {
      const strength = Math.min(2, Math.max(0, intensity))
      for (const bar of bars) {
        const travel = (bar.x + time * bar.speed) % 1.4 - 0.2
        const x = travel * width
        const w = bar.w * width
        const h = height * 1.6
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = bar.alpha * (0.6 + Math.sin(time * 0.4 + bar.phase) * 0.4) * strength
        ctx.translate(x, height / 2)
        ctx.rotate(bar.tilt)
        ctx.drawImage(sprites.bar('#cfe6ff'), -w / 2, -h / 2, w, h)
        ctx.restore()
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    },
  }
}

// Funken: kurzer, harter Ausbruch mit Schwerkraft. Gedeckelt, damit ein
// Ereignissturm nicht den Frame killt.
export function createSparks({ max = 260, seed = 31 } = {}) {
  const rng = createRng(seed)
  const list = []

  return {
    burst({ x = 0, y = 0, count = 18, color = '#ffd489', speed = 210, gravity = 460, life = 0.9, spread = Math.PI * 2, direction = -Math.PI / 2 } = {}) {
      const amount = Math.max(1, Math.min(max - list.length, Math.round(count)))
      for (let i = 0; i < amount; i += 1) {
        const angle = direction + (rng() - 0.5) * spread
        const velocity = speed * (0.35 + rng() * 0.9)
        list.push({
          x,
          y,
          vx: Math.cos(angle) * velocity,
          vy: Math.sin(angle) * velocity,
          life: life * (0.6 + rng() * 0.7),
          age: 0,
          size: 0.7 + rng() * 1.1,
          color,
          gravity,
        })
      }
    },
    step(dt) {
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const p = list[i]
        p.age += dt
        if (p.age >= p.life) {
          // Tausch mit dem letzten Element: kein splice mitten im Array.
          list[i] = list[list.length - 1]
          list.pop()
          continue
        }
        p.vy += p.gravity * dt
        p.vx *= 1 - 1.6 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
      }
    },
    draw(ctx, sprites) {
      if (!list.length) return
      ctx.globalCompositeOperation = 'lighter'
      for (const p of list) {
        const fade = 1 - p.age / p.life
        ctx.globalAlpha = Math.min(1, fade * 1.2)
        const size = p.size * (0.6 + fade)
        const sprite = sprites.dot(p.color, size)
        const drawW = size * 3
        ctx.drawImage(sprite, p.x - drawW / 2, p.y - drawW / 2, drawW, drawW)
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    },
    get count() {
      return list.length
    },
    clear() {
      list.length = 0
    },
  }
}
