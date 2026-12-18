# DB-Analyse — Schema v3, Reduktionen, Lernen und Replay

**Stand:** 18.12.2026 · `sammel` @ `5e6951a` · Vergleich `main` @ `332b5d9` (80 Tabellen) und Original `2cdf4b7` (67 Tabellen).
Quellen: `factory/runtime/store-schema.mjs`, `store.mjs`, `store-router.mjs`, `thread-store.mjs`, `evolution-store.mjs`, `workspaces.mjs`, `events/log.mjs`, Tests `tests/runtime/store-schema.test.mjs`, `store*.test.mjs`, `evolution-store.test.mjs`. Vollständiger Beleg: `.freebuff/context/phase1-mapper-A-runtime-db-recovery.md` (gitignored).

## Kurzurteil

SQLite ist mit Schema **v3** ehrlich klein: **11 Tabellen je Workspace** plus Registry-Tabelle `workspaces`. Jobs, Missionen, Threads, Nachrichten, Skill-XP, Prompt-/Skill-Blöcke, Routine-Läufe/-Notizen/-Intents und Settings liegen in SQLite; Events liegen daneben in `events.jsonl`. Die Runtime funktioniert im Kern, aber Job + Event sind nicht atomar, es gibt keine Lease-/Recovery-Felder, keine echte ALTER-Migration und keinen Importpfad aus main/Original.

## Tabellen (Workspace-Store `<dataDir>/stores/<id>/runtime.db`)

| Tabelle | Spalten (Kurz) | Schreiber → Leser | Constraints/Indizes |
|---|---|---|---|
| `jobs` | id, state, role, goal, mission_id, stage, exit, result, deliverable, replaces_job_id, generation, created_at, updated_at | `store.createJob/claim/finish/markDeliverableApplied`, `turn`, `service` → Snapshot/API/UI | PK id; Index `jobs_state_idx(state, created_at)`; kein FK, kein State-Check, kein Lease/Heartbeat/Checkpoint |
| `missions` | id, goal, stage_index, state, created_at, updated_at | `createMission/updateMission`, `advanceForMission` → Snapshot/API/UI | PK id; keine Stufenharmonie/Acceptance/Rechte |
| `skill_progress` | role, skill_id, xp, level, updated_at | `turn` → `setSkillProgress` → Snapshot `progression`, `/api/agents`, Figuren | PK (role, skill_id); kein Ledger, keine Event-Referenz, kein Idempotenzschlüssel |
| `threads` | id, title, role, created_at, updated_at | `chat-service.createThread` → Snapshot `/api/threads` | PK id |
| `thread_messages` | id, thread_id, author, role, text, job_id, status, created_at | `chat-service.postMessage` → `/api/threads/:id/messages`, ChatView | PK id; FK thread_id → threads ON DELETE CASCADE; Index `thread_messages_thread_idx(thread_id, created_at)` |
| `prompt_blocks` | id, role, part, title, body, weight, status, source, evidence, created_at, updated_at | `evolution-store.createPromptBlock` (Routine) → `/api/evolution`, Prompt-Assembler | PK id; Index `prompt_blocks_role_idx(role, status)`; Validierung im Store-Modul |
| `skill_blocks` | id, skill_id, title, body, roles, stages, weight, status, source, evidence, created_at, updated_at | `createSkillBlock` → `/api/evolution`, `skills/blocks` | PK id; Index `skill_blocks_skill_idx(skill_id, status)` |
| `routine_runs` | id, status, trigger_job_id, phase1, phase2, task, provider_id, model, error, created_at, updated_at | `evolution/service`, `routine` → `/api/evolution` | PK id; Status nur im Modul geprüft |
| `routine_notes` | id, run_id, kind, content, created_at | `addRoutineNote` → `/api/evolution` | PK id; `run_id` ohne FK |
| `routine_intents` | id, title, role, stage, skill_id, part, weight, rationale, source_run_id, status, created_at, updated_at | `upsertIntent` → `/api/evolution`, Prompt-Assembler | PK id; KEBAB-ID im Modul |
| `runtime_settings` | key, value, updated_at | `setSetting` (u. a. `evolution.provider`/`evolution.model`) → API | PK key; Wert nur Text |

Registry: `<dataDir>/registry.db` mit Tabelle `workspaces` (`workspaces.mjs:27–35`); jede Workspace-ID hat eigenen Store und eigenes `events.jsonl` (`store-router.mjs:45–91`).

