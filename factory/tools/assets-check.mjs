#!/usr/bin/env node
// Prueft die Bilder, die die Oberflaeche wirklich anfasst, gegen den Bestand in
// `factory/ui/` und die eine Cast-Quelle (`factory/ui/cast.js`).
//
// Warum neu: bis 2026-12-14 importierte dieses Werkzeug `factory/web/ui/assets.js`.
// Diese Datei wurde mit der alten Oberflaeche entfernt (Commit 020846d), der
// Aufruf `npm run assets:check` endete deshalb mit MODULE_NOT_FOUND. Die
// Pflichtliste entsteht jetzt aus den echten Referenzen im Code und aus dem
// Cast, nicht aus einer zweiten Asset-Tabelle.
//
// Rot heisst: eine Datei, die der Code nennt, fehlt oder ist leer, oder ein
// Portraet zeigt auf ein Gesicht ausserhalb des Cast-Pools. Fehlende
// Situationsbilder sind kein Fehler, sondern eine benannte Luecke: die Karte
// zeigt dann einen gestalteten Platzhalter.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..', '..')
const UI_DIR = path.resolve(ROOT, 'factory', 'ui')
const SOURCE_DIRS = ['factory/web', 'factory/ui']
const STAGE_W = 1060
const STAGE_H = 560
// Die Karte nennt die Rollen mit Arbeitsbild selbst. Diese Liste wird hier aus
// dem Quelltext gelesen, damit Pruefung und Karte nicht auseinanderlaufen.
const CARD_MODEL = path.join(ROOT, 'factory', 'web', 'neu', 'agent-card-model.mjs')
const cutRoles = (() => {
  const text = fs.readFileSync(CARD_MODEL, 'utf8')
  const match = text.match(/CUT_ROLES\s*=\s*new Set\(\[([^\]]*)\]\)/)
  return match ? [...match[1].matchAll(/'([a-z-]+)'/g)].map((entry) => entry[1]) : []
})()

const { POOL, CORE } = await import(path.join(ROOT, 'factory/ui/cast.js'))

const sourceFiles = []
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'ui-dist' || entry.name === 'node_modules') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) { walk(full); continue }
    if (!/\.(m?js|jsx|html)$/.test(entry.name)) continue
    if (entry.name.endsWith('.png')) continue
    sourceFiles.push(full)
  }
}
for (const dir of SOURCE_DIRS) walk(path.join(ROOT, dir))

// 1. Statische Pfade: `/ui/<name>.png` im Code.
const literal = new Set()
for (const file of sourceFiles) {
  const text = fs.readFileSync(file, 'utf8')
  for (const match of text.matchAll(/\/ui\/([A-Za-z0-9._-]+\.png)/g)) literal.add(match[1])
}

// 2. Aus dem Cast abgeleitete Pfade (Template-Strings sind nicht statisch).
const derived = new Set()
for (const id of POOL) derived.add(`agent-${id}.png`)
for (const id of cutRoles) derived.add(`agent-${id}-cut.png`)

const failures = []
const checked = new Set([...literal, ...derived])
for (const name of checked) {
  const file = path.join(UI_DIR, name)
  if (!fs.existsSync(file)) { failures.push(`fehlt: /ui/${name}`); continue }
  if (fs.statSync(file).size === 0) failures.push(`leer: /ui/${name}`)
}

// 3. Jedes genutzte Portraet muss zum Cast gehoeren, sonst zeigt die Figur ein
//    fremdes Gesicht (oder gar keins).
const poolPortraits = new Set(POOL.map((id) => `agent-${id}.png`))
for (const name of literal) {
  if (!name.startsWith('agent-')) continue
  if (!poolPortraits.has(name) && !/^agent-[a-z-]+-cut\.png$/.test(name)) {
    failures.push(`ausserhalb des Cast-Pools: /ui/${name}`)
  }
}

// 4. Buehnenfassungen behalten ihr Format, sonst schneidet das Layout.
const rooms = fs.readdirSync(UI_DIR).filter((name) => /^room-.*-stage\.png$/.test(name))
for (const name of rooms) {
  const buffer = fs.readFileSync(path.join(UI_DIR, name))
  if (buffer.length < 24 || buffer.readUInt32BE(16) !== STAGE_W || buffer.readUInt32BE(20) !== STAGE_H) {
    failures.push(`Format: /ui/${name} (${STAGE_W}x${STAGE_H} erwartet)`)
  }
}

// 5. Luecken benennen statt verstecken: Arbeit und Kampf gibt es nur fuer den
//    Kern-Cast, und auch dort kein Kampfbild.
const all = fs.readdirSync(UI_DIR).filter((name) => name.endsWith('.png'))
const used = new Set([...literal, ...derived])
const unused = all.filter((name) => !used.has(name))
const workMissing = POOL.filter((id) => !fs.existsSync(path.join(UI_DIR, `agent-${id}-cut.png`)))
const combatFiles = all.filter((name) => /-(kampf|battle|fight|sieges?)-/.test(name))

if (failures.length) {
  console.error(`Assets rot: ${failures.length} Befund(e)`)
  for (const failure of failures) console.error(`  · ${failure}`)
  process.exit(1)
}

console.log(`Assets gruen: ${checked.size} genannte Dateien vorhanden (${literal.size} aus dem Code, ${derived.size} aus dem Cast)`)
console.log(`  Cast: ${CORE.length} Kernfiguren, ${POOL.length} Portraets im Pool`)
console.log(`  Karte: ${cutRoles.length} Rollen mit Arbeitsbild (${cutRoles.join(', ')}) — dort Pflicht, sonst Luecke`)
console.log(`  Luecke: ${workMissing.length} von ${POOL.length} Rollen ohne Arbeitsbild (agent-<id>-cut.png)`)
console.log(`  Luecke: ${combatFiles.length} Kampf-/Erfolgsbilder im Store — die Karte zeigt dort den Platzhalter`)
if (!literal.size) console.log('  Hinweis: die Oberflaeche baut Bildpfade in Funktionen, deshalb 0 statische /ui/-Pfade; geprueft wird aus dem Cast.')
console.log(`  Unbenutzt: ${unused.length} PNG im Store, das diese Oberflaeche nicht nennt`)
