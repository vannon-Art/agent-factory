// Schema und PRAGMAs der Runtime-Stores. Jede Datei traegt denselben Anker
// (user_version), damit eine Alt-DB kontrolliert auf Version 1 wandert und
// eine Zukunftsversion laut scheitert, bevor irgendein Schema angelegt wird.
import { RuntimeError } from './errors.mjs'

export const STORE_SCHEMA_VERSION = 1

const SCHEMA = `
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  role TEXT NOT NULL,
  goal TEXT NOT NULL,
  mission_id TEXT,
  stage TEXT,
  exit INTEGER,
  result TEXT,
  deliverable TEXT,
  replaces_job_id TEXT,
  generation INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS jobs_state_idx ON jobs (state, created_at);
CREATE TABLE IF NOT EXISTS missions (
  id TEXT PRIMARY KEY,
  goal TEXT NOT NULL,
  stage_index INTEGER NOT NULL,
  state TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS skill_progress (
  role TEXT NOT NULL,
  skill_id TEXT NOT NULL,
  xp INTEGER NOT NULL,
  level INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (role, skill_id)
);
`

function readVersion(db) {
  const row = db.prepare('PRAGMA user_version').get()
  return row && Number.isInteger(Number(row.user_version)) ? Number(row.user_version) : 0
}

// Setzt PRAGMAs, prueft den Anker und legt das Schema idempotent an.
// Version 0 ist entweder eine frische Datei oder eine Alt-DB ohne Anker;
// beide werden auf Version 1 gehoben, ohne bestehende Daten anzutasten.
export function applyStoreSchema(db) {
  if (!db || typeof db.exec !== 'function' || typeof db.prepare !== 'function') {
    throw new RuntimeError('store_invalid', 'Store-Verbindung fehlt')
  }
  const version = readVersion(db)
  if (version > STORE_SCHEMA_VERSION) {
    throw new RuntimeError(
      'store_schema',
      `Store-Schema zu neu: ${version} > ${STORE_SCHEMA_VERSION}`,
    )
  }
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA synchronous = FULL')
  db.exec('PRAGMA foreign_keys = ON')
  db.exec('PRAGMA busy_timeout = 5000')
  db.exec('PRAGMA wal_autocheckpoint = 512')
  db.exec(SCHEMA)
  if (version < STORE_SCHEMA_VERSION) {
    db.exec(`PRAGMA user_version = ${STORE_SCHEMA_VERSION}`)
  }
  return { version: STORE_SCHEMA_VERSION, previous: version }
}
