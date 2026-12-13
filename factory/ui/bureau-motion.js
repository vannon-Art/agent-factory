// Bewegungsmathematik: Wegpunkte, Sampling, Dauer. Kein React, kein DOM.
// Die Animation darf die fachliche Wahrheit nicht ändern; sie bekommt nur
// Start, Ziel und einen Pfad und liefert eine Position.

export function pathLength(points = []) {
  let total = 0
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
  }
  return total
}

export function samplePath(points = [], t = 0) {
  if (!points.length) return { x: 0, y: 0 }
  if (points.length === 1) return { ...points[0] }
  const clamped = Math.min(1, Math.max(0, Number(t) || 0))
  const total = pathLength(points)
  if (total === 0) return { ...points[points.length - 1] }
  let travelled = clamped * total
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]
    const b = points[i]
    const segment = Math.hypot(b.x - a.x, b.y - a.y)
    if (travelled <= segment || i === points.length - 1) {
      const local = segment === 0 ? 0 : Math.min(1, travelled / segment)
      return { x: a.x + (b.x - a.x) * local, y: a.y + (b.y - a.y) * local }
    }
    travelled -= segment
  }
  return { ...points[points.length - 1] }
}

// Ein Zielwechsel beginnt am aktuellen Stand und endet immer am neuen Ziel.
// Ohne den letzten Punkt bleibt eine Figur nach dem Rückweg im Gang stehen.
export function routeFrom(current, path = [], target) {
  const next = [{ x: current.x, y: current.y }, ...path.slice(1)]
  const last = next[next.length - 1]
  if (!last || last.x !== target.x || last.y !== target.y) next.push({ x: target.x, y: target.y })
  return next
}

export function durationFor(points = [], speed = 0.22) {
  // 0.22 px/ms sind rund 220 px/s; ein Weg über 300 px dauert 1.4 s.
  return Math.max(420, Math.min(2400, pathLength(points) / speed))
}
