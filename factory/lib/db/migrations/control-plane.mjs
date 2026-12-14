// Schritt 7 von 8 der additiven Migration: die Control-Plane-Spalten von Jobs, Events
// und Session-Notizen. Dieselbe Liste steht im DDL; hier bekommen Bestands-DBs
// sie additiv. Die Indizes stehen hinter den Spalten.
export function controlPlane({ db, ensureColumn }) {
  for (const [table, defs] of [
    ['jobs', [
      'mission_id TEXT', 'revision INTEGER', 'trigger TEXT', 'acceptance TEXT',
      'expected_result TEXT', 'priority INTEGER NOT NULL DEFAULT 0',
      "depends_on TEXT NOT NULL DEFAULT '[]'", 'batch_id TEXT',
      'lease_until INTEGER', 'state_version INTEGER NOT NULL DEFAULT 1',
      'dedupe_key TEXT',
    ]],
    ['events', [
      "status TEXT NOT NULL DEFAULT 'new'", 'attempts INTEGER NOT NULL DEFAULT 0',
      'next_at INTEGER', 'handler TEXT', 'dedupe_key TEXT', 'correlation_id TEXT',
    ]],
    ['session_notes', ['source TEXT', 'trust REAL', 'revision INTEGER', 'archived_at TEXT']],
  ]) {
    for (const def of defs) ensureColumn(table, def)
  }
  // Indizes erst nach den Spalten: auf einer Bestands-DB existiert mission_id
  // vorher nicht, und CREATE INDEX wuerde den Start mit "no such column" toeten.
  db.exec(`
  CREATE INDEX IF NOT EXISTS jobs_mission_rev ON jobs(mission_id, revision);
  CREATE INDEX IF NOT EXISTS jobs_queue ON jobs(state, priority, created_at);
  CREATE UNIQUE INDEX IF NOT EXISTS jobs_dedupe ON jobs(dedupe_key) WHERE dedupe_key IS NOT NULL;
  CREATE INDEX IF NOT EXISTS events_outbox ON events(status, next_at);
`)
}
