// Pflichtfaelle fuer die Developer-Gates: Geheimnis-Schutz im Index,
// CI-Abdeckung des Arbeitsbranches, Hook-Pfade und leere Legacy-Sperre.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { secretStaged, secretHits } from '../../devtools/gates/commit-gate.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

export const required = [
  'devtools.secret.env_blocked',
  'devtools.secret.env_local_blocked',
  'devtools.secret.keys_blocked',
  'devtools.secret.factory_env_blocked',
  'devtools.secret.secrets_dir_blocked',
  'devtools.secret.example_allowed',
  'devtools.secret.normal_allowed',
  'devtools.secret.hits_listed',
  'devtools.ci.branch_present',
  'devtools.ci.stale_branch_absent',
  'devtools.ci.no_bypass',
  'devtools.ci.full_steps',
  'devtools.ci.catalog_and_parity',
  'devtools.ci.watcher_issues',
  'devtools.ci.cache_after_full_green',
  'devtools.hooks.devtools_paths',
  'devtools.hooks.no_legacy_paths',
  'devtools.loc.legacy_empty',
  'devtools.legacy.removed',
]

test('devtools.secret.env_blocked', () => {
  eq(secretStaged(['.env']), true)
})

test('devtools.secret.env_local_blocked', () => {
  eq(secretStaged(['factory/.env.local']), true)
  eq(secretStaged(['config/.env.production']), true)
})

test('devtools.secret.keys_blocked', () => {
  eq(secretStaged(['factory/keys.env']), true)
})

test('devtools.secret.factory_env_blocked', () => {
  eq(secretStaged(['factory/.env']), true)
  eq(secretStaged(['factory/.env.production']), true)
  eq(secretStaged(['tief/a/.env']), true)
})

test('devtools.secret.secrets_dir_blocked', () => {
  eq(secretStaged(['factory/secrets/token.txt']), true)
})

test('devtools.secret.example_allowed', () => {
  eq(secretStaged(['.env.example']), false)
  eq(secretStaged(['factory/keys.example']), false)
})

test('devtools.secret.normal_allowed', () => {
  eq(secretStaged(['factory/core/keys.mjs', 'tests/core/keys.test.mjs']), false)
  eq(secretStaged([]), false)
})

test('devtools.secret.hits_listed', () => {
  const hits = secretHits(['.env', 'factory/core/config.mjs', 'factory/secrets/a.txt'])
  eq(hits, ['.env', 'factory/secrets/a.txt'])
})

test('devtools.ci.branch_present', () => {
  const ci = read('.github/workflows/ci.yml')
  ok(/push:[\s\S]*?branches:\s*\[[^\]]*sammel[^\]]*\]/.test(ci), 'sammel fehlt')
  ok(/branches:\s*\[[^\]]*main[^\]]*\]/.test(ci), 'main fehlt')
  ok(/pull_request:/.test(ci), 'pull_request fehlt')
  ok(/workflow_dispatch:/.test(ci), 'workflow_dispatch fehlt')
})

test('devtools.ci.stale_branch_absent', () => {
  const ci = read('.github/workflows/ci.yml')
  notOk(ci.includes('mobile-rebuild-clean'), 'mobile-rebuild-clean ist Altlast und darf nicht im CI stehen')
})

test('devtools.ci.no_bypass', () => {
  const ci = read('.github/workflows/ci.yml')
  const code = ci.split('\n').filter((line) => !line.trim().startsWith('#')).join('\n')
  notOk(code.includes('|| true'), '|| true ist ein stiller Ausweg')
  notOk(/continue-on-error:\s*true/.test(code), 'continue-on-error ist ein stiller Ausweg')
})

test('devtools.ci.full_steps', () => {
  const ci = read('.github/workflows/ci.yml')
  for (const step of ['npm ci', 'npm test', 'npm run gate:migration', 'npm run gate:loc', 'npm run gate:errors', 'npm run gate:mutation', 'npm run build:ui']) {
    includes(ci, step)
  }
})

