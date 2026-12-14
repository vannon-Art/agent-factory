// Schritt 2 von 8 der additiven Migration: GitHub-Vertrauen und Integrationstabellen,
// der exakte Grant-Schluessel und die Spalten der gelernten Skills. Jeder Index
// steht hinter seiner Spalte.
export function githubAndGrants({ db, ensureColumn }) {
  // GitHub: Vertrauen ist ein Opt-in je Repository, keine Eigenschaft der
  // Verbindung. Bestandsrepos starten ohne Automatik.
  ensureColumn('github_repos', 'factory_trusted INTEGER NOT NULL DEFAULT 0')
  db.exec(`
  CREATE TABLE IF NOT EXISTS github_integration_runs (
    id TEXT PRIMARY KEY,
    repo_id TEXT NOT NULL,
    base_branch TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'planned',
    max_parallel INTEGER NOT NULL DEFAULT 3,
    plan TEXT NOT NULL DEFAULT '{}',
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
`)
  ensureColumn('tool_grants', 'command_exact TEXT')
  // Der Index darf erst nach der Spalte entstehen: Bestands-DBs ohne
  // command_exact wuerden sonst schon beim Schema-Import mit "no such column"
  // sterben, bevor die additive Migration ueberhaupt laufen kann.
  db.exec('CREATE INDEX IF NOT EXISTS tool_grants_exact ON tool_grants(session_id, tool, command_exact, scope)')
  ensureColumn('agent_skills', 'triggers TEXT NOT NULL DEFAULT \'[]\'')
  ensureColumn('agent_skills', 'directive TEXT NOT NULL DEFAULT \'\'')
  ensureColumn('agent_skills', 'animation_spec TEXT NOT NULL DEFAULT \'{}\'')
  ensureColumn('agent_skills', 'crafted_by TEXT NOT NULL DEFAULT \'system\'')
  ensureColumn('agent_skills', 'source_outjob_id TEXT')
  ensureColumn('agent_skills', 'last_activated_at TEXT')
  ensureColumn('agent_skills', 'activation_count INTEGER NOT NULL DEFAULT 0')
  // Empirische Skillwerte sind additive Spalten; alte Skills starten neutral und
  // sammeln erst nach echten terminalen Jobs belastbare Stichproben.
  ensureColumn('agent_skills', 'impact_weight REAL NOT NULL DEFAULT 1.0')
  ensureColumn('agent_skills', 'utility_score REAL NOT NULL DEFAULT 0.5')
  ensureColumn('agent_skills', 'avg_quality REAL NOT NULL DEFAULT 0.5')
  ensureColumn('agent_skills', 'avg_efficiency REAL NOT NULL DEFAULT 0.5')
  ensureColumn('agent_skills', 'eval_samples INTEGER NOT NULL DEFAULT 0')
}
