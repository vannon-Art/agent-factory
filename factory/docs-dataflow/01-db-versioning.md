# Slice 1 — DB, Persistenz, Versionierung, Locking, Journal/Fingerprint

> Historische Bestandsaufnahme (datierter Snapshot). Pfade, Zahlen und Befunde sind Momentaufnahmen und werden nicht als Gegenwartsdoku gepflegt; die Systemübersicht steht in [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md).

Bestandsaufnahme aus dem tatsächlichen Code (kein README). Pfade relativ zu `factory/`.
Kurzurteil: SQLite/WAL + transaktionale Kernpfade sind real und ordentlich. Versionierung
existiert punktuell stark (Mission-Revision, Job-CAS, Event-Outbox, Patcher-Hashes),
ist aber nicht durchgängig, nicht hash-verkettet und an mehreren Stellen nur Konvention
statt DB-Erzwingung. Kommentar-Claims (`unveränderlich`, `append-only`) sind teils falsch.

## Komponenten

### 1. `lib/db/connection.mjs` — Verbindung
- Verantwortung/E/A: öffnet eine SQLite-Datei je Store (`node:sqlite`, Node≥24.15 erzwungen).
  Ausgabe: Handle. Kein Dateneigentümer, Infrastruktur.
- Schreiben: jeder Importierende Code über `db`/Stores. PRAGMAs pro Verbindung: WAL,
  `synchronous=FULL`, `busy_timeout=5000`, `wal_autocheckpoint=512` (Z.43-54).
- Abhängigkeit: `shared/runtime-mode.mjs` (`resolveDataPaths`) für den Datenort.
- Lebenszyklus: Modul-Singleton `db` beim Import; `reopenGlobalDb()` nach `closeDb()`.
- Versionierung: keine. `dbExisted` (Datei vor Open) steuert einmalige Startauswahl + Backfills.

### 2. `lib/db/schema.mjs` + `lib/db/ddl/*.mjs` — Schema/DDL
- Verantwortung: `CREATE TABLE/INDEX IF NOT EXISTS` in einer Transaktion (Begin/Commit,
  Rollback bei Fehler). Reihenfolge explizit: core, events, mission, skills, github, guild, health.
- Eingabe/Ausgabe: SQL-Blöcke → physisches Schema in globalem + jedem Workspace-Store.
- Eigentümer/Schreiben: kein Schreibschutz; wer die DB erreicht, darf alles. Ausnahmen
  UNIQUE: `releases(scope_type,scope_id)` (mit Logging-Fallback, wenn Bestand Duplikate hat —
  dann fehlt der Index!), `jobs_dedupe` (partial unique), `progression_ledger.source_key`,
  `skill_activations(job_id,skill_id)`.
- Trigger: nur in `ddl/guild.mjs` (`agent_skills_require_agent`, `agents_delete_skills`).
  Keine Trigger für Immutabilität/Audit sonst. Viele FKs mit `ON DELETE CASCADE`
  (comments, receipts, mission_steps/stages/reports, session_notes/messages, agent_status).
- Lebenszyklus: idempotent bei jedem Start angewendet; kein `user_version`, keine
  Migrationshistorie.

### 3. `lib/db/migrate.mjs` + `lib/db/migrations/*.mjs` (8 Schritte) — additive Migration
- Verantwortung: fehlende Spalten additiv ergänzen (`ensureColumn` via `PRAGMA table_info`),
  Indizes erst nach Spalten, Telemetry-Rebuild zuletzt.
- Versionierung: ausdrücklich keine Kette. Anker `meta.schema='1'` hartcodiert (migrate Z.40-42),
  bei jedem Start neu geschrieben. Keine Applied-Liste, kein Downgrade.
- Real mutierend: Backfills (`sessions.archived_at/purge_after`, `provider_models.pool/enabled`,
  `missions.work_shape`) nur wenn `dbExisted`; Rebuild in `BEGIN IMMEDIATE` mit
  `DROP TABLE agent_work_telemetry` + Rename (Risiko bei Abbruch nur per Transaktion abgesichert).
- Problem: Spaltenlisten doppelt — DDL und Migrationsschritte müssen manuell gleich bleiben
  (Kommentar control-plane.mjs Z.1-3 gesteht das). Drift ist nur eine Vergesslichkeit entfernt.

