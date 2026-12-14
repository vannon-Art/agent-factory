// Szenenmodell, Bewegung und Canvas-Zeichnung: rein, deterministisch und
// ohne erfundene Agenten. Die Tests prüfen Geometrie, Fallbacks und die
// Trennung der Darstellungsschichten.
import { register } from 'node:module'

register(new URL('./ui-app-loader.mjs', import.meta.url))

const {
  BUREAU_ROOMS, BUREAU_STATIONS, BUREAU_WINDOWS, assignStations, figureSilhouette,
  pathFor, roomById, roomForRole, targetFor, windowPanes,
} = await import('../ui/bureau-layout.js')
const { buildBureauMask, figureMask, windowMask } = await import('../ui/fx/layout-mask.js')
const { routeFrom, samplePath, pathLength } = await import('../ui/bureau-motion.js')
const { drawBureauFloor, FLOOR_TOP } = await import('../ui/bureau-canvas.js')
const { createRainLayer } = await import('../ui/bureau-webgl.js')

let failed = 0
let checks = 0
const ok = (name, condition, detail = '') => {
  checks += 1
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

ok('rooms.seven', BUREAU_ROOMS.length === 7, BUREAU_ROOMS.map((room) => room.id).join(','))
ok('stations.unique', new Set(BUREAU_STATIONS.map((station) => station.id)).size === BUREAU_STATIONS.length, `${BUREAU_STATIONS.length} Plaetze`)
ok('stations.cover_rooms', BUREAU_ROOMS.every((room) => BUREAU_STATIONS.some((station) => station.room === room.id)))
ok('floor.top', FLOOR_TOP > 0.5 && FLOOR_TOP < 0.7, String(FLOOR_TOP))

const core = [
  { id: 's', role: 'orchestrator' },
  { id: 'v', role: 'main' },
  { id: 'l', role: 'editor' },
  { id: 'x', role: 'evil-twin' },
  { id: 'j', role: 'crosscheck' },
]
const coreMap = assignStations(core)
ok('core.ceo', coreMap.get('s')?.id === 'ceo-1', coreMap.get('s')?.id)
ok('core.office', coreMap.get('v')?.id === 'office-1', coreMap.get('v')?.id)
ok('core.forge', coreMap.get('l')?.id === 'forge-1', coreMap.get('l')?.id)
ok('core.social', coreMap.get('x')?.id === 'social-1', coreMap.get('x')?.id)
ok('core.wall', coreMap.get('j')?.id === 'wall-1', coreMap.get('j')?.id)

const unknown = assignStations([{ id: 'n1', role: 'brandneue-rolle' }])
ok('unknown.role_gets_station', Boolean(unknown.get('n1')), unknown.get('n1')?.id)
ok('unknown.role_room', BUREAU_ROOMS.some((room) => room.id === roomForRole('brandneue-rolle')))
ok('unknown.deterministic', JSON.stringify(assignStations([{ id: 'n1', role: 'brandneue-rolle' }])) === JSON.stringify(unknown))

const many = assignStations(Array.from({ length: 30 }, (_, index) => ({ id: 'm' + index, role: 'runner' })))
ok('many.unique', new Set([...many.values()].map((station) => station.id)).size === 30, `${many.size} Agenten`)

const station = BUREAU_STATIONS.find((entry) => entry.id === 'office-1')
const walkTarget = targetFor(station, 'walk')
const walkPath = pathFor(station, walkTarget)
ok('path.starts_home', walkPath[0].x === station.x && walkPath[0].y === station.y)
ok('path.ends_target', walkPath.at(-1).x === walkTarget.x && walkPath.at(-1).y === walkTarget.y)
ok('path.has_waypoint', walkPath.length >= 3, `${walkPath.length} Punkte`)
ok('path.length_positive', pathLength(walkPath) > 0)
const mid = samplePath(walkPath, 0.5)
ok('motion.samples_inside', Number.isFinite(mid.x) && Number.isFinite(mid.y))
ok('motion.endpoints', JSON.stringify(samplePath(walkPath, 0)) === JSON.stringify(walkPath[0]) && JSON.stringify(samplePath(walkPath, 1)) === JSON.stringify(walkPath.at(-1)))
const backHome = routeFrom({ x: 360, y: 500 }, [{ x: station.x, y: station.y }], { x: station.x, y: station.y })
ok('motion.return_ends_at_home', backHome.at(-1).x === station.x && backHome.at(-1).y === station.y, JSON.stringify(backHome))

let calls = 0
const gradient = { addColorStop() {} }
const ctx = {
  clearRect() { calls += 1 }, fillRect() { calls += 1 }, save() {}, restore() {},
  beginPath() {}, moveTo() {}, lineTo() {}, stroke() { calls += 1 }, ellipse() { calls += 1 },
  fill() { calls += 1 }, createLinearGradient() { return gradient }, createRadialGradient() { return gradient },
  set fillStyle(_) {}, set strokeStyle(_) {}, set lineWidth(_) {}, set globalCompositeOperation(_) {},
}
const scene = {
  zones: BUREAU_ROOMS,
  agents: [{ id: 'a', x: 300, y: 330, desk: { w: 150 } }, { id: 'b', x: 500, y: 520, desk: null }],
}
let drawError = null
try { drawBureauFloor(ctx, { width: 1060, height: 560, scene, time: 1000 }) } catch (error) { drawError = error }
ok('canvas.draws', !drawError && calls > 10, drawError?.message || `${calls} Aufrufe`)
ok('canvas.empty_safe', (() => { try { drawBureauFloor(ctx, { width: 0, height: 0, scene }); return true } catch { return false } })())
ok('webgl.null_safe', createRainLayer(null) === null, 'ohne Canvas kein Layer')

// --- Fenster, Figuren, FX-Maske: Geometrie statt Behauptung ----------------
ok('windows.four', BUREAU_WINDOWS.length === 4, BUREAU_WINDOWS.map((win) => win.id).join(','))
// Ein Fenster ausserhalb seines Raums waere ein Fenster an der falschen Wand.
const windowsOutside = BUREAU_WINDOWS.filter((win) => {
  const room = roomById(win.room)
  return !room || win.x < room.x || win.y < room.y || win.x + win.w > room.x + room.w || win.y + win.h > room.y + room.h
})
ok('windows.inside_room', windowsOutside.length === 0, windowsOutside.map((win) => win.id).join(', '))
const panes = BUREAU_WINDOWS.flatMap((win) => windowPanes(win))
ok('windows.panes', panes.length === BUREAU_WINDOWS.length * 2 && panes.every((pane) => pane.w > 0 && pane.h > 0), `${panes.length} Fassungen`)
const sil = figureSilhouette(station)
ok('figure.silhouette_points', sil.length >= 8 && sil.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)), `${sil.length} Punkte`)
const silTop = Math.min(...sil.map(([, y]) => y))
const silFoot = Math.max(...sil.map(([, y]) => y))
ok('figure.silhouette_stands', silFoot === station.y && silTop < station.y - 100, `${silTop}..${silFoot} bei y=${station.y}`)
const bigger = figureSilhouette({ ...station, scale: station.scale + 0.2 })
ok('figure.silhouette_scales', Math.min(...bigger.map(([, y]) => y)) < silTop, 'groessere Figur ist hoeher')
const occupied = [station, BUREAU_STATIONS.find((entry) => entry.id === 'forge-2')]
const maskShapes = buildBureauMask(occupied)
ok('mask.windows_plus_figures', maskShapes.length === panes.length + occupied.length, `${maskShapes.length} Formen`)
ok('mask.types', maskShapes.every((shape) => shape.type === 'rect' || shape.type === 'polygon'))
ok('mask.windows_only_without_agents', buildBureauMask([]).length === windowMask().length && figureMask([]).length === 0)
ok('mask.station_without_coordinates', figureMask([{ id: 'kaputt' }]).length === 0, 'keine Zahl, keine Maske')

console.log(failed ? `\n${failed} von ${checks} Pruefungen fehlgeschlagen` : `\n${checks} Pruefungen bestanden`)
process.exit(failed ? 1 : 0)
