# Testgate — Runner, Pflichtfälle, Mutationen, LOC-Cap, Nachrichten, CI

<!-- testkatalog:start -->
Automatisch erzeugt aus Tests, Mutationsmanifesten und Schema. Nicht von Hand aendern.

- Testdateien: 102 (fast: 82, hard: 20)
- Faelle: 1022, Pflichtfaelle: 998
- Mutation: 47 Manifeste, 736 Mutanten, 68 Scopes
- Produktdateien: 132, erreichbar: 96, begruendet ausgenommen: 36
- Umfang: 132 Produktdateien mit 17680 Zeilen; 142 Werkzeug-/Testdateien mit 25692 Zeilen; 0 Legacy-Ausnahmen
- Details: docs/TESTKATALOG.md und docs/FEHLERINDEX.md
<!-- testkatalog:end -->

Stand: 18.12.2026, Branch `sammel`, Code-Baseline `5e6951a`, Phase E1 Evolution-Grundlage plus M0 Bezug/Register, F2 Chat/Threads + Leitstand-Spielbühne und Discovery-Baseline (`origin/main` `332b5d9` bleibt unberührt). Die E1-Ergebnisse stehen in Abschnitt 8; M0-, F2-, F1- und Batch-3/4-Läufe sind dort ausdrücklich als Historie geführt. **Discovery-Befund (18.12.2026, historischer Schnappschuss):** Der lokale Windows-Lauf von `node tests/run.mjs --json` im sauberen Checkout ergab 71 Dateien, 781 Fälle: 778 grün, 3 rot (`core.config.path_override`, `core.keys.override_path`, `runtime.store_schema.future_version_rejected`), 0 Timeouts; der volle Windows-Mutationslauf brach an der roten Baseline der Scopes `core` und `runtime` ab (0 Mutanten) und ist kein gültiger Beleg. Die historische Linux-Zahl 71 Dateien/781 Fälle grün bzw. 523/523 Mutanten bleibt Historie und wurde auf Windows nicht als grün bestätigt. Details: [docs/discovery/PHASE1_BERICHT.md](discovery/PHASE1_BERICHT.md). Ein Push oder CI-Lauf für E1, M0, F2 oder die Discovery ist hier nicht behauptet.

## 0. Geteilte Testlinie (18.12.2026)

Die Marker oben und der [Testkatalog](TESTKATALOG.md) sind die einzige Wahrheit fuer aktuelle Zahlen; die Abschnitte unten sind Historie und werden nicht mehr von Hand nachgezaehlt.

- **Tiers:** `tests/test-schema.json` teilt jede Testdatei in genau eine Liste: `fast` oder `hard` (Zahlen im Marker oben). `npm run test:fast` faehrt nur `fast`, `npm test` faehrt alles. Eine neue Testdatei ohne Tier macht den Lauf rot; `--tier fast|hard|all` gilt lokal und in CI gleich.
- **Lokale Schleife:** `npm run test:changed` waehlt aus Git-Diff und relativem Importgraphen nur betroffene Tests; reine Doku aendert keine Tests (`skip`), Infrastruktur, unabbildbare Pfade und Produktdateien ohne Testkante fallen konservativ auf `fast-all`. `npm run gate` ist die schnelle Linie (`test:fast`, Migration, LOC, Katalog, Fehlerindex), `npm run gate:full` faehrt vor dem Push `npm test`, Migration, LOC, Katalog, Fehlerindex, Mutation und `build:ui`.
- **Test-Cache:** `tests/helpers/test-cache.mjs` cached gruene Dateien in `tests/.cache/test-cache.json` (versioniert, in jedem Workspace verfuegbar). Der Schluessel umfasst Runner-/Harness-Stand, Node-Version, Plattform, Architektur, Node-Major, Testinhalt, transitive relative Importe und per String-Literal beruehrte Datenpfade (Dateien und Verzeichnisse). Ein Vollauf fuehrt jede Datei einmal aus; danach laufen nur geaenderte Dateien, der Rest kommt aus dem Cache. Rote Dateien werden nie gecacht; `--no-cache` umgeht den Cache (Mutations-Gate nutzt das immer), `--cache-file <pfad>` setzt den Cache-Pfad. Fixture-Laeufe mit `--tests-dir` schreiben nur mit explizitem `--cache-file`. Der CI-Workflow laedt je Matrix-Job einen Cache-Teil hoch, `devtools/tools/merge-test-cache.mjs` fuehrt Ubuntu und Windows zusammen und committet den Stand auf `sammel` (`[skip ci]`); `docs:write` schreibt nur Dateien, deren Bytes sich aendern.
- **Katalog:** `node devtools/catalog/catalog-gate.mjs --write` (Teil von `npm run docs:write`) erzeugt `docs/TESTKATALOG.md`, `docs/testkatalog.json` und die Marker in AGENTS, TESTGATE und README aus einem Sammellauf (`tests/run.mjs --list --json`, fuehrt keine Faelle aus), den Manifesten, dem Importgraphen und dem LOC-Sammellauf (Produkt-/Werkzeugzeilen, Legacy-Ausnahmen). `npm run gate:catalog` prueft Bytegleichheit; Produktdateien muessen erreichbar oder in `devtools/test-coverage-exempt.json` mit Grund und Owner begruendet sein.
- **Fehlerformat und Index:** Jede rote Zeile hat das Format `datei:zeile E_CODE meldung`; das Register steht in `devtools/gates/failure-format.mjs`, die Codes werden direkt im Runner und in den Gates gedruckt statt per Exit-Code/JSON nachgefragt. `docs/FEHLERINDEX.md` wird von `error-index.mjs` aus Register und Fundstellen erzeugt (Commit-/Nachrichten-Gate ausgenommen); `npm run gate:errors` ist rot bei unbekanntem Code, unbenutztem Code oder Drift.
- **Doku-Automatik:** `npm run docs:write` schreibt Katalog, Marker und Fehlerindex; niemand zaehlt Test-, LOC- oder Mutantenzahlen von Hand. Doku-Subagents schreiben nur Doku und starten nie die volle Testlinie.
- **Lokal vs. CI:** `quick` faehrt auf Ubuntu und Windows dieselben schnellen Schritte (Tests, Migration, LOC, Katalog, Fehlerindex, UI-Build). Die harten Mutanten laufen als 8er-Matrix mit `--shard i/8` und Aggregat, das die erwartete Menge aus den Manifesten ableitet. Browser- und E2E-Tests werden manuell in eigenen Umgebungsmöglichkeiten ausgeführt; dafür gibt es keine vordefinierten Skripte, und der Scope richtet sich auf die aktuelle Arbeit. Push-Laeufe auf `sammel` werden nicht abgebrochen; nur PR-Laeufe duerfen sich gegenseitig ersetzen.
- **Watcher:** `.github/workflows/watch.yml` legt bei roten Gate-Laeufen auf `sammel`/`main` ein Issue an, kommentiert Folgefehler und schliesst es beim naechsten gruenen Lauf. Die Datei liegt auf dem Default-Branch `main` (Watcher-Commit `adabf6b`), damit `workflow_run` greift.
- **Paritaet:** Pfadtests nutzen echte Host-Roots, SQLite-Handles werden bei Schemafehlern geschlossen, Verzeichnis-Links laufen unter Windows als Junction, das Mutations-Gate normalisiert CRLF vor dem `find`-Vergleich und die Node-Version kommt aus `.node-version`.

