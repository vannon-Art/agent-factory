// Wind, Drift und Boeen plus die Tiefenstaffelung.
//
// Warum getrennt vom Zeichnen: Die Bewegung ist eine reine Funktion der Zeit.
// Wer sie hier testet, muss kein Canvas aufmachen. Die Tiefen sind Daten, keine
// drei Kopien derselben Schleife — nah schnell und gross, fern langsam und klein.

// xorshift32: reproduzierbar, damit ein Screenshot nachstellbar bleibt.
export function createRng(seed = 1) {
  let state = (seed >>> 0) || 1
  return () => {
    state ^= state << 13
    state >>>= 0
    state ^= state >>> 17
    state ^= state << 5
    state >>>= 0
    return state / 4294967296
  }
}

// speed multipliziert Wind und Fall, size die Koerpergroesse, share den Anteil
// an der Gesamtzahl. Die Summe der Anteile ist 1.
export const DEPTH = Object.freeze([
  Object.freeze({ key: 'far', speed: 0.35, size: 0.55, alpha: 0.32, share: 0.34 }),
  Object.freeze({ key: 'mid', speed: 0.65, size: 1.0, alpha: 0.62, share: 0.38 }),
  Object.freeze({ key: 'near', speed: 1.2, size: 1.8, alpha: 0.95, share: 0.28 }),
])

// Wind in px/s. Grundwind plus langsame Drift, darueber gelegentliche Boeen:
// ein Sprung nach oben und ein exponentielles Abklingen, damit es nicht
// zwischendurch wie ein Schalter aussieht.
export function createWind({ base = 26, swing = 15, peak = 190, rng = createRng(7) } = {}) {
  const current = { x: 0, y: 0, gust: 0 }
  let time = 0
  let nextGust = 3 + rng() * 6
  let gustPower = 0
  let gustDir = 1

  const trigger = (power = 1) => {
    gustPower = Math.max(gustPower, peak * power)
    gustDir = rng() < 0.5 ? -1 : 1
    nextGust = time + 5 + rng() * 9
  }

  return {
    // strength ist der Parameter aus dem UI: 0 = windstill, 2 = ordentlich Zug.
    step(dt, strength = 1) {
      time += dt
      if (time >= nextGust) trigger(0.45 + rng() * 0.8)
      gustPower *= Math.exp(-dt / 0.85)
      const drift = Math.sin(time * 0.31) * swing + Math.sin(time * 0.87 + 1.7) * swing * 0.35
      current.x = (base + drift + gustDir * gustPower) * strength
      current.y = Math.sin(time * 0.53) * 4 * strength
      current.gust = Math.min(1, gustPower / peak)
      return current
    },
    // Von Hand ausgeloeste Boe, z. B. wenn im Buero ein Job eskaliert.
    impulse(power = 1) {
      trigger(power)
      return current
    },
    // Nur fuer Tests und die Demo-Anzeige.
    peek() {
      return current
    },
  }
}
