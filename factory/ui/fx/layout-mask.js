// Adapter: Buero-Layout -> FX-Maske. Rechnet nur um.
//
// Warum es diese Datei gibt: Der FX-Layer kennt keine Raeume. Die Wahrheit fuer
// Fenster und Plaetze steht in `bureau-layout.js`; hier werden daraus Rechtecke
// und Polygone. Keine eigenen Koordinaten, keine eigene Fensterliste — sonst
// wandert die Wand und die Maske bleibt stehen.
import { BUREAU_WINDOWS, figureSilhouette, windowPanes } from '/ui/bureau-layout.js'

// Alle Fensterscheiben als Rechtecke. Die Sprosse bleibt aussen vor.
export function windowMask(windows = BUREAU_WINDOWS, gap = 6) {
  return windows.flatMap((win) => windowPanes(win, gap).map((pane) => ({ ...pane })))
}

// Figuren-Silhouetten der Plaetze, auf denen wirklich jemand steht. Was nicht
// besetzt ist, bekommt keine Maske und damit auch kein Licht.
export function figureMask(stations = []) {
  return stations
    .filter((station) => station && Number.isFinite(station.x) && Number.isFinite(station.y))
    .map((station) => ({ type: 'polygon', points: figureSilhouette(station) }))
}

// Fenster + Figuren. Genau das erwartet `createFxOverlay` als `mask`.
export function buildBureauMask(stations = []) {
  return [...windowMask(), ...figureMask(stations)]
}
