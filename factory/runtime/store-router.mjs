// Store-Router: je Workspace eine eigene SQLite-Datei und ein eigenes
// Event-Log unter <dataDir>/stores/<id>/. Der Default-Workspace erbt die
// bisherige Einzel-Datei; alte Daten werden einmalig umgezogen, nie ueberschrieben.
import fs from 'node:fs'
import path from 'node:path'
import { RuntimeError } from './errors.mjs'
import { createStore } from './store.mjs'
import { createEventLog } from '../events/log.mjs'
import { createWorkspace } from './workspace.mjs'

const isActive = (job) => Boolean(job) && (job.state === 'queued' || job.state === 'running')

function moveFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.renameSync(from, to)
}

export function migrateLegacyData({ dataDir } = {}) {
  if (typeof dataDir !== 'string' || !dataDir.trim()) {
    throw new RuntimeError('bad_request', 'dataDir fehlt')
  }
  const base = path.resolve(dataDir)
  const targetDir = path.join(base, 'stores', 'default')
  const legacyDb = path.join(base, 'runtime.db')
  const targetDb = path.join(targetDir, 'runtime.db')
  let migratedDb = false
  let migratedEvents = false
  if (fs.existsSync(legacyDb) && !fs.existsSync(targetDb)) {
    moveFile(legacyDb, targetDb)
    for (const suffix of ['-wal', '-shm']) {
      const from = `${legacyDb}${suffix}`
      if (fs.existsSync(from)) moveFile(from, `${targetDb}${suffix}`)
    }
    migratedDb = true
  }
  const legacyEvents = path.join(base, 'runtime-events.jsonl')
  const targetEvents = path.join(targetDir, 'events.jsonl')
  if (fs.existsSync(legacyEvents) && !fs.existsSync(targetEvents)) {
    moveFile(legacyEvents, targetEvents)
    migratedEvents = true
  }
  return { migratedDb, migratedEvents }
}

export function createStoreRouter({
  dataDir,
  registry,
  storeFactory = createStore,
  eventLogFactory = createEventLog,
  now = Date.now,
} = {}) {
  if (typeof dataDir !== 'string' || !dataDir.trim()) {
    throw new RuntimeError('bad_request', 'dataDir fehlt')
  }
  if (!registry || typeof registry.get !== 'function' || typeof registry.list !== 'function') {
    throw new RuntimeError('bad_request', 'Workspace-Registry fehlt')
  }
  if (typeof storeFactory !== 'function' || typeof eventLogFactory !== 'function') {
    throw new RuntimeError('bad_request', 'Store-Fabrik fehlt')
  }
  const base = path.resolve(dataDir)
  const contexts = new Map()

  function context(id = 'default') {
    if (typeof id !== 'string' || !id) throw new RuntimeError('unknown_workspace', 'Workspace unbekannt')
    if (contexts.has(id)) return contexts.get(id)
    const entry = registry.get(id)
    if (!entry) throw new RuntimeError('unknown_workspace', 'Workspace unbekannt')
    const dir = path.join(base, 'stores', entry.id)
    let store = null
    try {
      store = storeFactory({ file: path.join(dir, 'runtime.db'), now })
      const eventLog = eventLogFactory({ file: path.join(dir, 'events.jsonl'), now })
      const workspace = createWorkspace({ root: entry.root })
      const ctx = {
        id: entry.id, root: entry.root, readOnly: Boolean(entry.readOnly), source: entry.source,
        entry, store, eventLog, workspace,
      }
      Object.defineProperty(ctx, 'available', {
        enumerable: true,
        get: () => {
          try { return fs.statSync(entry.root).isDirectory() } catch { return false }
        },
      })
      contexts.set(entry.id, ctx)
      return ctx
    } catch (error) {
      try { store?.close?.() } catch { /* urspruenglicher Fehler bleibt sichtbar */ }
      throw error
    }
  }

  function hasActiveJobs(id) {
    return context(id).store.listJobs().some(isActive)
  }

  // Reine Existenzpruefung fuer Scan-Pfade: oeffnet keinen Store und legt
  // keine Verzeichnisse an. Unbekannte IDs sind schlicht nicht vorhanden.
  function hasStore(id) {
    if (typeof id !== 'string' || !id) return false
    const entry = registry.get(id)
    if (!entry) return false
    return fs.existsSync(path.join(base, 'stores', entry.id, 'runtime.db'))
  }

  function remove(id) {
    const entry = typeof id === 'string' && id ? registry.get(id) : null
    if (!entry) throw new RuntimeError('workspace_missing', 'Workspace fehlt')
    if (entry.source === 'default' || entry.source === 'env') {
      throw new RuntimeError('workspace_protected', 'Workspace ist geschuetzt')
    }
    // Automatisch erkannte Ordner und schreibgeschuetzte verwaltete Workspaces
    // bleiben stehen; nur selbst angelegte beschreibbare Eintraege verschwinden.
    if (entry.source === 'folder') {
      throw new RuntimeError('workspace_protected', 'Ordner im Workspace-Verzeichnis gehoert dem Nutzer')
    }
    if (entry.managed === true && entry.readOnly === true) {
      throw new RuntimeError('workspace_protected', 'Schreibgeschuetzter verwalteter Workspace bleibt geschuetzt')
    }
    const ctx = context(id)
    if (ctx.store.listJobs().some(isActive)) {
      throw new RuntimeError('workspace_busy', 'Workspace hat aktive Jobs')
    }
    contexts.delete(id)
    ctx.store.close?.()
    fs.rmSync(path.join(base, 'stores', entry.id), { recursive: true, force: true })
    // Nur frisch angelegte, beschreibbare verwaltete Workspaces gehen mit weg;
    // externe Pfade und schreibgeschuetzte Ordner bleiben stehen.
    if (entry.source === 'registry' && entry.managed === true && entry.readOnly !== true) {
      const managedReal = registry.managedRoot ? fs.realpathSync(registry.managedRoot) : null
      const rootReal = fs.existsSync(entry.root) ? fs.realpathSync(entry.root) : entry.root
      if (managedReal && rootReal !== managedReal && rootReal.startsWith(managedReal + path.sep)) {
        fs.rmSync(rootReal, { recursive: true, force: true })
      }
    }
    registry.remove(id)
    return { removed: true, id }
  }

  // Der Default-Store existiert ab Start, damit ein Entfernen anderer
  // Workspaces niemals den Standardpfad verwaist oder ungeprueft laesst.
  context('default')

  function close() {
    let firstError = null
    for (const ctx of contexts.values()) {
      try { ctx.store.close?.() } catch (error) { firstError = firstError || error }
    }
    contexts.clear()
    if (firstError) throw firstError
  }

  return {
    registry,
    context,
    list: () => registry.list(),
    register: (input) => registry.register(input),
    hasActiveJobs,
    hasStore,
    remove,
    close,
  }
}