## 1. Test-Runner: `npm test` = `node tests/run.mjs`

- **Discovery:** alle `tests/**/*.test.mjs`, ausgenommen `tests/meta/fixtures/**`. Optionen: `--scope <name>` (mehrfach erlaubt; trifft `rel === scope`, `rel` unter `scope/` oder `rel` mit Präfix `scope.`), `--json` (maschinenlesbare Ausgabe inkl. `totals`, `duplicates` und `cached`), `--timeout <ms>` (Zeitlimit je Datei, Default 30 000), `--tests-dir <dir>` (für Fixtures), `--tier fast|hard|all`, `--no-cache`, `--cache-file <datei>`. `--timeout <ms>` und `--timeout=<ms>` nutzen dieselbe Validierung (endlich und > 0, sonst Exit 2); leere Werte `--scope=`/`--tests-dir=` enden mit Exit 2. Unbekannte Optionen sind ein Fehler.
- **Scope-Strenge:** Jeder angefragte `--scope` wird einzeln gegen die gefundene Testdateiliste geprüft. Trifft ein Scope keine Datei, endet der Lauf rot mit `keine Testdateien gefunden fuer Scope: <name>` (Exit 1, auch in `--json` unter `errors`).
- **Isolation:** Jede Testdatei läuft in einem eigenen Kindprozess (`tests/helpers/run-file.mjs`). Ein Hänger wird per Timeout beendet und als FAIL gezählt.
- **Test-API** (`tests/helpers/harness.mjs`): `test(id, fn)`, `eq(actual, expected, message?)`, `ok`, `notOk`, `includes`, `throws(fn, pattern?)`, `rejects(promise, pattern?)`, `match(text, regex, message?)`. Fälle dürfen synchron oder asynchron sein.
- **Pflichtfall:** Jede Testdatei exportiert `export const required = ['scope.modul.fall', ...]` (nicht leer). Jede required-ID muss im selben Lauf registriert sein.
- **Registry gesperrt:** Beim Start von `__runAll()` wird die Testregistrierung geschlossen; spätes `test()` wirft `Testregistrierung ist nach dem Start gesperrt` und der Lauf wird rot. `run-file.mjs` prüft nach dem Lauf zusätzlich, ob sich die Fallzahl gegenüber der Vorab-Sammlung verändert hat.
- **Eindeutige IDs über Dateien:** `tests/run.mjs` sammelt alle Fall-IDs über die gelaufenen Dateien. Ein Duplikat über Dateigrenzen macht den Lauf rot (`duplicates` im JSON).
- **Kein Skip:** Es gibt keinen Skip-Mechanismus und kein `|| true` im CI.

### Was den Lauf rot macht (Exit != 0)
- mindestens eine scheiternde Assertion oder ein geworfener Fehler,
- Importfehler einer Testdatei,
- 0 registrierte Fälle in einer Datei,
- `required` fehlt, ist kein Array oder leer,
- eine required-ID ist nicht registriert,
- `required` enthält ungültige Einträge (z. B. Leerstring oder Zahl),
- doppelte Fall-ID innerhalb einer Datei oder über Dateigrenzen,
- späte Registrierung während des Laufs,
- Timeout einer Datei,
- 0 gefundene Testdateien, auch bei einem einzelnen `--scope` ohne Treffer.

Ausgabe: `PASS <id>`, rote Zeilen als `FAIL  datei:zeile E_TEST_ASSERT <id> — Grund` (Dateifehler `E_TEST_FILE`, Tierfehler `E_TEST_TIER`, leere Auswahl `E_TEST_NO_FILES`, Aufruffehler `E_TEST_USAGE`, fehlendes Verzeichnis `E_TEST_DIR`), Summenzeile `tests: N Dateien, N Faelle, ...`, `GATE gruen` oder `GATE fail: ...`. Die Zeile kommt aus dem Stack des gescheiterten Falls; Aufruffehler nennen die Quellzeile in `tests/run.mjs`. Bei `--json` liefert ein roter Lauf Exit 1 mit `ok: false` und gefüllten `errors`.

### Metatests beweisen die roten Ausgänge — `tests/meta/runner.test.mjs`
Die Datei startet `tests/run.mjs` gegen Fixtures in `tests/meta/fixtures/`, prüft den Exit-Code und das strukturierte Fehlerformat. **24 Fälle**: `meta.runner.pass_exit0`, `assertion_fail_exit1`, `no_required_exit1`, `empty_required_exit1`, `missing_required_id_exit1`, `zero_cases_exit1`, `duplicate_id_exit1`, `import_error_exit1`, `timeout_exit1`, `no_test_files_exit1`, `scope_filter`, `scope_without_match_exit1`, `json_output`, `human_lists_pass_and_fail`, `multi_scope_missing_exit1`, `cross_file_duplicate_exit1`, `dynamic_registration_fails`, `invalid_required_entries_exit1`, `json_failure_path`, `timeout_equals_invalid_exit2`, `timeout_equals_nonpositive_exit2`, `timeout_equals_valid`, `empty_equals_values_exit2`, `structured_failure_line`. Details und historische Rot→Grün-Belege stehen in den Batch-Worklogs unter `.freebuff/context/` (gitignored).

## 2. Testdateien und Scopes

Scope-Tabelle aus dem letzten F1-Vollauf (Historie; F2 ergänzt u. a. `runtime/{threads,chat,chat-hardening}`, `api/{threads,threads-hardening}`, `ui/{assets,cast,chat,leitstand}`):

| Scope | Dateien | Fälle |
|---|---|---|
| api | 7 | 61 |
| cli | 1 | 9 |
| core | 6 | 81 |
| delivery | 5 | 56 |
| devtools | 3 | 46 |
| events | 1 | 9 |
| meta | 1 | 23 |
| runtime | 16 | 177 |
| skills | 8 | 79 |
| ui | 6 | 63 |


**E1 Evolution-Grundlage — Pflichtfallgruppen (neu):**
- `tests/runtime/evolution-store.test.mjs` (13 Fälle): Prompt-/Skill-Blöcke getrennt, Validierung, Gewicht 1–100, Sortierung, Duplikat-IDs, Routine-Läufe (Status, Update, neueste zuerst, Limit), Notizen (letzte N chronologisch), Intents (Upsert, Sortierung), Settings (Upsert, Persistenz), Reopen.
- `tests/runtime/store-schema.test.mjs` (erweitert): Schema v3 mit sechs neuen Tabellen/Indizes, v2→v3-Migration mit Daten, Zukunftsversion.
- `tests/evolution/prompts.test.mjs`: `splitBasePrompt` (identity/directive/skills/refs), Assembly-Reihenfolge, Budget verwirft niedrig gewichtete Blöcke, Rollen-Wildcard, strukturierte Intents (gleicher Plan bei anderem Goal-Text), kein `{{"Skillinhalt"}}`-Rest, `plan.skillIds`, Validierungsfehler.
- `tests/skills/learned-blocks.test.mjs`: `composeLearnedSkills` (Gruppierung, Gewicht, Rollen/Stufen), Duplikat-ID `skill_duplicate`, `engine.select` wählt gelernte Skills, Reload, One-Engine-Wächter bleibt grün.
- `tests/runtime/evolution.test.mjs` (12 Fälle): `afterTurn` queued, `tick` führt Phase 1 + Phase 2 mit getrenntem Kontext aus (Phase 2 ohne Dossier), getrennte Speicherung + Events, gelernter Skill im nächsten Turn, Skill-Block-Pflicht, Phase-1-Fehler sichtbar `failed`, Modellwahl persistiert/validiert/Event, Betrieb ohne Evolution unverändert, Dossier/Anomalien deterministisch, FIFO + Chat-Turn mit Evolution, Phase-2-Fehler schreibt nichts, Dossier enthält Block-Inhalte/Skill-IDs/Provider.
- `tests/api/evolution.test.mjs`: `GET /api/evolution`, `PUT /api/evolution/model` mit Persistenz/Event, Validierung/Methoden/404, Auth-Wand, deaktivierte Runtime 409, Workspace-Scope, keine Keys in Antworten.
- `tests/core/events.test.mjs`: 21 Event-Typen inklusive sechs `evolution.*` mit Payload-Validierung.

