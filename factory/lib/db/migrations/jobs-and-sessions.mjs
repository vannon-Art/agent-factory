// Schritt 1 von 8 der additiven Migration: Rechte-Spalte, die Rechte-Tabelle, alle
// Job-Spalten, die Sicht `jobs_active` und die Session-Spalten. Die Reihenfolge
// ist Ausfuehrungsreihenfolge: die Sicht entsteht erst, wenn `archived_at`
// existiert.
export function jobsAndSessions({ db, ensureColumn }) {
  // Der Rechte-Preflight eines Laufs. Bestands-Missionen haben keinen; der
  // Prompt bleibt dann wie vorher, statt eine Erlaubnis zu erfinden.
  ensureColumn('missions', "rights TEXT NOT NULL DEFAULT ''")
  // Rechte-Ablage: auch fuer Bestands-Datenbanken, deren Schema aelter ist als
  // diese Tabelle. Idempotent wie alle Migrationen hier.
  db.exec(`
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
`)
  ensureColumn('jobs', 'result_preview TEXT')
  ensureColumn('jobs', 'provider TEXT')
  ensureColumn('jobs', 'approvals TEXT NOT NULL DEFAULT \'[]\'')
  ensureColumn('jobs', 'session_id TEXT')
  ensureColumn('jobs', 'parent_id TEXT')
  ensureColumn('jobs', 'workspace TEXT')
  // Direktbindung an einen verbundenen GitHub-Klon (einfacher Nutzerweg:
  // Job mit repo-Feld statt Workspace-Registrierung auf factory/data).
  ensureColumn('jobs', 'repo_id TEXT')
  ensureColumn('jobs', 'replaces_job_id TEXT')
  // Ein Abbruch eines laufenden Jobs ist ein Wunsch, kein Prozesssignal: der
  // Schritt-Hook liest das Flag und der Job endet als cancelled.
  ensureColumn('jobs', 'cancel_requested INTEGER NOT NULL DEFAULT 0')
  // B4.3: Invalidierung ist Zustand, nicht Ableitung. Bestands-DBs bekommen die
  // Spalten hier, frische ueber schema.mjs.
  ensureColumn('jobs', 'superseded_by INTEGER')
  ensureColumn('jobs', 'superseded_at TEXT')
  ensureColumn('jobs', 'job_kind TEXT NOT NULL DEFAULT \'work\'')
  ensureColumn('jobs', 'source_job_id TEXT')
  ensureColumn('jobs', 'activated_skills TEXT NOT NULL DEFAULT \'[]\'')
  ensureColumn('jobs', 'skill_outjob INTEGER NOT NULL DEFAULT 0')
  // Gemessene Reasoning-Stufe je Job; leer = unbekannt/nicht unterstuetzt.
  ensureColumn('jobs', 'reasoning_effort TEXT')
  // Archiv statt Loeschen (Entscheid des Eigentuemers, 12.12.2026). Bestands-DBs
  // bekommen die Spalte additiv; kein Bestand wird nachtraeglich als archiviert
  // erfunden — nur `deleteSession` setzt den Zeitstempel.
  ensureColumn('jobs', 'archived_at TEXT')
  // Die aktive Lesemenge ist eine Sicht, keine handgeschriebene WHERE-Klausel je
  // Datei. Sie wird bei jedem Start neu gebaut, damit `SELECT *` nach spaeteren
  // Spalten nicht veraltet und die Definition genau eine Stelle bleibt.
  // Mehrere Prozesse (Testpool, Daemon-Start) koennen dieselbe Bestands-DB
  // gleichzeitig migrieren. Die Sicht wird deshalb unter einer Schreibsperre
  // neu gebaut, sonst gewinnt ein paralleles CREATE VIEW gegen das DROP.
  db.exec('BEGIN IMMEDIATE')
  try {
    db.exec('DROP VIEW IF EXISTS jobs_active')
    // `row_id` traegt die Einfuegereihenfolge weiter: eine Sicht hat kein
    // implizites `rowid`, und Scheduler/Queue sortieren danach.
    db.exec('CREATE VIEW jobs_active AS SELECT rowid AS row_id, * FROM jobs WHERE archived_at IS NULL')
    db.exec('COMMIT')
  } catch (error) {
    // Aufraeumen: eine gescheiterte Sicht-Migration darf keine Sperre halten.
    try { db.exec('ROLLBACK') } catch {}
    throw error
  }
  ensureColumn('sessions', 'skill_outjob INTEGER NOT NULL DEFAULT 0')
  // Kontextkompression ist ein Session-Schalter (0/1) mit eigenem Budget.
  // Bestands-Sessions sind standardmaessig an; 0 bleibt eine bewusste Ausnahme.
  ensureColumn('sessions', 'compress_enabled INTEGER NOT NULL DEFAULT 1')
  ensureColumn('sessions', 'compress_budget_bytes INTEGER NOT NULL DEFAULT 0')
}
