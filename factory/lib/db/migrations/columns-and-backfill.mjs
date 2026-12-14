// Schritt 5 von 8 der additiven Migration: Nachtragsspalten aus dem Plan- und
// Stufenpfad, die Telemetriesignale und der einmalige Archiv-Backfill fuer
// Bestandsdatenbanken.
export function columnsAndBackfill({ db, dbExisted, ensureColumn }) {
  ensureColumn('github_integration_runs', 'review TEXT NOT NULL DEFAULT \'{}\'')
  ensureColumn('github_integration_runs', 'reviewed_at TEXT')
  ensureColumn('mission_stages', 'report TEXT NOT NULL DEFAULT \'\'')
  ensureColumn('mission_stages', 'started_at TEXT')
  // B1b: Die Stufe eines Planschritts ist Zustand, keine Ableitung aus dem
  // ID-Praefix. Bestandszeilen bekommen sie einmalig nachgetragen; danach
  // schreibt sie nur noch writePlan().
  ensureColumn('mission_steps', 'stage_kind TEXT')
  ensureColumn('missions', 'stage_step_id TEXT')
  ensureColumn('mission_stages', 'step_id TEXT')
  ensureColumn('sessions', 'workspace TEXT NOT NULL DEFAULT \'\'')
  // Forum je Session: Bestand ohne Session bleibt NULL (global sichtbar),
  // neue Threads tragen ihre Session und sind nur dort sichtbar.
  ensureColumn('threads', 'session_id TEXT')
  db.exec('CREATE INDEX IF NOT EXISTS threads_session ON threads(session_id, created_at)')
  ensureColumn('sessions', 'release_armed INTEGER NOT NULL DEFAULT 0')
  ensureColumn('sessions', 'archived_at TEXT')
  ensureColumn('sessions', 'purge_after TEXT')
  ensureColumn('jobs', 'reasoning_effort TEXT')
  // Integritaet der Outbox: Bestandszeilen bleiben ohne Hash (NULL heisst
  // "vor der Einfuehrung geschrieben"), neue Zeilen tragen ihn. Es wird kein
  // Hash rueckwirkend erfunden.
  ensureColumn('events', 'payload_hash TEXT')
  // Adaptive Gilde: Persona-Bindung je Job, Sitzreihen je Modell und der
  // persistente Kontext. Bestandszeilen bleiben auf Sitz 1 und leerem Kontext.
  ensureColumn('jobs', 'guild_identity_id TEXT')
  ensureColumn('relation_evidence', 'rejected INTEGER NOT NULL DEFAULT 0')
  ensureColumn('guild_identities', 'seat INTEGER NOT NULL DEFAULT 1')
  db.exec('CREATE INDEX IF NOT EXISTS jobs_guild_identity ON jobs(guild_identity_id)')
  // Der Index darf erst nach der Spalte entstehen: schema.mjs laeuft auf einer
  // Bestandsdatei, in der purge_after noch fehlt.
  db.exec('CREATE INDEX IF NOT EXISTS sessions_purge ON sessions(purge_after)')
  // Skill-Telemetrie traegt die fachliche Spezialisierung getrennt von der
  // breiten task_domain. Bestandszeilen bleiben leer und werden beim naechsten
  // Lauf nachgezogen, statt rueckwirkend geraten zu werden.
  ensureColumn('agent_work_telemetry', 'specialization TEXT NOT NULL DEFAULT \'\'')
  // Abgestufte Qualitaet und messbarer Kontext. Bestandszeilen behalten ihren
  // alten Wert und bekommen die Signale NICHT rueckwirkend: was nicht gebucht
  // wurde, wird nicht erfunden. Neue Zeilen tragen ihre Signale selbst.
  ensureColumn('agent_work_telemetry', "quality_signals TEXT NOT NULL DEFAULT '{}'")
  ensureColumn('agent_work_telemetry', "context_atoms TEXT NOT NULL DEFAULT '[]'")
  ensureColumn('agent_work_telemetry', 'context_gamma REAL')
  ensureColumn('agent_work_telemetry', "context_gamma_reason TEXT NOT NULL DEFAULT ''")
  // Altbestand: geschlossene Sessions waren faktisch ein Archiv ohne Frist.
  // Sie bekommen ab jetzt dieselben 30 Tage, statt beim ersten Start lautlos zu
  // verschwinden. Die Frist beginnt bei der Migration, nicht rueckdatiert.
  if (dbExisted) {
    const now = new Date()
    const at = now.toISOString()
    const purge = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString()
    db.prepare(`UPDATE sessions SET archived_at = COALESCE(archived_at, updated_at), purge_after = ?
    WHERE state IN ('closed', 'archived') AND purge_after IS NULL`).run(purge)
    // archived_at bleibt die historische Schliesszeit; nur die Frist ist neu.
    db.prepare(`UPDATE sessions SET archived_at = COALESCE(archived_at, ?) WHERE state IN ('closed', 'archived')`).run(at)
  }
}
