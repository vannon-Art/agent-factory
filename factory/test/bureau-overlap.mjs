import { register } from 'node:module'
register(new URL('./ui-app-loader.mjs', import.meta.url))
const { bureauOverlap, BUREAU_STATIONS, assignStations } = await import('../ui/bureau-layout.js')
let failed = 0
function ok(name, condition, detail = '') {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}
const stations = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 0, y: 200 },
]
ok('overlap.none', bureauOverlap(stations, 50, 50) === 0)
const overlap = bureauOverlap([{ x: 0, y: 0 }, { x: 10, y: 10 }], 50, 50)
ok('overlap.some', overlap === 1, String(overlap))
const assigned = assignStations([{ id: 'a', role: 'editor' }, { id: 'b', role: 'thinker' }])
const list = [...assigned.values()]
ok('overlap.real_stations', bureauOverlap(list, 72, 96) === 0, String(bureauOverlap(list, 72, 96)))
if (failed) { console.log(`${failed} Pruefung(en) rot`); process.exitCode = 1 }
else console.log('Bureau-Overlap gruen')
