#!/usr/bin/env node
// GitHub-Gate aus dem Diff: eine Matrix-Zeile je betroffenem Bereich.
//
// Warum ein Generator und keine `paths:`-Liste im Workflow: die Zuordnung
// Pfad -> Bereich -> Suiten existiert schon in `factory/test/scope.mjs`. Eine
// zweite Liste in YAML waere eine zweite Wahrheit, die beim naechsten Modul
// still auseinanderlaeuft. Der Planer liest die eine Wahrheit und schreibt
// genau die Matrix-Zeilen, die dieser Diff braucht.
//
// Ausgabe ist ein GitHub-Actions-Matrix-Fragment (JSON). Jeder Eintrag
// faehrt `verify.mjs --scope <bereich>`; die Bereiche laufen parallel.
// Der Workflow `.github/workflows/ci.yml` (Job `scope`) konsumiert die
// Matrix; ohne Aenderungen faehrt er nur den Doku-Job (Gate 0).
//
// Aufruf:
//   node factory/tools/ci-plan.mjs                     # Diff gegen CI-Basis
//   node factory/tools/ci-plan.mjs --base origin/main
//   node factory/tools/ci-plan.mjs --files a.mjs,b.mjs # ohne Git (Test)
//   node factory/tools/ci-plan.mjs --fast              # nur schnelle Suiten
//   node factory/tools/ci-plan.mjs --out scope.json
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NATIVE_SUITES } from '../test/suites.mjs'
import { planScope } from '../test/scope.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

// Node 24 ist die eine Wahrheit (`engines >=24.15.0` in package.json; die
// GitHub-CI faehrt `node-version: '24'`). `node:sqlite` laeuft darauf.
// Chromium kommt aus dem Lockfile/Pin (`browser-pin.json`), damit
// Installation und gepinnte Version dieselbe sind.
export const NODE_VERSION = '24'
// Chromium-Suiten sind ohne Browser ein harter Fehler, kein Skip
// (`runner-gate.mjs`, `skipVerdict`). Diese Bereiche bekommen den Browser.
export const BROWSER_AREAS = Object.freeze(['ui', 'release'])
// Bereiche, deren Suiten absolut laufen muessen (kein Port, kein Nachbar).
export const FAST_SUITES = new Set(NATIVE_SUITES.filter((suite) => suite.fast).map((suite) => suite.key))

const run = (command, args, options = {}) => spawnSync(command, args, { cwd: ROOT, encoding: 'utf8', ...options })

