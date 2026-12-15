#!/usr/bin/env node
// GitLab-Gate aus dem Diff: ein Job je betroffenem Bereich.
//
// Warum ein Generator und keine `rules:changes`-Liste: die Zuordnung
// Pfad -> Bereich -> Suiten existiert schon in `factory/test/scope.mjs`. Eine
// zweite Liste in YAML waere eine zweite Wahrheit, die beim naechsten Modul
// still auseinanderlaeuft. Der Planer liest die eine Wahrheit und schreibt
// genau die Jobs, die dieser Diff braucht.
//
// Ausgabe ist eine Child-Pipeline (`trigger: include: artifact`). Jeder Job
// faehrt `verify.mjs --scope <bereich>`; die Bereiche laufen parallel.
//
// Aufruf:
//   node factory/tools/ci-plan.mjs                     # Diff gegen CI-Basis
//   node factory/tools/ci-plan.mjs --base origin/main
//   node factory/tools/ci-plan.mjs --files a.mjs,b.mjs # ohne Git (Test)
//   node factory/tools/ci-plan.mjs --fast              # nur schnelle Suiten
//   node factory/tools/ci-plan.mjs --out scope.yml
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NATIVE_SUITES } from '../test/suites.mjs'
import { planScope } from '../test/scope.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

// Node 26 wegen `node:sqlite` (Engine: >=24.15). Das Browser-Image passt zur
// gepinnten Playwright-Version; `factory/test/browser-pin.json` nennt sie.
export const NODE_IMAGE = 'node:26-bookworm-slim'
// Node 26 wegen `node:sqlite`. Chromium kommt aus dem Lockfile, damit
// `browser-pin.json` und die Installation dieselbe Version haben; das
// Playwright-Image bringt eine aeltere Node-Version und scheitert an `engines`.
export const BROWSER_IMAGE = 'node:26-bookworm'
// Chromium-Suiten sind ohne Browser ein harter Fehler, kein Skip
// (`runner-gate.mjs`, `skipVerdict`). Diese Bereiche bekommen den Browser.
export const BROWSER_AREAS = Object.freeze(['ui', 'release'])
// Bereiche, deren Suiten absolut laufen muessen (kein Port, kein Nachbar).
export const FAST_SUITES = new Set(NATIVE_SUITES.filter((suite) => suite.fast).map((suite) => suite.key))

export const imageForArea = (area) => (BROWSER_AREAS.includes(area) ? BROWSER_IMAGE : NODE_IMAGE)

const run = (command, args, options = {}) => spawnSync(command, args, { cwd: ROOT, encoding: 'utf8', ...options })

export function gitHas(ref, git = run) {
  if (!ref || /^0+$/.test(ref)) return false
  return git('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).status === 0
}

// Basis in der Reihenfolge, in der GitLab sie liefert. `CI_COMMIT_BEFORE_SHA`
// ist beim ersten Push eine Null-SHA; die ist keine Basis.
export function resolveBase(explicit = '', env = process.env, git = run) {
  const candidates = [
    explicit,
    env.CI_MERGE_REQUEST_DIFF_BASE_SHA,
    env.CI_MERGE_REQUEST_TARGET_BRANCH_SHA,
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

const quote = (value) => `"${String(value).replace(/"/g, '\\"')}"`

export function renderJob(area, { fast = false } = {}) {
  const script = `node factory/test/verify.mjs --scope ${area}${fast ? ' --fast' : ''}`
  const browser = BROWSER_AREAS.includes(area)
  return [
    `scope-${area}:`,
    '  stage: test',
    `  image: ${imageForArea(area)}`,
    '  interruptible: true',
    '  variables:',
    '    FACTORY_TEST_JOBS: "2"',
    '    FACTORY_TEST_YIELD: "0"',
    '  cache:',
    '    key: npm-cache-v1',
    '    paths:',
    '      - .npm/',
    '  before_script:',
    '    - npm ci --prefer-offline --no-audit --no-fund',
    ...(browser ? ['    - npx --no-install playwright-core install --with-deps chromium'] : []),
    '  script:',
    `    - ${quote(script)}`,
    '  timeout: 20m',
    '  retry:',
    '    max: 1',
    '    when:',
    '      - runner_system_failure',
  ].join('\n')
}

export function renderDocsJob() {
  return [
    'scope-docs:',
    '  stage: test',
    `  image: ${NODE_IMAGE}`,
    '  interruptible: true',
    '  cache:',
    '    key: npm-cache-v1',
    '    paths:',
    '      - .npm/',
    '  before_script:',
    '    - npm ci --prefer-offline --no-audit --no-fund',
    '  script:',
    '    - npm run test:docs',
    '  timeout: 10m',
    '  retry:',
    '    max: 1',
    '    when:',
    '      - runner_system_failure',
  ].join('\n')
}

export function renderPipeline(plan, { fast = false } = {}) {
  const areas = [...new Set(plan.areas)].sort()
  const jobs = areas.length
    ? areas.map((area) => renderJob(area, { fast }))
    : [renderDocsJob()]
  return [
    '# Erzeugt von factory/tools/ci-plan.mjs. Nicht von Hand bearbeiten.',
    `# Bereiche: ${areas.join(', ') || 'keine (Doku)'} · Suiten: ${plan.suites.length}${fast ? ' · nur schnelle Suiten' : ''}`,
    // GitLab-Bug: Eine Child-Pipeline aus einem MR-Parent erbt `merge_request`
    // und damit das implizite `only: [branches, tags]`; ohne Workflow-Regel
    // faellt jeder Job heraus und die Pipeline wird nie erzeugt. Die Regel
    // entfernt das implizite `only` (siehe gitlab-org/gitlab#594093).
    'workflow:',
    '  rules:',
    '    - if: \'$CI_PIPELINE_SOURCE == "parent_pipeline"\'',
    'stages:',
    '  - test',
    '',
    jobs.join('\n\n'),
    '',
  ].join('\n')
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
  const yaml = renderPipeline(plan, { fast })
  if (out) fs.writeFileSync(out, yaml, 'utf8')
  else process.stdout.write(yaml)
  console.error(`CI-PLAN  basis=${base || '--files'} bereiche=${plan.areas.join(',') || 'keine'} suiten=${plan.suites.length}${fast ? ' fast' : ''}${argv.includes('--dependents') ? ' dependents' : ''}`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