## PRAGMAs, Migration, Transaktionen, Events

- **PRAGMAs:** WAL, `synchronous=FULL`, `foreign_keys=ON`, `busy_timeout=5000`, `wal_autocheckpoint=512` (`store-schema.mjs:148–152`). Zukunftsversion > 3 wird mit `store_schema_too_new` vor der Schemaanlage abgelehnt.
- **Schema:** `applyStoreSchema` führt `CREATE TABLE IF NOT EXISTS` für alle 11 Tabellen aus und setzt danach `PRAGMA user_version = 3`. **Kein BEGIN/COMMIT/ROLLBACK um das DDL** – idempotent durch `IF NOT EXISTS`, aber nicht transaktional; Neustart repariert einen Teilstand, weil `user_version` zuletzt gesetzt wird.
- **Migration:** v0/v1/v2 → v3 ist additiv getestet (`legacy_migrated`, `v1_migrated`, `v2_migrated` in `tests/runtime/store-schema.test.mjs`); **keine ALTER-TABLE-/Spaltenmigration**. `migrateLegacyData` (`store-router.mjs:18–43`) verschiebt einmalig alte `runtime.db` + WAL/SHM + `runtime-events.jsonl` nach `stores/default/`, ohne Ziele zu überschreiben; kein Rollback bei Teilverschiebung.
- **Persistenz über Neustart:** getestet für Jobs/Missionen/Threads/Evolution/Settings (`runtime.store.file_persistence`, `runtime.store_schema.create_store_file_anchor`, `runtime.evolution_store.persist_across_reopen`, `runtime.chat_hardening.persistence_across_reopen`).
- **Events:** `events.jsonl` mit monotoner Sequenz, Validierung beim Laden (`events/log.mjs:14–36,75–128`); kaputte/doppelte/rückläufige Zeile = benannter Fehler. Kein `fsync`, keine Outbox, kein Retry, keine Korrelations-/Dedupe-Felder; Job-Insert und Event-Append sind **nicht atomar**.

## Reduktionen gegenüber main 332b5d9 / Original 2cdf4b7

Klassifikation je Zeile genau eine der vier Pflichtklassen: **migriert** = Daten/Bedeutung in sammel erhalten · **zusammengeführt** = in kleinerer Tabelle/anderem Speicher zusammengefasst (Details in der Folgen-Spalte) · **verloren** = kein sammel-Äquivalent · **ungeklärt** = ohne Importkonverter offen. Neue sammel-Tabellen ohne Upstream-Äquivalent stehen als Hinweis unter der Tabelle.

