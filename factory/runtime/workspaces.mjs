// Workspace-Registry: Default-, Env- und registrierte Arbeitsbaeume. Die
// Registry liegt in einer eigenen SQLite-Datei; oeffentliche Listen zeigen
// niemals Host-Pfade, und Schreibrechte brauchen eine ausdrueckliche Bestaetigung.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { RuntimeError } from './errors.mjs'
import { resolveFactoryHome } from '../core/factory-home.mjs'

export const DEFAULT_WORKSPACE_ID = 'default'
export const MAX_WORKSPACES = 24
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/

export const isWorkspaceId = (value) => typeof value === 'string' && ID_RE.test(value)

const fail = (code, message) => { throw new RuntimeError(code, message) }
const isDir = (target) => {
  try { return fs.statSync(target).isDirectory() } catch { return false }
}
const realOrResolved = (target) => {
  try { return fs.realpathSync(target) } catch { return path.resolve(target) }
}
const sameOrInside = (child, parent) => {
  const rel = path.relative(parent, child)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}
const compareId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

const SCHEMA = `
CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  root TEXT NOT NULL,
  read_only INTEGER NOT NULL,
  source TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
`

function parseEnvWorkspaces(raw, rootDir) {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (!text) return []
  const entries = []
  const seen = new Set([DEFAULT_WORKSPACE_ID])
  for (const part of text.split(',')) {
    const token = part.trim()
    const eq = token.indexOf('=')
    if (!token || eq <= 0 || eq === token.length - 1) {
      fail('workspace_env_invalid', 'FACTORY_WORKSPACES erwartet id=pfad je Eintrag')
    }
    const id = token.slice(0, eq).trim()
    const rawPath = token.slice(eq + 1).trim()
    if (!isWorkspaceId(id) || seen.has(id)) {
      fail('workspace_env_invalid', 'FACTORY_WORKSPACES enthaelt ungueltige oder doppelte ID')
    }
    const abs = path.isAbsolute(rawPath) ? rawPath : path.resolve(rootDir, rawPath)
    if (!isDir(abs)) fail('workspace_env_invalid', 'FACTORY_WORKSPACES enthaelt ungueltigen Pfad')
    entries.push({ id, label: id, root: realOrResolved(abs), readOnly: true, source: 'env' })
    seen.add(id)
  }
  return entries
}