**F1 Workspace-Fundament — neue und erweiterte Pflichtfallgruppen:**
- `tests/runtime/workspaces.test.mjs`: Registry (Default, Env `FACTORY_WORKSPACES`, DB-Persistenz, ID-Regex, Pfadschutz, Duplikat/Verschachtelung, readOnly + `confirmWritable`, Limit 24, öffentliche Sicht ohne Host-Pfade, Remove-Schutz), Store-Router (getrennte `runtime.db` + `events.jsonl`, Isolation, unbekannter Kontext, Busy-Guard + Store-Aufräumen, Close/Reopen) und `migrateLegacyData` (einmalig, ohne Überschreiben).
- `tests/runtime/workspaces-hardening.test.mjs`: Env/DB-Kollisionen (ID, Pfad, Verschachtelung) scheitern laut mit `workspace_env_invalid`; `hasStore(id)` legt keine Verzeichnisse/Dateien an und wird erst nach `context()` true.
- `tests/runtime/store-schema.test.mjs`: PRAGMAs (WAL, `synchronous=FULL`, `foreign_keys=ON`, `busy_timeout=5000`, `wal_autocheckpoint=512`), `user_version` (seit E1: Version 3 mit allen 11 Tabellen inkl. `threads`/`thread_messages`/Index und E1-Tabellen; F2-Historie: Version 2), Zukunftsversion → `store_schema_too_new`, Alt-v0/v1/v2-Migration ohne Datenverlust, `:memory:`-Kompatibilität.
- `tests/runtime/service-workspaces.test.mjs`: Jobs/Missionen/Events pro Workspace isoliert, `unknown_workspace`/`workspace_read_only`/`workspace_unavailable` ohne Seiteneffekte, Tick im richtigen Workspace-Root, Continuation/Missionskette im selben Workspace, `applyDeliverable` im richtigen Workspace samt getrenntem Ziel, Default-Kompatibilität; Scan öffnet keine unbenutzten Stores.
- `tests/api/workspaces.test.mjs`: `GET/POST/DELETE /api/workspaces` mit Status-/Fehlercodes, Auth-Wand, Job-/Missions-/Snapshot-/Agents-/Deliverables-Scoping per `?workspace=` und Body-Workspace, Events/SSE je Workspace, readOnly/unavailable, Einzelstore-Kompatibilität ohne Router.
- `tests/ui/workspaces.test.mjs`: `parseWorkspaces` (inkl. `location`/`managed`), `normalizeWorkspaceSelection`, `withWorkspaceQuery`, `workspaceErrorMessage`, `workspaceNameError`, `createLatestGuard`, Workspace-Parameter in `createApiClient` (`getSnapshot`, `createJob`, `createMission`, `getEvents`, `listWorkspaces`, `createWorkspace`, `deleteWorkspace`), `startMission(..., { workspace })` inklusive ehrlicher Fehler.
- `tests/core/factory-home.test.mjs`: `.factory`-Layout, `FACTORY_HOME`-Override, Bootstrap-Ordner, einmaliger Alt-Umzug (Daten, Default-Workspace, Default-Ziel, Abbruch-Nachholung), Key-Lookup-Reihenfolge. `tests/runtime/workspaces-managed.test.mjs` und `tests/api/workspaces-managed.test.mjs`: verwaltete Workspaces unter `.factory/workspaces` (exklusives Anlegen, Symlink-/Bestands-Schutz, relative `location`, `managed`, automatische Erkennung abgelegter Ordner mit Symlink-/Datei-Schutz und Löschschutz, Löschen nur beschreibbarer verwalteter Ordner, Auth-Wand).
- `tests/cli/mission.test.mjs`: erweitert um Registry/Store-Router/Default-Store-Nachweis (`stores/default/runtime.db` + `events.jsonl`) und Legacy-Migration (`runtime.db`/`runtime-events.jsonl` → `stores/default/`, Daten bleiben erhalten).
- `tests/runtime/provider-pool.test.mjs` (12 Fälle `runtime.pool.*`): Pool-Reihenfolge, `FACTORY_PROVIDER_POOL`-Filter, erzwungener Anbieter, unbekannte IDs, Key-Fehler, lokaler Fallback, Wechsel, Rollentrennung, Ein-Modell-Fallback, komplette Sieben-Stufen-Mission, Anbieter-Failover, nicht-wiederholbarer Abbruch.

**F2 Chat/Threads + Leitstand — Pflichtfallgruppen:**
- `tests/core/events.test.mjs`: 15 Event-Typen, `thread.created`/`thread.message`-Specs, `threadId`-Envelope-Validierung, `thread.message.status` nur `ok`/`error`, tote Typen weiter abgelehnt.
- `tests/runtime/threads.test.mjs`: Thread-/Nachrichten-CRUD, ID-Formen, Validierungs-/Duplikatfehler, stabile Sortierung, `updated_at`-Touch, `claimJob` (queued → running, sonst null, fehlender Job `job_missing`).
- `tests/runtime/chat.test.mjs`: `thread.created`/`thread.message`-Persistenz und Events, History im echten `runTurn`-Aufruf, ehrliche Fehlerantwort bei LLM-Fehler, Validierung (Titel/Text/Rolle/Thread), History-Limit/Sanitizing, `assistantReplyFor`-Zustände, leerer Default.
- `tests/runtime/chat-hardening.test.mjs`: fehlender Thread ohne Seiteneffekte, Rollen-/Message-Validierung, History-Reihenfolge (aktuell letzte), LLM-Fehler-Events, unerwarteter Turn-Throw → `failed`/Exit 99/`job.failed` ohne hängenden Job, Workspace-Isolation/readOnly, Persistenz über Reopen, `claimJob` einmalig.
- `tests/api/threads.test.mjs`: Auth-Wand, Anlegen/Listen/Detail/Snapshot, Validierung 400/422, Message-Flow mit Events/SSE, 404/405, Fehler-Mapping/500.
- `tests/api/threads-hardening.test.mjs`: 401 auf allen Routen, kaputtes JSON/Größenlimits, Workspace-Isolation/readOnly, interner Fehler ohne Leak, Persistenz über Neustart, SSE-Reihenfolge der Thread-Events, statische Assets/Traversal.
- `tests/ui/assets.test.mjs` (9), `tests/ui/cast.test.mjs`, `tests/ui/chat.test.mjs`, `tests/ui/leitstand.test.mjs`, `tests/ui/store.test.mjs`, `tests/ui/api.test.mjs`: Asset-Dateien/Mapping/Lizenzen, 35 Rollen, Chat-Validierung/Fehlertexte/API-Client, Event-Historie/Dedupe/KPI/`lastEvent` aus Seed, Store-Thread-Events/Snapshot.