| Bereich (Upstream/main) | sammel-Äquivalent | Klassifikation | Folgen |
|---|---|---|---|
| `jobs` (52/53 Spalten inkl. parent_id, lease_until, approvals, cancel_requested, revision, dedupe_key, priority, activated_skills, …) | `jobs` (13 Spalten) | **zusammengeführt** | Kernfelder in 13-Spalten-`jobs` erhalten; Job-Control-Felder (parent_id, lease_until, approvals, cancel, revision, dedupe, priority, activated_skills) verloren: kein Job-Baum, keine Leases/Approvals/Cancel/Dedupe; Crash-Recovery und Delegation unmöglich; `heartbeatMs` wirkungslos |
| `missions` (18 Spalten + `mission_stages`, `mission_rights`, `mission_revisions`, `mission_reports`, `escalations`, `batches`, `mission_steps`, `question_catalogs`) | `missions` (6 Spalten) | **zusammengeführt** | Kern (id, goal, stage_index, state) in 6-Spalten-Tabelle; Rechte/Acceptance/Revision/Eskalation/Stufenbelege/Step-Tabellen verloren; nur feste 7-Stufen-Kette |
| `threads` (9) + `comments` (5) + `receipts` (7) | `threads` (4) + `thread_messages` (8) | **zusammengeführt** | Chat funktioniert über `threads` + `thread_messages`; Rollen-Receipts, Postfach, Mentions und Sessions verloren |
| `progression_ledger` (12), `agent_skills` (31), `skill_activations` (13), `skill_impulses` (18), `agent_work_telemetry` (19), `skill_combo_stats` (13), `agent_skill_prefs` (4) | `skill_progress` (5) + `skill.learned/upgraded/activated`-Events + `skill_blocks`/`routine_intents` | **zusammengeführt** | XP/Level in `skill_progress` + Events/Blöcken erhalten; append-only Ledger, `source_key`-Idempotenz, Event-/Job-Referenz, Aktivierungen, Impulse, Telemetrie, Combos und Prefs verloren; Lernen wirkt nur über E1-Blöcke |
| Main-only `coin_ledger`, `gacha_pulls`, `skill_runs`, `skill_run_steps`, `skill_packages`, `test_plans`, `test_runs`, `habit_patterns`, `atomize_runs`, `project_profiles`, `skill_steps`, `skill_step_runs` | keine | **verloren** | kein Gacha/Coins/Skill-Pakete/Test-Plan-Persistenz; UI-Zähler ohne Runtime-Effekt = fehlend |
| `guild_identities`, `guild_lines`, `guild_team`, `guild_pins`, `agent_identities`, `identity_lines`, `relation_evidence`, `agent_relation_stats`, `agent_context_state`, `agent_rivalry`, `agent_rivalry_bias`, `forum_posts`, `personas`, `persona_work_permits`, `battles` | keine; `cast.mjs` statisch + `skill_progress` | **verloren** | keine Gilden-/Beziehungs-/Battle-Persistenz; Cast ist nur redaktionelle UI-Projektion, kein Lernprofil |
| `permission_requests`, `tool_grants`, `contract_requests`, `write_denials`, `mission_rights` | statische `WRITE_ROLES`/Pfadwächter; keine Tabelle | **verloren** | keine Audit-Tabelle für abgelehnte Schreibversuche, keine Grants/Contract-Anträge |
| `recoveries`, `job_waits`, `job_inbox`, `workspace_locks` | keine | **verloren** | kein Crash-Requeue, kein Wait/Inbox, kein Workspace-Lock; `running` bleibt bei Absturz hängen |
| `sessions`, `session_notes`, `session_messages`, `context_compressions`, `session_reports` | Threads/Nachrichten + `routine_notes` (andere Semantik) | **verloren** | Threads decken Chat-Nachrichten, aber keine Session-Kontextbudgets, keine Kompression mit Evidenzerhalt, kein `read_more`, keine Checkpoints; Chat-Historie nur letzte 20 Nachrichten |
| `events` (10/11 Spalten inkl. status, attempts, next_at, handler, dedupe_key, correlation_id) | `events.jsonl` (id, type, at, payload, jobId/threadId/sessionId, seq) | **zusammengeführt** | in Append-only-JSONL mit validierter Sequenz verschoben; kein Outbox/Retry/Handler-Status/Korrelation/Dedupe; nicht atomar mit DB |
| `model_scores`, `provider_models`, `model_capabilities`, `weight_history`, `model_health`, `routing`, `routing_key_events` | `providers/index.json` statisch + In-Memory-Key-Pool + `runtime_settings` | **verloren** | statischer Katalog und In-Memory-Pool ersetzen keine DB-Tabellen; keine persistierten Modell-Scores/Health/RPM/Budget/Gewichte; Key-Leases nur im Prozess |
| `github_connection`, `github_oauth_states`, `github_repos`, `github_integration_runs`, `github_integration_branches`, `releases` (29 Spalten) | keine (nur `publish`-Prompt) | **verloren** | keine GitHub-/Release-/Rollback-Persistenz |
| `meta`, `runs`, `agents`, `role_modes`, `role_extra` | `runtime_settings` (key/value) | **zusammengeführt** | nur generische Settings erhalten; Agent-/Run-Identität, Rollenmodi und Rollen-Extras verloren |

**Neu in sammel (keine Reduktion, kein Upstream-Äquivalent):** `prompt_blocks`, `skill_blocks`, `routine_runs`, `routine_notes`, `routine_intents`, `runtime_settings`; Registry `workspaces`. Keine Migration aus Upstream/main; Alt-DBs sind inkompatibel (52-Spalten-`jobs` vs. 13-Spalten-`jobs`).

**Migrationsurteil:** Innerhalb sammel sind v0/v1/v2 → v3 getestet erhalten (additive Tabellen). Eine Übernahme von Upstream-/main-Daten ist **ungeklärt/nicht möglich ohne Importkonverter**; alle verlorenen Tabellen sind Backlog (Phase 2/3/4/6/7), nicht „still migriert“.

## Prüfung der Lern-/RPG-Funktionen (Persistenz, Idempotenz, Replay, Verhalten)

