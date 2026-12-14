// Schritt 3 von 8 der additiven Migration: Scope und Abnahme der Mission, ihre
// Revision, die Planfelder und die Eingabeklassifikation der Inbox.
export function missionsAndInbox({ db, ensureColumn }) {
  // Scope ist ein Objekt mit Revision, nicht ein eingefrorener Satz im Prompt.
  ensureColumn('missions', 'scope TEXT NOT NULL DEFAULT \'\'')
  ensureColumn('missions', 'acceptance TEXT NOT NULL DEFAULT \'\'')
  ensureColumn('missions', 'work_shape TEXT NOT NULL DEFAULT \'standard\'')
  // Die erste Shape-Heuristik machte aus jedem "klein" eine kleine Mission, auch
  // aus einer 14.000-Zeichen-Spezifikation. Die Ableitung ist korrigierbar;
  // eine lange Mission mit small ist nach der aktuellen Regel unmoeglich.
  db.exec("UPDATE missions SET work_shape = 'standard' WHERE work_shape = 'small' AND LENGTH(scope) > 600")
  ensureColumn('missions', 'revision INTEGER NOT NULL DEFAULT 1')
  ensureColumn('missions', 'stall_at TEXT')
  // Eine Scope-Aenderung verwirft die Arbeit unter der alten Revision. Das Flag
  // haelt fest, dass die Neuplanung noch aussteht, damit sie nicht verloren geht,
  // wenn der abgebrochene Stufenjob erst am naechsten Schritt endet.
  ensureColumn('missions', 'replan_pending INTEGER NOT NULL DEFAULT 0')
  // B6.3: Release-Versuche sind Zustand, kein Prozessgedaechtnis.
  ensureColumn('missions', 'release_attempts INTEGER NOT NULL DEFAULT 0')
  // Ein Auftrag schreibt nur in einem Fabrik-Arbeitsbaum. Die Bindung an das
  // Repository ist Zustand, kein Prompt-Hinweis.
  ensureColumn('missions', 'repo_id TEXT')
  // Rechtfertigungsprotokoll des Schreib-Guards. Bestands-DBs bekommen die
  // Tabelle hier, frische ueber ddl/mission.mjs.
  db.exec(`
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
  `)
  // Eingabeklassifikation: Bestandszeilen sind Information, nicht Entscheidung.
  ensureColumn('job_inbox', 'kind TEXT NOT NULL DEFAULT \'info\'')
  ensureColumn('job_inbox', 'dedupe_key TEXT')
  // Der Index darf erst nach der Spalte entstehen: `schema.mjs` laeuft auf einer
  // Bestandsdatei, in der `dedupe_key` noch fehlt.
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS job_inbox_dedupe ON job_inbox(dedupe_key) WHERE dedupe_key IS NOT NULL')
}
