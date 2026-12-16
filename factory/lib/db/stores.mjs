// Workspace-Stores: jeder registrierte Workspace besitzt seine eigene
// SQLite-Datei unter `stores/<workspace-id>/factory.db`. Der globale Store
// (die Factory-DB) haelt Registry, Schluessel, Gilde, Events und alles, was
// nicht an einen Workspace gehoert. Geroutet wird ueber AsyncLocalStorage:
// Aufrufer, die zu einer Session/einem Job/einer Mission gehoeren, laufen
// in `withWorkspace(id, fn)`; alles andere faellt auf den globalen Store.
// Der Default ist der globale Store — bestehende Aufrufer ohne Kontext
// bleiben unveraendert richtig, statt still in einen Workspace-Store zu
// schreiben. Fremdschluessel in Workspace-Stores sind aus (ihre Zeilen
// zeigen bewusst auf globale runs/repos); die Referenzintegritaet im
// Store selbst haelt die Anwendung ueber die Session-Bindung.
import { AsyncLocalStorage } from 'node:async_hooks'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { openDatabase, DATA_DIR, DB_FILE, db as globalDb, reopenGlobalDb } from './connection.mjs'
import { applySchema } from './schema.mjs'
import { migrate } from './migrate.mjs'
import { checkDatabaseFile } from './integrity.mjs'

export const GLOBAL_STORE = ''

const als = new AsyncLocalStorage()
const handles = new Map()
const storeIds = new Set([GLOBAL_STORE])

// Die Registry (workspaces.mjs) meldet ihre Eintraege hier an, sobald sie
// gelesen wird; der Router kennt keine Workspace-Semantik und importiert
// darum nichts aus workspaces.mjs (kein Zyklus).
export function registerStoreIds(ids) {
  for (const id of ids || []) {
    const clean = String(id || '').trim()
    if (clean) storeIds.add(clean)
  }
}

export function storeIdList() {
  return [...storeIds]
}

export function storesDir() {
  return path.join(DATA_DIR, 'stores')
}

export function storeFileFor(id) {
  const clean = String(id || '').trim()
  return clean ? path.join(storesDir(), clean, 'factory.db') : null
}

// Jede vorhandene Datei pruefen: global, jeden registrierten Workspace und
// jeden Store-Ordner auf der Platte. Ein Store ohne Registry-Eintrag ist
// verwaist, aber deshalb nicht unsichtbar: eine kaputte Datei bleibt ein
// Befund. Ein noch nicht angelegter Store ist kein Fehler.
export function integrityAll() {
  const ids = new Set(storeIdList())
  try {
    for (const entry of readdirSync(storesDir(), { withFileTypes: true })) {
      if (entry.isDirectory()) ids.add(entry.name)
    }
  // Aufraeumen: ein fehlendes stores/-Verzeichnis ist kein DB-Fehler.
  } catch {}
  return [...ids].map((id) => {
    const file = id ? storeFileFor(id) : DB_FILE
    if (id && !existsSync(file)) {
      return { id, file, ok: true, missing: true, integrity: 'nicht angelegt', foreignKeys: 'aus (Workspace)', foreignKeyViolations: null }
    }
    return { id, file, ...checkDatabaseFile(file, { checkForeignKeys: !id }) }
  })
}

export function storeConnection(id) {
  const clean = String(id || '').trim()
  if (!clean) {
    // Nach `closeDb()` ist der globale Handle geschlossen, aber noch im
    // Modul gebunden: frisch oeffnen statt die tote Verbindung zu liefern.
    if (globalDb.isOpen) return globalDb
    const handle = reopenGlobalDb()
    applySchema(handle)
    migrate(handle, true)
    return handle
  }
  const existing = handles.get(clean)
  if (existing) return existing
  const file = storeFileFor(clean)
  mkdirSync(path.dirname(file), { recursive: true })
  const existed = existsSync(file)
  const handle = openDatabase(file, { foreignKeys: false })
  applySchema(handle)
  migrate(handle, existed)
  handles.set(clean, handle)
  return handle
}

export function activeConnection() {
  return storeConnection(als.getStore() || GLOBAL_STORE)
}

export function currentWorkspaceId() {
  return String(als.getStore() || GLOBAL_STORE)
}


export function withWorkspace(id, fn) {
  return als.run(String(id || GLOBAL_STORE), fn)
}

export function withGlobal(fn) {
  return als.run(GLOBAL_STORE, fn)
}

// Fuer lineare Skripte und Tests: den Store fuer den Rest dieser async-
// Kette setzen, statt jeden Aufruf einzeln zu wickeln.
export function enterWorkspaceStore(id) {
  als.enterWith(String(id || GLOBAL_STORE))
}

// Alle Stores nacheinander im eigenen Kontext auswerten. Rueckgabe je
// Store ein Paar aus Kennung und Ergebnis; der Aufrufer mischt zusammen
// (Status-Zaehler, Listen, Pump-Kandidaten).
export function mapStores(fn) {
  return storeIdList().map((storeId) => ({
    storeId,
    value: withWorkspace(storeId, () => fn(storeId)),
  }))
}

// Erste Store-Kennung, in der eine Zeile existiert. Tabelle und Spalte sind
// interne Konstanten der Aufrufer, nie Nutzereingaben.
export function findRowStoreId(table, column, value) {
  for (const storeId of storeIdList()) {
    const conn = storeConnection(storeId)
    let row = null
    try {
      row = conn.prepare(`SELECT 1 AS x FROM ${table} WHERE ${column} = ? LIMIT 1`).get(value)
    } catch {
      row = null
    }
    if (row) return storeId
  }
  return null
}

// Einen Store schliessen und vergessen (Baum-Loeschung): danach darf die
// Datei fallen; ein spaeterer Zugriff oeffnet sie frisch.
export function closeStore(id) {
  const clean = String(id || '').trim()
  const handle = handles.get(clean)
  if (!handle) return
  // Aufraeumen: ein Checkpoint-Fehler aendert den Zustand nicht mehr.
  try { handle.exec('PRAGMA wal_checkpoint(TRUNCATE)') } catch {}
  // Aufraeumen: ein Schliessfehler laesst die Datei hoechstens offen.
  try { handle.close() } catch {}
  handles.delete(clean)
}

export function closeAllStores() {
  for (const handle of handles.values()) {
    // Aufraeumen: ein Checkpoint-Fehler aendert den Zustand nicht mehr.
    try { handle.exec('PRAGMA wal_checkpoint(TRUNCATE)') } catch {}
    // Aufraeumen: ein Schliessfehler laesst die Datei hoechstens offen.
    try { handle.close() } catch {}
  }
  handles.clear()
}
