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
    -- Repo-Bindung eines Direkt-Jobs (owner/repo aus dem GitHub-Konnektor):
    -- der Turn loest daraus Arbeitsbaum und Schreibziel auf, statt dass der
    -- Nutzer einen Workspace auf den geschuetzten Klon-Pfad registrieren muss.
    repo_id TEXT,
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
`
