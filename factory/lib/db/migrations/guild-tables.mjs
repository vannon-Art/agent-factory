// Schritt 4 von 8 der additiven Migration: die Tabellen der Gilde (Pins, Relation,
// Kontextzustand, Rivalitaet) und der Identitaeten. Alles `IF NOT EXISTS`,
// damit ein zweiter Start nichts doppelt anlegt.
export function guildTables({ db, ensureColumn }) {
  // Identitaeten: Bestands-DBs bekommen die Tabellen beim Start; frische
  // Datenbanken legt schema.mjs an. Der Aufruf ist idempotent.
  db.exec(`
  CREATE TABLE IF NOT EXISTS guild_pins (
    role TEXT PRIMARY KEY,
    identity_id TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS relation_evidence (
    id TEXT PRIMARY KEY,
    dedupe_key TEXT NOT NULL UNIQUE,
    job_id TEXT NOT NULL,
    reviewer_id TEXT NOT NULL,
    reviewer_role TEXT NOT NULL,
    maker_id TEXT,
    maker_role TEXT,
    error_class TEXT NOT NULL,
    severity INTEGER NOT NULL DEFAULT 1,
    confirmed INTEGER NOT NULL DEFAULT 0,
    rejected INTEGER NOT NULL DEFAULT 0,
    file TEXT NOT NULL DEFAULT '',
    evidence TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS agent_relation_stats (
    observer_id TEXT NOT NULL,
    target_id TEXT NOT NULL,
    error_class TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT '',
    reported INTEGER NOT NULL DEFAULT 0,
    confirmed INTEGER NOT NULL DEFAULT 0,
    false_alarms INTEGER NOT NULL DEFAULT 0,
    severity_sum INTEGER NOT NULL DEFAULT 0,
    last_job_id TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (observer_id, target_id, error_class)
  );
  CREATE TABLE IF NOT EXISTS agent_context_state (
    actor_id TEXT PRIMARY KEY,
    role TEXT NOT NULL DEFAULT '',
    summary TEXT NOT NULL DEFAULT '',
    lessons TEXT NOT NULL DEFAULT '[]',
    context_state TEXT NOT NULL DEFAULT '{}',
    focus REAL NOT NULL DEFAULT 0,
    threshold REAL NOT NULL DEFAULT 0.15,
    markers INTEGER NOT NULL DEFAULT 0,
    maker_ticks INTEGER NOT NULL DEFAULT 0,
    ticker_ticks INTEGER NOT NULL DEFAULT 0,
    turns INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS agent_rivalry (
    role TEXT PRIMARY KEY,
    a_id TEXT NOT NULL,
    b_id TEXT NOT NULL,
    rounds INTEGER NOT NULL DEFAULT 0,
    a_wins INTEGER NOT NULL DEFAULT 0,
    b_wins INTEGER NOT NULL DEFAULT 0,
    a_score REAL NOT NULL DEFAULT 0,
    b_score REAL NOT NULL DEFAULT 0,
    last_job_id TEXT,
    updated_at TEXT NOT NULL
  );
`)

  // Der Anker der Fokus-Schwelle ist ein eigener Wert. Vorher war `threshold`
  // zugleich gelernte Schwelle und Vorlage fuer den naechsten Lauf — die Schwelle
  // hoerte damit ihr eigenes Echo, und jeder Aufruf ohne neue Daten drehte sie
  // weiter in Richtung Pool. Bestandszeilen bekommen den Anker einmalig aus dem
  // gespeicherten Wert (`threshold`). Die Spalte ist nullable, damit ein zweiter
  // Start nichts mehr setzt: das UPDATE greift nur bei NULL.
  ensureColumn('agent_context_state', 'threshold_base REAL')
  db.exec('UPDATE agent_context_state SET threshold_base = threshold WHERE threshold_base IS NULL')

  db.exec(`
  CREATE TABLE IF NOT EXISTS agent_identities (
    role TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    tone TEXT NOT NULL DEFAULT 'trocken',
    idle_line TEXT NOT NULL DEFAULT '',
    stage_text TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS identity_lines (
    id TEXT PRIMARY KEY,
    role TEXT NOT NULL,
    kind TEXT NOT NULL,
    text TEXT NOT NULL,
    tone TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'runtime',
    job_id TEXT,
    dedupe_key TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS identity_lines_dedupe ON identity_lines(dedupe_key);
  CREATE INDEX IF NOT EXISTS identity_lines_role ON identity_lines(role, kind, created_at);
`)
}