### 4. `lib/db/stores.mjs` + `lib/db/layers.mjs` — Store-Routing/Isolation
- Verantwortung: globaler Store (Registry/Learning) + je Workspace-Datei
  `stores/<id>/factory.db`. Routing über `AsyncLocalStorage` (`withWorkspace/withGlobal`),
  zusätzlich schichtbasiert: `layerForSql` parst die erste Tabelle nach FROM/JOIN/INTO/UPDATE.
- E/A: Kontext-ID → Connection; Tabellen-Listen LEARNING/REGISTRY (global) vs
  CONTEXT/RULE/CONTRACT (Projekt, in `layers.mjs` hartcodiert).
- Schreiben: Default ohne Kontext = globaler Store. FK im Workspace-Store bewusst **aus**
  (Zeilen zeigen dateiübergreifend auf globale runs/repos) → referentielle Integrität ist
  Anwendungssache, `foreign_key_check` wird für Workspaces übersprungen.
- Schwäche: SQL-Regex sieht nur die erste Tabelle; Subqueries/CTEs „erben den Kontext“
  (Kommentar). Falsche Schicht = falsche Datei, still.
- Lebenszyklus: lazy open + Schema/Migrate pro Store; `closeStore` checkpointet (TRUNCATE).

### 5. `lib/db.mjs` — öffentliche DB-API + Transaktionen
- Verantwortung: `all/get/run` (Routing s.o.), `tx(fn, layer)` mit `BEGIN IMMEDIATE`,
  Verschachtelung über `WeakMap`-Tiefe je Connection, `startRun/endRun`, `closeDb`.
- Eigentümer/Schreibrechte: **niemand ist eingeschränkt** — `run` ist global exportiert;
  jede Schicht darf jede Tabelle schreiben, falls das SQL der Schicht-Regex folgt.
  Kein Rechte-/Rollen-Check auf DB-Ebene (Rechte leben in `mission_rights`/`tool_grants` als Daten).
- Versionierung: keine eigene; liefert nur Mechanik.

### 6. `lib/store.mjs` + `lib/records.mjs` — IDs und Read-Mapping
- `store.mjs`: `newId(prefix)` = `<prefix>-<base36-Zeit>-<randomUUID[0:6]>` — nicht
  kryptografisch, Zeit-irreduzierbar, kollisionsgeschützt nur über die 24 Bit Zufall.
  `nowIso()` = Client-Uhr als ISO-String. Lädt `config.json` + Env-Overrides beim Import.
- `records.mjs`: reine Row→API-Objekte (`jobFromRow` etc.), JSON-Parse mit Fallback `null/[]`.
  Kein Schreiben. Zeigt `revision`, `parentId`, `replacesJobId` — aber keine Schema-Version,
  keinen Hash, keine Provenienz an der API-Oberfläche.

### 7. `lib/job-ledger.mjs` — abgeleitete Wahrheit über Jobs (read-only)
- Verantwortung: aggregiert terminale Jobs über alle Stores (`mapStores`), dedupliziert
  Reparaturen über `replaces_job_id` nur bei gleichem Provider/Modell und erfolgreichem
  Nachfolger. `jobSucceeded` = Exit 0 UND kein contractError UND keine blocking Findings.
- Schreiben: keins. Daten sind abgeleitet/reproduzierbar — vorbildlich.
- Abhängigkeiten: `domain/hierarchy.mjs` (TERMINAL_STATES), `routing-policy.mjs`, Contract-Domain.
- Versionierung: keine nötig; Orderierung Determinismus über `finished_at, id`.

### 8. `lib/domain/transitions.mjs` — einziger echter CAS für Jobs (Highlight)
- Verantwortung: zentrale Zustandsmaschine `queued→running→waiting→…`, terminal = endgültig.
  CAS auf `(state, state_version)`: `UPDATE … WHERE id=? AND state=? AND COALESCE(state_version,1)=?`,
  `state_version+1`. Verlorener CAS → `{changed:false, reason:'cas_lost'|'stale_version'|'stale_state'}`.
- ABER: Guard ist freiwillig. Direkte `UPDATE jobs SET …` außerhalb existieren breit
  (`orchestrator/prompt.mjs`, `turn/setup.mjs`, `skills/match.mjs:223`, `reasoning.mjs:157`,
  `api/jobs.mjs:124/178`, `guild/selection.mjs:55`, `inbox.mjs:94` superseded).
  `missions` hat gar kein `state_version` — Mutationen per `WHERE state=? AND updated_at=?`
  nur in `mission/markers.mjs`/`release/markers.mjs`, sonst blankes `UPDATE … WHERE id=?`.

