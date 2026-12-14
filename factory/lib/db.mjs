// Persistenz: eine SQLite-Datei (node:sqlite), WAL, transaktional.
// Verbindung, Schema und Migration liegen in db/, hier bleibt die API.
import { db, dbExisted, DATA_DIR, DB_FILE } from './db/connection.mjs'
import { applySchema } from './db/schema.mjs'
import { migrate } from './db/migrate.mjs'
import {
  activeConnection, closeAllStores, closeStore, currentWorkspaceId, enterWorkspaceStore, findRowStoreId, integrityAll, mapStores, registerStoreIds,
  storeConnection, storeIdList, withGlobal, withWorkspace, GLOBAL_STORE,
} from './db/stores.mjs'
import { layerForSql } from './db/layers.mjs'
import { nowIso, newId } from './store.mjs'

export { DATA_DIR, DB_FILE }
export {
  withWorkspace, withGlobal, enterWorkspaceStore, currentWorkspaceId, registerStoreIds, storeIdList, storeConnection, closeStore,
  findRowStoreId, integrityAll, mapStores, GLOBAL_STORE,
}

applySchema(db)
migrate(db, dbExisted)

// Transaktionstiefe je Verbindung: ein verschachtelter Aufruf in einem
// anderen Store (z. B. globale Zeile im Workspace-Kontext) darf die aeussere
// Transaktion des anderen Stores nicht mitreissen.
const txDepth = new WeakMap()

// Alles oder nichts. Verschachtelte Aufrufe laufen in der aeusseren Transaktion.
// `layer` ist fuer Aufrufer, die bewusst Lernen schreiben (progression_ledger):
// die Transaktion laeuft dann im globalen Store, nicht im Projekt-Store.
export function tx(fn, layer = 'context') {
  const conn = layer === 'global' ? storeConnection(GLOBAL_STORE) : activeConnection()
  const depth = txDepth.get(conn) || 0
  if (depth > 0) return fn()
  conn.exec('BEGIN IMMEDIATE')
  txDepth.set(conn, 1)
  try {
    const out = fn()
    conn.exec('COMMIT')
    return out
  } catch (error) {
    try {
      conn.exec('ROLLBACK')
    // Aufraeumen: ein Rollback im Fehlerpfad darf den Originalfehler nicht ersetzen.
    } catch {}
    throw error
  } finally {
    txDepth.set(conn, 0)
  }
}

// Jede Abfrage folgt ihrer Schicht, nicht nur dem Kontext. Lerntabellen
// gehen immer in den globalen Store; Projekt-Tabellen brauchen einen
// Workspace. So kann ein neuer Projektpfad nicht still im globalen Store
// landen, und Gelerntes bleibt ueber alle Workspaces erhalten.
function connectionFor(sql) {
  const layer = layerForSql(sql)
  if (layer === 'global') return storeConnection(GLOBAL_STORE)
  // Projektzeilen bleiben im aktiven Workspace. Ohne Kontext ist das der
  // globale Store; der Pfad ist der Bestand fuer Alt-Sessions ohne Workspace.
  return activeConnection()
}

export const all = (sql, ...params) => connectionFor(sql).prepare(sql).all(...params)
export const get = (sql, ...params) => connectionFor(sql).prepare(sql).get(...params) || null
export const run = (sql, ...params) => connectionFor(sql).prepare(sql).run(...params)

export function startRun(source = 'host') {
  const id = newId('run')
  run(
    'INSERT INTO runs(id, source, pid, started_at) VALUES (?, ?, ?, ?)',
    id,
    source,
    process.pid,
    nowIso(),
  )
  return id
}

export function endRun(id, outcome = 'ok') {
  if (!id) return
  run('UPDATE runs SET ended_at = ?, outcome = ? WHERE id = ?', nowIso(), outcome, id)
}

// WAL beim Herunterfahren in die Hauptdatei spuelen: danach ist es wieder genau eine Datei.
export function closeDb() {
  closeAllStores()
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  // Aufraeumen beim Schliessen: ein Checkpoint-Fehler aendert den Zustand nicht mehr.
  } catch {}
  try {
    db.close()
  // Aufraeumen beim Schliessen: der Handle ist danach wertlos, der Fehler aendert nichts.
  } catch {}
}

export function dbInfo() {
  return { file: DB_FILE }
}
