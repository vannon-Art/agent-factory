#!/usr/bin/env node
// Release einfrieren und auftauen — der einzige Weg, die Version zu bewegen.
//
// Anlass: die Version stand auf `1.0.0` und wanderte mit jedem Merge weiter.
// Das Projekt ist Pre-Release `0.0.1-alpha`. Bis ein Release ausdruecklich
// gepusht wird, bleibt die Zahl stehen; danach laeuft der interne Stand ab dem
// naechsten Patch hoch.
//
//   node factory/tools/release-state.mjs                    # Stand zeigen
//   node factory/tools/release-state.mjs --freeze 0.0.1-alpha   # einfrieren
//   node factory/tools/release-state.mjs --thaw             # "Release pushen"
//
// `--thaw` schreibt auch die drei Versionsdateien, damit Zustand und Stand nie
// auseinanderlaufen. `--freeze` schreibt nur den Zustand; die Dateien prueft
// `version:check` gegen den eingefrorenen Wert.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { compareVersions, parseVersion } from '../lib/version/rule.mjs'
import { nextInternal, readReleaseState, writeReleaseState } from '../lib/version/state.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const PKG = path.join(ROOT, 'package.json')
const LOCK = path.join(ROOT, 'package-lock.json')
const CITATION = path.join(ROOT, 'CITATION.cff')

const arg = (name) => {
  const index = process.argv.indexOf(name)
  return index > -1 ? String(process.argv[index + 1] || '').trim() : ''
}

function currentVersion() {
  return JSON.parse(fs.readFileSync(PKG, 'utf8')).version
}

// Drei Dateien tragen dieselbe Zahl. Bleibt eine zurueck, widerspricht sich der
// Stand, und `version:check` wird rot.
function writeVersionFiles(version) {
  parseVersion(version)
  const pkg = JSON.parse(fs.readFileSync(PKG, 'utf8'))
  pkg.version = version
  fs.writeFileSync(PKG, `${JSON.stringify(pkg, null, 2)}\n`)
  const lock = JSON.parse(fs.readFileSync(LOCK, 'utf8'))
  lock.version = version
  if (lock.packages && lock.packages['']) lock.packages[''].version = version
  fs.writeFileSync(LOCK, `${JSON.stringify(lock, null, 2)}\n`)
  if (fs.existsSync(CITATION)) {
    const citation = fs.readFileSync(CITATION, 'utf8')
      .replace(/^version: "[^"]*"$/m, `version: "${version}"`)
    fs.writeFileSync(CITATION, citation)
  }
}

function freeze(version) {
  const state = writeReleaseState(ROOT, { released: version, thawed: false, internal: null })
  console.log(`RELEASE eingefroren auf ${state.released} — kein Bump bis "wir pushen den release".`)
}

function thaw() {
  const state = readReleaseState(ROOT)
  if (!state) {
    console.error('RELEASE: kein factory/release.json — erst `--freeze <version>` ausfuehren.')
    process.exit(2)
  }
  const internal = nextInternal(state.released)
  if (compareVersions(currentVersion(), state.released) <= 0) writeVersionFiles(internal)
  writeReleaseState(ROOT, { released: state.released, thawed: true, internal })
  console.log(`RELEASE ${state.released} aufgetaut — interner Stand ${internal}; Bump laeuft bis zum naechsten Release.`)
  console.log('Nach dem Release: node factory/tools/release-state.mjs --freeze <neuer Stand>')
}

function status() {
  const state = readReleaseState(ROOT)
  const current = currentVersion()
  if (!state) {
    console.log(`RELEASE ohne Zustand — version ${current}. Einfrieren: --freeze ${current}`)
    return
  }
  const mode = state.thawed ? 'aufgetaut' : 'eingefroren'
  console.log(`RELEASE ${state.released} (${mode}) — version ${current}`)
  if (state.thawed) {
    console.log(`  interner Stand ${state.internal}; Bump bis zum naechsten Release.`)
    if (compareVersions(current, state.released) <= 0) {
      console.error('  Befund: der interne Stand liegt nicht ueber dem Release.')
      process.exitCode = 1
    }
  } else if (current !== state.released) {
    console.error(`  Befund: die Version muss ${state.released} bleiben.`)
    process.exitCode = 1
  }
}

if (arg('--freeze')) freeze(arg('--freeze'))
else if (process.argv.includes('--thaw')) thaw()
else if (process.argv.includes('--json')) {
  const state = readReleaseState(ROOT)
  console.log(JSON.stringify({ state, version: currentVersion() }, null, 2))
} else status()
