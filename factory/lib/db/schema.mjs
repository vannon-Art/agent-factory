// Tabellen, Indizes und der eindeutige Release-Index. Wortgleich aus db.mjs
// verschoben: Reihenfolge und Spalten sind Vertrag, hier wird nichts sortiert.
import { CORE_SQL } from './ddl/core.mjs'
import { SESSIONS_SQL } from './ddl/sessions.mjs'
import { EVENTS_SQL } from './ddl/events.mjs'
import { MISSION_SQL } from './ddl/mission.mjs'
import { SKILLS_SQL } from './ddl/skills.mjs'
import { GITHUB_SQL } from './ddl/github.mjs'
import { GUILD_SQL } from './ddl/guild.mjs'
import { HEALTH_SQL } from './ddl/health.mjs'

export function applySchema(db) {
// Eine Transaktion statt eines Commits pro DDL: auf Windows kostet jeder
// FULL-Sync spuerbar Zeit, und ein halb angelegtes Schema ist kein gueltiger
// Zwischenzustand. CREATE INDEX IF NOT EXISTS bleibt idempotent.
db.exec('BEGIN')
try {
// Die DDL liegt in db/ddl/*. Jeder Block traegt genau einen Zeilenumbruch am
// Anfang und am Ende; im Original stand zwischen zwei Bloecken genau einer.
// Deshalb faellt der Anfangsumbruch ab dem zweiten Block weg. Die Reihenfolge
// ist die Ausfuehrungsreihenfolge und wird nicht sortiert.
const DDL = [CORE_SQL, SESSIONS_SQL, EVENTS_SQL, MISSION_SQL, SKILLS_SQL, GITHUB_SQL, GUILD_SQL, HEALTH_SQL]
  .map((block, index) => (index === 0 ? block : block.slice(1)))
  .join('')
db.exec(DDL)

// Ein Release ist pro Scope eindeutig. Neue Datenbanken haben das UNIQUE schon in
// der Tabelle; Bestands-DBs von vorher bekommen es hier als Index. Gibt es dort
// bereits Duplikate, darf der Start nicht sterben: dann wird der Index nicht
// angelegt und laut gemeldet, damit jemand die Zeilen bereinigt. Der Konfliktpfad
// im Release-Service liest in dem Fall den vorhandenen Datensatz statt zu werfen.
try {
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS releases_scope_unique ON releases(scope_type, scope_id)')
} catch (error) {
  console.error(
    `releases: eindeutiger Index (scope_type, scope_id) nicht anlegbar: ${error?.message || error}. ` +
    'Bitte Duplikate je Scope entfernen, sonst koennen zwei Laeufe denselben Scope beanspruchen.',
  )
}
db.exec('COMMIT')
} catch (error) {
  // Aufraeumen: ein Rollback im Fehlerpfad darf den Originalfehler nicht ersetzen.
  try { db.exec('ROLLBACK') } catch {}
  throw error
}
}
