// Kontextverlust im Router-Panel: die Ampel kommt aus der einen Schwellentabelle
// (`lib/weighting.mjs`, ESCALATION.contextLossRate), nicht aus einer zweiten
// Zahl in der UI. Der Text nennt die Stufe; ein unbekannter Wert bleibt neutral.
//
// Eigenstaendig: `node factory/test/smart-router-metrics.mjs`.
import fs from 'node:fs'
import path from 'node:path'
import { register } from 'node:module'
import { fileURLToPath } from 'node:url'

register(new URL('./ui-app-loader.mjs', import.meta.url))
const { buildSmartRouterScene } = await import('../ui/smart-router-scene.js')
const { ESCALATION, escalationLevel } = await import('../lib/weighting.mjs')

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const scene = (value, samples = 12) => buildSmartRouterScene({
  metrics: {
    routeRegret: { value: 0.01, samples: 12, level: 'ok' },
    contractRejectRate: { value: 0.01, samples: 12, level: 'ok' },
    contextLossRate: { value, samples, level: 'ok' },
  },
}, {}, [])

// Die Grenzen stehen in weighting.mjs; die Szene muss fuer jeden Wert dieselbe
// Stufe liefern. Eine kopierte 0.2/0.4/0.6-Tabelle wuerde hier auffallen,
// sobald die Quelle sich bewegt.
const values = [0, 0.1, 0.19, 0.2, 0.39, 0.4, 0.59, 0.6, 0.9]
const mismatched = values.filter((value) => scene(value).metrics.lossLevel !== escalationLevel('contextLossRate', value))
ok('smartRouter.loss_level_from_table', mismatched.length === 0,
  mismatched.map((value) => `${value}->${scene(value).metrics.lossLevel}`).join(', ') || `${values.length} Werte gegen ${ESCALATION.contextLossRate.warn}/${ESCALATION.contextLossRate.escalate}/${ESCALATION.contextLossRate.fail}`)

// Der Text benennt die Stufe, nicht nur die Zahl. `n/a` heisst neutral.
const ladder = [
  [0.1, 'ok'], [0.2, 'warn'], [0.4, 'eskaliert'], [0.6, 'fehlgeschlagen'],
]
const labelsWrong = ladder.filter(([value, label]) => scene(value).metrics.lossLabel !== label)
ok('smartRouter.loss_label_named', labelsWrong.length === 0,
  ladder.map(([value, label]) => `${value}:${scene(value).metrics.lossLabel}`).join(' · '))

const unknown = scene(0.9, 0).metrics
ok('smartRouter.loss_unknown_neutral',
  unknown.loss === 'n/a' && unknown.lossLevel === 'unknown' && unknown.lossLabel === '' &&
  unknown.lossColor === 'var(--dim)' && !/warn|eskaliert|fehlgeschlagen/.test(scene(0.9, 0).gateNode.meta),
  `${unknown.loss}/${unknown.lossLevel}/${unknown.lossColor}`)

// Drei Stufen, drei Farben; die Ampel am Gate folgt dem schlimmsten Wert.
const colors = [scene(0.1).metrics.lossColor, scene(0.4).metrics.lossColor, scene(0.6).metrics.lossColor]
ok('smartRouter.loss_colors_distinct', new Set(colors).size === 3, colors.join(' '))
ok('smartRouter.loss_drives_gate',
  scene(0.6).gateNode.color === 'var(--bad)' &&
  scene(0.4).gateNode.color === 'var(--warn)' &&
  scene(0.1).gateNode.color !== 'var(--bad)' &&
  scene(0.6).gateNode.meta.includes('fehlgeschlagen'),
  `${scene(0.6).gateNode.color} · ${scene(0.6).gateNode.meta}`)

// Keine zweite Wahrheit: die Szene importiert die Schwellenquelle.
const source = fs.readFileSync(path.join(ROOT, 'factory', 'ui', 'smart-router-scene.js'), 'utf8')
ok('smartRouter.loss_thresholds_not_copied',
  source.includes("from '/ui/weights.js'") && source.includes("escalationLevel('contextLossRate'") &&
  !/contextLossRate:\s*\{\s*warn/.test(source),
  'Schwellen aus weighting.mjs gelesen')

if (failed) {
  console.log(`Router-Kontextverlust rot: ${failed} FAIL`)
  process.exit(1)
}
console.log('Router-Kontextverlust gruen')