test('devtools.ci.catalog_and_parity', () => {
  const ci = read('.github/workflows/ci.yml')
  for (const needle of [
    'npm run gate:catalog', 'windows-latest', 'ubuntu-latest', '--shard ${{ matrix.shard }}/8',
    'mutation-aggregate.mjs',
    "cancel-in-progress: ${{ github.event_name == 'pull_request' }}",
  ]) includes(ci, needle)
  notOk(/^\s{2}e2e:/m.test(ci), 'E2E-Job darf nicht im CI stehen')
  notOk(/playwright|npm run e2e/i.test(ci), 'Playwright/E2E-Skripte duerfen nicht im CI stehen')
  const pkg = JSON.parse(read('package.json'))
  notOk(Object.keys(pkg.scripts).some((key) => key.startsWith('e2e')), 'keine e2e-Skripte in package.json')
  notOk(Boolean(pkg.devDependencies?.['@playwright/test']), 'Playwright-Abhaengigkeit entfernt')
  notOk(fs.existsSync(path.join(ROOT, 'devtools', 'e2e')), 'devtools/e2e darf nicht zurueckkehren')
  includes(pkg.scripts.gate, 'test:changed')
  notOk(pkg.scripts.gate.includes('mutation'), 'schnelles Gate enthaelt kein Mutations-Gate')
  includes(pkg.scripts['gate:full'], 'npm test')
  includes(pkg.scripts['gate:full'], 'gate:errors')
  includes(pkg.scripts['gate:full'], 'gate:mutation')
  includes(pkg.scripts['docs:write'], 'catalog-gate.mjs --write')
  includes(pkg.scripts['docs:write'], 'error-index.mjs --write')
  includes(ci, 'test-cache-${{ matrix.os }}')
  includes(ci, 'merge-test-cache.mjs')
  includes(ci, 'contents: write')
})

test('devtools.ci.cache_after_full_green', () => {
  const ci = read('.github/workflows/ci.yml')
  includes(ci, 'needs: [quick, mutation, aggregate]')
  includes(ci, "needs.quick.result == 'success'")
  includes(ci, "needs.mutation.result == 'success'")
  includes(ci, "needs.aggregate.result == 'success'")
  includes(ci, 'node devtools/gates/message-gate.mjs --file /tmp/cache-message.txt')
  includes(ci, 'FACTORY_TEST_CACHE_FILE: tests/.cache/test-cache.json')
  includes(ci, 'include-hidden-files: true')
  includes(ci, "github.event_name == 'push' && github.ref == 'refs/heads/sammel'")
  ok(/\n  mutation:\n[\s\S]*?\n    needs: quick\n/.test(ci), 'Mutation muss auf die schnelle Linie warten')
  const pkg = JSON.parse(read('package.json'))
  includes(pkg.scripts.gate, 'test:changed')
  notOk(pkg.scripts.gate.includes('gate:mutation'), 'lokales Gate enthaelt kein Mutations-Gate')
})

test('devtools.ci.watcher_issues', () => {
  const watch = read('.github/workflows/watch.yml')
  for (const needle of ['workflow_run:', 'issues: write', "head_branch == 'sammel'", "head_branch == 'main'", 'gh issue create', 'gh issue close']) {
    includes(watch, needle)
  }
  notOk(watch.includes('pull_request_target'), 'kein pull_request_target im Waechter')
})

test('devtools.hooks.devtools_paths', () => {
  for (const file of ['.githooks/pre-commit', '.githooks/pre-push', '.githooks/commit-msg']) {
    includes(read(file), 'devtools/')
  }
})

test('devtools.hooks.no_legacy_paths', () => {
  for (const file of ['.githooks/pre-commit', '.githooks/pre-push', '.githooks/commit-msg']) {
    notOk(read(file).includes('factory/tools/'), `${file} zeigt noch auf legacy factory/tools`)
  }
})

test('devtools.loc.legacy_empty', () => {
  const legacy = JSON.parse(read('devtools/legacy-loc.json'))
  eq(Object.keys(legacy).length, 0)
})

test('devtools.legacy.removed', () => {
  for (const rel of ['factory/lib', 'factory/server', 'factory/web', 'factory/shared', 'factory/ui']) {
    eq(fs.existsSync(path.join(ROOT, rel)), false, `${rel} muss geloescht sein`)
  }
})
