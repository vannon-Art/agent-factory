// Schritt 8 von 8 der additiven Migration: `agent_work_telemetry.job_id` war
// `TEXT NOT NULL UNIQUE`. Eine geloeschte Session nimmt ihre Jobs, aber nicht
// die Messung: die Zeile bleibt, job_id wird NULL. SQLite kann eine Spalte
// nicht per ALTER entschaerfen, deshalb ein Rebuild mit denselben Spalten und
// Indizes — idempotent, nur wenn die Spalte noch NOT NULL ist.
export function telemetryRebuild({ db, hasColumn }) {
  if (!hasColumn('agent_work_telemetry', 'job_id')) return
  const jobIdColumn = db.prepare('PRAGMA table_info(agent_work_telemetry)').all()
    .find((column) => column.name === 'job_id')
  if (Number(jobIdColumn?.notnull) !== 1) return
  db.exec('BEGIN IMMEDIATE')
  try {
    db.exec(`
        CREATE TABLE agent_work_telemetry_rebuild (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          job_id TEXT UNIQUE,
          agent_id TEXT NOT NULL,
          role TEXT NOT NULL,
          specialization TEXT NOT NULL DEFAULT '',
          task_domain TEXT NOT NULL DEFAULT '',
          skillset_key TEXT NOT NULL DEFAULT '',
          skill_ids TEXT NOT NULL DEFAULT '[]',
          quality_score REAL NOT NULL DEFAULT 0.5,
          efficiency_score REAL NOT NULL DEFAULT 0.5,
          composite_score REAL NOT NULL DEFAULT 0.5,
          quality_signals TEXT NOT NULL DEFAULT '{}',
          xp_delta INTEGER NOT NULL DEFAULT 0,
          tokens INTEGER NOT NULL DEFAULT 0,
          duration_ms INTEGER NOT NULL DEFAULT 0,
          context_atoms TEXT NOT NULL DEFAULT '[]',
          context_gamma REAL,
          context_gamma_reason TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );
        INSERT INTO agent_work_telemetry_rebuild (
          id, job_id, agent_id, role, specialization, task_domain, skillset_key,
          skill_ids, quality_score, efficiency_score, composite_score,
          quality_signals, xp_delta, tokens, duration_ms, context_atoms,
          context_gamma, context_gamma_reason, created_at
        )
        SELECT id, job_id, agent_id, role, specialization, task_domain, skillset_key,
          skill_ids, quality_score, efficiency_score, composite_score,
          quality_signals, xp_delta, tokens, duration_ms, context_atoms,
          context_gamma, context_gamma_reason, created_at
        FROM agent_work_telemetry;
        DROP TABLE agent_work_telemetry;
        ALTER TABLE agent_work_telemetry_rebuild RENAME TO agent_work_telemetry;
        CREATE INDEX IF NOT EXISTS agent_work_telemetry_agent ON agent_work_telemetry(agent_id, created_at);
        CREATE INDEX IF NOT EXISTS agent_work_telemetry_role ON agent_work_telemetry(role, created_at);
      `)
    db.exec('COMMIT')
  } catch (error) {
    // Aufraeumen: ein Rollback im Fehlerpfad darf den Originalfehler nicht ersetzen.
    try { db.exec('ROLLBACK') } catch {}
    throw error
  }
}
