// Ein lokales Zuhause fuer alle Laufzeitdaten: `.factory/` liegt neben dem
// Code und haelt Registry, Stores, Arbeitsbaeume und Ziele. Keys liegen bewusst
// nicht hier, sondern in der einen .env im Projektroot (factory/core/keys.mjs).
// Der Pfad ist per FACTORY_HOME ueberschreibbar; Code und Daten bleiben getrennt.
import fs from 'node:fs'
import path from 'node:path'

export const FACTORY_HOME_ENV = 'FACTORY_HOME'
export const DEFAULT_FACTORY_HOME = '.factory'
export const LEGACY_DATA_DIR = 'factory/data'
export const LEGACY_WORKSPACE_DIR = 'factory/workspaces/default'
export const LEGACY_TARGET_DIR = 'factory/targets/default'

export function resolveFactoryHome({ root = process.cwd(), env = process.env } = {}) {
  const base = path.resolve(root)
  const configured = String(env?.[FACTORY_HOME_ENV] ?? '').trim()
  const home = configured
    ? (path.isAbsolute(configured) ? path.normalize(configured) : path.resolve(base, configured))
    : path.join(base, DEFAULT_FACTORY_HOME)
  return {
    home,
    dataDir: path.join(home, 'data'),
    registryFile: path.join(home, 'data', 'registry.db'),
    storesDir: path.join(home, 'data', 'stores'),
    workspacesDir: path.join(home, 'workspaces'),
    defaultWorkspaceDir: path.join(home, 'workspaces', 'default'),
    targetsDir: path.join(home, 'targets'),
    defaultTargetDir: path.join(home, 'targets', 'default'),
  }
}

// Kopiert nur fehlende Eintraege, folgt keinen Symlinks und ueberschreibt nie.
function copyMissing(from, to) {
  const stat = fs.lstatSync(from)
  if (stat.isSymbolicLink()) return false
  if (stat.isDirectory()) {
    fs.mkdirSync(to, { recursive: true })
    let copied = false
    for (const name of fs.readdirSync(from)) copied = copyMissing(path.join(from, name), path.join(to, name)) || copied
    return copied
  }
  if (!stat.isFile() || fs.existsSync(to)) return false
  fs.mkdirSync(path.dirname(to), { recursive: true })
  try {
    fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL)
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    return false
  }
  return true
}

function migrateData(legacy, layout) {
  if (fs.existsSync(layout.registryFile) || !fs.existsSync(legacy)) return false
  if (path.resolve(legacy) === path.resolve(layout.dataDir)) return false
  // Erst alles ausser der Registry, am Ende die Registry: ein Abbruch vor der
  // Registry laesst den naechsten Start den Rest nachholen statt halb zu gelten.
  for (const name of fs.readdirSync(legacy)) {
    if (name.startsWith('registry.db')) continue
    copyMissing(path.join(legacy, name), path.join(layout.dataDir, name))
  }
  for (const name of fs.readdirSync(legacy)) {
    if (!name.startsWith('registry.db')) continue
    copyMissing(path.join(legacy, name), path.join(layout.dataDir, name))
  }
  return fs.existsSync(layout.registryFile)
}

function migrateDir(from, to) {
  if (!fs.existsSync(from) || path.resolve(from) === path.resolve(to)) return false
  let copied = false
  for (const name of fs.readdirSync(from)) copied = copyMissing(path.join(from, name), path.join(to, name)) || copied
  return copied
}

// Einmaliger Umzug alter Bestaende aus factory/: Daten, Default-Workspace und
// Default-Ziel werden kopiert, nie verschoben oder ueberschrieben.
export function migrateLegacyFactoryHome({ root = process.cwd(), env = process.env } = {}) {
  const base = path.resolve(root)
  const layout = resolveFactoryHome({ root: base, env })
  const migrated = migrateData(path.join(base, LEGACY_DATA_DIR), layout)
  const migratedWorkspace = migrateDir(path.join(base, LEGACY_WORKSPACE_DIR), layout.defaultWorkspaceDir)
  const migratedTarget = migrateDir(path.join(base, LEGACY_TARGET_DIR), layout.defaultTargetDir)
  return { migrated, migratedWorkspace, migratedTarget, layout }
}

// Bootstrap: legt das Zuhause samt Unterordnern an und meldet den Stand.
export function ensureFactoryHome({ root = process.cwd(), env = process.env, layout = null } = {}) {
  layout = layout || resolveFactoryHome({ root, env })
  for (const dir of [
    layout.dataDir, layout.storesDir, layout.workspacesDir,
    layout.defaultWorkspaceDir, layout.targetsDir, layout.defaultTargetDir,
  ]) {
    fs.mkdirSync(dir, { recursive: true })
  }
  return layout
}
