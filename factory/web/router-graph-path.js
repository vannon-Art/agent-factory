// Reine SVG-Pfadform fuer den Router-Graph. Kein React, kein Store:
// dadurch bleibt die Graph-Komponente unter der LOC-Grenze und die Kurve
// ist separat pruefbar.
export function cubicPath(x1, y1, x2, y2) {
  const dx = Math.max(24, (x2 - x1) * 0.48)
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
}