### 9. `lib/events/emit.mjs` + `dispatcher.mjs` + `lib/trace.mjs` — Outbox/Journal der Ereignisse
- Verantwortung: `events` ist zugleich Audit-Log und zustellbare Outbox
  (`status new/processing/retry/done/ignored/failed`, `attempts`, `next_at`-Lease 30s,
  Backoff bis 60s, max 5 Versuche). Dispatcher claimt per bedingtem UPDATE (gut),
  Handler müssen idempotent sein (Garantie nur „mindestens einmal“).
- Identität/Fingerprint: `dedupe_key = evt:<type>:<sha1(stableJSON(identityFields))[:20]>`
  — stabile Schlüssel-Sortierung, Zeit **nicht** Teil des Schlüssels (Replay-sicher).
  `correlation_id`: Komposition `mission:<id>/job:<id>` (Fallback agent/thread/session/system).
- Schwächen: SHA1 mit 20 Hex-Zeichen (80 Bit); `dedupe_key` hat **kein UNIQUE-Index** —
  Dedup ist eine SELECT-Prüfung im Dispatcher, kein DB-Zwang. Retention löscht
  `done/ignored` ab seq-50000 (Prune alle 200 Writes) → Historie ist endlich.
  `trace()` schluckt Schreibfehler nach einmaligem stderr (Log, kein Zustand — bewusste Entscheidung).
- Versionierung: `EVENT_SCHEMA_VERSION=1` nur im SSE-`ready`-Frame (trace.mjs), **nicht**
  pro Event persistiert. Envelope `{id,t,type,…data}`, Replay mit `sinceId`, Deckel 5000 + `truncated`-Frame.

### 10. `lib/mission/plan.mjs` + `lib/mission.mjs` — Mission-Revisionen (stärkste Versionslogik)
- `missions.revision` INTEGER, inkrementiert atomar in der DB (`revision = revision + 1`,
  mission.mjs:162). `mission_revisions(mission_id, revision)` PK speichert scope/acceptance/
  plan_json/author/created_at; `revisionHistory()` lesbar. Steps sind zeilenweise Daten
  (`mission_steps`, ID=`mission:rev:stepId`, `depends_on` als JSON-IDs derselben Revision).
- Stale-Schutz real: `job-queue.mjs:186-194` weist Jobs mit fehlender oder ≠ aktueller
  Revision mit `stale_revision` (HTTP 409) ab; Queue-Guard/Restart prüfen erneut;
  `inbox.impactFor` markiert Arbeit unter alter Revision `superseded_by/at` (persistiert,
  nicht nur abgeleitet) und bricht aktive Jobs ab.
- **Widerspruch Kommentar≠Code:** DDL-Kommentar „Eine Revision ist unveränderlich“
  (ddl/mission.mjs:161-163), aber `writePlan` löscht Steps derselben Revision und macht
  `INSERT … ON CONFLICT(mission_id,revision) DO UPDATE` auf `mission_revisions`
  (plan.mjs:177,197-205); `recordRevision` ebenso `ON CONFLICT DO UPDATE` (plan.mjs:213ff).
  Historie ist überschreibbar, sobald dieselbe Revisionsnummer erneut beschrieben wird.
  Kein `prev_revision`/Parent-Zeiger, kein Hash der Revision → keine verkettete Herkunft.
- Session-Löschung löscht hart: `DELETE FROM missions/mission_steps/mission_stages/
  mission_reports` (session/lifecycle.mjs:222-225). Revisionen sind gegenüber FK-Cascade
  (`ON DELETE CASCADE` von missions) nicht geschützt.

### 11. Locking — drei Systeme, keine einheitliche Wahrheit
- Prozess-Mutex: `withMissionLock` (mission/lock.mjs) — Promise-Kette, **nur in-process**,
  schützt Mission-Mutationen gegen gleichzeitige PATCH/Heartbeat-Aufrufe im selben Daemon.
  Zweiter Prozess/Daemon = kein Schutz.
- DB-Lease pro Workspace: `workspace_locks(workspace PK, job_id, lease_until)`; Acquire per
  `INSERT … ON CONFLICT DO UPDATE … WHERE job_id=gleicher ODER lease_until < now`
  (orchestrator/scheduler.mjs:86-95), TTL 120s, nur für WRITE_ROLES mit Workspace.
  Jobs haben eigenes `lease_until`; Recovery/requeue bei Ablauf (`orchestrator/recovery.mjs`).
