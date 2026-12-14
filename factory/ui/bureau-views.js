// Austauschbare Kompositionsvarianten. Eine Variante ändert nur Darstellung,
// Dichte und Effekte; sie liest dieselbe Szene und schreibt keine Runtime.
export const BUREAU_VIEWS = Object.freeze([
  Object.freeze({
    // Die szenische Bühne: ein Canvas statt 1407 DOM-Knoten. Sie ist die
    // Voreinstellung, weil die Messung den DOM-Aufbau als Ursache der
    // 10,1-fps-Bühne belegt hat (52 CSS-Filter, 15 Backdrop-Filter).
    id: 'theater', label: 'Bühne', hint: 'Szene, Dialog, Fortschritt, Ziehung',
    canvas: true, fx: true, motion: true, icons: false,
    figure: 1, status: false,
  }),
  Object.freeze({
    id: 'full', label: 'Voll', hint: 'Raum, Plätze, Effekte',
    fx: true, motion: true, icons: false,
    figure: 1, status: true,
  }),
  Object.freeze({
    id: 'focus', label: 'Fokus', hint: 'Figur und Arbeitsplatz gross',
    fx: true, motion: true, icons: false,
    figure: 1.08, status: false,
  }),
  Object.freeze({
    id: 'compact', label: 'Kompakt', hint: 'Dichte Liste, kleine Bühne',
    fx: false, motion: true, icons: false,
    figure: 0.72, status: true,
  }),
  Object.freeze({
    id: 'performance', label: 'Leistung', hint: 'Keine Effekte, keine Bewegung',
    fx: false, motion: false, icons: true,
    figure: 0.62, status: true,
  }),
])

export function viewById(id) {
  return BUREAU_VIEWS.find((view) => view.id === id) || BUREAU_VIEWS[0]
}
