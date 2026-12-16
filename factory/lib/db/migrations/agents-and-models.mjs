// Schritt 6 von 8 der additiven Migration: Releases, Agenten-Identitaet, Modellwerte
// und die einmalige Startauswahl des Modellpools. Bestandszeilen werden nicht
// rueckwirkend umgedeutet.
export function agentsAndModels({ db, dbExisted, hasColumn, ensureColumn }) {
  ensureColumn('releases', 'head_sha TEXT')
  ensureColumn('releases', 'snapshot_hash TEXT')
  ensureColumn('releases', 'diff_truncated INTEGER NOT NULL DEFAULT 0')
  ensureColumn('agents', 'model TEXT')
  ensureColumn('agents', 'provider TEXT')
  // Identitaet, Team und Modell sind getrennte Konzepte. Bestandszeilen bleiben
  // Projektagenten ohne stabilen Key; die Migration erfindet keine Identitaet.
  ensureColumn('agents', 'agent_key TEXT')
  ensureColumn("agents", "team TEXT NOT NULL DEFAULT 'project'")
  ensureColumn('agents', 'updated_at TEXT')
  ensureColumn('jobs', 'target_agent_key TEXT')
  ensureColumn('guild_identities', 'agent_id TEXT')
  db.exec(`
  CREATE UNIQUE INDEX IF NOT EXISTS agents_agent_key ON agents(agent_key) WHERE agent_key IS NOT NULL;
  CREATE INDEX IF NOT EXISTS agents_team ON agents(team, state);
  CREATE INDEX IF NOT EXISTS jobs_target_agent ON jobs(target_agent_key);
  CREATE INDEX IF NOT EXISTS guild_identities_agent ON guild_identities(agent_id);
`)
  ensureColumn('runs', 'outcome TEXT')
  ensureColumn('model_scores', 'peak_tokens INTEGER NOT NULL DEFAULT 0')
  // S4: Anzahl Jobs ohne gueltigen Contract je (Scope, Provider, Modell). Die
  // Rate selbst wird abgeleitet, der Zaehler ist die Rohwahrheit aus dem Ledger.
  ensureColumn('model_scores', 'contract_rejects INTEGER NOT NULL DEFAULT 0')
  // Reparatur markiert, statt zu loeschen: ein Rebuild ohne Ledger-Basis setzt
  // `stale = 1`, der Wert bleibt lesbar. Bestandszeilen sind nicht veraltet.
  ensureColumn('model_scores', 'stale INTEGER NOT NULL DEFAULT 0')
  ensureColumn('provider_models', 'stale INTEGER NOT NULL DEFAULT 0')
  // Vor dieser Spalte war das Gewicht die einzige Auswahl des Nutzers. Deshalb
  // bleiben alle manuellen Eintraege (auch pausierte) und alle per Fetch
  // gefundenen Modelle mit einem vom Default abweichenden Gewicht im Pool;
  // unveraenderte Fetch-Massenware beginnt als Kandidat statt still
  // weiterzurouten. stale/manual bleibt stale, aber die Mitgliedschaft geht
  // nicht verloren.
  if (!hasColumn('provider_models', 'pool')) {
    // Spalte und Backfill in einer Transaktion: ein Abbruch dazwischen darf
    // nicht eine pool-Spalte mit lauter Nullen hinterlassen, die beim naechsten
    // Start als bereits migriert gilt.
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec('ALTER TABLE provider_models ADD COLUMN pool INTEGER NOT NULL DEFAULT 0')
      db.exec("UPDATE provider_models SET pool = 1 WHERE source = 'manual' OR (source = 'fetch' AND weight <> 1)")
      db.exec('UPDATE provider_models SET enabled = CASE WHEN pool = 1 AND stale = 0 AND weight > 0 THEN 1 ELSE 0 END')
      db.exec('COMMIT')
    } catch (error) {
      // Aufraeumen: ein Rollback im Fehlerpfad darf den Originalfehler nicht ersetzen.
      try { db.exec('ROLLBACK') } catch {}
      throw error
    }
  }
  // Bestehende Installationen haben bisher implizit ueber Template-Modelle
  // geroutet. Damit sie nach dem Upgrade nicht ohne Auswahl dastehen, bekommen
  // sie einmalig eine Startauswahl; frische DBs bleiben bewusst leer.
  if (!db.prepare("SELECT value FROM meta WHERE key = 'template_pool_seed'").get()) {
    db.prepare("INSERT INTO meta(key, value) VALUES ('template_pool_seed', ?)").run(dbExisted ? 'pending' : 'done')
  }
}
