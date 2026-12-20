// Pflichtfaelle fuer das Doku-Zahlen-Gate: Bestandszahlen leben nur im
// erzeugten Marker, datierte Auswertungen halten beobachtete Messwerte fest,
// aktive Markdown-Dateien im ganzen Baum sind im Scope, und ueberholte
// Testbefehle sind in aktiver Doku rot.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes, notOk } from '../helpers/harness.mjs'
import {
  findViolations, isDatedEvaluation, stripMarkers, activeDocs, MARKER_START, MARKER_END,
} from '../../devtools/gates/doku-zahlen.mjs'
import { collectKennzahlen } from '../../devtools/catalog/kennzahlen.mjs'
import { renderMarker } from '../../devtools/catalog/render.mjs'
import { EVENT_TYPES } from '../../factory/core/events.mjs'
import { FAILURE_CODES } from '../../devtools/gates/failure-format.mjs'
import { MISSION_STAGES } from '../../factory/runtime/missions.mjs'
import { STORE_SCHEMA_VERSION } from '../../factory/runtime/store-schema.mjs'
import { MAX_WORKSPACES } from '../../factory/runtime/workspaces.mjs'
import { ARCHIVE_RETENTION_DAYS } from '../../factory/app/client/chat-projects.mjs'
import { HISTORY_RETENTION_DAYS } from '../../factory/evolution/history.mjs'
import { PROMPT_BUDGET_MIN_ROUNDS } from '../../factory/evolution/prompt-budget.mjs'
import { profileLimits } from '../../factory/runtime/effort.mjs'
import { DELEGATION_LIMIT } from '../../factory/core/contract.mjs'
import { PRODUCT_MAX, TOOLING_MAX } from '../../devtools/gates/loc-cap.mjs'
import { EXPECTED_PATH_COUNT } from '../../devtools/migration/register.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const required = [
  'devtools.doku.hand_numbers_rejected',
  'devtools.doku.marker_exempt',
  'devtools.doku.dated_eval_exempt',
  'devtools.doku.stale_rule_rejected',
  'devtools.doku.scope_covers_active_md',
  'devtools.doku.table_and_bound_forms_rejected',
  'devtools.doku.kennzahlen_from_source',
  'devtools.doku.empty_sources_no_fake_zero',
  'devtools.doku.gate_current_green',
]

function countFiles(dir, ext) {
  let count = 0
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) count += countFiles(full, ext)
    else if (entry.name.endsWith(ext)) count += 1
  }
  return count
}

test('devtools.doku.hand_numbers_rejected', () => {
  const found = findViolations('docs/BEISPIEL.md', 'Es gibt 143 Testdateien.\nDer Leitstand hat acht Tabs.\n')
  eq(found.map((entry) => entry.code), ['E_DOKU_ZAHL', 'E_DOKU_ZAHL'])
  eq(found[0].line, 1)
  eq(found[1].line, 2)
  includes(found[0].message, '143 Testdateien')
  includes(found[1].message, 'acht Tabs')
  eq(findViolations('docs/BEISPIEL.md', 'Testdateien: 143\n').map((entry) => entry.code), ['E_DOKU_ZAHL'])
  eq(findViolations('docs/BEISPIEL.md', 'Der Satz umfasst 90 PNG.\n').map((entry) => entry.code), ['E_DOKU_ZAHL'])
})

test('devtools.doku.marker_exempt', () => {
  const text = `Kopf\n${MARKER_START}\n- Testdateien: 143\n- Tabs: 8\n${MARKER_END}\n`
  eq(findViolations('README.md', text), [])
  includes(stripMarkers(text), 'Kopf')
  notOk(stripMarkers(text).includes('143'))
})

test('devtools.doku.dated_eval_exempt', () => {
  ok(isDatedEvaluation('docs/auswertungen/2026-12-20-inventur.md'))
  notOk(isDatedEvaluation('docs/ARCHITEKTUR.md'))
  notOk(isDatedEvaluation('docs/auswertungen/README.md'))
})

test('devtools.doku.stale_rule_rejected', () => {
  const found = findViolations('docs/TESTGATE.md', 'Vor dem Push: `npm run gate:full`\n')
  eq(found.map((entry) => entry.code), ['E_DOKU_REGEL'])
  includes(found[0].message, 'gate:full')
  eq(findViolations('AGENTS.md', 'Die lokale Linie nutzt gate:local.').length, 1)
})

test('devtools.doku.scope_covers_active_md', () => {
  const files = activeDocs(ROOT)
  ok(files.includes('README.md'))
  ok(files.includes('AGENTS.md'))
  ok(files.includes('THIRD-PARTY.md'), 'Wurzel-Doku ausserhalb von docs ist im Scope')
  ok(files.includes('factory/app/public/assets/README.md'), 'Asset-Doku ist im Scope')
  ok(files.includes('factory/skill/output-contract.md'), 'Skill-Doku ist im Scope')
  notOk(files.includes('docs/TESTKATALOG.md'))
  notOk(files.includes('docs/FEHLERINDEX.md'))
  notOk(files.some((rel) => isDatedEvaluation(rel)), 'datierte Auswertungen bleiben aussen vor')
  notOk(files.some((rel) => rel.startsWith('tests/') || rel.startsWith('node_modules/')))
})

