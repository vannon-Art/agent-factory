// Ansichten-Registry: die eine Stelle, an der die Oberfläche zusammengesetzt
// wird (Muster aus dem Original panels.jsx). Jede Ansicht ist ein Eintrag mit
// id, Label und Reihenfolge; die Shell liest nur diese Liste. Neue Panels
// werden hier registriert, nicht in NeuApp.jsx verdrahtet. Reine Daten, kein
// React, kein DOM — testbar ohne Browser.
export const VIEW_AREAS = Object.freeze(['rail', 'stage', 'overlay'])

export function createRegistry() {
  const entries = new Map()
  return {
    add(area, entry) {
      if (!VIEW_AREAS.includes(area)) throw new Error('Unbekannter Bereich: ' + area)
      if (!entry?.id) throw new Error('Registry-Eintrag ohne id')
      const key = area + ':' + entry.id
      if (entries.has(key)) throw new Error('Doppelte Registry-id: ' + key)
      entries.set(key, Object.freeze({ area, ...entry }))
      return this
    },
    list(area) {
      return [...entries.values()]
        .filter((entry) => !area || entry.area === area)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    },
    get(area, id) {
      return entries.get(area + ':' + id) || null
    },
  }
}

// Die sechs Ziele der Oberfläche. Reihenfolge und ids bleiben, weil Auswahl,
// Badge-Zähler und Tests daran hängen. `pane` sagt, wo die Ansicht lebt:
// `split` = Bühne links + Panel rechts (Chat), `full` = volle Breite.
export const VIEWS = Object.freeze([
  Object.freeze({ id: 'chat', label: 'Chat', order: 10, pane: 'split' }),
  Object.freeze({ id: 'quests', label: 'Quests', order: 20, pane: 'full' }),
  Object.freeze({ id: 'missions', label: 'Missionen', order: 30, pane: 'full' }),
  Object.freeze({ id: 'figures', label: 'Figuren', order: 40, pane: 'full' }),
  Object.freeze({ id: 'fusion', label: 'Fusion', order: 50, pane: 'full' }),
  Object.freeze({ id: 'forum', label: 'Forum', order: 60, pane: 'full' }),
])

export function viewById(id) {
  return VIEWS.find((entry) => entry.id === id) || VIEWS[0]
}
