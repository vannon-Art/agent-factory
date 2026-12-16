// skills.mjs — DDL-Block aus db/schema.mjs gezogen (Basis 4776aa5).
// Der SQL-Text ist zeilengleich; ausgefuehrt wird er in db/schema.mjs, in
// derselben Transaktion wie vorher.

export const SKILLS_SQL = `
  CREATE TABLE IF NOT EXISTS progression_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_key TEXT NOT NULL UNIQUE,
    event_id INTEGER,
    agent_id TEXT,
    role TEXT NOT NULL,
    category TEXT NOT NULL,
    xp_delta INTEGER NOT NULL DEFAULT 0,
    outcome TEXT NOT NULL,
    reason TEXT NOT NULL,
    ref_id TEXT,
    meta TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS progression_role ON progression_ledger(role, created_at);
  CREATE INDEX IF NOT EXISTS progression_agent ON progression_ledger(agent_id, created_at);
  CREATE INDEX IF NOT EXISTS progression_event ON progression_ledger(event_id);
  -- Skill-Pools, Lernimpulse & Secret-Power-Fusionen je Agenten-Instanz.
  CREATE TABLE IF NOT EXISTS agent_skills (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL,
    role TEXT NOT NULL,
    skill_key TEXT NOT NULL,
    name TEXT NOT NULL,
    short_label TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '◆',
    domain TEXT NOT NULL,
    origin_work TEXT NOT NULL,
    level INTEGER NOT NULL DEFAULT 1,
    xp INTEGER NOT NULL DEFAULT 0,
    next_xp INTEGER NOT NULL DEFAULT 30,
    is_secret_power INTEGER NOT NULL DEFAULT 0,
    power_value INTEGER NOT NULL DEFAULT 10,
    fused_from TEXT NOT NULL DEFAULT '[]',
    slot_index INTEGER NOT NULL DEFAULT 0,
    triggers TEXT NOT NULL DEFAULT '[]',
    directive TEXT NOT NULL DEFAULT '',
    animation_spec TEXT NOT NULL DEFAULT '{}',
    crafted_by TEXT NOT NULL DEFAULT 'system',
    source_outjob_id TEXT,
    last_activated_at TEXT,
    activation_count INTEGER NOT NULL DEFAULT 0,
    impact_weight REAL NOT NULL DEFAULT 1.0,
    utility_score REAL NOT NULL DEFAULT 0.5,
    avg_quality REAL NOT NULL DEFAULT 0.5,
    avg_efficiency REAL NOT NULL DEFAULT 0.5,
    eval_samples INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(agent_id, skill_key)
  );
  CREATE INDEX IF NOT EXISTS agent_skills_agent ON agent_skills(agent_id, slot_index);
  CREATE INDEX IF NOT EXISTS agent_skills_role ON agent_skills(role, updated_at);

  CREATE TABLE IF NOT EXISTS skill_activations (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL,
    agent_id TEXT NOT NULL,
    role TEXT NOT NULL,
    skill_id TEXT NOT NULL,
    skill_key TEXT NOT NULL,
    skill_name TEXT NOT NULL,
    level INTEGER NOT NULL DEFAULT 1,
    is_secret_power INTEGER NOT NULL DEFAULT 0,
    animation_spec TEXT NOT NULL DEFAULT '{}',
    match_reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE(job_id, skill_id)
  );
  CREATE INDEX IF NOT EXISTS skill_activations_job ON skill_activations(job_id);
  CREATE INDEX IF NOT EXISTS skill_activations_agent ON skill_activations(agent_id, created_at);
  CREATE INDEX IF NOT EXISTS skill_activations_created ON skill_activations(created_at);

  CREATE TABLE IF NOT EXISTS agent_skill_prefs (
    agent_id TEXT PRIMARY KEY,
    auto_fuse INTEGER NOT NULL DEFAULT 0,
    max_slots INTEGER NOT NULL DEFAULT 4,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS skill_impulses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_key TEXT NOT NULL UNIQUE,
    event_id INTEGER,
    job_id TEXT,
    mission_id TEXT,
    agent_id TEXT,
    role TEXT NOT NULL,
    domain TEXT NOT NULL,
    difficulty INTEGER NOT NULL DEFAULT 1,
    xp_gain INTEGER NOT NULL DEFAULT 0,
    skill_key TEXT NOT NULL,
    skill_name TEXT NOT NULL,
    action TEXT NOT NULL,
    prev_level INTEGER NOT NULL DEFAULT 1,
    new_level INTEGER NOT NULL DEFAULT 1,
    is_secret_power INTEGER NOT NULL DEFAULT 0,
    summary TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS skill_impulses_agent ON skill_impulses(agent_id, created_at);
  CREATE INDEX IF NOT EXISTS skill_impulses_job ON skill_impulses(job_id);
  CREATE INDEX IF NOT EXISTS skill_impulses_role ON skill_impulses(role, created_at);

  -- Terminale Arbeit wird getrennt von XP bewertet. job_id ist der Replay-Schluessel.
  -- job_id ist bewusst nullable: verschwindet eine Session mit ihren Jobs, bleibt
  -- die Messung als Zeile stehen und verliert nur die Verbindung. SQLite erlaubt
  -- mehrere NULL in einem UNIQUE-Index; Bestands-DBs entschaerft migrate.mjs
  -- per Tabellen-Rebuild (ALTER TABLE kann NOT NULL nicht entfernen).
  CREATE TABLE IF NOT EXISTS agent_work_telemetry (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id TEXT UNIQUE,
    agent_id TEXT NOT NULL,
    role TEXT NOT NULL,
    -- Spezialisierung ist die fachliche Achse (Design/Engine/QA/...), nicht
    -- die breite task_domain. Sie wird aus Auftrag und Rolle abgeleitet und
    -- bleibt fuer die UI und die spaetere Skill-Auswahl lesbar.
    specialization TEXT NOT NULL DEFAULT '',
    task_domain TEXT NOT NULL DEFAULT '',
    skillset_key TEXT NOT NULL DEFAULT '',
    skill_ids TEXT NOT NULL DEFAULT '[]',
    quality_score REAL NOT NULL DEFAULT 0.5,
    efficiency_score REAL NOT NULL DEFAULT 0.5,
    composite_score REAL NOT NULL DEFAULT 0.5,
    -- Die Signale, aus denen quality_score entstand: Contract, Evidence-Anzahl,
    -- Evidence-Arten, Nachweis zum Auftrag, Warnung, Contract-Fehler. Ohne sie
    -- waere der Wert eine Behauptung ohne Beleg.
    quality_signals TEXT NOT NULL DEFAULT '{}',
    xp_delta INTEGER NOT NULL DEFAULT 0,
    tokens INTEGER NOT NULL DEFAULT 0,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    -- Kontextguete: kritische Abschnitte mit Position und Formatflags sowie das
    -- daraus gerechnete Gamma. Leer, solange kein Prompt gebaut wurde.
    context_atoms TEXT NOT NULL DEFAULT '[]',
    context_gamma REAL,
    context_gamma_reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS agent_work_telemetry_agent ON agent_work_telemetry(agent_id, created_at);
  CREATE INDEX IF NOT EXISTS agent_work_telemetry_role ON agent_work_telemetry(role, created_at);

  -- Historische Skill-Sets: nur Kombinationen mit realen Aktivierungen werden bewertet.
  CREATE TABLE IF NOT EXISTS skill_combo_stats (
    agent_id TEXT NOT NULL,
    role TEXT NOT NULL,
    combo_key TEXT NOT NULL,
    skill_names TEXT NOT NULL DEFAULT '[]',
    samples INTEGER NOT NULL DEFAULT 0,
    avg_quality REAL NOT NULL DEFAULT 0.5,
    avg_efficiency REAL NOT NULL DEFAULT 0.5,
    avg_composite REAL NOT NULL DEFAULT 0.5,
    avg_xp_delta REAL NOT NULL DEFAULT 0,
    combo_weight REAL NOT NULL DEFAULT 1.0,
    last_job_id TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (agent_id, combo_key)
  );
  CREATE INDEX IF NOT EXISTS skill_combo_stats_weight ON skill_combo_stats(agent_id, combo_weight DESC);

  -- Agent Coins: eigener idempotenter Ledger. Mint-Eintraege entstehen aus
  -- echten XP (4 XP = 1 Coin je Rolle, Zielstand im ref_key); Ausgaben sind
  -- negative Eintraege mit eigenem Belegschluessel. balance_after ist der
  -- Kontostand nach diesem Eintrag, nie eine UI-Rechnung.
  CREATE TABLE IF NOT EXISTS coin_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ref_key TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL,
    amount INTEGER NOT NULL,
    balance_after INTEGER NOT NULL,
    role TEXT,
    agent_id TEXT,
    ref_id TEXT,
    reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS coin_ledger_created ON coin_ledger(created_at);
  CREATE INDEX IF NOT EXISTS coin_ledger_role ON coin_ledger(role, created_at);

  -- Gacha-Zuege: request_id ist der Idempotenz-Schluessel; ein Zug bucht
  -- genau eine negative Coin-Zeile und genau eine Rekrutierung.
  CREATE TABLE IF NOT EXISTS gacha_pulls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    request_id TEXT NOT NULL UNIQUE,
    card_key TEXT NOT NULL,
    card_role TEXT NOT NULL,
    rarity TEXT NOT NULL,
    agent_id TEXT NOT NULL,
    cost INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS gacha_pulls_created ON gacha_pulls(created_at);

  -- Persistente Skill-Laeufe (Blueprint v2): ein Run je Inhalts-Hash oder
  -- Aufrufer-Kennung; Schritte einzeln resume-faehig, Ergebnisse stets
  -- als JSON am Schritt, nie nur im Protokoll.
  CREATE TABLE IF NOT EXISTS skill_runs (
    id TEXT PRIMARY KEY,
    blueprint_id TEXT NOT NULL,
    blueprint_version INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL,
    input_json TEXT NOT NULL DEFAULT '{}',
    blueprint_json TEXT NOT NULL DEFAULT '{}',
    result_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS skill_runs_created ON skill_runs(created_at);
  CREATE TABLE IF NOT EXISTS skill_run_steps (
    run_id TEXT NOT NULL,
    step_id TEXT NOT NULL,
    step_index INTEGER NOT NULL DEFAULT 0,
    skill_id TEXT,
    status TEXT NOT NULL,
    output_json TEXT NOT NULL DEFAULT '{}',
    violations_json TEXT NOT NULL DEFAULT '[]',
    started_at TEXT,
    finished_at TEXT,
    PRIMARY KEY (run_id, step_id)
  );
  CREATE INDEX IF NOT EXISTS skill_run_steps_run ON skill_run_steps(run_id, step_index);

  -- Project Intelligence: deterministische Projektprofile, Testplaene mit
  -- Snapshot-Hash und strukturierte Testlaeufe (kein Modellaufruf).
  CREATE TABLE IF NOT EXISTS project_profiles (
    root TEXT PRIMARY KEY,
    profile_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS test_plans (
    id TEXT PRIMARY KEY,
    root TEXT NOT NULL,
    adapter TEXT,
    coverage TEXT NOT NULL,
    changed_files_json TEXT NOT NULL DEFAULT '[]',
    plan_json TEXT NOT NULL DEFAULT '{}',
    snapshot_hash TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS test_plans_created ON test_plans(created_at);
  CREATE TABLE IF NOT EXISTS test_runs (
    id TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL,
    status TEXT NOT NULL,
    results_json TEXT NOT NULL DEFAULT '[]',
    started_at TEXT NOT NULL,
    finished_at TEXT
  );
  CREATE INDEX IF NOT EXISTS test_runs_plan ON test_runs(plan_id, started_at);

  -- Habit Skills: vom Nutzer/Projekt besessene Arbeitsmuster (getrennt
  -- von Agenteninstanzen). Ticker wird nur durch echte Ereignisse
  -- fortgeschrieben; eigene Ausfuehrungen verstaerken nie das Muster.
  CREATE TABLE IF NOT EXISTS habit_patterns (
    id TEXT PRIMARY KEY,
    project_key TEXT NOT NULL,
    pattern_key TEXT NOT NULL,
    name TEXT NOT NULL,
    source TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'candidate',
    provenance_json TEXT NOT NULL DEFAULT '{}',
    ticker_json TEXT NOT NULL DEFAULT '{}',
    threshold_base INTEGER NOT NULL DEFAULT 5,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(project_key, pattern_key)
  );
  CREATE INDEX IF NOT EXISTS habit_patterns_project ON habit_patterns(project_key, status);
  CREATE INDEX IF NOT EXISTS habit_patterns_key ON habit_patterns(pattern_key);

  -- Atomisierung: Research-/Paket-Ergebnisse je Lauf nachvollziehbar.
  CREATE TABLE IF NOT EXISTS atomize_runs (
    id TEXT PRIMARY KEY,
    root TEXT NOT NULL,
    goal TEXT NOT NULL DEFAULT '',
    result_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );

  -- Skill-Schritte: Ein Skill kann aus mehreren Schritten bestehen, die
  -- als abhaengige Jobs laufen (Step-Runner auf Job-Basis, keine
  -- Parallelwelt). Abhaengigkeit ueber depends_on_key; NULL = parallel.
  CREATE TABLE IF NOT EXISTS skill_steps (
    id TEXT PRIMARY KEY,
    skill_id TEXT NOT NULL,
    agent_id TEXT NOT NULL,
    step_index INTEGER NOT NULL,
    step_key TEXT NOT NULL,
    title TEXT NOT NULL,
    directive TEXT NOT NULL DEFAULT '',
    depends_on_key TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(skill_id, step_key)
  );
  CREATE INDEX IF NOT EXISTS skill_steps_skill ON skill_steps(skill_id, step_index);
  CREATE TABLE IF NOT EXISTS skill_step_runs (
    id TEXT PRIMARY KEY,
    step_id TEXT NOT NULL,
    skill_id TEXT NOT NULL,
    agent_id TEXT NOT NULL,
    source_job_id TEXT NOT NULL,
    job_id TEXT NOT NULL UNIQUE,
    state TEXT NOT NULL DEFAULT 'waiting',
    created_at TEXT NOT NULL,
    finished_at TEXT
  );
  CREATE INDEX IF NOT EXISTS skill_step_runs_job ON skill_step_runs(job_id);
  CREATE INDEX IF NOT EXISTS skill_step_runs_step ON skill_step_runs(step_id, created_at);

  -- Skill-Pakete (Library): versionierte, importierte oder Factory-eigene
  -- Skill-Module. KEINE Progressionsdaten — agent_skills bleibt die einzige
  -- Wahrheit fuer Agentenfaehigkeiten (§6: Library != Progression).
  CREATE TABLE IF NOT EXISTS skill_packages (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    version TEXT NOT NULL DEFAULT '0.0.0',
    kind TEXT NOT NULL DEFAULT 'guidance',
    source TEXT NOT NULL DEFAULT 'import',
    origin_path TEXT NOT NULL DEFAULT '',
    content_hash TEXT NOT NULL DEFAULT '',
    trust TEXT NOT NULL DEFAULT 'unknown',
    status TEXT NOT NULL DEFAULT 'active',
    manifest_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS skill_packages_status ON skill_packages(status, kind);

`