test('devtools.doku.table_and_bound_forms_rejected', () => {
  const samples = [
    '| Rollen | 35 |',
    'hoechstens 8 Eintraege',
    'Frist: 30 Tage',
    'Der Lauf nutzt (quick 1, balanced 3, thorough 5).',
    'drei WOFF2-Schriften',
  ]
  for (const sample of samples) {
    const found = findViolations('docs/BEISPIEL.md', `${sample}\n`)
    eq(found.map((entry) => entry.code), ['E_DOKU_ZAHL'], `Muster muss greifen: ${sample}`)
  }
})

test('devtools.doku.kennzahlen_from_source', () => {
  const k = collectKennzahlen(ROOT)
  const providers = JSON.parse(fs.readFileSync(path.join(ROOT, 'factory/providers/index.json'), 'utf8'))
  const caps = ['quick', 'balanced', 'thorough'].map((profile) => profileLimits(profile).maxGenerations)
  eq(k.events, EVENT_TYPES.length, 'Event-Typen werden aus events.mjs gezaehlt')
  eq(k.stages, MISSION_STAGES.length, 'Missionsstufen kommen aus MISSION_STAGES')
  eq(k.errorCodes, Object.keys(FAILURE_CODES).length, 'Fehlercodes werden aus dem Register gezaehlt')
  eq(k.schemaVersion, STORE_SCHEMA_VERSION)
  eq(k.migrationPaths, EXPECTED_PATH_COUNT)
  eq(k.locProduct, PRODUCT_MAX)
  eq(k.locTooling, TOOLING_MAX)
  eq(k.maxWorkspaces, MAX_WORKSPACES)
  eq(k.archiveDays, ARCHIVE_RETENTION_DAYS)
  eq(k.historyDays, HISTORY_RETENTION_DAYS)
  eq(k.budgetRounds, PROMPT_BUDGET_MIN_ROUNDS)
  eq(k.delegationLimit, DELEGATION_LIMIT)
  eq(k.effortCaps, caps.join('/'))
  eq(k.roles, fs.readdirSync(path.join(ROOT, 'factory/roles')).filter((name) => name.endsWith('.txt')).length)
  eq(k.skills, countFiles(path.join(ROOT, 'factory/skill'), '.md'))
  eq(k.png, countFiles(path.join(ROOT, 'factory/app/public/assets'), '.png'))
  eq(k.woff2, countFiles(path.join(ROOT, 'factory/app/public/assets'), '.woff2'))
  eq(k.wav, countFiles(path.join(ROOT, 'factory/app/public/assets'), '.wav'))
  eq(k.providers, providers.length)
  ok(Number.isInteger(k.tabs) && k.tabs > 0, 'Tabs werden aus SideRail.jsx gezaehlt')
  eq(k.shards, 8)
  ok(typeof k.nodePin === 'string' && k.nodePin.length > 0)
  const marker = renderMarker({
    totals: { testFiles: 1, cases: 1, required: 1, manifests: 0, mutants: 0, scopes: 0, productFiles: 1, reachable: 0, exempt: 0, productLines: 1, toolFiles: 1, toolLines: 1, legacyFiles: 0 },
    tests: [{ tier: 'fast' }],
    kennzahlen: k,
  })
  includes(marker, `Event-Typen: ${EVENT_TYPES.length}`)
  includes(marker, `Rollen: ${k.roles}`)
  includes(marker, `Fehlercodes: ${Object.keys(FAILURE_CODES).length}`)
  includes(marker, `LOC-Cap: ${PRODUCT_MAX}/${TOOLING_MAX}`)
  includes(marker, `Effort-Generationen: ${caps.join('/')}`)
})

test('devtools.doku.empty_sources_no_fake_zero', () => {
  const empty = path.join(os.tmpdir(), `factory-kennzahlen-leer-${process.pid}`)
  notOk(fs.existsSync(empty))
  const k = collectKennzahlen(empty)
  for (const key of ['events', 'tabs', 'roles', 'skills', 'providers', 'stages', 'schemaVersion', 'errorCodes', 'migrationPaths', 'shards', 'nodePin', 'locProduct', 'locTooling', 'maxWorkspaces', 'archiveDays', 'historyDays', 'budgetRounds', 'delegationLimit', 'effortCaps', 'png', 'woff2', 'wav']) {
    eq(k[key], null, `fehlende Quelle darf keine stille Null liefern: ${key}`)
  }
})

test('devtools.doku.gate_current_green', () => {
  const run = spawnSync(process.execPath, ['devtools/gates/doku-zahlen.mjs', '--check'], { cwd: ROOT, encoding: 'utf8' })
  eq(run.status, 0, `${run.stdout}\n${run.stderr}`)
  includes(run.stdout, 'DOKU-ZAHLEN GATE gruen')
  const bad = spawnSync(process.execPath, ['devtools/gates/doku-zahlen.mjs', '--nein'], { cwd: ROOT, encoding: 'utf8' })
  eq(bad.status, 2)
  includes(bad.stderr, 'E_DOKU_USAGE')
})