| Funktion | Persistenz | Idempotenz/Replay | Verhalten | Urteil |
|---|---|---|---|---|
| XP/Level | `skill_progress(role, skill_id, xp, level)`; Events `skill.learned/upgraded`, `progression.level_up` | **keine** Idempotenz per Job/Evidenz; XP wird pro Fortsetzungsgeneration erneut vergeben | Level/XP werden von `skills/select.mjs`/`prompts.mjs` **nicht gelesen**; live `/api/agents`: editor 30 XP, Skill Lv 2, Rolle Lv 1 | **teilweise**; für Lernen zählt das nicht als bestanden |
| Skill-Auswahl | keine eigene Tabelle; `job.result.promptPlan.skillIds` + `skill.activated` | deterministisch, aber `text.includes(keyword)` auf `job.goal` | max. 3; Rolle 3, Stufe 2, Stichwort 1 | **teilweise**; Wortlogik ist P1-Gap |
| Skill-Gewichte/Historie | fehlt (`weight_history`, `model_scores` nicht im Schema) | kein Replay | feste Konstanten 3/2/1; Prompt-Block-Gewicht nur statisch 1–10 | **fehlt** |
| Gelernte Blöcke | `skill_blocks`, `prompt_blocks`, `routine_intents`, `routine_runs/notes` | Lauf-Validierung, Phase-2-Fehler schreiben nichts; kein Rollback/Retire | `composeLearnedSkills` verbindet Blöcke in einer Engine; Test `learned_skill_selected_next_turn` | **teilweise** |
| Fusion | fehlt | kein Replay | main/original `lib/skills/fusion.mjs` (400 Z.) nicht portiert; `skill.fused` entfernt | **fehlt** |
| Gacha | fehlt (main: `gacha_pulls`, SHA-256(`requestId`) deterministisch, idempotent, atomar; keine Pity) | in main per `request_id`; in sammel kein Test/Table | kein Runtime-Effekt | **fehlt** |
| Gilden/Beziehungen/Battle | fehlen | kein Replay | cast.mjs statisch; main Guild/Relation/Battle nicht portiert | **fehlt** |
| XP-Zähler in UI | Figuren/StageDetail zeigen echte `skill_progress`-Werte, aber ohne Verhaltenswirkung | — | UI-Zähler allein = kein Lernen | **nur Anzeige/teilweise** |

**Konsequenz:** Phase 6 (Lernen/RPG) bleibt offen, bis ein append-only Ledger mit `source_key`/Job-/Evidenzbezug existiert und Skill-Auswahl/Routing Evidenz nachweisbar konsumieren (Vorher-/Nachher-Test). Gacha/Fusion/Gilden/Beziehungen/Battle sind nur einzeln mit Schema, Tests, Rechten und Idempotenz zu portieren.

## Konkrete DB-Risiken

1. **P1 Recovery-Datenverlust:** Absturz nach `claimJob` lässt Job dauerhaft `running`; kein Lease/Heartbeat/Requeue.
2. **P1 Atomarität/Idempotenz:** Job-Insert + Event-Append nicht transaktional, Event-Log ohne Outbox/Dedupe; doppelte Wirkung bei Retry/Fortsetzung; XP ohne `source_key`.
3. **P1 Schema-Zukunft:** `applyStoreSchema` nicht transaktional, keine ALTER-Migration; Schema v4 braucht echte Migration + v0–v3-Tests.
4. **P1 DB-Reduktion:** über 60 Tabellen aus main/Original fehlen; kein Importpfad.
5. **P2 Testplattform:** Windows-Lauf des Schema-Tests: `runtime.store_schema.future_version_rejected` scheitert an `EPERM` beim Temp-Cleanup (kein Schemafehler, aber roter Test); der saubere Windows-Lauf ergibt 71 Dateien/781 Fälle: 778 grün, 3 rot, 0 Timeouts, der Windows-Mutationslauf ist ungültig (Baseline `core`/`runtime` rot, 0 Mutanten); die historische Linux-Doku 781/781 grün ist auf Windows nicht bestätigt.

**Entscheidung:** Keine Tabelle/Spalte wird in Phase 1 verändert. Schema v4 mit Lease/Recovery/Outbox/Ledger/Grants ist der erste Bau-Slice nach Freigabe von Phase 2; UI-Zähler ohne Wirkung werden im Backlog als „fehlt“ geführt.
