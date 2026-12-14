// events.mjs — DDL-Block aus db/schema.mjs gezogen (Basis 4776aa5).
// Der SQL-Text ist zeilengleich; ausgefuehrt wird er in db/schema.mjs, in
// derselben Transaktion wie vorher.

export const EVENTS_SQL = `
  CREATE TABLE IF NOT EXISTS events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    type TEXT NOT NULL,
    data TEXT NOT NULL,
    -- Outbox-Zustand: ohne diese Spalten ist events ein Audit-Log, keine
    -- zustellbare Queue. status='new' ist die einzige Startwahrheit.
    status TEXT NOT NULL DEFAULT 'new',
    attempts INTEGER NOT NULL DEFAULT 0,
    next_at INTEGER,
    handler TEXT,
    dedupe_key TEXT,
    correlation_id TEXT,
    -- SHA-256 der Nutzdaten zum Schreibzeitpunkt. 'dedupe_key' sagt, WELCHER
    -- Vorgang es ist; 'payload_hash' sagt, DASS die Zeile unveraendert ist.
    payload_hash TEXT
  );
  CREATE TABLE IF NOT EXISTS agent_status (
    agent_id TEXT PRIMARY KEY REFERENCES agents(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    state TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    open_tasks TEXT NOT NULL DEFAULT '[]',
    known_issues TEXT NOT NULL DEFAULT '[]',
    checked_roles TEXT NOT NULL DEFAULT '[]',
    handoff TEXT NOT NULL DEFAULT '',
    job_id TEXT,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS agent_status_role ON agent_status(role, updated_at);
`
