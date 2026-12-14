// sessions.mjs — Sessions-, Rechte- und Routing-Tabellen, aus ddl/core.mjs
// gezogen (Zeilenlimit). Der SQL-Text ist zeilengleich; ausgefuehrt wird er
// in db/schema.mjs in derselben Transaktion, direkt nach dem Kernblock.

export const SESSIONS_SQL = `
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    project TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT 'active',
    budget_bytes INTEGER NOT NULL DEFAULT 64000,
    skill_outjob INTEGER NOT NULL DEFAULT 0,
    -- 0 = Kontextkompression aus, 1 = an. Der Status wird vor jedem
    -- Modellwechsel gelesen; ein Job darf die Entscheidung nicht raten.
    compress_enabled INTEGER NOT NULL DEFAULT 1,
    compress_budget_bytes INTEGER NOT NULL DEFAULT 0,
    -- Archiv ist ein zeitlich begrenzter Zustand, kein zweiter Projektordner.
    -- purge_after ist die einzige Loeschfrist; sie wird beim Archivieren aus
    -- ARCHIVE_RETENTION_DAYS berechnet und ueberlebt jeden Neustart.
    archived_at TEXT,
    purge_after TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_updated ON sessions(updated_at);
  CREATE TABLE IF NOT EXISTS session_notes (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    job_id TEXT,
    role TEXT NOT NULL,
    body TEXT NOT NULL,
    weight REAL NOT NULL DEFAULT 0.5,
    bytes INTEGER NOT NULL DEFAULT 0,
    source TEXT,
    trust REAL,
    revision INTEGER,
    -- Verdraengung ist ein Zustand, kein Loeschen: die Notiz bleibt lesbar,
    -- zaehlt aber nicht mehr ins Budget und nicht in den Digest.
    archived_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS session_notes_session ON session_notes(session_id, weight, created_at);
  -- Der Direktkanal ist Gespraechsverlauf, nicht Session-Notiz. Er gehoert
  -- genau einer Session und wird beim Loeschen mit ihr entfernt.
  CREATE TABLE IF NOT EXISTS session_messages (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    body TEXT NOT NULL,
    meta TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS session_messages_session ON session_messages(session_id, created_at);
  -- Jede Verdichtung ist Buchhaltung, kein fluechtiger Log: Level, Methode,
  -- Budget, Vorher/Nachher und das verdichtete Ergebnis bleiben an der Session.
  CREATE TABLE IF NOT EXISTS context_compressions (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    job_id TEXT,
    agent_id TEXT,
    level TEXT NOT NULL,
    method TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    status INTEGER NOT NULL DEFAULT 1,
    before_bytes INTEGER NOT NULL DEFAULT 0,
    after_bytes INTEGER NOT NULL DEFAULT 0,
    saved_bytes INTEGER NOT NULL DEFAULT 0,
    detail TEXT NOT NULL DEFAULT '{}',
    result TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS context_compressions_session ON context_compressions(session_id, level, created_at);
  CREATE INDEX IF NOT EXISTS context_compressions_job ON context_compressions(job_id, created_at);
  -- Ein abgeschlossener oder abgebrochener Lauf erweitert den Projektbericht.
  -- Die HTML-Sektion liegt in SQLite und wird mit der Session geloescht.
  CREATE TABLE IF NOT EXISTS session_reports (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    job_id TEXT,
    seq INTEGER NOT NULL DEFAULT 1,
    title TEXT NOT NULL,
    html TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS session_reports_session ON session_reports(session_id, seq);
  -- Freigaben sind persistiert, weil eine Zustimmung den Prozess und den Job
  -- ueberleben muss. command_key ist der sichtbare Geltungsbereich, nicht
  -- eine Behauptung des Modells.
  CREATE TABLE IF NOT EXISTS permission_requests (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    job_id TEXT,
    workspace TEXT NOT NULL DEFAULT '',
    tool TEXT NOT NULL,
    action TEXT NOT NULL,
    command TEXT NOT NULL DEFAULT '',
    command_key TEXT NOT NULL DEFAULT '',
    reason TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    decision TEXT,
    decided_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS permission_requests_status ON permission_requests(status, created_at);
  CREATE TABLE IF NOT EXISTS tool_grants (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    workspace TEXT NOT NULL DEFAULT '',
    tool TEXT NOT NULL,
    command_key TEXT NOT NULL DEFAULT '',
    command_exact TEXT,
    scope TEXT NOT NULL,
    uses INTEGER NOT NULL DEFAULT 0,
    max_uses INTEGER,
    created_at TEXT NOT NULL,
    expires_at TEXT
  );
  CREATE INDEX IF NOT EXISTS tool_grants_lookup ON tool_grants(session_id, tool, command_key, scope);
  -- Eine Contract-Anpassung ist ein Antrag mit Impact, keine stille Mutation.
  CREATE TABLE IF NOT EXISTS contract_requests (
    id TEXT PRIMARY KEY,
    mission_id TEXT,
    session_id TEXT,
    job_id TEXT,
    reason TEXT NOT NULL,
    scope TEXT NOT NULL DEFAULT '',
    acceptance TEXT NOT NULL DEFAULT '',
    impact TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending',
    decision TEXT,
    decided_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS contract_requests_status ON contract_requests(status, created_at);
  CREATE TABLE IF NOT EXISTS routing (
    key_id TEXT PRIMARY KEY,
    state TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  -- Messhistorie je Key: append-only, damit die UI zeigt, wie ein Limit
  -- entstanden ist. Der aktuelle Zustand bleibt in routing.
  CREATE TABLE IF NOT EXISTS routing_key_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    at TEXT NOT NULL,
    kind TEXT NOT NULL,
    rpm INTEGER NOT NULL DEFAULT 0,
    brake_rpm INTEGER,
    safe_rpm INTEGER,
    margin INTEGER,
    latency_ms INTEGER,
    status INTEGER,
    detail TEXT
  );
  CREATE INDEX IF NOT EXISTS routing_key_events_key ON routing_key_events(key_id, id);
  CREATE INDEX IF NOT EXISTS routing_key_events_provider ON routing_key_events(provider, id);
`
