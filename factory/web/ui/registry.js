// Die Naht zwischen Shell und Bausteinen. Die Shell kennt keine Panels mehr;
// sie fragt die Registry. Wer eine Ansicht tauscht, hinzufuegt oder entfernt,
// aendert genau einen Eintrag — nicht App.jsx, nicht das Layout, nicht die
// Tastaturtabelle.
//
// Reines JS ohne React-Import: der Vertrag ist testbar, ohne einen Browser zu
// starten (`factory/test/ui-modules.mjs`).

const AREAS = new Set(['topbar', 'sidebar', 'rail', 'monitor', 'stage', 'overlay'])

const byOrder = (a, b) => (a.order ?? 100) - (b.order ?? 100) || String(a.id).localeCompare(String(b.id))

function normalize(area, definition) {
  if (!AREAS.has(area)) throw new Error(`Registry: unbekannter Bereich "${area}"`)
  const id = String(definition?.id || '')
  if (!id) throw new Error(`Registry: ${area} ohne id`)
  // Gruppen (z. B. das Monitor-Register) tragen keinen eigenen Mount; sie
  // sammeln Untereintraege. Alles andere braucht eine Renderfunktion.
  const isGroup = definition.group === true
  if (!isGroup && typeof definition.mount !== 'function') throw new Error(`Registry: ${area}/${id} ohne mount`)
  return Object.freeze({ ...definition, id, area })
}

export function createUiRegistry() {
  const areas = new Map([...AREAS].map((area) => [area, []]))
  const ids = new Set()

  const add = (area, definition) => {
    const entry = normalize(area, definition)
    const key = `${area}/${entry.id}`
    if (ids.has(key)) throw new Error(`Registry: doppelte id ${key}`)
    ids.add(key)
    areas.get(area).push(entry)
    return entry
  }

  return {
    add,
    // Einzelplaetze (Kopfzeile, Sidebar): der erste Eintrag gewinnt, ein
    // zweiter ist ein Konfigurationsfehler und kein stiller Ueberschreibfehler.
    set(area, definition) {
      const entry = normalize(area, definition)
      const list = areas.get(area)
      if (list.length) throw new Error(`Registry: ${area} ist bereits belegt (${list[0].id})`)
      ids.add(`${area}/${entry.id}`)
      list.push(entry)
      return entry
    },
    list(area) {
      if (!AREAS.has(area)) throw new Error(`Registry: unbekannter Bereich "${area}"`)
      return areas.get(area).slice().sort(byOrder)
    },
    first(area) {
      return this.list(area)[0] || null
    },
    ids() {
      return [...ids].sort()
    },
  }
}
