// Pflichtfaelle fuer Konfiguration: Defaults, Datei, Autonomie, Fehlerbilder.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, throws, includes } from '../helpers/harness.mjs'
import {
  AUTONOMY_LEVELS,
  CONFIG_DEFAULTS,
  autonomyPolicy,
  configFilePath,
  loadConfig,
  validateConfig,
} from '../../factory/core/config.mjs'

export const required = [
  'core.config.defaults_without_file',
  'core.config.reads_file',
  'core.config.autonomy_default_two',
  'core.config.autonomy_policy',
  'core.config.broken_json_named',
  'core.config.invalid_port_rejected',
  'core.config.invalid_workers_rejected',
  'core.config.invalid_autonomy_rejected',
  'core.config.run_effort_validated',
  'core.config.budget_validated',
  'core.config.path_override',
  'core.config.repo_config_active_keys_only',
  'core.config.check_allowlists_validated',
]

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'factory-config-'))
}

function writeConfig(dir, value) {
  const file = path.join(dir, 'config.json')
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value))
  return file
}

test('core.config.defaults_without_file', () => {
  const dir = tempDir()
  const config = loadConfig({ file: path.join(dir, 'fehlt.json') })
  eq(config.port, 7717)
  eq(config.host, '127.0.0.1')
  eq(config.workers, 3)
  eq(config.autonomy, 2)
  eq(config.maxSteps, 6)
  eq(config.heartbeatMs, 30000)
  eq(config.budgets, { turnTokens: 0, requestTimeoutMs: 120000 })
  eq(config.runEffort, 'balanced')
  eq(CONFIG_DEFAULTS.autonomy, 2)
  eq(CONFIG_DEFAULTS.runEffort, 'balanced')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('core.config.reads_file', () => {
  const dir = tempDir()
  const file = writeConfig(dir, {
    port: 8123,
    host: '127.0.0.1',
    workers: 5,
    maxSteps: 9,
    heartbeatMs: 5000,
    autonomy: 3,
    runEffort: 'thorough',
    budgets: { turnTokens: 9000, requestTimeoutMs: 60000 },
    unbekannt: 'wird ignoriert',
  })
  const config = loadConfig({ file })
  eq(config.port, 8123)
  eq(config.workers, 5)
  eq(config.maxSteps, 9)
  eq(config.heartbeatMs, 5000)
  eq(config.autonomy, 3)
  eq(config.runEffort, 'thorough')
  eq(config.budgets, { turnTokens: 9000, requestTimeoutMs: 60000 })
  eq(config.unbekannt, undefined)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('core.config.autonomy_default_two', () => {
  const dir = tempDir()
  const file = writeConfig(dir, {})
  const config = loadConfig({ file })
  eq(config.autonomy, 2)
  eq(autonomyPolicy(config.autonomy).automatic, true)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('core.config.autonomy_policy', () => {
  eq(AUTONOMY_LEVELS[1].automatic, false)
  eq(AUTONOMY_LEVELS[2].automatic, true)
  eq(AUTONOMY_LEVELS[3].fusion, true)
  eq(autonomyPolicy('2').level, 2)
  throws(() => autonomyPolicy(9), /autonomy/i)
  throws(() => autonomyPolicy('x'), /autonomy/i)
})

test('core.config.broken_json_named', () => {
  const dir = tempDir()
  const file = writeConfig(dir, '{ kaputt')
  const error = throws(() => loadConfig({ file }), /JSON/)
  includes(error.message, file)
  const wrongType = writeConfig(dir, '[1,2,3]')
  throws(() => loadConfig({ file: wrongType }), /Objekt/)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('core.config.invalid_port_rejected', () => {
  throws(() => validateConfig({ port: 'abc' }), /port/)
  throws(() => validateConfig({ port: 70000 }), /port/)
  throws(() => validateConfig({ port: 1.5 }), /port/)
  eq(validateConfig({ port: 7717 }).port, 7717)
})

test('core.config.invalid_workers_rejected', () => {
  throws(() => validateConfig({ workers: 0 }), /workers/)
  throws(() => validateConfig({ workers: 99 }), /workers/)
  throws(() => validateConfig({ workers: '3' }), /workers/)
  eq(validateConfig({ workers: 1 }).workers, 1)
})

test('core.config.invalid_autonomy_rejected', () => {
  throws(() => validateConfig({ autonomy: 9 }), /autonomy/)
  throws(() => validateConfig({ autonomy: 'manuell' }), /autonomy/)
  eq(validateConfig({ autonomy: 1 }).autonomy, 1)
})

test('core.config.run_effort_validated', () => {
  eq(CONFIG_DEFAULTS.runEffort, 'balanced')
  eq(validateConfig({}).runEffort, 'balanced')
  eq(validateConfig({ runEffort: ' AUTO ' }).runEffort, 'auto')
  eq(validateConfig({ runEffort: 'quick' }).runEffort, 'quick')
  eq(validateConfig({ runEffort: 'thorough' }).runEffort, 'thorough')
  throws(() => validateConfig({ runEffort: 'turbo' }), /runEffort/)
  throws(() => validateConfig({ runEffort: 3 }), /runEffort/)
  throws(() => validateConfig({ runEffort: '' }), /runEffort/)
})

test('core.config.budget_validated', () => {
  throws(() => validateConfig({ budgets: { turnTokens: -1 } }), /turnTokens/)
  throws(() => validateConfig({ budgets: { requestTimeoutMs: 10 } }), /requestTimeoutMs/)
  throws(() => validateConfig({ budgets: 'viel' }), /budgets/)
  eq(validateConfig({ requestTimeoutMs: 45000 }).budgets.requestTimeoutMs, 45000)
  eq(validateConfig({ budgets: { turnTokens: 0 } }).budgets.turnTokens, 0)
})

test('core.config.path_override', () => {
  // Echter Host-Root statt POSIX-Literal: sonst laufen join und resolve unter Windows auseinander.
  const root = os.tmpdir()
  eq(configFilePath({ env: {}, root }), path.join(root, 'factory', 'config.json'))
  eq(configFilePath({ env: { FACTORY_CONFIG_FILE: 'x/c.json' }, root }), path.resolve(root, 'x/c.json'))
  const abs = path.join(os.tmpdir(), 'c.json')
  eq(configFilePath({ env: { FACTORY_CONFIG_FILE: abs }, root }), abs)
})

// Die echte Repo-Konfiguration traegt nur Felder, die validateConfig liest.
// Tote Altfelder sind Ballast und wuerden Fehler beim Lesen verschleiern.
test('core.config.repo_config_active_keys_only', () => {
  const file = fileURLToPath(new URL('../../factory/config.json', import.meta.url))
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  eq(Object.keys(raw).sort(), [
    'autonomy',
    'heartbeatMs',
    'host',
    'maxSteps',
    'port',
    'requestTimeoutMs',
    'runEffort',
    'workers',
  ])
  ok(!('optimization' in raw))
  ok(!('batch' in raw))
  const effective = loadConfig({ file })
  eq(effective, {
    port: 7717,
    host: '127.0.0.1',
    workers: 3,
    maxSteps: 6,
    heartbeatMs: 30000,
    autonomy: 2,
    runEffort: 'auto',
    budgets: { turnTokens: 0, requestTimeoutMs: 120000 },
  })
})

test('core.config.check_allowlists_validated', () => {
  const config = validateConfig({
    checkWhitelist: [' tests/cli-test.mjs '], checkScripts: ['test', 'test:unit'], evidenceDir: ' evidence ',
  })
  eq(config.checkWhitelist, ['tests/cli-test.mjs'])
  eq(config.checkScripts, ['test', 'test:unit'])
  eq(config.evidenceDir, 'evidence')
  eq(validateConfig({}).checkScripts, undefined)
  const scripts = throws(() => validateConfig({ checkScripts: 'test' }), /checkScripts/)
  eq(scripts.field, 'checkScripts')
  const empty = throws(() => validateConfig({ checkScripts: ['test', ' '] }), /checkScripts/)
  eq(empty.field, 'checkScripts')
  const dir = throws(() => validateConfig({ evidenceDir: '' }), /evidenceDir/)
  eq(dir.field, 'evidenceDir')
})
