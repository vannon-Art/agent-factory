// FX-Maske: Rechtecke und Polygone in Szenenkoordinaten.
//
// Warum eine eigene Datei: Die Maske ist die einzige Stelle, die entscheidet,
// wo ein Effekt sichtbar ist. Die Zeichenmodule malen blind auf eine eigene
// Flaeche; erst der Composite-Schritt in `overlay.js` schneidet daran entlang.
// Diese Datei kennt weder Canvas noch Zeit und bleibt damit pruefbar.

const finite = (value) => typeof value === 'number' && Number.isFinite(value)

// Tolerante Eingabe, strikte Ausgabe: [x, y, w, h], {type:'rect', ...} oder
// {type:'polygon', points:[[x,y], ...]} werden zu einer flachen Liste. Was
// nicht passt, faellt raus — eine still leere Maske waere schlimmer als eine
// sichtbar fehlende.
export function normalizeMask(input = []) {
  const shapes = []
  for (const raw of Array.isArray(input) ? input : []) {
    if (!raw) continue
    if (Array.isArray(raw)) {
      if (raw.length === 4 && raw.every(finite)) {
        shapes.push({ type: 'rect', x: raw[0], y: raw[1], w: Math.max(0, raw[2]), h: Math.max(0, raw[3]) })
      } else if (raw.length >= 3 && raw.every((p) => Array.isArray(p) && p.length >= 2 && finite(p[0]) && finite(p[1]))) {
        shapes.push({ type: 'polygon', points: raw.map((p) => [p[0], p[1]]) })
      }
      continue
    }
    const isPoly = raw.type === 'polygon' || raw.type === 'poly'
    if (!isPoly) {
      const x = raw.x
      const y = raw.y
      const w = raw.w ?? raw.width
      const h = raw.h ?? raw.height
      if ([x, y, w, h].every(finite) && w > 0 && h > 0) shapes.push({ type: 'rect', x, y, w, h })
      continue
    }
    const points = (Array.isArray(raw.points) ? raw.points : [])
      .filter((p) => Array.isArray(p) && p.length >= 2 && finite(p[0]) && finite(p[1]))
      .map((p) => [p[0], p[1]])
    if (points.length >= 3) shapes.push({ type: 'polygon', points })
  }
  return shapes
}

// Huelle aller Formen. Die Partikel spawnen darin, statt ueber die ganze Szene
// zu rieseln: weniger Teilchen, gleiche Wirkung, weil die Maske ohnehin schneidet.
export function maskBounds(shapes = []) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const pull = (x, y) => {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  for (const shape of shapes) {
    if (shape.type === 'rect') {
      pull(shape.x, shape.y)
      pull(shape.x + shape.w, shape.y + shape.h)
    } else if (shape.type === 'polygon') {
      for (const [x, y] of shape.points) pull(x, y)
    }
  }
  if (!Number.isFinite(minX)) return null
  return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) }
}

// Punkt-in-Polygon per Strahl nach rechts. Nur fuer Spawn-Entscheidungen und
// Tests gedacht, nicht fuer jeden Partikel und jeden Frame.
export function pointInPolygon(points, x, y) {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i]
    const [xj, yj] = points[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) inside = !inside
  }
  return inside
}

export function containsPoint(shapes = [], x, y) {
  for (const shape of shapes) {
    if (shape.type === 'rect') {
      if (x >= shape.x && x <= shape.x + shape.w && y >= shape.y && y <= shape.y + shape.h) return true
    } else if (shape.type === 'polygon' && pointInPolygon(shape.points, x, y)) {
      return true
    }
  }
  return false
}

// Die Zeichenform fuer `destination-in`. Nonzero-Regel reicht: die Formen sind
// eine Vereinigung, keine Aussparung. Loecher waeren ein eigener Vertrag.
export function buildMaskPath(shapes = []) {
  const path = new Path2D()
  for (const shape of shapes) {
    if (shape.type === 'rect') {
      path.rect(shape.x, shape.y, shape.w, shape.h)
    } else if (shape.type === 'polygon') {
      shape.points.forEach(([x, y], index) => (index ? path.lineTo(x, y) : path.moveTo(x, y)))
      path.closePath()
    }
  }
  return path
}