**F1 Rot zuerst (ehrlich):** Die fünf neuen Suiten `runtime/workspaces.test.mjs`, `runtime/store-schema.test.mjs`, `runtime/service-workspaces.test.mjs`, `api/workspaces.test.mjs` und `ui/workspaces.test.mjs` liefen vor der Implementierung mit Exit 1 und Importfehlern (fehlende Module), gespeichert unter `.freebuff/context/f1-red-{runtime-workspaces,store-schema,service-workspaces,api-workspaces,ui-workspaces}.log`. Das ist TDD-Start-Rot, kein Verhaltens-Rot; der Verhaltensnachweis läuft über die Pflichtfälle und die neuen Mutationsmanifeste. Die Alt-Manifeste hatten nach den Refactorings 24 ungültige `find`-Strings; sie wurden auf die neuen Codezeilen gehärtet, kein Mutant entfernt. Die spätere Härtung ergänzte `workspaces-hardening.test.mjs` (Env/DB-Kollision, `hasStore`) sowie den Latest-Guard in `tests/ui/workspaces.test.mjs`.

**M0 Bezug/Register — Pflichtfallgruppen (neu):**
- `tests/devtools/migration-register.test.mjs` (22 Fälle): echtes Register gültig (1035 Pfade, Statusmenge), Sortier-/Hash-Stabilität, `buildRegister`, fehlender Eintrag rot (`coverage_count_mismatch` + `coverage_hash_mismatch`), doppelter Pfad rot, unbekannter Status rot, `dropped` ohne Owner/Grund rot, `ported`/`merged-into` ohne Ziel oder mit fehlendem Ziel rot, Schema-/Source-Fehler (`schema_invalid`, `source_repo_invalid`, `source_commit_invalid`, `source_count_invalid`, `source_hash_invalid`), Additions-Validierung, Gate-CLI grün (Exit 0) und rot (Exit 1), `--file` ohne Wert rot (Exit 2), Gate-Verdrahtung in `package.json`/`gate`/CI, **Tamper-Fall** (Eintrag streichen und Zähler samt Hash neu berechnen → rot am gepinnten Anker), Generator am Temp-Repo mit gepinntem Commit (nur Dateien des Commits, nicht HEAD), Idempotenz (bytegleich) und `--check` (0/1).
- `tests/core/contract.test.mjs` (+2 Fälle): `output.json` ohne tote `factory/lib`-/`role-truth`-/`domain/contract`-/`planProblem`-Pfade; Template-Belege existieren im Baum; `rolesWithFindings` gleich `FINDING_ROLES` und Teilmenge von `REVIEW_ROLES`; `reviewIndependence.roles` bleibt leer.
- `tests/skills/one-engine.test.mjs` (+2 Fälle): keine Datei `*skill-engine*` unter `factory/` außerhalb `factory/skills/`; Temp-Fixture erkennt `factory/core/skill-engine.mjs`, erlaubt `factory/learning/engine.mjs` und `factory/skills/engine.mjs`.
- `tests/devtools/gates.test.mjs`: `devtools.ci.stale_branch_absent` (kein `mobile-rebuild-clean` im CI), `devtools.ci.full_steps` erwartet auch `npm run gate:migration`.

**Testlinien-Werkzeuge (18.12.2026):** `tests/devtools/failure-index.test.mjs` (5 Fälle) prüft Format `datei:zeile CODE meldung`, unbekannte/unbenutzte Codes und den bytegleichen Index; `tests/devtools/affected-tests.test.mjs` (5 Fälle) prüft Importgraph, Doku-Skip, konservative Fallbacks und Aufruffehler; `tests/devtools/test-cache.test.mjs` (6 Fälle) prüft Cache-Treffer, Inhalts-/Import-/Daten-Invalidierung, rote Dateien ohne Cache, `--no-cache` und das Matrix-Merge; `tests/mutation/testline.json` (12 Mutanten) sichert alle drei Werkzeuge und das Format. `npm run test:changed` nutzt denselben Importgraph, `npm run docs:write` erzeugt Katalog, Marker und `docs/FEHLERINDEX.md`.

**Bestand und Historie:** `tests/ui/*` prüfen die reinen Client-Module (`factory/app/client/*.mjs`) in Node, ohne DOM und ohne Browser; JSX wird in Node-Tests nicht gerendert. Browser- und E2E-Tests werden manuell in eigenen Umgebungsmöglichkeiten ausgeführt; dafür gibt es keine vordefinierten Skripte, und der Scope richtet sich auf die aktuelle Arbeit (siehe AGENTS.md). Die Batch-3/4-Pflichtfallgruppen (Missions-HTTP, Missions-UI, Timeout-Härtung, Loop-Guard, Provider-`retired`, Event-/Label-Hausputz, Message-Gate) bleiben als Historie in den Worklogs und in Abschnitt 8 dokumentiert; ihre Zahlen (47/538, 44/503, 43/487, 42/477) sind historische Stände, nicht der aktuelle F1-Stand. Kein Test liest `.env`, `factory/.env` oder `factory/keys.env`; Keys werden injiziert oder in synthetischen Temp-Dateien erzeugt.

## 3. Mutations-Gate: `npm run gate:mutation` = `node devtools/gates/mutation-gate.mjs`

- **Manifeste** in `tests/mutation/*.json`: aktuelle Zahlen im Marker oben (inklusive `testline.json`); E1-Historie: **29 Manifeste, 523 Mutanten** (M0-Historie: 24/472; E1 ergänzt `evolution-store.json` mit 10, `evolution-prompts.json` mit 12, `evolution-routine.json` mit 11, `key-pool.json` mit 11, `provider-models.json` mit 7 = 523; `runtime.json` Versionskonstante auf 3 gehärtet). E1-Mutanten:

| Manifest | Schwerpunkt F2 |
|---|---|
| `threads.json` | API-/Routing-Validierung, Views, Fehler-Mapping, Snapshot-`threads` (`f2.backend.api.*`, 20) |
| `ui-threads.json` | Client-Normalisierung Threads/Nachrichten, `applyThreadEvent`, Chat-Validierung/-Fehlertexte, API-Client, Store-Events/Leitstand (`f2.ui.*`, 60) |
| `ui-assets.json` | `assetMap.mjs`: Kern-/Rollenbilder, State-Mapping, Situation/Sturm, FX/Props, Pfadlisten (`f2.ui.assets.*`, 24) |
| `migration-register.json` (M0) | Register-Validierung und Gate-CLI: `STATUSES` ohne `dropped` rot, Coverage-Zähler/-Hash am Anker, doppelter Pfad, `dropped`-Owner/-Grund, `ported`-/`merged-into`-Ziel, `ls-tree` statt Worktree, Additions-Duplikat, Gate-CLI nie grün/Exit 0, Exit-Code (`devtools.migration.*`, 13) |

F1-Manifeste (weiter im Bestand):

