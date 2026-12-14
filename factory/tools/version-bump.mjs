#!/usr/bin/env node
// Version bumpen — manuell, sichtbar, ohne Token.
//
// Der frueherere CI-Job `version:bump` brauchte `CI_PUSH_TOKEN`. Das Token war
// nie gesetzt, der Job sprang still mit Exit 0 raus, und die Version blieb
// 0.0.19 bei 62 Commits und 214 neuen Dateien. Ein Bump, der niemanden
// scheitern laesst, ist keiner. Deshalb: hier wird gebumpt, wenn ein Release
// ansteht (`release/*` oder Tag `rc-*`); normale Merges bumpen nicht, und
// `version:check` prueft je Kontext (Regel: `factory/lib/version/rule.mjs`).
//
// Aufruf:
//   node factory/tools/version-bump.mjs            # Patch +1
//   node factory/tools/version-bump.mjs --set 0.1.0
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const PKG = path.join(ROOT, 'package.json')
const LOCK = path.join(ROOT, 'package-lock.json')
const CITATION = path.join(ROOT, 'CITATION.cff')

// Pre-Release-Stand ist ein gueltiger Stand: `0.0.1-alpha` darf gebumpt
// werden. Der Bump hebt den Patch-Kern und behaelt den Suffix.
const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/

function readVersion() {
  const pkg = JSON.parse(fs.readFileSync(PKG, 'utf8'))
  if (!VERSION.test(String(pkg.version || ''))) {
    throw new Error(`package.json: Version "${pkg.version}" ist kein x.y.z (Pre-Release erlaubt)`)
  }
  return pkg.version
}

function nextVersion(current, wanted) {
  if (wanted) {
    if (!VERSION.test(wanted)) throw new Error(`--set ${wanted}: erwartet x.y.z (Pre-Release erlaubt)`)
    if (wanted === current) throw new Error(`--set ${wanted}: das ist die aktuelle Version`)
    return wanted
  }
  const [, major, minor, patch, suffix] = current.match(VERSION)
  return `${major}.${minor}.${Number(patch) + 1}${suffix ? `-${suffix}` : ''}`
}

const current = readVersion()
const args = process.argv.slice(2)
const setIndex = args.indexOf('--set')
const wanted = setIndex > -1 ? String(args[setIndex + 1] || '').trim() : ''
const next = nextVersion(current, wanted)

// Drei Dateien tragen dieselbe Zahl. Bleibt eine zurueck, widerspricht sich der
// Stand — deshalb schreibt der Bump alle drei in einem Lauf.
const pkgText = fs.readFileSync(PKG, 'utf8').replace(/"version": "[^"]*"/, `"version": "${next}"`)
fs.writeFileSync(PKG, pkgText)

const lock = JSON.parse(fs.readFileSync(LOCK, 'utf8'))
lock.version = next
if (lock.packages && lock.packages['']) lock.packages[''].version = next
fs.writeFileSync(LOCK, `${JSON.stringify(lock, null, 2)}\n`)

if (fs.existsSync(CITATION)) {
  const citation = fs.readFileSync(CITATION, 'utf8').replace(/^version: "[^"]*"$/m, `version: "${next}"`)
  fs.writeFileSync(CITATION, citation)
}

console.log(`Version ${current} -> ${next} (package.json, package-lock.json, CITATION.cff)`)
console.log('Naechste Schritte, in dieser Reihenfolge:')
console.log('  1. Eintrag in CHANGELOG.md anlegen (Aenderung, Datum, Beleg).')
console.log('  2. node factory/tools/inventory.mjs   # INVENTAR.csv auf den Index ziehen')
console.log('  3. npm test                          # Gate vor dem Push')
console.log('  4. Release-Zweig (release/*) oder Tag rc-*; dort prueft version:check Bump und CHANGELOG.')
