// Pflichtfaelle fuer das lokale .factory-Zuhause: Layout, Env-Override,
// Bootstrap-Ordner, einmaliger Alt-Daten-Umzug ohne Ueberschreiben und die
// Key-Datei im Zuhause.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import {
  DEFAULT_FACTORY_HOME,
  FACTORY_HOME_ENV,
  ensureFactoryHome,
  migrateLegacyFactoryHome,
  resolveFactoryHome,
} from '../../factory/core/factory-home.mjs'
import { keysFilePath, getKeyValues, keyMeta } from '../../factory/core/keys.mjs'

export const required = [
  'core.factory_home.resolve_default',
  'core.factory_home.env_override',
  'core.factory_home.ensure_creates_layout',
  'core.factory_home.legacy_copy_once',
  'core.factory_home.keys_lookup_order',
  'core.factory_home.home_dotenv_fallback',
  'core.factory_home.ensure_reuses_layout',
]

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'factory-home-'))

test('core.factory_home.resolve_default', () => {
  const root = tmp()
  try {
    const layout = resolveFactoryHome({ root, env: {} })
    eq(DEFAULT_FACTORY_HOME, '.factory')
    eq(layout.home, path.join(root, '.factory'))
    eq(layout.dataDir, path.join(root, '.factory', 'data'))
    eq(layout.registryFile, path.join(root, '.factory', 'data', 'registry.db'))
    eq(layout.workspacesDir, path.join(root, '.factory', 'workspaces'))
    eq(layout.defaultWorkspaceDir, path.join(root, '.factory', 'workspaces', 'default'))
    eq(layout.targetsDir, path.join(root, '.factory', 'targets'))
    eq(layout.defaultTargetDir, path.join(root, '.factory', 'targets', 'default'))
    eq(layout.keysFile, path.join(root, '.factory', 'keys.env'))
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('core.factory_home.env_override', () => {
  const root = tmp()
  try {
    eq(resolveFactoryHome({ root, env: { [FACTORY_HOME_ENV]: 'eigen/heim' } }).home, path.join(root, 'eigen', 'heim'))
    const abs = path.join(root, 'absolut')
    eq(resolveFactoryHome({ root, env: { [FACTORY_HOME_ENV]: abs } }).home, abs)
    eq(resolveFactoryHome({ root, env: { [FACTORY_HOME_ENV]: '   ' } }).home, path.join(root, '.factory'))
    eq(resolveFactoryHome({ root }).home, path.join(root, '.factory'))
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('core.factory_home.ensure_creates_layout', () => {
  const root = tmp()
  try {
    const layout = ensureFactoryHome({ root, env: {} })
    for (const dir of [layout.dataDir, layout.storesDir, layout.workspacesDir, layout.defaultWorkspaceDir, layout.targetsDir, layout.defaultTargetDir]) {
      ok(fs.statSync(dir).isDirectory(), `Ordner fehlt: ${dir}`)
    }
    ok(fs.statSync(layout.home).isDirectory())
    notOk(fs.existsSync(layout.keysFile), 'Keys-Datei wird nicht angelegt')
    // Idempotent: ein zweiter Lauf wirft nicht und behaelt Dateien.
    fs.writeFileSync(path.join(layout.defaultWorkspaceDir, 'app.txt'), 'da\n')
    ensureFactoryHome({ root, env: {} })
    eq(fs.readFileSync(path.join(layout.defaultWorkspaceDir, 'app.txt'), 'utf8'), 'da\n')
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('core.factory_home.ensure_reuses_layout', () => {
  const base = tmp()
  try {
    const root = path.join(base, 'project')
    const custom = path.join(base, 'custom-home')
    fs.mkdirSync(root, { recursive: true })
    const layout = resolveFactoryHome({ root, env: { FACTORY_HOME: custom } })
    const ensured = ensureFactoryHome({ root, env: {}, layout })
    eq(ensured.home, custom)
    for (const dir of [layout.dataDir, layout.storesDir, layout.workspacesDir, layout.defaultWorkspaceDir, layout.targetsDir, layout.defaultTargetDir]) {
      ok(fs.statSync(dir).isDirectory(), `Ordner fehlt: ${dir}`)
      ok(dir.startsWith(custom), `Ordner liegt nicht im Custom-Home: ${dir}`)
    }
    notOk(fs.existsSync(path.join(root, '.factory')), 'Default-.factory darf nicht entstehen')
  } finally { fs.rmSync(base, { recursive: true, force: true }) }
})

test('core.factory_home.legacy_copy_once', () => {
  const root = tmp()
  const other = tmp()
  try {
    // Nichts da: kein Umzug.
    eq(migrateLegacyFactoryHome({ root, env: {} }).migrated, false)
    // Alte Daten: Daten, Default-Workspace und Default-Ziel werden kopiert.
    const legacy = path.join(root, 'factory', 'data')
    fs.mkdirSync(path.join(legacy, 'stores', 'default'), { recursive: true })
    fs.writeFileSync(path.join(legacy, 'registry.db'), 'alt')
    fs.writeFileSync(path.join(legacy, 'stores', 'default', 'events.jsonl'), '{}\n')
    const oldWs = path.join(root, 'factory', 'workspaces', 'default')
    const oldTarget = path.join(root, 'factory', 'targets', 'default')
    fs.mkdirSync(oldWs, { recursive: true })
    fs.mkdirSync(oldTarget, { recursive: true })
    fs.writeFileSync(path.join(oldWs, 'app.txt'), 'alte Arbeit\n')
    fs.writeFileSync(path.join(oldTarget, 'app.txt'), 'alte Basis\n')
    const first = migrateLegacyFactoryHome({ root, env: {} })
    eq(first.migrated, true)
    eq(first.migratedWorkspace, true)
    eq(first.migratedTarget, true)
    eq(fs.readFileSync(path.join(first.layout.dataDir, 'registry.db'), 'utf8'), 'alt')
    eq(fs.readFileSync(path.join(first.layout.storesDir, 'default', 'events.jsonl'), 'utf8'), '{}\n')
    eq(fs.readFileSync(path.join(first.layout.defaultWorkspaceDir, 'app.txt'), 'utf8'), 'alte Arbeit\n')
    eq(fs.readFileSync(path.join(first.layout.defaultTargetDir, 'app.txt'), 'utf8'), 'alte Basis\n')
    ok(fs.existsSync(path.join(legacy, 'registry.db')), 'Altbestand bleibt erhalten')
    // Neue Datei im Zuhause gewinnt: kein zweiter Umzug, kein Ueberschreiben.
    fs.writeFileSync(path.join(first.layout.dataDir, 'registry.db'), 'neu')
    fs.writeFileSync(path.join(legacy, 'registry.db'), 'noch-aelter')
    const second = migrateLegacyFactoryHome({ root, env: {} })
    eq(second.migrated, false)
    eq(second.migratedWorkspace, false)
    eq(second.migratedTarget, false)
    eq(fs.readFileSync(path.join(first.layout.dataDir, 'registry.db'), 'utf8'), 'neu')
    // Abbruch-Szenario: Registry fehlt, Rest da -> Kopie wird nachgeholt.
    const partial = resolveFactoryHome({ root, env: { FACTORY_HOME: 'teilweise' } })
    fs.mkdirSync(path.join(partial.dataDir, 'stores', 'default'), { recursive: true })
    fs.writeFileSync(path.join(partial.dataDir, 'stores', 'default', 'events.jsonl'), 'rest\n')
    fs.mkdirSync(path.join(root, 'factory', 'data', 'stores', 'default'), { recursive: true })
    fs.writeFileSync(path.join(root, 'factory', 'data', 'stores', 'default', 'events.jsonl'), '{}\n')
    const resumed = migrateLegacyFactoryHome({ root, env: { FACTORY_HOME: 'teilweise' } })
    eq(resumed.migrated, true)
    eq(fs.readFileSync(path.join(partial.registryFile), 'utf8'), 'noch-aelter')
    // Explizites FACTORY_HOME auf das alte Verzeichnis: kein Selbstkopieren.
    eq(migrateLegacyFactoryHome({ root: other, env: { FACTORY_HOME: path.join(other, 'factory', 'data') } }).migrated, false)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
    fs.rmSync(other, { recursive: true, force: true })
  }
})

test('core.factory_home.keys_lookup_order', () => {
  const root = tmp()
  try {
    // Standard bleibt factory/keys.env, solange weder .factory noch Datei existiert.
    eq(keysFilePath({ root, env: {} }), path.join(root, 'factory', 'keys.env'))
    fs.mkdirSync(path.join(root, '.factory'), { recursive: true })
    fs.writeFileSync(path.join(root, '.factory', 'keys.env'), 'A=1\n')
    eq(keysFilePath({ root, env: {} }), path.join(root, '.factory', 'keys.env'))
    // .factory/keys.env schlaegt die alte Lage, FACTORY_KEYS_FILE schlaegt alles.
    fs.mkdirSync(path.join(root, 'factory'), { recursive: true })
    fs.writeFileSync(path.join(root, 'factory', 'keys.env'), 'A=2\n')
    eq(keysFilePath({ root, env: {} }), path.join(root, '.factory', 'keys.env'))
    eq(keysFilePath({ root, env: { FACTORY_KEYS_FILE: 'extra.env' } }), path.join(root, 'extra.env'))
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('core.factory_home.home_dotenv_fallback', () => {
  const root = tmp()
  const base = tmp()
  try {
    const homeEnv = path.join(root, '.factory', '.env')
    fs.mkdirSync(path.join(root, '.factory'), { recursive: true })
    fs.writeFileSync(homeEnv, 'NVIDIA_API_KEY=home-dotenv\n')
    eq(keysFilePath({ root, env: {} }), homeEnv)
    eq(getKeyValues('NVIDIA_API_KEY', { root, env: {} }), ['home-dotenv'])
    eq(keyMeta({ root, env: {} }).file, homeEnv)
    fs.writeFileSync(path.join(root, '.factory', 'keys.env'), 'NVIDIA_API_KEY=home-keys\n')
    eq(keysFilePath({ root, env: {} }), path.join(root, '.factory', 'keys.env'))
    fs.rmSync(path.join(root, '.factory', 'keys.env'))
    fs.mkdirSync(path.join(root, 'factory'), { recursive: true })
    fs.writeFileSync(path.join(root, 'factory', 'keys.env'), 'NVIDIA_API_KEY=factory-keys\n')
    eq(keysFilePath({ root, env: {} }), homeEnv, '.factory/.env schlaegt factory/keys.env')
    const custom = path.join(base, 'custom-home')
    fs.mkdirSync(custom, { recursive: true })
    fs.writeFileSync(path.join(custom, '.env'), 'NVIDIA_API_KEY=custom-dotenv\n')
    eq(keysFilePath({ root, env: { FACTORY_HOME: custom } }), path.join(custom, '.env'))
    fs.rmSync(path.join(custom, '.env'))
    eq(keysFilePath({ root, env: { FACTORY_HOME: custom } }), path.join(root, 'factory', 'keys.env'), 'gesetztes FACTORY_HOME liest nie <root>/.factory/.env')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
    fs.rmSync(base, { recursive: true, force: true })
  }
})