| Manifest | Schwerpunkt F1 |
|---|---|
| `workspaces-runtime.json` | Registry (ID-Regex, Duplikat-/Pfadschutz, `confirmWritable`, Limit, öffentliche Sicht, Env/DB-Kollision), Store-Router (Store-Pfad, `unknown_workspace`, Busy-Guard, Legacy-Überschreiben, `hasStore`-Seiteneffekt) |
| `workspaces-store.json` | Store-Schema/PRAGMAs, `user_version`-Guard und -Anker, Alt-v0-Migration |
| `workspaces-service.json` | Mehr-Workspace-Service (Kontextauflösung, Job-/Missions-/Turn-/Apply-Ziel, readOnly/unavailable, Deliverable-Suche, Scan-Filter) |
| `workspaces-api.json` | Workspace-Routen, Query-/Body-Validierung, Scoping, readOnly-Mapping, Einzelstore-Kompatibilität |
| `workspaces-ui.json` | Client-Helfer, Latest-Guard, API-Client-Workspace-Parameter, `startMission`-Passthrough |

`runtime.json` trägt 100 Mutanten (F1: 59; F2: +41 für Schema v2/Thread-Store/Chat/Chat-Service/Turn-History/Service-Verdrahtung), darunter die vier `runtime.pool.*` (`env_filter_ignored`, `provider_failover_disabled`, `review_guard_disabled`, `producer_models_ignored`); `core.json` trägt 21 (F2: +5 Event-Typen/Envelope/`threadId`).

- **Bestand:** `api.json`, `cli.json`, `core.json`, `delivery.json`, `devtools.json`, `events.json`, `keys.json`, `llm.json`, `loops.json`, `missions.json`, `runner.json`, `runtime.json`, `skills.json`, `ui.json`, `ui-missions.json`. Die Alt-Manifeste wurden nach den F1-Refactorings auf die neuen Codezeilen gehärtet (24 zuvor ungültige `find`-Strings, kein Mutant entfernt); `cli.json` bleibt inhaltlich unverändert, sofern die CLI-Mutanten weiter exakt greifen.
- **Format:** `{ "mutants": [ { "id", "file", "find", "replace", "scope" } ] }`; `find` muss exakt einmal in der Zieldatei vorkommen, `scope` ist ein echter Testscope für `tests/run.mjs --scope`.
- **Ablauf:** Der Gate kopiert den Projektbaum ohne `.git`, `node_modules`, `.freebuff`, `artifacts`, `docs`, `.env`, `keys.env` und ohne `factory/{ui,ui-dist,data,state,secrets,workspaces,targets}` in ein Temp-Verzeichnis, verlinkt `node_modules` und prüft **vor dem Mutieren die Baseline jedes eindeutigen Scopes** (`ok: true`, `totals.files > 0`, `totals.cases > 0`). Ist eine Baseline rot, bricht das Gate mit `fatal` ab.
- **Kill-Kriterium:** Als **getötet** zählt nur Exit ≠ 0 UND lesbares Runner-JSON UND mindestens ein wirklich gescheiterter Testfall. Import-/Syntaxfehler ohne Testfälle, Timeout, fehlendes JSON oder falscher Scope sind kein Beweis.
- **Rot** bei: überlebendem Mutanten, ungültigem Mutanten, Pfadausbruch, fehlendem Manifest oder Manifest ohne Mutanten, Baseline rot, Timeout, fehlendem/unlesbarem JSON und reinem Import-/Syntaxfehler.
- **Flags:** `--only <substr>` filtert Mutanten-IDs; `--self-test` prüft 7 Fälle; `--report <datei>` schreibt `factory.mutation-report.v1` mit `schema`, `generatedAt`, `command`, `argv`, `ok`, `exitCode`, `fatal`, `totals`, `manifests`, `results` (auch bei rotem Lauf; nicht schreibbarer Pfad oder fehlender Wert endet rot). Ohne `--report` bleibt das Verhalten unverändert.
- **F2-Teilgates:** `--only f2.backend.` — `66/66 getötet, 0 überlebt/ungültig/Fehler`, Exit 0, Report `.freebuff/context/mutation-f2-backend.json`; `--only f2.ui.` — `84/84 getötet, 0 überlebt/ungültig/Fehler`, Exit 0, Report `.freebuff/context/mutation-f2-ui.json`. Der volle Lauf über alle **457 Mutanten** ist mit **457/457 getötet**, 0 überlebt/ungültig/Fehler belegt (`mutation-f2-final.json`, Report `.freebuff/context/mutation-f2-final.json`; F2-Historie). **M0-Teilgates:** `--only devtools.migration.` — **13/13 getötet** (Report `.freebuff/context/mutation-m0-register.json`), `--only m0.contract.` — **2/2 getötet** (Report `.freebuff/context/mutation-m0-contract.json`); voller Lauf nach M0 über 24 Manifeste/472 Mutanten: **472/472 getötet**, 0 überlebt/ungültig/Fehler (Report `.freebuff/context/mutation-m0-final.json`, Exit 0). F1-Vollauf (Historie): `307/307` in 20 Manifesten, Report `mutation-f1-final.json`.
- **Historie (nicht aktuell):** Batch 4 P0-3/Hausputz: 15 Manifeste/256 Mutanten, 256/256 getötet (Report `mutation-20261217T012558Z.json`); P0-2: 14/239, 239/239; P0-1: 13/213, 213/213; Batch 3/Gate-Wahrheit: 12/195, 195/195. Diese Läufe belegen nur ihren jeweiligen Stand.

## 4. LOC-Cap-Gate: `npm run gate:loc` = `node devtools/gates/loc-cap.mjs`

- **Grenzen:** Produktdateien unter `factory/` (`.mjs`, `.js`, `.jsx`, `.css`, ohne `ui-dist`, `data`, `state`, `secrets`, `workspaces`, `targets`) höchstens **300** Zeilen; `devtools/` und `tests/` (gleiche Endungen) höchstens **400** Zeilen. Stand M0 (Historie): `76 Produktdateien, 103 Werkzeug-/Testdateien, 0 Legacy` (LOC-Gate grün; F2-Historie: 76/99); aktuelle Produkt-/Werkzeugzahlen, Zeilen und Legacy-Eintraege stehen im Testkatalog-Marker oben und werden von `docs:write` aus dem LOC-Sammellauf erzeugt.
- **F1-Produktdateien (Zeilenzahlen aus dem finalen Lauf in `60 Produktdateien, 87 Werkzeug-/Testdateien, 0 Legacy`):** neu `factory/runtime/workspaces.mjs`, `store-router.mjs`, `store-schema.mjs`, `service-workspaces.mjs`, `factory/api/workspaces.mjs`, `route-helpers.mjs`, `factory/app/WorkspaceSelect.jsx`, `factory/app/client/workspaces.mjs`; geändert `store.mjs`, `service.mjs`, `api/routes.mjs`, `api/missions.mjs`, `api/main.mjs`, `cli/mission.mjs`, `App.jsx`, `client/api.mjs`, `client/missions.mjs`, `style.css`. `routes.mjs` wurde durch Auslagerung in `route-helpers.mjs` unter der 300er-Grenze gehalten; `App.jsx` bleibt unter 300. Dazu kommt `factory/runtime/routing.mjs` (144 Zeilen, Anbieter-Pool und Rollentrennung).
- **F2-Produktdateien:** neu `factory/runtime/thread-store.mjs`, `chat.mjs`, `chat-service.mjs`, `factory/api/threads.mjs`, `factory/app/{TopBar,SideRail,GameStage,ChatView,EventStream,StageDetail}.jsx`, `assetMap.mjs`, `client/{threads,chat,leitstand}.mjs`, `theme.css`, `chat.css`; geändert `core/events.mjs`, `runtime/{store-schema,store,turn,service}.mjs`, `api/routes.mjs`, `app/App.jsx`, `app/client/{store,api}.mjs`, `views.jsx`, `vite.config.js`. Die größten neuen Dateien (`App.jsx`, `store.mjs`, `threads.mjs`, `chat.css`) liegen unter 300 Zeilen.
- **F2-Test-/Werkzeugdateien:** neu `tests/runtime/{threads,chat,chat-hardening}.test.mjs`, `tests/api/{threads,threads-hardening}.test.mjs`, `tests/ui/{assets,cast,chat,leitstand}.test.mjs`, `tests/mutation/{threads,ui-threads,ui-assets}.json`; erweitert `tests/runtime/store-schema.test.mjs`, `tests/core/events.test.mjs`, `tests/cli/mission.test.mjs`, `tests/mutation/{core,runtime,ui}.json`. F1-Testdateien (`workspaces*`, `service-workspaces`, `store-schema` usw.) bleiben im Bestand.
- **Legacy-Liste:** `devtools/legacy-loc.json` ist `{}`. Es gibt keine eingefrorenen Ausnahmen; jede Produktdatei über 300 Zeilen ist rot. `--write` verweigert jeden Zuwachs oder neue Monster (Exit 1). Funktionen höchstens 60 Zeilen sind Konvention, kein Gate. Flags: `--write`, `--self-test` (8 Fälle).
- **Historie:** Batch 4 P0-3/Hausputz: 51 Produkt-/79 Werkzeugdateien; P0-2: 50/72; P0-1: 48/71; Batch 3: 47/70. Nicht aktueller F1-Stand.

