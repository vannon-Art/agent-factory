// github.mjs — DDL-Block aus db/schema.mjs gezogen (Basis 4776aa5).
// Der SQL-Text ist zeilengleich; ausgefuehrt wird er in db/schema.mjs, in
// derselben Transaktion wie vorher.

export const GITHUB_SQL = `
  -- GitHub-Konnektor: genau eine Verbindung, kurzlebige OAuth-States und die
  -- verbundenen Repositories. Der Token liegt nur hier, nie im Trace.
  CREATE TABLE IF NOT EXISTS github_connection (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    login TEXT NOT NULL,
    token TEXT NOT NULL,
    scopes TEXT NOT NULL DEFAULT '',
    connected_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS github_oauth_states (
    state TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS github_repos (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL UNIQUE,
    default_branch TEXT NOT NULL,
    local_path TEXT NOT NULL,
    -- Opt-in: nur dieses Repository darf die Git-QA-Pipeline automatisch
    -- ausfuehren. Die Verbindung allein ist keine Erlaubnis fuer Pushes.
    factory_trusted INTEGER NOT NULL DEFAULT 0,
    connected_at TEXT NOT NULL
  );
  -- Eine QA-Runde ist ein Plan plus Ausfuehrungszustand. Der Plan wird vor
  -- jedem Push gespeichert; ein Neustart verliert keine Branch-Reihenfolge.
  CREATE TABLE IF NOT EXISTS github_integration_runs (
    id TEXT PRIMARY KEY,
    repo_id TEXT NOT NULL,
    base_branch TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'planned',
    max_parallel INTEGER NOT NULL DEFAULT 3,
    plan TEXT NOT NULL DEFAULT '{}',
    -- Modellgestuetzte Pruefung vor Stufe 3. Leer = noch nicht geprueft;
    -- ein Plan ohne diese Zeile darf nicht automatisch pushen.
    review TEXT NOT NULL DEFAULT '{}',
    reviewed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS github_integration_runs_repo ON github_integration_runs(repo_id, created_at);
  CREATE TABLE IF NOT EXISTS github_integration_branches (
    run_id TEXT NOT NULL,
    branch TEXT NOT NULL,
    head TEXT NOT NULL DEFAULT '',
    ahead INTEGER NOT NULL DEFAULT 0,
    behind INTEGER NOT NULL DEFAULT 0,
    changed_files INTEGER NOT NULL DEFAULT 0,
    deleted_files INTEGER NOT NULL DEFAULT 0,
    conflict INTEGER NOT NULL DEFAULT 0,
    risk_level INTEGER NOT NULL DEFAULT 0,
    action TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT 'pending',
    pr_number INTEGER,
    error TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (run_id, branch)
  );
`
