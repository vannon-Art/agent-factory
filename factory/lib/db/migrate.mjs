// Additive Migration: Bestandsdateien bekommen fehlende Spalten, statt beim
// Start an "no such column" zu sterben. Idempotent, keine Versionskette.
//
// Geschnitten am 12.12.2026 nach Verantwortung in `db/migrations/*`. Die
// Reihenfolge unten ist die bisherige Ausfuehrungsreihenfolge, Zeile fuer Zeile
// uebernommen: die Sicht `jobs_active` entsteht nach den Job-Spalten, die
// Indizes nach ihren Spalten, der Telemetrie-Rebuild zuletzt. Wer hier
// umsortiert, aendert den Start, nicht den Stil.
import { jobsAndSessions } from './migrations/jobs-and-sessions.mjs'
import { githubAndGrants } from './migrations/github-and-grants.mjs'
import { missionsAndInbox } from './migrations/missions-and-inbox.mjs'
import { guildTables } from './migrations/guild-tables.mjs'
import { columnsAndBackfill } from './migrations/columns-and-backfill.mjs'
import { agentsAndModels } from './migrations/agents-and-models.mjs'
import { controlPlane } from './migrations/control-plane.mjs'
import { telemetryRebuild } from './migrations/telemetry-rebuild.mjs'

export function migrate(db, dbExisted) {
  function hasColumn(table, column) {
    return db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column)
  }
  function ensureColumn(table, definition) {
    const column = definition.split(' ')[0]
    if (!hasColumn(table, column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`)
  }
  const context = { db, dbExisted, hasColumn, ensureColumn }
  for (const step of [
    jobsAndSessions,
    githubAndGrants,
    missionsAndInbox,
    guildTables,
    columnsAndBackfill,
    agentsAndModels,
    controlPlane,
    telemetryRebuild,
  ]) {
    step(context)
  }

  // Globaler Schema-Anker: v1. Es gibt absichtlich keine versionierte Migrationskette;
  // fehlende Spalten/Tabellen werden additiv und idempotent ergaenzt.
  db.prepare(`INSERT INTO meta(key, value) VALUES ('schema', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run()
}