## 5. Nachrichten-, Commit- und Geheimnis-Gate

- **`devtools/gates/message-gate.mjs`**: Kopf ist ein vollständiger Satz (Großbuchstabe, mindestens drei Wörter, Satzzeichen, höchstens 72 Zeichen; keine Prefixe wie `feat:`/`fix:`; Merge-Köpfe als Ausnahme). Danach genau eine Leerzeile. Rumpf: mindestens 100 Wörter, Zeilen unter 100 Zeichen (Links ausgenommen), jeder Prosa-Absatz beginnt groß und endet mit Satzzeichen, mindestens ein bildhafter Vergleich („bildlich“, „wie ein …“, „als ob“, „gleichsam“), keine Trailer (`Generated with`, `Co-Authored-By`, `Codebuff`). Merge-Köpfe verlangen zusätzlich die drei Erklärungs-Sätze und ein Dev-Tagebuch. Modi: `--file`, `--message`, `--stdin`, `--pr <n>`, `--range <base..head>`, `--diary <merge> <zweig>`. Kein `--self-test`; die reinen Regeln sind durch **18 Pflichtfälle** in `tests/devtools/message-gate.test.mjs` und **6 Mutanten** `devtools.message.*` in `devtools.json` abgesichert. Die CLI-Modi bleiben ungetestet.
- **`devtools/gates/commit-gate.mjs`** (`.githooks/pre-commit`, `--normalize`): exportiert `secretHits`, `secretStaged`, `selfTest`; blockt im Index `.env`, `.env.*` (außer `.env.example`), `keys.env` und `factory/secrets/**`; über den Basisnamen `.env` ist auch `factory/.env` blockiert. CLI prüft `git diff --cached --name-only --diff-filter=ACMR`; `--self-test` mit 8 Fällen. `.gitignore` ignoriert `.factory/`, `.env`, `.env.*` (außer `.env.example`), `factory/.env`, `factory/.env.*`, `factory/keys.env`, `factory/targets/`, `factory/workspaces/` und `factory/data/`.
- **Vorlage:** `factory/keys.example` (Leerwerte und Kommentare, keine echten Keys).
- **Hooks** (`.githooks/`, ausführbar): `pre-commit` → `commit-gate.mjs --normalize`, `commit-msg` → `message-gate.mjs --file "$1"`, `pre-push` → `commit-gate.mjs`, dann für jede gepushte Ref: Verweigerung von Push nach `main` aus einem anderen Zweig als `sammel`, Nachrichten-Gate über `base..local_sha`, `node --check` für geänderte `.mjs`/`.js` des gepushten HEAD. Aktivierung: `npm run hooks:install` setzt lokal `core.hooksPath=.githooks`; `package.json` hat kein `prepare`-Skript.
- **Git-Flow:** `devtools/flow/git-flow.mjs` (`npm run flow:*`) ist Altlast aus Batch 1 und nicht der Arbeitsablauf auf `sammel`.

## 6. CI und Branches

- **`.github/workflows/ci.yml`**: `on.push.branches: [main, sammel]`, `pull_request`, `workflow_dispatch`; Job `quick` als Matrix auf `ubuntu-latest` und `windows-latest` mit `npm ci`, `npm test`, `gate:migration`, `gate:loc`, `gate:catalog`, `gate:errors`, `build:ui`; Job `mutation` als 8er-Shard-Matrix mit `--shard i/8` und Upload der Reports; Job `aggregate` prueft die Shard-Reports mit `mutation-aggregate.mjs` (erwartete IDs aus den Manifesten). Kein Browser-/E2E-Job. Kein `|| true`, kein `continue-on-error`, kein Skip.
- **Altlast entfernt (M0):** `mobile-rebuild-clean` steht nicht mehr im CI-Trigger; `devtools.ci.stale_branch_absent` prüft das. `devtools.ci.no_bypass`, `devtools.ci.branch_present` und `devtools.ci.full_steps` prüfen Trigger, Bypässe und Schritte inklusive `npm run gate:migration`.
- **Nicht beobachtet/behauptet:** ein CI-Lauf für M0, für den F2-Stand oder für den F1-Code-Commit `4b2d246`/den Doku-Commit direkt danach; ein CI-Lauf wird erst nach dem Push beobachtbar. Browser- und E2E-Tests sind manuell in eigenen Umgebungsmöglichkeiten ohne vordefinierte Skripte und mit Scope auf die aktuelle Arbeit; CI führt sie nicht aus. Historisch beobachtet: Lauf `49939296121` zu `acc33ea` auf `mobile-rebuild-clean` (success, 5m12 s, 17.12.2026 00:13:53–00:19:05 UTC); das belegt nur `acc33ea`.

## 7. Branch-Lage

Arbeitsbranch ist **`sammel`** (Code-Baseline `5e6951a`; F1, F2, M0 und E1 auf `sammel`; Discovery-Doku-Commit darauf; F1/F2/M0-Basen `44365ba`/`961f275` sind Historie). `origin/main` steht auf `332b5d9` plus dem Watcher-Commit `adabf6b` (`.github/workflows/watch.yml`); die getrennte Historie bleibt ungemergt. Upstream `vannon091118/agent-factory` hat nur `main` (`2cdf4b7`) und `feat/integrations-linie` (`642811d`), keinen `sammel`-Branch; Vergleichsbezug ist Original `2cdf4b7` gegen Rebuild `sammel`. Vor jedem Turn/längeren Task werden `git fetch origin '+refs/heads/*:refs/remotes/origin/*' --prune` und `git ls-remote --heads origin` geprüft; Branches wandern, nur sauber fast-forwarden oder gute neue Commits per Cherry-Pick übernehmen, kein Force-Push. F1-Code-Commit `4b2d246` und Doku-Commit `f85e139` (Historie) liegen getrennt; F2 und M0 liegen in getrennten Code- und Doku-Commits vor (Historie). Gepusht wird nur vollständige Arbeit ohne offene Punkte, nur `sammel`, nach grünem vollem Gate (`npm run gate:full`) und Commit-Gate; Doku ist immer Teil desselben Commits, nie Doku-only. Lokal gestapelte Commits werden als ein Batch gepusht, damit genau ein CI-Lauf startet; kein Force-Push. Kein Merge mit `main`/Legacy, kein Cherry-Pick von Legacy-Fixes.

