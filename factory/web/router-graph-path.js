// Reine SVG-Pfadform fuer den Router-Graph. Kein React, kein Store:
// dadurch bleibt die Graph-Komponente unter der LOC-Grenze und die Kurve
// ist separat pruefbar.
export function cubicPath(x1, y1, x2, y2) {
  const dx = Math.max(24, (x2 - x1) * 0.48)
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
}

// Punkt auf derselben Kurve. Ein Paket, das auf einem echten Ereignis reist,
// braucht seine Position pro Bild — SMIL kann nur „läuft immer“.
export function cubicPoint(x1, y1, x2, y2, t) {
  const dx = Math.max(24, (x2 - x1) * 0.48)
  const p = Math.max(0, Math.min(1, Number(t) || 0))
  const u = 1 - p
  const c1x = x1 + dx
  const c2x = x2 - dx
  const x = u * u * u * x1 + 3 * u * u * p * c1x + 3 * u * p * p * c2x + p * p * p * x2
  const y = u * u * u * y1 + 3 * u * u * p * y1 + 3 * u * p * p * y2 + p * p * p * y2
  return { x, y }
}
