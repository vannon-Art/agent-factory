#!/usr/bin/env node
// Prueft die Bilder, die aus dem Asset-Store kommen. Das Paket selbst traegt
// keine Bilder; nach dem Abruf (und der Sichtpruefung) prueft dieser Lauf, ob
// jede erwartete Datei da ist, nicht leer ist und die Buehnenfassung das
// erwartete Format hat.
//
// Aufruf: node factory/tools/assets-check.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const UI_DIR = path.resolve(HERE, '..', 'ui')
const assets = await import('../web/ui/assets.js')
const { POOL } = await import('../ui/cast.js')

const failures = []
const paths = new Set(assets.stageAssetPaths())
for (const id of POOL) {
  paths.add(`/ui/agent-${id}.png`)
  paths.add(`/ui/agent-${id}-cut.png`)
}

for (const url of paths) {
  const file = path.join(UI_DIR, url.replace(/^\/ui\//, ''))
  if (!fs.existsSync(file)) {
    failures.push(`fehlt: ${url}`)
    continue
  }
  const size = fs.statSync(file).size
  if (size === 0) failures.push(`leer: ${url}`)
}

// Die Buehnenfassung ist die einzige Groesse, die das Layout wirklich braucht.
for (const id of assets.SITUATIONS) {
  const file = path.join(UI_DIR, `room-${id}-stage.png`)
  if (!fs.existsSync(file)) continue
  const buffer = fs.readFileSync(file)
  if (buffer.length < 24 || buffer.readUInt32BE(16) !== assets.STAGE_W || buffer.readUInt32BE(20) !== assets.STAGE_H) {
    failures.push(`Format: room-${id}-stage.png (${assets.STAGE_W}x${assets.STAGE_H} erwartet)`)
  }
}

if (failures.length) {
  console.error(`Assets rot: ${failures.length} Befund(e)`)
  for (const failure of failures) console.error(`  · ${failure}`)
  process.exit(1)
}
console.log(`Assets gruen: ${paths.size} Dateien aus dem Asset-Store vorhanden`)