- DB-Transaktionen: `BEGIN IMMEDIATE` serialisiert Schreiber je Datei; plus
  `busy_timeout=5000` als Stoßdämpfer. Kein faires Locking/Deadlock-Detection nötig (Sync-API).
- Lücke: Lease-Erneuerung/Verlust wird nicht an Job-State-CAS gekoppelt; ein abgelaufener
  Workspace-Halter kann nach Lease-Übernahme durch einen anderen Job weiterlaufen,
  solange sein eigener Job-State noch `running` ist (nur Recovery räumt auf).

### 12. `lib/write-guard.mjs` — Dateischreibgrenze + Denial-Log
- Verantwortung: erlaubt Tool-Schreiben nur unter `context.factoryWorktree`; lexikalisch UND
  per realpath (Symlink) geprüft, fail-closed. Ablehnung → `write_denials` (mission-DDL:
  „append-only“) mit job/role/tool/path/code/reason.
- Real: Anhängen ist Konvention. Kein Trigger/UNIQUE verhindert UPDATE/DELETE auf
  `write_denials`; Schutz = die eine Schreibstelle im Modul. Host-Rollen-Bypass explizit
  (`role==='host' && hostAdapter`).
- Kein Hash/Fingerprint der geschriebenen Dateien hier — das macht erst der Patcher.

### 13. `lib/patcher/*` — Datei-Journal, Hashes, Rollback (stärkste Integrität im Bestand)
- `sha256` (patcher/paths.mjs:20, node:crypto) je Datei: `beforeSha256`/`afterSha256`,
  Backup im Run-Verzeichnis, dessen Hash beim Rollback erneut geprüft wird.
- Apply: Lock-Datei (O_EXCL, PID+Zeit, stale nach 5min/toter PID), Vor-Hash-Kontrolle vor dem
  Schreiben, Journal `journal.json` atomar geschrieben. Abbruch zwischen Writes ist
  rekonstruierbar (journal.mjs:1-3) — echter Crash-Recovery-Pfad.
- Rollback weigert sich, fremde Änderungen zu überschreiben: Ist-Hash ∉ {before, after} →
  Fehler (journal.mjs:66-72). Das ist exakt das OCC-Muster, das der DB fast überall fehlt.
- Lücken: Journal nicht signiert/verkettet; `removeJournalDir` kann Historie löschen;
  Hashes schützen Dateien, nicht DB-Zeilen.

### 14. Releases/`snapshot_hash`, `progression_ledger`, Integritätsprüfung
- `release/git.mjs:158`: `snapshot_hash = sha256(head\0branch\0remote\0url\0status\0fullDiff)`
  — voller Diff (nicht der gekürzte), in `releases.snapshot_hash` persistiert; UNIQUE(scope)
  verhindert Doppel-Release je Scope (Fallback s. Schema). Zeile selbst bleibt mutabel.
- `progression_ledger`: `source_key UNIQUE` + `INSERT OR IGNORE` (progression/ledger.mjs) →
  Replay-Idempotenz real; „append-only“ wieder nur Konvention, kein Trigger.
  Gleiches Muster: `weight_history` (Kommentar „keine Updates“), `skill_impulses.source_key`.
- `db/integrity.mjs`: read-only `PRAGMA integrity_check` + FK-Check (global ok, Workspace aus),
  über alle Stores (`integrityAll`, auch verwaiste Store-Ordner). Kein Hash der DB-Datei,
  keine Prüfung gegen Manipulation (nur Korruption).

## Versionierung — was von den 6 geforderten Arten real existiert
| Art | Ist-Zustand | Beleg |
|---|---|---|
| Schema-Version | `meta.schema='1'` fix + `EVENT_SCHEMA_VERSION=1` (nur ready-Frame) | migrate.mjs:40, trace.mjs |
| Datenrevision | Mission: INTEGER + Historientabelle (überschreibbar je Nr.). Job: `state_version` nur für State-CAS, keine Inhaltsrevision | mission DDL:25,183; core DDL:78 |
| Vertragsversion | keine eigene. Contract ist JSON-Text im Job; Stufe-Contracts sind MD-Dateien (`factory/contracts/`) ohne Versionsfeld | core DDL jobs.contract |
| Artefaktversion | `releases.head_sha/snapshot_hash/commit_sha`; Patcher before/after-SHA | release/git.mjs:158, patcher |
| Kontextrevision | `session_notes.revision` (nullable, vom Contract kopiert, nicht erzwungen), `context_compressions`-Zeilen als Buchhaltung | core DDL:291, session/notes.mjs:90 |
| Projektversion | keine. Es gibt Workspace-ID (Pfad) und `batches.revision`, aber keinen Projekt-Head/Stand-Zeiger | ddl/mission batches |

