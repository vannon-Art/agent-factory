import { canonicalRole } from '/ui/cast.js'

// Szenenmodell des Büros: Räume, Arbeitsplätze, Wege. Rein und ohne React.
// Keine Runtime-Wahrheit, keine erfundenen Agenten. Die Projektion entscheidet,
// WER hier steht; diese Datei entscheidet nur, WO ein Platz ist.
//
// Neue Rollen brauchen keinen Eintrag in `ROLE_ROOM`: der Fallback hashed die
// Rolle auf einen freien Platz. `ROLE_ROOM` ist eine Komfort-Zuordnung für
// bekannte Rollen, keine geschlossene Liste.

export const BUREAU_W = 1060
export const BUREAU_H = 560

// Zwei Bodenreihen: hinten eine lange Arbeitsbank an der Wand, vorn Lounge,
// Gang und Schmiedebank. Die Räume sind Flächen, keine Rechteck-Overlays.
export const BUREAU_ROOMS = Object.freeze([
  Object.freeze({ id: 'ceo', label: 'CEO', kind: 'suite', x: 20, y: 56, w: 190, h: 274, handoff: [110, 500], talk: [110, 486] }),
  Object.freeze({ id: 'office', label: 'Office', kind: 'desk', x: 220, y: 56, w: 280, h: 274, handoff: [360, 500], talk: [360, 486] }),
  Object.freeze({ id: 'workshop', label: 'Workshop', kind: 'workshop', x: 510, y: 56, w: 250, h: 274, handoff: [635, 500], talk: [635, 486] }),
  Object.freeze({ id: 'wall', label: 'Monitor Wall', kind: 'wall', x: 770, y: 56, w: 270, h: 274, handoff: [905, 500], talk: [905, 486] }),
  Object.freeze({ id: 'social', label: 'Social', kind: 'lounge', x: 20, y: 340, w: 290, h: 210, handoff: [165, 520], talk: [165, 505] }),
  Object.freeze({ id: 'corridor', label: 'Corridor', kind: 'aisle', x: 320, y: 340, w: 380, h: 210, handoff: [510, 535], talk: [510, 520] }),
  Object.freeze({ id: 'forge', label: 'Skill Forge', kind: 'forge', x: 710, y: 340, w: 330, h: 210, handoff: [865, 520], talk: [865, 505] }),
])

// Ein Platz ist ein Arbeitsplatz, kein Pixel. `desk` beschreibt nur die Möbel,
// die eine einzelne Figur braucht; die lange Bank und die Lounge decken
// mehrere Figuren gemeinsam. `x/y` ist der Bodenkontakt.
export const BUREAU_STATIONS = Object.freeze([
  Object.freeze({ id: 'ceo-1', room: 'ceo', x: 110, y: 330, scale: 0.92, layer: 'back', desk: null }),
  Object.freeze({ id: 'office-1', room: 'office', x: 270, y: 330, scale: 0.9, layer: 'back', desk: null }),
  Object.freeze({ id: 'office-2', room: 'office', x: 380, y: 330, scale: 0.94, layer: 'back', desk: null }),
  Object.freeze({ id: 'office-3', room: 'office', x: 470, y: 330, scale: 0.9, layer: 'back', desk: null }),
  Object.freeze({ id: 'workshop-1', room: 'workshop', x: 560, y: 330, scale: 0.9, layer: 'back', desk: null }),
  Object.freeze({ id: 'workshop-2', room: 'workshop', x: 650, y: 330, scale: 0.94, layer: 'back', desk: null }),
  Object.freeze({ id: 'workshop-3', room: 'workshop', x: 730, y: 330, scale: 0.9, layer: 'back', desk: null }),
  Object.freeze({ id: 'wall-1', room: 'wall', x: 850, y: 330, scale: 0.9, layer: 'back', desk: null }),
  Object.freeze({ id: 'wall-2', room: 'wall', x: 970, y: 330, scale: 0.94, layer: 'back', desk: null }),
  Object.freeze({ id: 'social-1', room: 'social', x: 90, y: 508, scale: 0.66, layer: 'front', desk: null }),
  Object.freeze({ id: 'social-2', room: 'social', x: 205, y: 508, scale: 0.64, layer: 'front', desk: null }),
  Object.freeze({ id: 'social-3', room: 'social', x: 300, y: 508, scale: 0.62, layer: 'front', desk: null }),
  Object.freeze({ id: 'corridor-1', room: 'corridor', x: 455, y: 520, scale: 0.6, layer: 'front', desk: null }),
  Object.freeze({ id: 'corridor-2', room: 'corridor', x: 570, y: 520, scale: 0.58, layer: 'front', desk: null }),
  Object.freeze({ id: 'forge-1', room: 'forge', x: 805, y: 508, scale: 0.64, layer: 'front', desk: null }),
  Object.freeze({ id: 'forge-2', room: 'forge', x: 930, y: 508, scale: 0.6, layer: 'front', desk: null }),
])

