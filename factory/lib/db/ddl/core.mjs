// core.mjs — DDL-Block aus db/schema.mjs gezogen (Basis 4776aa5).
// Der SQL-Text ist zeilengleich; ausgefuehrt wird er in db/schema.mjs, in
// derselben Transaktion wie vorher.

export const CORE_SQL = `
  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    pid INTEGER,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    outcome TEXT
  );
  CREATE TABLE IF NOT EXISTS agents (
    id TEXT PRIMARY KEY,
    -- Stabile Runtime-Identitaet. Die Rolle ist ein Profil, das Modell nur
    -- die aktuelle Ausfuehrungsbindung. Ein Modellwechsel darf diese Zeile
    -- nicht ersetzen.
    agent_key TEXT,
    team TEXT NOT NULL DEFAULT 'project',
    role TEXT NOT NULL,
    owner TEXT NOT NULL,
    state TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT,
    retired_at TEXT,
    jobs INTEGER NOT NULL DEFAULT 0,
    tokens INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS agents_role ON agents(role, state);
  -- agent_key/team indices werden in migrate.mjs nach den additiven Spalten
  -- angelegt. Auf einer Bestands-DB existieren sie hier noch nicht.
  CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    run_id TEXT REFERENCES runs(id),
    role TEXT NOT NULL,
    task TEXT NOT NULL,
    context TEXT NOT NULL DEFAULT '',
    model TEXT,
    provider TEXT,
    thread_id TEXT,
    state TEXT NOT NULL,
    status TEXT,
    exit INTEGER,
    error TEXT,
    agent_id TEXT,
    key_id TEXT,
    usage TEXT,
    contract TEXT,
    contract_error TEXT,
    result TEXT,
    result_preview TEXT,
    trimmed INTEGER NOT NULL DEFAULT 0,
    context_bytes INTEGER NOT NULL DEFAULT 0,
    context_window INTEGER NOT NULL DEFAULT 0,
    replaces_job_id TEXT,
    -- Control-Plane: Auftrag, Revision und Scheduler-Zustand gehoeren an den
    -- Job, nicht in den Prompt. Diese Spalten lagen vorher nur als
    -- ensureColumn in migrate.mjs — zwei Schemawahrheiten, jetzt eine.
    parent_id TEXT,
    session_id TEXT,
    workspace TEXT,
    approvals TEXT NOT NULL DEFAULT '[]',
    cancel_requested INTEGER NOT NULL DEFAULT 0,
    mission_id TEXT,
    revision INTEGER,
    trigger TEXT,
    acceptance TEXT,
    expected_result TEXT,
    priority INTEGER NOT NULL DEFAULT 0,
    depends_on TEXT NOT NULL DEFAULT '[]',
    batch_id TEXT,
    lease_until INTEGER,
    state_version INTEGER NOT NULL DEFAULT 1,
    dedupe_key TEXT,
    -- Persistierte Invalidierung: wurde diese Arbeit durch eine Scope-Revision
    -- ersetzt? Abgeleitetes stale reicht dafuer nicht, es verschwindet, wenn
    -- die Mission-Revision zurueckfaellt oder der Prozess neu startet.
    superseded_by INTEGER,
    superseded_at TEXT,
    job_kind TEXT NOT NULL DEFAULT 'work',
    -- Harte Bindung fuer Systemauftraege der Legacy-Agenten. Nur die Runtime
    -- darf solche Jobs erzeugen; der Zielkey wird vor dem Lauf validiert.
    target_agent_key TEXT,
    source_job_id TEXT,
    -- Gebundene Gilden-Identitaet (Persona). Leer = Altbestand; die Gilde
    -- ordnet solche Jobs der ersten Sitzreihe des Modells zu.
    guild_identity_id TEXT,
    activated_skills TEXT NOT NULL DEFAULT '[]',
    skill_outjob INTEGER NOT NULL DEFAULT 0,
    -- Gemessene Reasoning-Stufe des tatsaechlichen Modellaufrufs. Leer heisst
    -- unbekannt/nicht unterstuetzt, nicht "kein Denken".
    reasoning_effort TEXT,
    created_at TEXT NOT NULL,
    started_at TEXT,
    finished_at TEXT,
    -- Archiv statt Loeschen: dieser Zeitstempel markiert eine Job-Zeile, deren
    -- Session geloescht wurde. Die Zeile bleibt als Beleg fuer Ledger,
    -- Telemetrie und Kosten. Gelesen wird sie nur ueber die Sicht jobs_active
    -- (aktive Menge) bzw. ueber Punktabfragen nach id (Historie).
    archived_at TEXT
  );
  CREATE INDEX IF NOT EXISTS jobs_created ON jobs(created_at);
  CREATE INDEX IF NOT EXISTS jobs_state ON jobs(state);
  -- Ein Manager, der auf seinen kompletten Kind-Baum wartet, gibt seinen
  -- Worker frei. Die Runde und der Wartezeitpunkt bleiben in SQLite, damit
  -- ein Neustart die Delegationsschleife fortsetzen kann statt sie zu verlieren.
  CREATE TABLE IF NOT EXISTS job_waits (
    job_id TEXT PRIMARY KEY,
    rounds INTEGER NOT NULL DEFAULT 0,
    waiting_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  -- Der Nutzerkanal in einen Job hinein. Ein wartender Manager hat keinen
  -- LLM-Loop; ohne persistente Inbox erreicht ihn weder Korrektur noch
  -- Zwischenfrage. Eintraege bleiben liegen, bis ein Resume sie zustellt.
  CREATE TABLE IF NOT EXISTS job_inbox (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL,
    source TEXT NOT NULL,
    body TEXT NOT NULL,
    -- Die Klasse entscheidet, ob der Nutzer gefragt wird. Sie ist Zustand,
    -- kein Prompt-Hinweis, und muss einen Neustart ueberleben.
    kind TEXT NOT NULL DEFAULT 'info',
    dedupe_key TEXT,
    created_at TEXT NOT NULL,
    consumed_at TEXT
  );
  CREATE INDEX IF NOT EXISTS job_inbox_pending ON job_inbox(job_id, consumed_at);
  CREATE TABLE IF NOT EXISTS threads (
    id TEXT PRIMARY KEY,
    title TEXT,
    author TEXT NOT NULL,
    role TEXT,
    status TEXT NOT NULL DEFAULT 'open',
    mentions TEXT NOT NULL DEFAULT '[]',
    -- Das Forum gehoert zur Session: eine neue Session startet mit leerem
    -- Forum. NULL heisst globaler Bestand (vor dieser Spalte / ohne Session).
    session_id TEXT,
    created_at TEXT NOT NULL,
    closed_at TEXT
  );
  -- threads_session-Index entsteht erst in der Migration (nach der Spalte),
  -- sonst bricht der Start auf Bestandsdatenbanken ohne session_id.
  CREATE TABLE IF NOT EXISTS comments (
    id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
    author TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS comments_thread ON comments(thread_id, created_at);
  CREATE TABLE IF NOT EXISTS receipts (
    thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    delivered_at TEXT,
    fetched_at TEXT,
    seen_at TEXT,
    answered_at TEXT,
    PRIMARY KEY (thread_id, role)
  );
  CREATE TABLE IF NOT EXISTS role_modes (
    role TEXT PRIMARY KEY,
    mode TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS role_extra (
    role TEXT PRIMARY KEY,
    prompt TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS model_scores (
    scope TEXT NOT NULL,
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    valid INTEGER NOT NULL DEFAULT 0,
    failures INTEGER NOT NULL DEFAULT 0,
    total_ms INTEGER NOT NULL DEFAULT 0,
    total_tokens INTEGER NOT NULL DEFAULT 0,
    peak_tokens INTEGER NOT NULL DEFAULT 0,
    -- stale = 1 heisst: kein Job im Ledger traegt diese Zeile mehr. Ein Rebuild
    -- loescht sie nicht, er markiert sie. Loeschen setzte den gelernten Stand
    -- auf null; markieren sagt, dass der Wert alt ist, und nennt ihn weiter.
    stale INTEGER NOT NULL DEFAULT 0,
    vector TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (scope, provider, model)
  );
  -- Modell-Pool: per /models entdeckte und manuell gepflegte Modelle je
  -- Provider. Die statische Registry bleibt Default; diese Tabelle ist das
  -- Overlay fuer Allowlist, Preis, Free-Status und Routing-Gewicht.
  CREATE TABLE IF NOT EXISTS provider_models (
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'manual',
    context_window INTEGER,
    max_output_tokens INTEGER,
    price_in REAL,
    price_out REAL,
    free INTEGER NOT NULL DEFAULT 0,
    weight REAL NOT NULL DEFAULT 1,
    -- pool = Nutzerauswahl. Ein /models-Fetch fuellt nur den Katalog;
    -- geroutet wird, was der Nutzer hier bewusst auswaehlt.
    pool INTEGER NOT NULL DEFAULT 0,
    -- enabled ist daraus abgeleitet (pool && !stale && weight > 0) und bleibt
    -- als kompatibler Lesewert in der Zeile.
    enabled INTEGER NOT NULL DEFAULT 0,
    stale INTEGER NOT NULL DEFAULT 0,
    fetched_at TEXT NOT NULL,
    PRIMARY KEY (provider, model)
  );
  -- Gewichts-Historie: jede echte Praeferenzaenderung mit Zeitpunkt. Ohne
  -- diese Zeitreihe gibt es kein Vorher/Nachher und damit keinen Beleg, ob
  -- ein Gewicht geholfen hat. Append-only, keine Updates.
  CREATE TABLE IF NOT EXISTS weight_history (
    id TEXT PRIMARY KEY,
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    weight REAL NOT NULL,
    source TEXT NOT NULL DEFAULT 'api',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS weight_history_model ON weight_history(provider, model, created_at);
  -- Capability facts (context, tokenizer, output reserve, rate limits,
  -- embedding/rerank, source/trust) are deliberately separate from learned
  -- model_scores quality/efficiency vectors.
  CREATE TABLE IF NOT EXISTS model_capabilities (
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    context_window INTEGER NOT NULL,
    max_input_tokens INTEGER NOT NULL,
    max_output_tokens INTEGER NOT NULL,
    output_reservation INTEGER NOT NULL,
    tokenizer TEXT NOT NULL DEFAULT 'unknown',
    token_count_method TEXT NOT NULL DEFAULT 'utf8-bytes/3',
    bytes_per_token REAL NOT NULL DEFAULT 3,
    supports_thinking INTEGER,
    embedding_dimensions INTEGER,
    supports_rerank INTEGER,
    max_batch_size INTEGER,
    rpm_limit INTEGER,
    tpm_limit INTEGER,
    inflight_limit INTEGER,
    free_tier TEXT NOT NULL DEFAULT '{}',
    source TEXT NOT NULL DEFAULT 'unknown',
    profile_updated_at TEXT,
    expires_at TEXT,
    trust TEXT NOT NULL DEFAULT 'unknown',
    profile_version INTEGER NOT NULL DEFAULT 0,
    expired INTEGER NOT NULL DEFAULT 0,
    stale INTEGER NOT NULL DEFAULT 1,
    unknown_fields TEXT NOT NULL DEFAULT '[]',
    checked_at TEXT NOT NULL,
    PRIMARY KEY (provider, model)
  );
  CREATE INDEX IF NOT EXISTS model_capabilities_trust ON model_capabilities(trust, expires_at);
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