Eltern/Kette: `jobs.parent_id/replaces_job_id/source_job_id`, `mission_steps.depends_on`
(rückwärts auf Step-IDs derselben Revision), Event-`correlation_id`, Ledger-`source_key`.
Kein generisches Provenance-Modell, keine Vorgänger-Hashes.

## Gaps (gegen die Anforderungen)
1. **Immutabilität ist Fassade:** `mission_revisions` per `ON CONFLICT DO UPDATE` und
   (Nachtrag 13.12., s. `05-delta-routing-calibration.md`: `routing_key_events` trennt
   Zustand und Verlauf korrekt, prunt aber bei 200 Zeilen je Key und ist ungehasht —
   Vorbild für die Mission-Seite, kein Ersatz für Erzwingung)
   `DELETE mission_steps` je Revision überschreibbar; `write_denials/progression_ledger/
   weight_history` „append-only“ ohne Trigger. DB-seitig kann jeder `run()`-Aufrufer alles ändern.
2. **Kein DB-weites OCC:** CAS existiert nur für `jobs.state` (transitions.mjs) und wird durch
   direkte `UPDATE jobs/missions` an mindestens ~15 Stellen umgangen. Missions haben kein
   `state_version`; nur zwei Marker-Pfade nutzen `state+updated_at`-CAS.
3. **Kein Provenance-Graph:** Herkunft = lose FKs + `correlation_id`-String + `replaces_job_id`.
   Eine Agentenentscheidung lässt sich nicht lückenlos auf Eingabe-Hashes/-Revisionen zurückführen
   (Job kennt mission_revision am Eingang, aber keinen Hash des verbrauchten Kontexts/Artifacts).
4. **Fingerprint-Bruchstellen:** Event-Dedupe = SHA1/80-Bit ohne UNIQUE-Index; IDs nur 24 Bit Zufall;
   nirgends Hash-Kette (Revision→Vorgänger). Patcher SHA256 ist die Ausnahme, nicht die Regel.
5. **Schema ohne Versionskette:** `meta.schema='1'` konstant, Migrationsstand nicht nachvollziehbar,
   kein Downgrade, DDL/Migrations-Doppelpflege, `dedupe_key`-u.ä. Constraints nur in Migrationen
   (Bestands-DB ohne Neubau könnte Constraints verpassen — z. B. releases-UNIQUE-Fallback still ohne Index).
6. **Zwei Wahrheiten je Store:** FK aus im Workspace, Schicht-Regex routet nach erster Tabelle.
   Querbeziehungen (Job↔globale runs/repos, Events↔Workspace-Jobs) sind nur per
   `findRowStoreId`-Scan (alle Stores anfassen) auflösbar — kein globaler Index, keine FK-Sicherung.
7. **Historie wird entsorgt:** Events-Prune ab 50k, Session-Löschung löscht Missionen/Steps/Reports hart,
   Jobs nur per `archived_at` soft. „Unveränderliche historische Revisionen“ gilt damit nur bis zur
   ersten Retention/Löschung.
8. **Lock-Semantik uneinheitlich:** Prozess-Promise (Mission), DB-Lease (Workspace), SQLite-Writer-Lock.
   Kein Lease-Verlust-Check im laufenden Job; kein Schutz für zweiten Daemon-Prozess auf denselben Stores
   außer `busy_timeout`.
9. **Diff/Vergleich fehlt:** Es gibt keinen Revisions-Diff für Missionen/Contracts (nur Plan-Rows und
   Release-Diff-Text). Revisionen vergleichen = selbst joinen.
10. **Kein Vertrags-/Schema-Register für Datenübergaben:** `jobs.contract`, `data`-JSON der Events,
    `plan_json`, `meta`-JSON sind schemalose Texte; Validierung passiert punktuell
    (Plan-Validator, Contract-Gate), nicht an einer Vertragsschnittstelle mit Version.
