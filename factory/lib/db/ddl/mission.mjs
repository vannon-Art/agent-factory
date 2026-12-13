// mission.mjs — DDL-Block aus db/schema.mjs gezogen (Basis 4776aa5).
// Der SQL-Text ist zeilengleich; ausgefuehrt wird er in db/schema.mjs, in
// derselben Transaktion wie vorher.

export const MISSION_SQL = `
  CREATE TABLE IF NOT EXISTS missions (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    goal TEXT NOT NULL,
    state TEXT NOT NULL,
    stage TEXT NOT NULL,
    stage_index INTEGER NOT NULL DEFAULT 0,
    -- Der Plan-Schritt, der diese Stufe ausgeloest hat. advance adressiert
    -- die Stufe ueber stage + diesen Schritt, nicht ueber den Array-Index:
    -- ein Replan mit anderer Zeilenzahl darf nicht auf den falschen Job zeigen.
    stage_step_id TEXT,
    scope TEXT NOT NULL DEFAULT '',
    acceptance TEXT NOT NULL DEFAULT '',
    -- Proportionalitaet des Auftrags: small/standard/deep. Die Runtime nutzt
    -- sie als Prompt-Hinweis; die Stufenwahrheit bleibt der Plan.
    work_shape TEXT NOT NULL DEFAULT 'standard',
    -- Rechte-Preflight des Laufs als JSON (erlaubt/gesperrt/offen). Der Wert
    -- entsteht vor Stufe 1 und ist danach ein Fakt des Auftrags, keine Frage.
    rights TEXT NOT NULL DEFAULT '',
    revision INTEGER NOT NULL DEFAULT 1,
    stall_at TEXT,
    replan_pending INTEGER NOT NULL DEFAULT 0,
    -- Release-Versuche ueberleben den Prozess. Ein Neustart darf denselben
    -- fehlschlagenden Snapshot nicht wieder bei null beginnen lassen.
    release_attempts INTEGER NOT NULL DEFAULT 0,
    -- Gebundenes Fabrik-Repository. Nur ein Klon, den die Fabrik selbst
    -- angelegt hat, darf Arbeitsbaum eines Auftrags sein.
    repo_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  -- Rechtfertigungsprotokoll des Schreib-Guards: jeder abgelehnte Schreibversuch
  -- mit Akteur, Werkzeug, Ziel und Grund. Append-only, damit niemand die Spur
  -- eines Versuchs nachtraeglich aufraeumt.
  CREATE TABLE IF NOT EXISTS write_denials (
    id TEXT PRIMARY KEY,
    at TEXT NOT NULL,
    job_id TEXT,
    role TEXT,
    tool TEXT NOT NULL DEFAULT '',
    path TEXT NOT NULL DEFAULT '',
    code TEXT NOT NULL DEFAULT '',
    reason TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS write_denials_at ON write_denials(at);
  -- Rechte je Werkzeug und Pfadbereich. Eine Freigabe wird hier zur
  -- Erlaubnis, eine Ablehnung zur Sperre; beides ist widerrufbar. Die Zeilen
  -- sind die Wahrheit, missions.rights ist der daraus gerenderte Prompt.
  CREATE TABLE IF NOT EXISTS mission_rights (
    id TEXT PRIMARY KEY,
    mission_id TEXT,
    session_id TEXT NOT NULL,
    tool TEXT NOT NULL,
    paths TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'preflight',
    reason TEXT NOT NULL DEFAULT '',
    decided_by TEXT,
    decided_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS mission_rights_mission ON mission_rights(mission_id, status);
  CREATE INDEX IF NOT EXISTS mission_rights_session ON mission_rights(session_id, status);
  CREATE TABLE IF NOT EXISTS mission_stages (
    mission_id TEXT NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
    stage TEXT NOT NULL,
    state TEXT NOT NULL,
    job_id TEXT,
    step_id TEXT,
    error TEXT,
    report TEXT NOT NULL DEFAULT '',
    started_at TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (mission_id, stage)
  );
  CREATE INDEX IF NOT EXISTS missions_state ON missions(state, updated_at);
  -- Der Fragenkatalog ist ein Entwurf, bis der Nutzer ihn freigibt. Die
  -- JSON-Zeile bleibt die Wahrheit; die Spalten sind nur Adresse und Status.
  CREATE TABLE IF NOT EXISTS question_catalogs (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    goal TEXT NOT NULL,
    context TEXT NOT NULL DEFAULT '',
    workspace TEXT NOT NULL DEFAULT '',
    catalog_json TEXT NOT NULL,
    status TEXT NOT NULL,
    mission_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS question_catalogs_session ON question_catalogs(session_id, created_at);
  -- Ein Battle ist ein persistierter Entwurf, kein Job-Ergebnis. Ohne
  -- Freigabe bleibt der Folgejob zu; die Zeile ueberlebt einen Neustart.
  CREATE TABLE IF NOT EXISTS battles (
    id TEXT PRIMARY KEY,
    mission_id TEXT,
    session_id TEXT,
    catalog_id TEXT NOT NULL,
    job_id TEXT,
    status TEXT NOT NULL,
    battle_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS battles_mission ON battles(mission_id, created_at);
  -- Zwischenberichte sind ein eigener Strom, keine Contract-Beigabe. Sie
  -- bleiben abrufbar, auch wenn die Stage laengst terminal ist.
  CREATE TABLE IF NOT EXISTS mission_reports (
    id TEXT PRIMARY KEY,
    mission_id TEXT NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
    stage TEXT NOT NULL,
    job_id TEXT,
    source TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS mission_reports_mission ON mission_reports(mission_id, created_at);
  -- Ein Release ist die persistente Freigabe zwischen fertigem Loop und Git.
  -- Diff/Evidenz werden beim Vorbereiten eingefroren; der Approve-Pfad ist
  -- danach eine idempotente, explizit freigegebene Operation.
  CREATE TABLE IF NOT EXISTS releases (
    id TEXT PRIMARY KEY,
    scope_type TEXT NOT NULL,
    scope_id TEXT NOT NULL,
    session_id TEXT,
    mission_id TEXT,
    state TEXT NOT NULL,
    mode TEXT NOT NULL,
    tone TEXT NOT NULL,
    evidence TEXT NOT NULL DEFAULT '',
    diff TEXT NOT NULL DEFAULT '',
    diff_stat TEXT NOT NULL DEFAULT '',
    job_count INTEGER NOT NULL DEFAULT 0,
    file_count INTEGER NOT NULL DEFAULT 0,
    branch TEXT,
    remote TEXT,
    base TEXT,
    head_sha TEXT,
    snapshot_hash TEXT,
    diff_truncated INTEGER NOT NULL DEFAULT 0,
    commit_message TEXT,
    commit_sha TEXT,
    pr_url TEXT,
    operations TEXT NOT NULL DEFAULT '[]',
    background TEXT NOT NULL DEFAULT '{}',
    error TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    completed_at TEXT,
    UNIQUE(scope_type, scope_id)
  );
  CREATE INDEX IF NOT EXISTS releases_state ON releases(state, updated_at);
  CREATE INDEX IF NOT EXISTS releases_session ON releases(session_id, created_at);

  -- Erwartungsplan: Schritte sind Daten, kein Prosa-Job-Result. Eine Revision
  -- ist unveraenderlich; eine Aenderung erzeugt eine neue Zeile, keine
  -- Ueberschreibung.
  CREATE TABLE IF NOT EXISTS mission_steps (
    id TEXT PRIMARY KEY,
    mission_id TEXT NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    ordinal INTEGER NOT NULL,
    title TEXT NOT NULL,
    purpose TEXT NOT NULL DEFAULT '',
    depends_on TEXT NOT NULL DEFAULT '[]',
    expected_result TEXT NOT NULL DEFAULT '',
    acceptance TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT 'pending',
    job_id TEXT,
    -- Persistierte Stufe des Schritts. Vorher wurde sie aus dem ID-Praefix
    -- geraten; nach einem Replan mit anderer Zeilenzahl war das die falsche
    -- Wahrheit. Die Spalte ist die Wahrheit, das Praefix nur die Herkunft.
    stage_kind TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS mission_steps_order ON mission_steps(mission_id, revision, ordinal);
  CREATE TABLE IF NOT EXISTS mission_revisions (
    mission_id TEXT NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    scope TEXT NOT NULL DEFAULT '',
    acceptance TEXT NOT NULL DEFAULT '',
    plan_json TEXT NOT NULL DEFAULT '[]',
    author TEXT NOT NULL DEFAULT 'user',
    created_at TEXT NOT NULL,
    PRIMARY KEY (mission_id, revision)
  );
  -- Eskalation ist ein Fall, kein Kommentar. Ohne Owner und naechste Aktion
  -- ist eine Blockade nur ein Zustand, den niemand bearbeitet.
  CREATE TABLE IF NOT EXISTS escalations (
    id TEXT PRIMARY KEY,
    mission_id TEXT,
    job_id TEXT,
    cause TEXT NOT NULL,
    evidence TEXT NOT NULL DEFAULT '',
    severity TEXT NOT NULL DEFAULT 'normal',
    owner TEXT NOT NULL,
    next_action TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL,
    resolved_at TEXT
  );
  CREATE INDEX IF NOT EXISTS escalations_open ON escalations(state, created_at);
  -- Ein Batch ist eine adressierbare Einheit, damit "laufenden Batch
  -- ergaenzen" kein Wunsch bleibt. Gruppen sind keine zweite Queue.
  CREATE TABLE IF NOT EXISTS batches (
    id TEXT PRIMARY KEY,
    mission_id TEXT,
    revision INTEGER,
    state TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL
  );
  -- Genau ein Schreiber pro Workspace. Der Lock ist eine Lease, kein
  -- Prozessmutex: ein toter Halter laeuft ab, statt den Workspace zu sperren.
  CREATE TABLE IF NOT EXISTS workspace_locks (
    workspace TEXT PRIMARY KEY,
    job_id TEXT NOT NULL,
    lease_until INTEGER NOT NULL
  );
  -- Jede Reparatur mit Ursache, Aktion und Ergebnis. Ein Recovery-Lauf ohne
  -- Protokoll ist ein Neustart mit Selbstvertrauen.
  CREATE TABLE IF NOT EXISTS recoveries (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    ref_id TEXT,
    cause TEXT NOT NULL,
    action TEXT NOT NULL,
    result TEXT NOT NULL,
    at TEXT NOT NULL
  );
  -- Append-only Progressions-Ledger. source_key macht den Replay-Sync idempotent.
`
