#!/usr/bin/env node
// Prueft die Versionsregel im jeweiligen Kontext (Regel: lib/version/rule.mjs).
//
// Anlass: Der alte Check verlangte von jedem Merge einen Patch-Bump gegen
// `HEAD~1`. Zwei parallele Merges mit derselben Zahl machten `main` rot, und
// der Bump selbst war ein Wettlauf. Jetzt gilt:
//   main     — Version darf nicht fallen; gleiche Zahl ist erlaubt.
//   release  — Tag `rc-*` oder Zweig `release/*`: Version muss steigen und im
//              CHANGELOG als "## <version>" stehen.
//   branch   — kein Bump verlangt.
// Der Bump bleibt ein Mensch-/Agentenschritt vor dem Release (`version:bump`).
// Kein Autopush aus der CI, kein Token, keine stille Ausnahme.
//
// Aufruf:
//   node factory/tools/version-check.mjs --base origin/main
//   node factory/tools/version-check.mjs --mode release --base origin/main
//   node factory/tools/version-check.mjs --root /tmp/repo --base HEAD~1
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluateFreeze, evaluateVersion, parseVersion, versionMode } from '../lib/version/rule.mjs'
import { readReleaseState } from '../lib/version/state.mjs'

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

function arg(name) {
  const index = process.argv.indexOf(name)
  return index > -1 ? String(process.argv[index + 1] || '').trim() : ''
}

const ROOT = arg('--root') ? path.resolve(arg('--root')) : HERE

function baseRef() {
  const fromArg = arg('--base')
  if (fromArg) return fromArg
  const fromMerge = String(process.env.CI_MERGE_REQUEST_DIFF_BASE_SHA || '').trim()
  if (fromMerge) return fromMerge
  return 'HEAD~1'
}

function readVersion(file) {
  try {
    return parseVersion(JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8')).version)
  } catch (error) {
    throw new Error(`${file}: ${error.message}`)
  }
}

const context = versionMode({
  tag: String(process.env.CI_COMMIT_TAG || '').trim(),
  branch: String(process.env.CI_COMMIT_BRANCH || '').trim(),
  sourceBranch: String(process.env.CI_MERGE_REQUEST_SOURCE_BRANCH_NAME || '').trim(),
  defaultBranch: String(process.env.CI_DEFAULT_BRANCH || 'main').trim() || 'main',
  forced: arg('--mode') === 'auto' ? '' : arg('--mode'),
})

const base = baseRef()
const current = readVersion('package.json')
let previous
try {
  previous = parseVersion(JSON.parse(
    execFileSync('git', ['-C', ROOT, 'show', `${base}:package.json`], { encoding: 'utf8' }),
  ).version)
} catch (error) {
  // Ohne Basisstand ist die Frage nicht beantwortbar. Das ist ein Fehler am
  // Aufruf (flacher Klon, falsche Basis), kein Grund fuer gruen.
  console.error(`version: Basis ${base} nicht lesbar — ${String(error.message).split('\n')[0]}`)
  console.error('  GIT_DEPTH: "0" setzen, sonst fehlt der Basisstand im Klon.')
  process.exit(1)
}

const citationPath = path.join(ROOT, 'CITATION.cff')
const citationVersion = fs.existsSync(citationPath)
  ? (fs.readFileSync(citationPath, 'utf8').match(/^version: "([^"]+)"$/m) || [])[1]
  : null
const changelogPath = path.join(ROOT, 'CHANGELOG.md')
const changelogVersion = fs.existsSync(changelogPath)
  && new RegExp(`^## ${current.replace(/\./g, '\\.')}(\\s|$)`, 'm').test(fs.readFileSync(changelogPath, 'utf8'))

const verdict = evaluateVersion({
  current,
  base: previous,
  mode: context.mode,
  reason: context.reason,
  files: { lock: readVersion('package-lock.json'), citation: citationVersion },
  changelogVersion,
})

if (!verdict.ok) {
  console.error(verdict.message)
  if (verdict.hint) console.error(`  ${verdict.hint}`)
  process.exit(1)
}

// Zweite Frage: ist die Version ueberhaupt beweglich? `factory/release.json`
// friert sie ein, bis ein Release gepusht wird.
let state = null
try {
  state = readReleaseState(ROOT)
} catch (error) {
  console.error(`version: factory/release.json ist nicht lesbar — ${error.message}`)
  process.exit(1)
}
const freeze = evaluateFreeze({ state, current, mode: context.mode })
if (!freeze.ok) {
  console.error(freeze.message)
  if (freeze.hint) console.error(`  ${freeze.hint}`)
  process.exit(1)
}
console.log(verdict.message)
if (freeze.message) console.log(freeze.message)