// Komfort-Zuordnung. Unbekannte Rollen laufen über den Hash-Fallback.
export const ROLE_ROOM = Object.freeze({
  orchestrator: 'ceo',
  main: 'office', 'department-manager': 'office', kontext: 'office',
  basher: 'workshop', harden: 'workshop', atomizer: 'workshop', publish: 'workshop',
  preflight: 'workshop', 'post-commit': 'workshop', 'git-rebaser': 'workshop',
  runner: 'corridor', 'file-picker': 'corridor', 'export-mapper': 'corridor', gate: 'corridor', 'git-scout': 'corridor',
  'team-lead': 'social', thinker: 'social', harvest: 'social', reason: 'social', 'red-team': 'social',
  'git-conflict-thinker': 'social', 'evil-twin': 'social',
  editor: 'forge', distill: 'forge', synthesize: 'forge', compress: 'forge', 'function-mapper': 'forge',
  'static-analyst': 'wall', 'code-searcher': 'wall', 'code-researcher': 'wall', 'test-agent': 'wall',
  crosscheck: 'wall', 'git-integrator': 'wall',
})

// Die Kernfiguren behalten ihren sichtbaren Platz. Das ist keine Fachlogik,
// sondern eine stabile Bühnenentscheidung; alle anderen Rollen füllen auf.
const CORE_STATION = Object.freeze({
  orchestrator: 'ceo-1',
  main: 'office-1',
  editor: 'forge-1',
  'evil-twin': 'social-1',
  crosscheck: 'wall-1',
})

export function roomById(id) {
  return BUREAU_ROOMS.find((room) => room.id === id) || null
}

function hashRole(role) {
  let hash = 0
  for (const char of String(role || '')) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return hash
}

export function roomForRole(role) {
  const explicit = ROLE_ROOM[String(role || '')]
  if (explicit) return explicit
  return BUREAU_ROOMS[hashRole(role) % BUREAU_ROOMS.length].id
}

export function stationsForRoom(roomId) {
  return BUREAU_STATIONS.filter((station) => station.room === roomId)
}

// Verteilt Agenten auf Plätze. Kernrollen zuerst, dann der bevorzugte Raum,
// dann ein freier Platz irgendwo, zuletzt ein Overflow-Platz am vorderen Rand.
// Deterministisch nach Agent-ID, damit derselbe Status dieselbe Bühne ergibt.
export function assignStations(agents = []) {
  const used = new Set()
  const result = new Map()
  const sorted = [...agents].sort((a, b) => {
    const coreA = CORE_STATION[canonicalRole(a.role)] ? 0 : 1
    const coreB = CORE_STATION[canonicalRole(b.role)] ? 0 : 1
    return coreA - coreB || String(a.id).localeCompare(String(b.id))
  })

  for (const agent of sorted) {
    const role = canonicalRole(agent.role)
    const coreId = CORE_STATION[role]
    const core = coreId ? BUREAU_STATIONS.find((station) => station.id === coreId && !used.has(station.id)) : null
    const preferred = roomForRole(role)
    const own = stationsForRoom(preferred).filter((station) => !used.has(station.id))
    const any = BUREAU_STATIONS.filter((station) => !used.has(station.id))
    const station = core || own[0] || any[0] || null
    if (station) {
      used.add(station.id)
      result.set(String(agent.id), station)
      continue
    }
    const index = result.size
    result.set(String(agent.id), {
      id: `overflow-${index}`,
      room: preferred,
      x: 40 + (index % 8) * 128,
      y: 548 - Math.floor(index / 8) * 16,
      scale: 0.72,
      layer: 'front',
      desk: null,
      overflow: true,
    })
  }
  return result
}

