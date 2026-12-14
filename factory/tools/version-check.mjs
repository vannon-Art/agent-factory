#!/usr/bin/env node
// Prueft, dass die Version im Merge-Pfad wirklich gestiegen ist.
//
// Der Bump selbst passiert lokal (`npm run version:bump`), weil es fuer einen
// CI-Push ein Token braucht, das dieses Projekt nie hatte. Dieser Job ist die
// Gegenprobe: er vergleicht die Version mit dem Basisstand und faellt rot,
// wenn sie gleich geblieben ist. Kein stiller Skip, kein Autopush.
//
// Aufruf:
//   node factory/tools/version-check.mjs --base origin/main
//   node factory/tools/version-check.mjs            # Basis aus CI oder HEAD~1
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SEMVER = /^\d+\.\d+\.\d+$/

function arg(name) {
  const index = process.argv.indexOf(name)
  return index > -1 ? String(process.argv[index + 1] || '').trim() : ''
}

function baseRef() {
  const fromArg = arg('--base')
  if (fromArg) return fromArg
  const fromMerge = String(process.env.CI_MERGE_REQUEST_DIFF_BASE_SHA || '').trim()
  if (fromMerge) return fromMerge
  return 'HEAD~1'
}

function versionOf(text, source) {
  try {
    const version = String(JSON.parse(text).version || '')
    if (!SEMVER.test(version)) throw new Error(`"${version}" ist kein x.y.z`)
    return version
  } catch (error) {
    throw new Error(`${source}: ${error.message}`)
  }
}

function compare(a, b) {
  const left = a.split('.').map(Number)
  const right = b.split('.').map(Number)
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1
  }
  return 0
}

const base = baseRef()
const currentFile = path.join(ROOT, 'package.json')
const current = versionOf(fs.readFileSync(currentFile, 'utf8'), 'package.json')
let previous
try {
  previous = versionOf(
    execFileSync('git', ['show', `${base}:package.json`], { cwd: ROOT, encoding: 'utf8' }),
    `${base}:package.json`,
  )
} catch (error) {
  // Ohne Basisstand ist die Frage nicht beantwortbar. Das ist ein Fehler am
  // Aufruf (flacher Klon, falsche Basis), kein Grund fuer gruen.
  console.error(`version: Basis ${base} nicht lesbar — ${String(error.message).split('\n')[0]}`)
  console.error('  GIT_DEPTH: "0" setzen, sonst fehlt der Basisstand im Klon.')
  process.exit(1)
}

// Dieselbe Zahl muss in allen drei Dateien stehen, sonst widerspricht sich der
// Stand und der naechste Leser glaubt der falschen.
const lockVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8')).version
const citationPath = path.join(ROOT, 'CITATION.cff')
const citationVersion = fs.existsSync(citationPath)
  ? (fs.readFileSync(citationPath, 'utf8').match(/^version: "([^"]+)"$/m) || [])[1]
  : null
const mismatched = [
  lockVersion !== current ? `package-lock.json=${lockVersion}` : '',
  citationVersion && citationVersion !== current ? `CITATION.cff=${citationVersion}` : '',
].filter(Boolean)

if (mismatched.length) {
  console.error(`version: package.json=${current}, aber ${mismatched.join(', ')}`)
  console.error('  node factory/tools/version-bump.mjs schreibt alle drei Dateien zusammen.')
  process.exit(1)
}

if (compare(current, previous) <= 0) {
  console.error(`version: ${current} ist nicht groesser als ${previous} (Basis ${base}).`)
  console.error('  node factory/tools/version-bump.mjs   # dann CHANGELOG-Eintrag und Commit')
  process.exit(1)
}

console.log(`version: ${previous} -> ${current} (Basis ${base}) — Bump belegt.`)