export function createWorkspaceRegistry({
  file = ':memory:',
  rootDir = process.cwd(),
  dataDir = null,
  applyDir = null,
  workspaceRoot = null,
  managedRoot = null,
  env = {},
  now = Date.now,
} = {}) {
  if (typeof file !== 'string' || !file.trim()) fail('bad_request', 'Registry-Datei fehlt')
  if (typeof now !== 'function') fail('bad_request', 'now muss eine Funktion sein')
  const projectRoot = realOrResolved(path.resolve(rootDir))
  const layout = resolveFactoryHome({ root: projectRoot, env })
  const dataRoot = realOrResolved(path.resolve(dataDir || layout.dataDir))
  const targetRoot = realOrResolved(path.resolve(applyDir || layout.defaultTargetDir))
  const defaultRoot = path.resolve(workspaceRoot || layout.defaultWorkspaceDir)
  fs.mkdirSync(defaultRoot, { recursive: true })
  const defaultReal = fs.realpathSync(defaultRoot)
  // Verwaltete Workspaces liegen darunter; ohne managedRoot bleibt nur Pfad.
  const managedPath = managedRoot ? path.resolve(managedRoot) : null
  const managedReal = managedPath ? realOrResolved(managedPath) : null
  const fsRoot = path.parse(projectRoot).root
  const protectedRoots = [projectRoot, dataRoot, targetRoot, realOrResolved(os.homedir()), defaultReal]
  if (managedReal) protectedRoots.push(managedReal)
  const isProtected = (real) => {
    if (real === fsRoot) return true
    return protectedRoots.some((root) => sameOrInside(real, root) || sameOrInside(root, real))
  }

  const defaultEntry = Object.freeze({
    id: DEFAULT_WORKSPACE_ID, label: 'Default', root: defaultReal, readOnly: false, source: 'default',
  })
  const envEntries = parseEnvWorkspaces(env?.FACTORY_WORKSPACES, projectRoot)
  for (const entry of envEntries) {
    if (entry.root === defaultReal || sameOrInside(entry.root, defaultReal) || sameOrInside(defaultReal, entry.root)) {
      fail('workspace_env_invalid', 'FACTORY_WORKSPACES darf sich nicht mit dem Default-Workspace verschachteln')
    }
    for (const other of envEntries) {
      if (other === entry) continue
      if (other.root === entry.root || sameOrInside(other.root, entry.root) || sameOrInside(entry.root, other.root)) {
        fail('workspace_env_invalid', 'FACTORY_WORKSPACES enthaelt doppelte oder verschachtelte Pfade')
      }
    }
  }

  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true })
  const db = new DatabaseSync(file)
  try { db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;' + SCHEMA) } catch (error) {
    // Kein offenes SQLite-Handle zuruecklassen, sonst blockiert Windows das Aufraeumen.
    try { db.close() } catch { /* urspruenglicher Fehler bleibt sichtbar */ }
    throw error
  }
  const sql = {
    all: db.prepare('SELECT id, label, root, read_only, source FROM workspaces ORDER BY id ASC'),
    get: db.prepare('SELECT id, label, root, read_only, source FROM workspaces WHERE id = ?'),
    insert: db.prepare('INSERT INTO workspaces (id, label, root, read_only, source, created_at) VALUES (?, ?, ?, ?, ?, ?)'),
    remove: db.prepare('DELETE FROM workspaces WHERE id = ?'),
  }
  const toEntry = (row) => ({
    id: row.id, label: row.label, root: row.root, readOnly: Boolean(row.read_only), source: row.source,
  })
  const isManaged = (root) => Boolean(managedReal) && root !== managedReal && sameOrInside(root, managedReal)
  const withManaged = (entry) => (entry ? { ...entry, managed: entry.source !== 'env' && isManaged(entry.root) } : entry)
  const envById = new Map(envEntries.map((entry) => [entry.id, Object.freeze(entry)]))
  let closed = false

  function storedEntries() {
    return sql.all.all().map(toEntry)
  }

  // Ordner, die direkt im verwalteten Bereich liegen, erscheinen automatisch
  // als Workspaces. Symlinks, Junctions, Dateien, ungueltige Namen und bereits
  // bekannte IDs bleiben aussen vor; der echte Pfad muss im Bereich liegen.
  function scanDiscovered() {
    if (!managedReal) return []
    let names
    try { names = fs.readdirSync(managedReal) } catch { return [] }
    const known = new Set([DEFAULT_WORKSPACE_ID, ...envById.keys(), ...storedEntries().map((entry) => entry.id)])
    const found = []
    for (const name of names) {
      if (known.has(name) || !isWorkspaceId(name)) continue
      const full = path.join(managedReal, name)
      try {
        const stat = fs.lstatSync(full)
        const real = fs.realpathSync(full)
        if (stat.isSymbolicLink() || !stat.isDirectory()) continue
        if (real !== managedReal && sameOrInside(real, managedReal)) {
          found.push({ id: name, label: name, root: real, readOnly: false, source: 'folder' })
        }
      } catch { /* verschwundene oder unlesbare Eintraege ueberspringen */ }
    }
    return found
  }

  function findEntry(id) {
    if (typeof id !== 'string' || !id) return null
    if (id === DEFAULT_WORKSPACE_ID) return withManaged(defaultEntry)
    if (envById.has(id)) return withManaged(envById.get(id))
    const row = sql.get.get(id)
    if (row) return withManaged(toEntry(row))
    const found = scanDiscovered().find((entry) => entry.id === id)
    return found ? withManaged(found) : null
  }

  // Env-Eintraege sind unveraenderlich; eine Kollision mit der persistierten
  // Registry wuerde sonst doppelte IDs oder Schatten-Eintraege erzeugen.
  for (const row of storedEntries()) {
    for (const envEntry of envEntries) {
      if (row.id === envEntry.id || row.root === envEntry.root
        || sameOrInside(row.root, envEntry.root) || sameOrInside(envEntry.root, row.root)) {
        db.close()
        fail('workspace_env_invalid', 'FACTORY_WORKSPACES kollidiert mit registriertem Workspace')
      }
    }
  }

  function allEntries() {
    return [defaultEntry, ...envEntries, ...storedEntries(), ...scanDiscovered()]
  }

  function publicView(entry) {
    const view = {
      id: entry.id, label: entry.label, readOnly: Boolean(entry.readOnly),
      available: isDir(entry.root), source: entry.source,
      managed: entry.source !== 'env' && isManaged(entry.root),
    }
    // Nur relative Pfade innerhalb des Projekts zeigen, nie Host-Pfade.
    const rel = path.relative(projectRoot, entry.root)
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
      view.location = rel.split(path.sep).join('/')
    }
    return view
  }

  function list() {
    return allEntries()
      .sort((a, b) => (a.id === DEFAULT_WORKSPACE_ID ? -1 : b.id === DEFAULT_WORKSPACE_ID ? 1 : compareId(a, b)))
      .map(publicView)
  }

  function register(input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) fail('bad_request', 'Workspace-Eingabe fehlt')
    const name = typeof input.name === 'string' ? input.name.trim() : ''
    if (!isWorkspaceId(name)) fail('bad_request', 'Workspace-Name ist ungueltig')
    if (input.readOnly !== undefined && typeof input.readOnly !== 'boolean') {
      fail('bad_request', 'readOnly muss boolesch sein')
    }
    if (findEntry(name)) fail('workspace_exists', 'Workspace existiert bereits')
    if (allEntries().length >= MAX_WORKSPACES) fail('workspace_limit', 'Maximale Workspace-Zahl erreicht')
    if (input.path !== undefined && (typeof input.path !== 'string' || !input.path.trim())) {
      fail('bad_request', 'Workspace-Pfad ist ungueltig')
    }
    const managedMode = input.path === undefined
    let readOnly
    let real
    if (managedMode) {
      if (!managedReal) fail('workspace_path_invalid', 'Verwaltete Workspaces sind nicht verfuegbar')
      readOnly = input.readOnly === true
      fs.mkdirSync(managedReal, { recursive: true })
      const baseReal = fs.realpathSync(managedReal)
      const dir = path.join(baseReal, name)
      // Nur frische, exklusiv angelegte Ordner adoptieren: bestehende Inhalte
      // oder Symlinks werden nie zu einem loeschbaren Workspace.
      try {
        fs.mkdirSync(dir)
      } catch (error) {
        if (error?.code === 'EEXIST') fail('workspace_path_duplicate', 'Workspace-Ordner existiert bereits')
        throw error
      }
      real = fs.realpathSync(dir)
      if (real === baseReal || !sameOrInside(real, baseReal)) {
        fs.rmSync(dir, { recursive: true, force: true })
        fail('workspace_path_protected', 'Workspace-Pfad ist geschuetzt')
      }
      if (readOnly !== true) try { fs.mkdirSync(path.join(layout.targetsDir, 'workspaces', name), { recursive: true }) } catch { /* bleibt "nicht bereit" */ }
    } else {
      readOnly = input.readOnly === undefined ? true : input.readOnly
      if (readOnly === false && input.confirmWritable !== true) {
        fail('confirm_writable_required', 'Schreibbarer Workspace braucht confirmWritable=true')
      }
      const rawPath = input.path.trim()
      if (!path.isAbsolute(rawPath)) fail('workspace_path_invalid', 'Workspace-Pfad muss absolut sein')
      try {
        if (!isDir(rawPath)) throw new Error('kein Verzeichnis')
        real = fs.realpathSync(rawPath)
      } catch {
        fail('workspace_path_invalid', 'Workspace-Pfad ist kein erreichbares Verzeichnis')
      }
      if (isProtected(real) || isManaged(real)) fail('workspace_path_protected', 'Workspace-Pfad ist geschuetzt')
    }
    try {
      for (const entry of allEntries()) {
        if (entry.id === name) continue
        if (entry.root === real) fail('workspace_path_duplicate', 'Workspace-Pfad ist bereits registriert')
        if (sameOrInside(real, entry.root) || sameOrInside(entry.root, real)) {
          fail('workspace_nested', 'Workspace-Pfade duerfen sich nicht verschachteln')
        }
      }
    } catch (error) {
      if (managedMode) fs.rmSync(real, { recursive: true, force: true })
      throw error
    }
    sql.insert.run(name, name, real, readOnly ? 1 : 0, 'registry', now())
    return publicView(withManaged({ id: name, label: name, root: real, readOnly, source: 'registry' }))
  }

  function remove(id) {
    const entry = typeof id === 'string' && id ? findEntry(id) : null
    if (!entry) fail('workspace_missing', 'Workspace fehlt')
    if (entry.source === 'default' || entry.source === 'env') {
      fail('workspace_protected', 'Workspace ist geschuetzt')
    }
    if (entry.source === 'folder') {
      fail('workspace_protected', 'Ordner im Workspace-Verzeichnis gehoert dem Nutzer')
    }
    if (entry.managed === true && entry.readOnly === true) {
      fail('workspace_protected', 'Schreibgeschuetzter verwalteter Workspace bleibt geschuetzt')
    }
    sql.remove.run(entry.id)
    return publicView(withManaged(entry))
  }

  return {
    managedRoot: managedReal,
    list,
    get: findEntry,
    register,
    remove,
    close: () => {
      if (closed) return
      closed = true
      db.close()
    },
  }
}
