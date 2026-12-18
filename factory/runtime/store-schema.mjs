// Schema und PRAGMAs der Runtime-Stores. Jede Datei traegt denselben Anker
// (user_version), damit eine Alt-DB kontrolliert auf Version 2 wandert und
// eine Zukunftsversion laut scheitert, bevor irgendein Schema angelegt wird.
import { RuntimeError } from './errors.mjs'

export const STORE_SCHEMA_VERSION = 2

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
CREATE TABLE IF NOT EXISTS threads (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS thread_messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  job_id TEXT,
  status TEXT NOT NULL DEFAULT 'ok',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS thread_messages_thread_idx ON thread_messages (thread_id, created_at);
`

function readVersion(db) {
  const row = db.prepare('PRAGMA user_version').get()
  return row && Number.isInteger(Number(row.user_version)) ? Number(row.user_version) : 0
}

// Setzt PRAGMAs, prueft den Anker und legt das Schema idempotent an.
// Version 0/1 sind frische oder alte Staende; beide werden auf Version 2
// gehoben, ohne bestehende Daten anzutasten.
export function applyStoreSchema(db) {
  if (!db || typeof db.exec !== 'function' || typeof db.prepare !== 'function') {
    throw new RuntimeError('store_invalid', 'Store-Verbindung fehlt')
  }
  const version = readVersion(db)
  if (version > STORE_SCHEMA_VERSION) {
    throw new RuntimeError(
      'store_schema_too_new',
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