// Wegpunkte: erst in den Gang, dann zum Ziel. Ein Sprung ist kein Laufweg.
export function pathFor(station, target) {
  const home = { x: station.x, y: station.y }
  if (!target || (target.x === home.x && target.y === home.y)) return [home]
  const aisleY = Math.min(500, Math.max(home.y, target.y))
  const points = [home]
  if (home.y !== aisleY) points.push({ x: home.x, y: aisleY })
  if (target.x !== home.x) points.push({ x: target.x, y: aisleY })
  points.push({ x: target.x, y: target.y })
  return points
}

export function targetFor(station, state) {
  const room = roomById(station.room)
  if (!room) return { x: station.x, y: station.y }
  if (state === 'walk') return { x: room.handoff[0], y: room.handoff[1] }
  if (state === 'talk') return { x: room.talk[0], y: room.talk[1] }
  return { x: station.x, y: station.y }
}

// Fensterflaechen der Rueckwand (Reihe `y: 56 ... 330`). Sie stehen hier und
// nicht im FX-Layer: wer die Wand verschiebt, verschiebt das Licht mit. Der
// FX-Adapter rechnet diese Rechtecke nur um, er erfindet keine Koordinaten.
export const BUREAU_WINDOWS = Object.freeze([
  Object.freeze({ id: 'ceo-window', room: 'ceo', x: 32, y: 68, w: 166, h: 140 }),
  Object.freeze({ id: 'office-window', room: 'office', x: 232, y: 68, w: 256, h: 140 }),
  Object.freeze({ id: 'workshop-window', room: 'workshop', x: 522, y: 68, w: 226, h: 140 }),
  Object.freeze({ id: 'wall-window', room: 'wall', x: 782, y: 68, w: 246, h: 140 }),
])

// Zwei Fassungen je Fenster, getrennt durch die Mittelsprosse. Die Sprosse
// selbst bekommt keinen Effekt: sie liegt vor dem Wetter, nicht dahinter.
export function windowPanes(win, gap = 6) {
  if (!win) return []
  const half = gap / 2
  const midX = win.x + win.w / 2
  const inset = gap
  return [
    Object.freeze({ type: 'rect', x: win.x + inset, y: win.y + inset, w: midX - win.x - inset - half, h: win.h - inset * 2 }),
    Object.freeze({ type: 'rect', x: midX + half, y: win.y + inset, w: win.x + win.w - midX - inset - half, h: win.h - inset * 2 }),
  ]
}

// Silhouette einer Figur an einem Platz, in Layoutkoordinaten. Kopf oben,
// Fuesse auf dem Bodenkontakt. Dieselbe Punktliste kann die FX-Maske und eine
// spaetere Trefferflaeche nutzen — eine zweite Figurengeometrie waere genau die
// Stelle, an der Bild und Maske auseinanderlaufen.
export function figureSilhouette(station, { height = 168 } = {}) {
  const scale = Number(station?.scale) || 1
  const h = height * scale
  const cx = Number(station?.x) || 0
  const foot = Number(station?.y) || 0
  const round = (value) => Math.round(value * 10) / 10
  const p = (dx, dy) => [round(cx + dx * h), round(foot + dy * h)]
  return [
    p(-0.05, -1), p(0.05, -1), p(0.062, -0.95), p(0.048, -0.9),
    p(0.075, -0.86), p(0.125, -0.78), p(0.135, -0.5), p(0.11, -0.2),
    p(0.075, 0), p(-0.075, 0), p(-0.11, -0.2), p(-0.135, -0.5),
    p(-0.125, -0.78), p(-0.075, -0.86), p(-0.048, -0.9), p(-0.062, -0.95),
  ]
}
