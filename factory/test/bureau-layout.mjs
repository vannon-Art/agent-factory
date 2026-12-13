// Szenenmodell, Bewegung und Canvas-Zeichnung: rein, deterministisch und
// ohne erfundene Agenten. Die Tests prüfen Geometrie, Fallbacks und die
// Trennung der Darstellungsschichten.
import { register } from 'node:module'

register(new URL('./ui-app-loader.mjs', import.meta.url))

const {
  BUREAU_ROOMS, BUREAU_STATIONS, assignStations, pathFor, roomForRole, targetFor,
} = await import('../ui/bureau-layout.js')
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

console.log(failed ? `\n${failed} von ${checks} Pruefungen fehlgeschlagen` : `\n${checks} Pruefungen bestanden`)
process.exit(failed ? 1 : 0)