export function gitHas(ref, git = run) {
  if (!ref || /^0+$/.test(ref)) return false
  return git('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).status === 0
}

// Basis in der Reihenfolge, in der GitHub sie liefert. `github.event.before`
// ist beim ersten Push eine Null-SHA; die ist keine Basis.
export function resolveBase(explicit = '', env = process.env, git = run) {
  const candidates = [
    explicit,
    env.GITHUB_BASE_REF ? `origin/${env.GITHUB_BASE_REF}` : '',
    env.GITHUB_EVENT_BEFORE_SHA,
    env.CI_COMMIT_BEFORE_SHA,
    'origin/main',
    'HEAD~1',
  ].filter(Boolean)
  for (const candidate of candidates) {
    if (gitHas(candidate, git)) return candidate
  }
  return ''
}

// Verfolgte Aenderungen plus neue, noch nicht hinzugefuegte Dateien. Ohne den
// zweiten Teil waere eine neue Datei unsichtbar und ihr Bereich liefe nie.
export function changedFiles(base, git = run) {
  const tracked = git('git', ['diff', '--name-only', base, '--'])
  if (tracked.status !== 0) return []
  const untracked = git('git', ['ls-files', '--others', '--exclude-standard', '--'])
  const lines = [tracked.stdout || '', untracked.status === 0 ? untracked.stdout || '' : '']
    .join('\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  return [...new Set(lines)]
}

// Reine Funktion: Dateien rein, Plan raus. Der Test ruft sie ohne Git.
//
// `includeDependents` ist hier standardmaessig **aus**: der Import-Graph zieht
// ueber zentrale Module fast den ganzen Baum in den Plan (eine Router-Aenderung
// ergab 83 Suiten in 8 Bereichen). Fuer den MR-Gate ist der direkte Bereich die
// richtige Naehe; wer den Graph will, sagt es mit `--dependents`.
export function planFor(files = [], { fast = false, includeDependents = false } = {}) {
  const plan = planScope({ files, root: ROOT, includeDependents })
  let suites = plan.suites
  if (fast) suites = suites.filter((key) => FAST_SUITES.has(key))
  return { ...plan, suites, files: [...files] }
}

// Eine Matrix-Zeile je Bereich. `command` ist der Verify-Aufruf des
// Bereichs; `browser` sagt dem Workflow, ob Chromium noetig ist.
export function renderJob(area, { fast = false } = {}) {
  return {
    area,
    command: `node factory/test/verify.mjs --scope ${area}${fast ? ' --fast' : ''}`,
    browser: BROWSER_AREAS.includes(area),
    node: NODE_VERSION,
  }
}

// Ohne Aenderungen (oder nur Doku) faehrt der Plan nur Gate 0.
export function renderDocsJob() {
  return { area: 'docs', command: 'npm run test:docs', browser: false, node: NODE_VERSION }
}

// GitHub-Matrix als JSON: `{"include":[{area,command,browser,node}, ...]}`.
// Der Workflow `.github/workflows/ci.yml` (Job `scope`) liest genau diese
// Form; ein leerer Plan wird zum Doku-Job, damit Gate 0 nie still ausfaellt.
export function renderPipeline(plan, { fast = false } = {}) {
  const areas = [...new Set(plan.areas)].sort()
  const include = areas.length
    ? areas.map((area) => renderJob(area, { fast }))
    : [renderDocsJob()]
  return JSON.stringify({ include }, null, 2) + '\n'
}

function argValue(argv, name, fallback = '') {
  const inline = argv.find((arg) => arg.startsWith(`${name}=`))
  if (inline) return inline.slice(name.length + 1)
  const at = argv.indexOf(name)
  return at !== -1 && argv[at + 1] && !argv[at + 1].startsWith('--') ? argv[at + 1] : fallback
}

function main() {
  const argv = process.argv.slice(2)
  // Standard ist der schnelle Bereichslauf. `--full` faehrt alle Suiten des
  // Bereichs; `--dependents` nimmt den Import-Graph dazu.
  const fast = !argv.includes('--full')
  const listed = argValue(argv, '--files', '')
  const out = argValue(argv, '--out', '')
  const explicitBase = argValue(argv, '--base', '')

  let files
  let base = ''
  if (listed) {
    files = listed.split(',').map((file) => file.trim()).filter(Boolean)
  } else {
    base = resolveBase(explicitBase)
    if (!base) {
      console.error('Keine Vergleichsbasis gefunden: --base <ref> setzen (kein origin/main, kein HEAD~1).')
      process.exit(1)
    }
    files = changedFiles(base)
    if (!files.length) {
      console.log(`CI-PLAN  keine Aenderungen gegen ${base} — ein Doku-Job (Gate 0).`)
    }
  }

  const plan = planFor(files, { fast, includeDependents: argv.includes('--dependents') })
  if (plan.unknown.length) {
    console.error(`Datei ohne Bereich: ${plan.unknown.join(', ')} — Bereich in factory/test/scope.mjs ergaenzen.`)
    process.exit(1)
  }
  const matrix = renderPipeline(plan, { fast })
  if (out) fs.writeFileSync(out, matrix, 'utf8')
  else process.stdout.write(matrix)
  console.error(`CI-PLAN  basis=${base || '--files'} bereiche=${plan.areas.join(',') || 'keine'} suiten=${plan.suites.length}${fast ? ' fast' : ''}${argv.includes('--dependents') ? ' dependents' : ''}`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
