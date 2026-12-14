// Verbindung und Prozessvoraussetzungen der SQLite-Datei. Eine Datei, ein
// Schreiber; die PRAGMAs gehoeren zur Verbindung, nicht zum Schema.
// Persistenz: eine SQLite-Datei (node:sqlite), WAL, transaktional.
// Ein Schreiber (der Daemon), kein JSON-Dateizoo, keine halben Zustände.
import path from 'node:path'
import { existsSync, mkdirSync } from 'node:fs'
import { resolveDataPaths } from '../../shared/runtime-mode.mjs'

// node:sqlite ist ab Node 22.13 ohne Flag verfuegbar, bleibt dort aber
// Active Development. Node 24.15+ fuehrt die API als Release Candidate.
const [nodeMajor, nodeMinor] = String(process.versions.node || '0.0').split('.').map(Number)
if (!Number.isInteger(nodeMajor) || !Number.isInteger(nodeMinor) ||
    nodeMajor < 24 || (nodeMajor === 24 && nodeMinor < 15)) {
  throw new Error(
    `Node 24.15 oder neuer erforderlich (gefunden ${process.version}). ` +
    'Installiere Node 24.15+: https://nodejs.org oder `nvm install 24`.',
  )
}
const { DatabaseSync } = await import('node:sqlite')

// Der Datenort ist der sichtbarste Unterschied zwischen den Modi: Entwicklung
// schreibt in den Baum, Produktion nur in ein ausdruecklich gesetztes
// Verzeichnis. `resolveDataPaths` ist die eine Regel dafuer; der Pfad wird
// gegen ROOT aufgeloest, unabhaengig vom Arbeitsverzeichnis des Prozesses.
const { dataDir, dbFile } = resolveDataPaths(process.env)
export const DATA_DIR = dataDir
export const DB_FILE = dbFile

mkdirSync(path.dirname(DB_FILE), { recursive: true })

// Vor dem Oeffnen festhalten, ob die Datei schon existierte. Jede Bestands-DB
// bekommt die einmalige Template-Startauswahl; eine frische DB startet frei.
export const dbExisted = existsSync(DB_FILE)

// Eine Verbindung je Datei; die PRAGMAs gehoeren zur Verbindung, nicht zum
// Schema. FULL statt NORMAL: ein Commit ist erst durable, wenn er auf der
// Platte liegt. WAL haelt Leser und Schreiber auseinander, busy_timeout
// verhindert harte Fehler. Workspace-Stores (db/stores.mjs) oeffnen ihre
// Dateien ueber dieselbe Fabrik — mit FK aus, weil ihre Zeilen bewusst auf
// globale runs/repos zeigen und kein Fremdschluessel ueber Dateigrenzen
// hinweg tragen darf.
export function openDatabase(file, { foreignKeys = true } = {}) {
  mkdirSync(path.dirname(file), { recursive: true })
  const handle = new DatabaseSync(file)
  handle.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA foreign_keys = ${foreignKeys ? 'ON' : 'OFF'};
    PRAGMA busy_timeout = 5000;
    PRAGMA wal_autocheckpoint = 512;
  `)
  return handle
}

export let db = openDatabase(DB_FILE)

// Nach einem `closeDb()` ist der globale Handle geschlossen; derselbe
// Prozess (Tests, Neustartpfade) muss ihn wieder oeffnen koennen, statt
// fuer immer mit einer toten Verbindung zu arbeiten. Schema und Migration
// legt der Aufrufer wie beim ersten Oeffnen an — hier nur die Verbindung.
export function reopenGlobalDb() {
  try { db.close() } catch {
    // Aufraeumen: ein Schliessfehler laesst den alten Handle hoechstens offen.
  }
  db = openDatabase(DB_FILE)
  return db
}