**Historie:** In Batch 3/4 war `mobile-rebuild-clean` der Arbeitsbranch; `origin/sammel` stand damals auf `d1f1517` (Legacy-Pfade) und wurde nicht bewegt. `origin/mobile-rebuild-clean` existiert remote nicht mehr; die alten Branch- und Commit-Angaben (6dbb429, 87baa16, 56d2d99, acc33ea, 4673551, f61cfd7, ec2c2fd) sind historische Stände.

## 8. Beobachtete Ergebnisse

### E1-Ergebnisse (18.12.2026, Basis `961f275`, E1-Änderungen)

| Befehl | Exit | Ergebnis |
|---|---|---|
| `node tests/run.mjs --json` | 0 | **71 Dateien, 781 Fälle, 781 bestanden, 0 gescheitert** (`.freebuff/context/e1-provider-tests.json`) |
| `node devtools/gates/migration-register-gate.mjs` | 0 | `GATE gruen` — 1035 Pfade, Anker unverändert |
| `node devtools/gates/loc-cap.mjs` | 0 | `85 Produktdateien, 110 Werkzeug-/Testdateien, 0 Legacy` |
| `npm run build:ui` | 0 | grün (Bundle 282,56 kB JS, gzip 86,45 kB) |
| `mutation-gate --only evolution.store` | 0 | **10/10 getötet**, 0 überlebt/ungültig/Fehler (Report `.freebuff/context/mutation-e1-a.json`) |
| `mutation-gate --only evolution-prompts` | 0 | **12/12 getötet** (Report `.freebuff/context/mutation-e1-b.json`) |
| `mutation-gate --only evolution-routine` | 0 | **11/11 getötet** (Report `.freebuff/context/mutation-e1-c.json`) |
| `mutation-gate --only key-pool.` / `provider-models.` | 0 | 5/5 bzw. 7/7 getötet; Routing-/Service-/Routine-Mutanten einzeln 6/6 getötet (Teilbelege) |
| voller Mutationslauf nach E1 | `node devtools/gates/mutation-gate.mjs --report .freebuff/context/mutation-e1-full.json` | **523/523 getötet**, 0 überlebt/ungültig/Fehler, Exit 0 (Report `.freebuff/context/mutation-e1-full.json`) |

**E1 Rot→Grün→Prüfung (ehrlich).** Die drei Bau-Scopes liefen zuerst rot (fehlende Module/Tabellen/Version 2 statt 3: `.freebuff/context/e1-a-red.json`, `e1-b-red.json`, `e1-c-red.json`) und danach grün (`.freebuff/context/e1-a-green.json`, `e1-b-green.json`, `e1-c-green.json`, `e1-tests-full.json`). Der Lead schloss danach zwei Lücken: Dossier trägt Block-Inhalte, Skill-IDs und Provider; Chat-Turns nutzen bei aktiver Evolution denselben Prompt-Assembler und gelernte Skills. Neue Pflichtfälle decken FIFO, Chat-Einreihung, atomaren Phase-2-Fehlerpfad und Dossier-Inhalte ab. Die Doku ist Teil desselben Commits (kein eigener Doku-Commit).

### M0-Ergebnisse (18.12.2026, Basis `44365ba`, M0-Änderungen; Historie)

| Befehl | Exit | Ergebnis |
|---|---|---|
| `node tests/run.mjs --json` | 0 | **64 Dateien, 719 Fälle, 719 bestanden, 0 gescheitert** (`.freebuff/context/m0-tests-full.json`) |
| `node devtools/gates/migration-register-gate.mjs` | 0 | `GATE gruen` — 1035 Pfade, Anker `EXPECTED_PATH_COUNT = 1035` / `EXPECTED_PATHS_HASH = a37bfb28…fb3` |
| `node devtools/gates/loc-cap.mjs` | 0 | `76 Produktdateien, 103 Werkzeug-/Testdateien, 0 Legacy` |
| `npm run build:ui` | 0 | grün, Bundle `282,56 kB JS (gzip 86,45 kB)`, CSS `30,88 kB (gzip 7,24 kB)` (`.freebuff/context/m0-build-ui.log`) |
| `mutation-gate --only devtools.migration.` | 0 | **13/13 getötet**, 0 überlebt/ungültig/Fehler (Report `.freebuff/context/mutation-m0-register.json`) |
| `mutation-gate --only m0.contract.` | 0 | **2/2 getötet** (Report `.freebuff/context/mutation-m0-contract.json`) |
| voller Mutationslauf nach M0 | `node devtools/gates/mutation-gate.mjs --report .freebuff/context/mutation-m0-final.json` | **472/472 getötet**, 0 überlebt/ungültig/Fehler, Exit 0 (Report `.freebuff/context/mutation-m0-final.json`) |

**M0 Rot→Grün→Prüfung (ehrlich).** Der Verdrahtungs-Pflichtfall `devtools.migration.gate_wired_npm_and_ci` lief zuerst rot (`.freebuff/context/m0-red-wiring.json`, 60/61 in Scope `devtools`). Die unabhängige Prüfwelle fand danach fünf Lücken als rote Pflichtfälle (`.freebuff/context/m0-audit-red.json`, 232/237: `template_evidence_exists`, `register_tampered_anchor_red`, `register_additions_invalid_red`, `gate_cli_file_without_value_red`, `generator_pinned_commit_and_idempotent`); nach dem Fix waren es 237/237 (`.freebuff/context/m0-audit-green.json`) und 69/69 in Scope `devtools` (`.freebuff/context/m0-green-devtools.json`). Die Prüfer belegten zuvor empirisch, dass eine Manipulation von `register.json` samt neu berechnetem Hash das alte Gate grün ließ; der gepinnte Anker in `register.mjs` schließt das. Kein Push und kein CI-Lauf in diesem Turn.

### Historie: F2-Ergebnisse und F1-Historie (F2 auf `f85e139`; F1 Code `4b2d246`, Doku `f85e139`; nicht aktueller M0-Stand)

**Browser- und E2E-Abnahme (Historie, entfernt):** Die früheren Skripte in `devtools/e2e/` und die `e2e:*`-Befehle in `package.json` sind am 18.12.2026 entfernt. Browser- und E2E-Tests werden manuell in eigenen Umgebungsmöglichkeiten ohne vordefinierte Skripte und mit Scope auf die aktuelle Arbeit ausgeführt.

