#!/usr/bin/env node
// Prueft die Bilder, die fuer die Buehne wirklich gebraucht werden.
// Pflicht: alle 30 Pool-Portraets, Kern-Cast, neun Posen, Raumplatte, sechs
// Situationen, fuenf Requisiten, Gilden-Halle. Die Portraets kommen aus den
// Store-Templates und sind dort als `prototype` gefuehrt; fehlt eines, ist die
// Buehne rot statt still auf ein Zeichen zurueckzufallen.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const UI_DIR = path.resolve(HERE, '..', 'ui')
const assets = await import('../web/ui/assets.js')
const { POOL } = await import('../ui/cast.js')

const failures = []
const required = new Set(assets.stageAssetPaths())
required.add(assets.bureauPlateSrc())
for (const id of POOL) required.add(`/ui/agent-${id}.png`)
for (const id of assets.CORE_STATE_AGENTS) {
  required.add(`/ui/agent-${id}-cut.png`)
}

for (const url of required) {
  const file = path.join(UI_DIR, url.replace(/^\/ui\//, ''))
  if (!fs.existsSync(file)) {
    failures.push(`fehlt: ${url}`)
    continue
  }
  if (fs.statSync(file).size === 0) failures.push(`leer: ${url}`)
}

// Buehnenfassungen muessen exakt 1060x560 sein; sonst schneidet das Layout.
for (const id of assets.SITUATIONS) {
  const file = path.join(UI_DIR, `room-${id}-stage.png`)
  if (!fs.existsSync(file)) continue
  const buffer = fs.readFileSync(file)
  if (buffer.length < 24 || buffer.readUInt32BE(16) !== assets.STAGE_W || buffer.readUInt32BE(20) !== assets.STAGE_H) {
    failures.push(`Format: room-${id}-stage.png (${assets.STAGE_W}x${assets.STAGE_H} erwartet)`)
  }
}

// Nur die zusaetzlichen Brustbilder der Kernfiguren sind optional. Die
// Portraets selbst sind Pflicht und stehen oben in `required`.
let optional = 0
for (const id of POOL) {
  const file = path.join(UI_DIR, `agent-${id}-cut.png`)
  if (!fs.existsSync(file)) optional += 1
}

if (failures.length) {
  console.error(`Assets rot: ${failures.length} Befund(e)`)
  for (const failure of failures) console.error(`  · ${failure}`)
  process.exit(1)
}
console.log(`Assets gruen: ${required.size} Pflichtdateien vorhanden · ${optional} optionale Brustbilder fehlen (Buehne nutzt Portraets)`)