| Befehl | Exit | Ergebnis |
|---|---|---|
| `node tests/run.mjs --json` | 0 | **63 Dateien, 689 Fälle, 689 bestanden, 0 gescheitert** (`.freebuff/context/f2-tests-final.json`); darunter `runtime/chat-hardening` 9/9, `api/threads-hardening` 7/7, `ui/assets` 9/9, `ui/cast` 4/4 |
| `node devtools/gates/loc-cap.mjs` | 0 | `76 Produktdateien, 99 Werkzeug-/Testdateien, 0 Legacy` |
| `npm run build:ui` | 0 | `37 Module, Bundle 282,56 kB JS (gzip 86,45 kB), CSS 30,88 kB (gzip 7,24 kB)` (`.freebuff/context/f2-ui-build.log`) |
| `mutation-gate --only f2.backend.` · `--only f2.ui.` | 0 | **66/66** Backend- und **84/84** UI-Mutanten getötet, 0 überlebt/ungültig/Fehler (Reports `mutation-f2-backend.json`, `mutation-f2-ui.json`); voller Lauf **23 Manifeste/457 Mutanten — 457/457 getötet**, 0 überlebt/ungültig/Fehler (`mutation-f2-final.json`) |
| F1 (Historie) | 0 | `54 Dateien/604 Fälle`, LOC `60/87`, Mutation `307/307` (20 Manifeste), Build 25 Module; Belege `mutation-f1-final.json`, `f1-*` |

**F1 — Rot→Grün, Live-Beweis und Grenzen.** Die neuen Pflichtfälle waren zuerst als Import-Rot belegt (siehe Abschnitt 2); die Verhaltensnachweise liefern die Pflichtfälle und die neuen Mutationsmanifeste. Der Anbieter-Pool (`tests/runtime/provider-pool.test.mjs`, 12 Fälle `runtime.pool.*`, 4 Mutanten) ist zusätzlich belegt; der 40b3ac8-Zwischenstand (48/550, 260/260) ist Historie, nicht der finale F1-Stand. Die früheren Browser-/E2E-Skripte sind entfernt; manuelle Abnahmen ersetzen sie nicht durch einen automatisierten Beleg. Ehrliche Grenzen: kein Chat/Graph/Git/Issue/Branch in F1; keine Workspace-Verwaltung in der UI (nur API); Env-Workspaces readOnly; `DELETE /api/workspaces/:id` löscht nach Job-Guard den Workspace-Store endgültig (kein Papierkorb); keine Owner-/Mandantentrennung; sequenzieller Tick; keine RPM-/Budget-Steuerung; Modell-Diversität für Reviews als Pool-Rollentrennung vorhanden (`routing.mjs`: Review-Modell ≠ Ersteller-Modell, solange ein anderes Pool-Modell verfügbar ist); `?token=` bleibt in der URL; App-Untertitel weiter „Quests, Figuren, Beute“; Browser- und E2E-Tests laufen manuell ohne vordefinierte Skripte und nicht in CI; der Asset-Store `vannon-Art/factory-assets` ist per GitHub erreichbar und geklont (CC BY 4.0), eine separate ARTSTYLE-Datei wurde nicht gefunden (faktische Stilquellen: `locks/style.json`, `docs/PROMPTS.md`, `AGENTS.md`, `docs/AI-NOTICE.md`, Referenz-`DESIGN.md`), im F1-Baum sind keine Assets/Fonts integriert, der lokale Worktrees-Ordner ist nicht gemountet; in F1 wurde kein echter Provider-/Modellaufruf durchgeführt, die Keys-Datei für echte End-to-End-Abnahmen ist noch nicht als Abnahme genutzt; kein Push/CI-Lauf für F1 behauptet. Der F1-Workspace-Wechsel wurde zusätzlich im Preview-Browser mit Vorher-/Nachher-Screenshots belegt (`.freebuff/context/preview-f1-before.png`, `.freebuff/context/preview-f1-after.png`, `.freebuff/context/preview-f1-beta.png`, gitignored): Default leer → Alpha mit gestarteter Mission (Sequenz 1) → Beta leer (Sequenz 0).

### Historie: Batch 4 P0-3/Hausputz/Sammel-Vergleich (Code-Commit `4673551`, nicht aktuell)

- `node tests/run.mjs --json`: 47 Dateien, 538 Fälle, 538 bestanden; `loc-cap`: 51 Produkt-/79 Werkzeugdateien, 0 Legacy; `mutation-gate`: 15 Manifeste/256 Mutanten, 256/256 getötet (Report `mutation-20261217T012558Z.json`); `build:ui`: 23 Module. CI-Lauf `49939296121` zu `acc33ea` success (5m12 s), kein CI-Lauf für `4673551` beobachtet.
- Pflichtfallgruppen: Runner-Timeout, Provider-`retired`, Event-/Label-Hausputz, Config, Loop-Guard, Message-Gate-Unit-Tests. Details in den Worklogs `.freebuff/context/batch4-*` (gitignored).

### Historie: Batch 4 P0-2 (Code-Commit `ec2c2fd`)

- 44 Dateien/503 Fälle; UI-Scope 4/50; `loc-cap` 50/72; 14 Manifeste/239 Mutanten, 239/239 getötet (Report `mutation-20261216T235530Z.json`); CLI-Timeout-Härtung mit `/dev/shm`-Fallback (isoliert 118 ms); Build 23 Module. Missions-UI, `job.assigned`-Refresh und Fehleranzeige eingeführt; manuelle Browser-Abnahme damals offen.

### Historie: Batch 4 P0-1 (Code-Commit `f61cfd7`)

- 43 Dateien/487 Fälle; `loc-cap` 48/71; 13 Manifeste/213 Mutanten, 213/213 getötet (Report `mutation-20261216T225324Z.json`); HTTP-Probe 22/22 Checks; Missions-HTTP eingeführt, UI/Browser damals offen.

### Historie: Batch 3 und Gate-Wahrheit

- 42 Dateien/477 Fälle; `loc-cap` 47/70; 12 Manifeste/195 Mutanten, 195/195 getötet (Report `mutation-20261216T221308Z.json`); Build 21 Module; historischer echter Provider-Lauf über `factory/cli/mission.mjs` (Mission `done`, 7 Stufen, Provider `nvidia`, ein Deliverable, angewendet in getrenntes Ziel; secret-freie Summary; kein aktueller F1-Beleg).

**Nicht nachgewiesen (bewusst offen für M0/F2):** ein CI-Lauf für M0 oder F2; die Durchsetzung des Feldes `independence` im Contract-Validator (M3); `0 open` im Migrationsregister (M8); ein echter Provider-/Modellaufruf (die Keys-Datei für echte End-to-End-Abnahmen steht aus); Browser-/Produktionsbetrieb außerhalb des Preview-Laufs; Git-Werkzeuge (F4), Issue-Pipeline (F5), Branch-Management (F6); Workspace-Verwaltung in der UI; Router mit RPM-/Budgetsteuerung (Modell-Diversität für Reviews als Pool-Rollentrennung und Worker-Parallelität mit getrennten Key-Leases über `key-pool.mjs`/`config.workers` sind vorhanden); echte Provider-Läufe mit Nemotron 120VL/Lightning und Agnes 3.0/2.5 Flash (Katalog und Fake-LLM-Tests vorhanden, Keys-Datei steht aus); vollständige ARTSTYLE-Doku; Owner-/Mandantentrennung; `?token=`-Entfernung; Altlasten wie `flow:*`, ungenutztes `sharp` und fehlendes `prepare` (`mobile-rebuild-clean` ist entfernt). Die Entfernung des externen Original-Repos `vannon091118/agent-factory` ist ein offener Post-Rebuild-Schritt, sobald das Rebuild feature-complete ist.
