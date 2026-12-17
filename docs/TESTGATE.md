# Testgate — Runner, Pflichtfälle, Mutationen, LOC-Cap, Nachrichten, CI

Stand: 17.12.2026, Branch `sammel` (Basis `origin/sammel` = `ef92cbe`), F1 Workspace-Fundament (Code-Commit `4b2d246`, Doku-Commit direkt danach; Push erst nach Doku-Gate). Die aktuellen F1-Ergebnisse stehen in Abschnitt 8; frühere Batch-3/4-Läufe sind dort ausdrücklich als Historie geführt. Ein Push oder CI-Lauf für F1 ist hier nicht behauptet.

## 1. Test-Runner: `npm test` = `node tests/run.mjs`

- **Discovery:** alle `tests/**/*.test.mjs`, ausgenommen `tests/meta/fixtures/**`. Optionen: `--scope <name>` (mehrfach erlaubt; trifft `rel === scope`, `rel` unter `scope/` oder `rel` mit Präfix `scope.`), `--json` (maschinenlesbare Ausgabe inkl. `totals` und `duplicates`), `--timeout <ms>` (Zeitlimit je Datei, Default 30 000), `--tests-dir <dir>` (für Fixtures). `--timeout <ms>` und `--timeout=<ms>` nutzen dieselbe Validierung (endlich und > 0, sonst Exit 2); leere Werte `--scope=`/`--tests-dir=` enden mit Exit 2. Unbekannte Optionen sind ein Fehler.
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

Ausgabe: `PASS <id>`, `FAIL <id> — Grund`, Summenzeile `tests: N Dateien, N Faelle, ...`, `GATE gruen` oder `GATE fail: ...`. Bei `--json` liefert ein roter Lauf Exit 1 mit `ok: false` und gefüllten `errors`.

### Metatests beweisen die roten Ausgänge — `tests/meta/runner.test.mjs`
Die Datei startet `tests/run.mjs` gegen Fixtures in `tests/meta/fixtures/` und prüft den Exit-Code. **23 Fälle** (unverändert): `meta.runner.pass_exit0`, `assertion_fail_exit1`, `no_required_exit1`, `empty_required_exit1`, `missing_required_id_exit1`, `zero_cases_exit1`, `duplicate_id_exit1`, `import_error_exit1`, `timeout_exit1`, `no_test_files_exit1`, `scope_filter`, `scope_without_match_exit1`, `json_output`, `human_lists_pass_and_fail`, `multi_scope_missing_exit1`, `cross_file_duplicate_exit1`, `dynamic_registration_fails`, `invalid_required_entries_exit1`, `json_failure_path`, `timeout_equals_invalid_exit2`, `timeout_equals_nonpositive_exit2`, `timeout_equals_valid`, `empty_equals_values_exit2`. Details und historische Rot→Grün-Belege stehen in den Batch-Worklogs unter `.freebuff/context/` (gitignored).

## 2. Testdateien und Scopes

Aktuelle Scope-Tabelle aus dem finalen Lauf:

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


**F1 Workspace-Fundament — neue und erweiterte Pflichtfallgruppen:**
- `tests/runtime/workspaces.test.mjs`: Registry (Default, Env `FACTORY_WORKSPACES`, DB-Persistenz, ID-Regex, Pfadschutz, Duplikat/Verschachtelung, readOnly + `confirmWritable`, Limit 24, öffentliche Sicht ohne Host-Pfade, Remove-Schutz), Store-Router (getrennte `runtime.db` + `events.jsonl`, Isolation, unbekannter Kontext, Busy-Guard + Store-Aufräumen, Close/Reopen) und `migrateLegacyData` (einmalig, ohne Überschreiben).
- `tests/runtime/workspaces-hardening.test.mjs`: Env/DB-Kollisionen (ID, Pfad, Verschachtelung) scheitern laut mit `workspace_env_invalid`; `hasStore(id)` legt keine Verzeichnisse/Dateien an und wird erst nach `context()` true.
- `tests/runtime/store-schema.test.mjs`: PRAGMAs (WAL, `synchronous=FULL`, `foreign_keys=ON`, `busy_timeout=5000`, `wal_autocheckpoint=512`), `user_version=1`, Zukunftsversion → `store_schema`, Alt-v0-Migration ohne Datenverlust, `:memory:`-Kompatibilität.
- `tests/runtime/service-workspaces.test.mjs`: Jobs/Missionen/Events pro Workspace isoliert, `unknown_workspace`/`workspace_read_only`/`workspace_unavailable` ohne Seiteneffekte, Tick im richtigen Workspace-Root, Continuation/Missionskette im selben Workspace, `applyDeliverable` im richtigen Workspace samt getrenntem Ziel, Default-Kompatibilität; Scan öffnet keine unbenutzten Stores.
- `tests/api/workspaces.test.mjs`: `GET/POST/DELETE /api/workspaces` mit Status-/Fehlercodes, Auth-Wand, Job-/Missions-/Snapshot-/Agents-/Deliverables-Scoping per `?workspace=` und Body-Workspace, Events/SSE je Workspace, readOnly/unavailable, Einzelstore-Kompatibilität ohne Router.
- `tests/ui/workspaces.test.mjs`: `parseWorkspaces`, `normalizeWorkspaceSelection`, `withWorkspaceQuery`, `workspaceErrorMessage`, `createLatestGuard`, Workspace-Parameter in `createApiClient` (`getSnapshot`, `createJob`, `createMission`, `getEvents`, `listWorkspaces`), `startMission(..., { workspace })` inklusive ehrlicher Fehler.
- `tests/cli/mission.test.mjs`: erweitert um Registry/Store-Router/Default-Store-Nachweis (`stores/default/runtime.db` + `events.jsonl`) und Legacy-Migration (`runtime.db`/`runtime-events.jsonl` → `stores/default/`, Daten bleiben erhalten).
- `tests/runtime/provider-pool.test.mjs` (12 Fälle `runtime.pool.*`): Pool-Reihenfolge, `FACTORY_PROVIDER_POOL`-Filter, erzwungener Anbieter, unbekannte IDs, Key-Fehler, lokaler Fallback, Wechsel, Rollentrennung, Ein-Modell-Fallback, komplette Sieben-Stufen-Mission, Anbieter-Failover, nicht-wiederholbarer Abbruch.

**F1 Rot zuerst (ehrlich):** Die fünf neuen Suiten `runtime/workspaces.test.mjs`, `runtime/store-schema.test.mjs`, `runtime/service-workspaces.test.mjs`, `api/workspaces.test.mjs` und `ui/workspaces.test.mjs` liefen vor der Implementierung mit Exit 1 und Importfehlern (fehlende Module), gespeichert unter `.freebuff/context/f1-red-{runtime-workspaces,store-schema,service-workspaces,api-workspaces,ui-workspaces}.log`. Das ist TDD-Start-Rot, kein Verhaltens-Rot; der Verhaltensnachweis läuft über die Pflichtfälle und die neuen Mutationsmanifeste. Die drei Bestands-E2E-Skripte waren Regression; `missions-errors-browser.mjs` wurde nach der Workspace-Fehlerformatierung rot (Auth-Hinweis erwartet `nicht autorisiert`) und durch die Korrektur in `App.jsx` wieder grün. Die Alt-Manifeste hatten nach den Refactorings 24 ungültige `find`-Strings; sie wurden auf die neuen Codezeilen gehärtet, kein Mutant entfernt. Die spätere Härtung ergänzte `workspaces-hardening.test.mjs` (Env/DB-Kollision, `hasStore`) sowie den Latest-Guard in `tests/ui/workspaces.test.mjs`.

**Bestand und Historie:** `tests/ui/*` prüfen die reinen Client-Module (`factory/app/client/*.mjs`) in Node, ohne DOM und ohne Browser; JSX wird in Node-Tests nicht gerendert. Die echte Browser-Abnahme läuft separat über `npm run e2e:browser` in Headless-Chromium (Details in Abschnitt 8). Die Batch-3/4-Pflichtfallgruppen (Missions-HTTP, Missions-UI, Timeout-Härtung, Loop-Guard, Provider-`retired`, Event-/Label-Hausputz, Message-Gate) bleiben als Historie in den Worklogs und in Abschnitt 8 dokumentiert; ihre Zahlen (47/538, 44/503, 43/487, 42/477) sind historische Stände, nicht der aktuelle F1-Stand. Kein Test liest `.env`, `factory/.env` oder `factory/keys.env`; Keys werden injiziert oder in synthetischen Temp-Dateien erzeugt.

## 3. Mutations-Gate: `npm run gate:mutation` = `node devtools/gates/mutation-gate.mjs`

- **Manifeste** in `tests/mutation/*.json`: **20 Manifeste** (15 Bestand + 5 neue Workspace-Manifeste), **307 Mutanten** (finaler Lauf). Neue Manifeste:

| Manifest | Schwerpunkt F1 |
|---|---|
| `workspaces-runtime.json` | Registry (ID-Regex, Duplikat-/Pfadschutz, `confirmWritable`, Limit, öffentliche Sicht, Env/DB-Kollision), Store-Router (Store-Pfad, `unknown_workspace`, Busy-Guard, Legacy-Überschreiben, `hasStore`-Seiteneffekt) |
| `workspaces-store.json` | Store-Schema/PRAGMAs, `user_version`-Guard und -Anker, Alt-v0-Migration |
| `workspaces-service.json` | Mehr-Workspace-Service (Kontextauflösung, Job-/Missions-/Turn-/Apply-Ziel, readOnly/unavailable, Deliverable-Suche, Scan-Filter) |
| `workspaces-api.json` | Workspace-Routen, Query-/Body-Validierung, Scoping, readOnly-Mapping, Einzelstore-Kompatibilität |
| `workspaces-ui.json` | Client-Helfer, Latest-Guard, API-Client-Workspace-Parameter, `startMission`-Passthrough |

`runtime.json` trägt 59 Mutanten, darunter 4 neue `runtime.pool.*` (`env_filter_ignored`, `provider_failover_disabled`, `review_guard_disabled`, `producer_models_ignored`); die verschobenen Turn-Mutanten zeigen auf `factory/runtime/routing.mjs`.

- **Bestand:** `api.json`, `cli.json`, `core.json`, `delivery.json`, `devtools.json`, `events.json`, `keys.json`, `llm.json`, `loops.json`, `missions.json`, `runner.json`, `runtime.json`, `skills.json`, `ui.json`, `ui-missions.json`. Die Alt-Manifeste wurden nach den F1-Refactorings auf die neuen Codezeilen gehärtet (24 zuvor ungültige `find`-Strings, kein Mutant entfernt); `cli.json` bleibt inhaltlich unverändert, sofern die CLI-Mutanten weiter exakt greifen.
- **Format:** `{ "mutants": [ { "id", "file", "find", "replace", "scope" } ] }`; `find` muss exakt einmal in der Zieldatei vorkommen, `scope` ist ein echter Testscope für `tests/run.mjs --scope`.
- **Ablauf:** Der Gate kopiert den Projektbaum ohne `.git`, `node_modules`, `.freebuff`, `artifacts`, `docs`, `.env`, `keys.env` und ohne `factory/{ui,ui-dist,data,state,secrets,workspaces,targets}` in ein Temp-Verzeichnis, verlinkt `node_modules` und prüft **vor dem Mutieren die Baseline jedes eindeutigen Scopes** (`ok: true`, `totals.files > 0`, `totals.cases > 0`). Ist eine Baseline rot, bricht das Gate mit `fatal` ab.
- **Kill-Kriterium:** Als **getötet** zählt nur Exit ≠ 0 UND lesbares Runner-JSON UND mindestens ein wirklich gescheiterter Testfall. Import-/Syntaxfehler ohne Testfälle, Timeout, fehlendes JSON oder falscher Scope sind kein Beweis.
- **Rot** bei: überlebendem Mutanten, ungültigem Mutanten, Pfadausbruch, fehlendem Manifest oder Manifest ohne Mutanten, Baseline rot, Timeout, fehlendem/unlesbarem JSON und reinem Import-/Syntaxfehler.
- **Flags:** `--only <substr>` filtert Mutanten-IDs; `--self-test` prüft 7 Fälle; `--report <datei>` schreibt `factory.mutation-report.v1` mit `schema`, `generatedAt`, `command`, `argv`, `ok`, `exitCode`, `fatal`, `totals`, `manifests`, `results` (auch bei rotem Lauf; nicht schreibbarer Pfad oder fehlender Wert endet rot). Ohne `--report` bleibt das Verhalten unverändert.
- **F1-Vollauf:** `307/307 getötet, 0 überlebt/ungültig/Fehler, Exit 0` mit Report `mutation-f1-final.json` (gitignored, nicht im Commit). Teilläufe der neuen Scopes (`--only ws.runtime.`, `--only runtime.service_ws.`, `--only api.workspaces.`, `--only ui.workspaces.`, `--only store_schema.`) waren während der Umsetzung grün; verbindlich ist der Vollauf.
- **Historie (nicht aktuell):** Batch 4 P0-3/Hausputz: 15 Manifeste/256 Mutanten, 256/256 getötet (Report `mutation-20261217T012558Z.json`); P0-2: 14/239, 239/239; P0-1: 13/213, 213/213; Batch 3/Gate-Wahrheit: 12/195, 195/195. Diese Läufe belegen nur ihren jeweiligen Stand.

## 4. LOC-Cap-Gate: `npm run gate:loc` = `node devtools/gates/loc-cap.mjs`

- **Grenzen:** Produktdateien unter `factory/` (`.mjs`, `.js`, `.jsx`, `.css`, ohne `ui-dist`, `data`, `state`, `secrets`, `workspaces`, `targets`) höchstens **300** Zeilen; `devtools/` und `tests/` (gleiche Endungen) höchstens **400** Zeilen. Aktueller Stand: `60 Produktdateien, 87 Werkzeug-/Testdateien, 0 Legacy`.
- **F1-Produktdateien (Zeilenzahlen aus dem finalen Lauf in `60 Produktdateien, 87 Werkzeug-/Testdateien, 0 Legacy`):** neu `factory/runtime/workspaces.mjs`, `store-router.mjs`, `store-schema.mjs`, `service-workspaces.mjs`, `factory/api/workspaces.mjs`, `route-helpers.mjs`, `factory/app/WorkspaceSelect.jsx`, `factory/app/client/workspaces.mjs`; geändert `store.mjs`, `service.mjs`, `api/routes.mjs`, `api/missions.mjs`, `api/main.mjs`, `cli/mission.mjs`, `App.jsx`, `client/api.mjs`, `client/missions.mjs`, `style.css`. `routes.mjs` wurde durch Auslagerung in `route-helpers.mjs` unter der 300er-Grenze gehalten; `App.jsx` bleibt unter 300. Dazu kommt `factory/runtime/routing.mjs` (144 Zeilen, Anbieter-Pool und Rollentrennung).
- **F1-Test-/Werkzeugdateien:** neu `tests/runtime/workspaces.test.mjs`, `workspaces-hardening.test.mjs`, `store-schema.test.mjs`, `service-workspaces.test.mjs`, `tests/api/workspaces.test.mjs`, `tests/ui/workspaces.test.mjs`, `devtools/e2e/workspaces-browser.mjs`, `tests/mutation/workspaces-*.json`; erweitert `tests/cli/mission.test.mjs`. Einzelne Dateien liegen nahe/an der 400er-Grenze; die finale Messung steht in `60 Produktdateien, 87 Werkzeug-/Testdateien, 0 Legacy`.
- **Legacy-Liste:** `devtools/legacy-loc.json` ist `{}`. Es gibt keine eingefrorenen Ausnahmen; jede Produktdatei über 300 Zeilen ist rot. `--write` verweigert jeden Zuwachs oder neue Monster (Exit 1). Funktionen höchstens 60 Zeilen sind Konvention, kein Gate. Flags: `--write`, `--self-test` (8 Fälle).
- **Historie:** Batch 4 P0-3/Hausputz: 51 Produkt-/79 Werkzeugdateien; P0-2: 50/72; P0-1: 48/71; Batch 3: 47/70. Nicht aktueller F1-Stand.

## 5. Nachrichten-, Commit- und Geheimnis-Gate

- **`devtools/gates/message-gate.mjs`**: Kopf ist ein vollständiger Satz (Großbuchstabe, mindestens drei Wörter, Satzzeichen, höchstens 72 Zeichen; keine Prefixe wie `feat:`/`fix:`; Merge-Köpfe als Ausnahme). Danach genau eine Leerzeile. Rumpf: mindestens 100 Wörter, Zeilen unter 100 Zeichen (Links ausgenommen), jeder Prosa-Absatz beginnt groß und endet mit Satzzeichen, mindestens ein bildhafter Vergleich („bildlich“, „wie ein …“, „als ob“, „gleichsam“), keine Trailer (`Generated with`, `Co-Authored-By`, `Codebuff`). Merge-Köpfe verlangen zusätzlich die drei Erklärungs-Sätze und ein Dev-Tagebuch. Modi: `--file`, `--message`, `--stdin`, `--pr <n>`, `--range <base..head>`, `--diary <merge> <zweig>`. Kein `--self-test`; die reinen Regeln sind durch **18 Pflichtfälle** in `tests/devtools/message-gate.test.mjs` und **6 Mutanten** `devtools.message.*` in `devtools.json` abgesichert. Die CLI-Modi bleiben ungetestet.
- **`devtools/gates/commit-gate.mjs`** (`.githooks/pre-commit`, `--normalize`): exportiert `secretHits`, `secretStaged`, `selfTest`; blockt im Index `.env`, `.env.*` (außer `.env.example`), `keys.env` und `factory/secrets/**`; über den Basisnamen `.env` ist auch `factory/.env` blockiert. CLI prüft `git diff --cached --name-only --diff-filter=ACMR`; `--self-test` mit 8 Fällen. `.gitignore` ignoriert `.env`, `.env.*` (außer `.env.example`), `factory/.env`, `factory/.env.*`, `factory/keys.env`, `factory/targets/`, `factory/workspaces/` und `factory/data/`.
- **Vorlage:** `factory/keys.example` (Leerwerte und Kommentare, keine echten Keys).
- **Hooks** (`.githooks/`, ausführbar): `pre-commit` → `commit-gate.mjs --normalize`, `commit-msg` → `message-gate.mjs --file "$1"`, `pre-push` → `commit-gate.mjs`, dann für jede gepushte Ref: Verweigerung von Push nach `main` aus einem anderen Zweig als `sammel`, Nachrichten-Gate über `base..local_sha`, `node --check` für geänderte `.mjs`/`.js` des gepushten HEAD. Aktivierung: `npm run hooks:install` setzt lokal `core.hooksPath=.githooks`; `package.json` hat kein `prepare`-Skript.
- **Git-Flow:** `devtools/flow/git-flow.mjs` (`npm run flow:*`) ist Altlast aus Batch 1 und nicht der Arbeitsablauf auf `sammel`.

## 6. CI und Branches

- **`.github/workflows/ci.yml`**: `on.push.branches: [main, sammel, mobile-rebuild-clean]`, `pull_request`, `workflow_dispatch`; Job `gate` auf `ubuntu-latest`, Node 24, Timeout 20 min; Schritte `npm ci --prefer-offline --no-audit --no-fund`, `npm test`, `npm run gate:loc`, `npm run gate:mutation`, `npm run build:ui`. Kein `|| true`, kein `continue-on-error`, kein Skip.
- **Altlast:** `mobile-rebuild-clean` existiert remote nicht mehr, steht aber weiter im CI-Trigger; das ist offener Ballast für F7. Die Tests `devtools.ci.no_bypass` und `devtools.ci.branch_present` prüfen die Datei unverändert.
- **Nicht beobachtet/behauptet:** ein CI-Lauf für den F1-Code-Commit `4b2d246` oder den Doku-Commit direkt danach; der wird erst nach dem Push beobachtbar. Ein CI-Browser-Lauf findet nicht statt (der Workflow führt `npm test`, `gate:loc`, `gate:mutation` und `build:ui` aus, nicht `e2e:browser`). Historisch beobachtet: Lauf `49939296121` zu `acc33ea` auf `mobile-rebuild-clean` (success, 5m12 s, 17.12.2026 00:13:53–00:19:05 UTC); das belegt nur `acc33ea`.

## 7. Branch-Lage

Arbeitsbranch ist **`sammel`** (Basis `origin/sammel` = `ef92cbe`). `origin/main` steht unverändert auf `332b5d9` und bleibt unberührt. Vor jedem Turn/längeren Task werden `git fetch origin '+refs/heads/*:refs/remotes/origin/*' --prune` und `git ls-remote --heads origin` geprüft; Branches wandern, nur sauber fast-forwarden oder gute neue Commits per Cherry-Pick übernehmen, kein Force-Push. Der F1-Code-Commit `4b2d246` liegt getrennt vor dem Doku-Commit direkt danach; gepusht wird nur `sammel` nach grünem Gate, Auditor-Doku und Commit-Gate. Kein Merge mit `main`/Legacy, kein Cherry-Pick von Legacy-Fixes.

**Historie:** In Batch 3/4 war `mobile-rebuild-clean` der Arbeitsbranch; `origin/sammel` stand damals auf `d1f1517` (Legacy-Pfade) und wurde nicht bewegt. `origin/mobile-rebuild-clean` existiert remote nicht mehr; die alten Branch- und Commit-Angaben (6dbb429, 87baa16, 56d2d99, acc33ea, 4673551, f61cfd7, ec2c2fd) sind historische Stände.

## 8. Beobachtete Ergebnisse

### Aktueller Stand F1 Workspace-Fundament (Code-Commit `4b2d246`, Doku-Commit direkt danach)

| Befehl | Exit | Ergebnis |
|---|---|---|
| `node tests/run.mjs --json` | 0 | `54 Dateien, 604 Fälle, 604 bestanden` (finaler Lauf; Pflicht-IDs vollständig, `duplicates: []`) |
| `node devtools/gates/loc-cap.mjs` | 0 | `60 Produktdateien, 87 Werkzeug-/Testdateien, 0 Legacy` |
| `npm run build:ui` | 0 | `25 Module, 147 ms Vite, Bundle 0,45/7,08/247,60 kB (gzip 0,28/2,10/77,43 kB)` |
| `npm run e2e:workspaces` | 0 | **60 Checks grün**: echter HTTP-Server + Chromium, echte Registry/Store-Dateien, `autoTick:false`, `providers: []`, kein Fake-LLM/Provider; Workspaces `alpha`/`beta` getrennt, Missionen/Jobs/Snapshots isoliert, getrennte `runtime.db` + `events.jsonl`, `DELETE alpha` mit queued Job → 409 `workspace_busy`, 0 `pageerror`/`console.error`, Screenshot `.freebuff/context/browser-workspaces.png` |
| `npm run e2e:browser` | 0 | 4 Skripte: `missions-browser` **41 Checks**, `missions-errors-browser` **3/3 Flüsse**, `beute-browser` **20 Checks**, `workspaces-browser` **60 Checks**; 0 unerwartete `pageerror`/`console.error`; die drei Bestands-Skripte nutzen Fake-LLM/Testdaten, `workspaces-browser` nicht |
| `node devtools/gates/mutation-gate.mjs --report mutation-f1-final.json` | 0 | `307/307 getötet, 0 überlebt/ungültig/Fehler, Exit 0` (20 Manifeste, `307` Mutanten; Report gitignored) |
| Daemon-Smoke (Temp-Root, Port 0) | 0 | Health `ok:true`, `/api/workspaces` ohne Token 401, mit Token `["default"]`, Snapshot `workspace:"default"`, Default-Store-Datei existiert |
| `git ls-remote --heads origin` (Beginn F1) | 0 | `main` `332b5d9`, `sammel` `ef92cbe`; F1-Arbeitsbranch `sammel` lokal |

**F1 — Rot→Grün, Live-Beweis und Grenzen.** Die neuen Pflichtfälle waren zuerst als Import-Rot belegt (siehe Abschnitt 2); die Verhaltensnachweise liefern die Pflichtfälle und die neuen Mutationsmanifeste. Der Anbieter-Pool (`tests/runtime/provider-pool.test.mjs`, 12 Fälle `runtime.pool.*`, 4 Mutanten) ist zusätzlich belegt; der 40b3ac8-Zwischenstand (48/550, 260/260) ist Historie, nicht der finale F1-Stand. Der Browser-Live-Beweis `workspaces-browser.mjs` nutzt echte Datei-Stores und Chromium, aber bewusst keinen Modellaufruf (`autoTick:false`, keine Provider, kein Fake-LLM); Missionen bleiben `queued`. Die drei Bestands-E2E-Skripte nutzen weiter Fake-LLM/Testdaten. `missions-errors-browser.mjs` war nach der Workspace-Fehlerformatierung kurz rot (Auth-Hinweis erwartet `nicht autorisiert`) und ist nach der Korrektur in `App.jsx` wieder grün. Ehrliche Grenzen: kein Chat/Graph/Git/Issue/Branch in F1; keine Workspace-Verwaltung in der UI (nur API); Env-Workspaces readOnly; `DELETE /api/workspaces/:id` löscht nach Job-Guard den Workspace-Store endgültig (kein Papierkorb); keine Owner-/Mandantentrennung; sequenzieller Tick; keine RPM-/Budget-Steuerung; Modell-Diversität für Reviews als Pool-Rollentrennung vorhanden (`routing.mjs`: Review-Modell ≠ Ersteller-Modell, solange ein anderes Pool-Modell verfügbar ist); `?token=` bleibt in der URL; App-Untertitel weiter „Quests, Figuren, Beute“; Chromium/Systemlibs liegen außerhalb des Repos, kein CI-Browserlauf; der Asset-Store `vannon-Art/factory-assets` ist per GitHub erreichbar und geklont (CC BY 4.0), eine separate ARTSTYLE-Datei wurde nicht gefunden (faktische Stilquellen: `locks/style.json`, `docs/PROMPTS.md`, `AGENTS.md`, `docs/AI-NOTICE.md`, Referenz-`DESIGN.md`), im F1-Baum sind keine Assets/Fonts integriert, der lokale Worktrees-Ordner ist nicht gemountet; in F1 wurde kein echter Provider-/Modellaufruf durchgeführt, die Keys-Datei für echte End-to-End-Abnahmen ist noch nicht als Abnahme genutzt; kein Push/CI-Lauf für F1 behauptet. Der F1-Workspace-Wechsel wurde zusätzlich im Preview-Browser mit Vorher-/Nachher-Screenshots belegt (`.freebuff/context/preview-f1-before.png`, `.freebuff/context/preview-f1-after.png`, `.freebuff/context/preview-f1-beta.png`, gitignored): Default leer → Alpha mit gestarteter Mission (Sequenz 1) → Beta leer (Sequenz 0).

### Historie: Batch 4 P0-3/Hausputz/Sammel-Vergleich (Code-Commit `4673551`, nicht aktuell)

- `node tests/run.mjs --json`: 47 Dateien, 538 Fälle, 538 bestanden; `loc-cap`: 51 Produkt-/79 Werkzeugdateien, 0 Legacy; `mutation-gate`: 15 Manifeste/256 Mutanten, 256/256 getötet (Report `mutation-20261217T012558Z.json`); `e2e:browser`: 3 Skripte (41 Checks, 3/3 Flüsse, 20 Checks), Fake-LLM/Testdaten; `build:ui`: 23 Module. CI-Lauf `49939296121` zu `acc33ea` success (5m12 s), kein CI-Lauf für `4673551` beobachtet.
- Pflichtfallgruppen: Runner-Timeout, Provider-`retired`, Event-/Label-Hausputz, Config, Loop-Guard, Message-Gate-Unit-Tests, Browser-Abnahme. Details in den Worklogs `.freebuff/context/batch4-*` (gitignored).

### Historie: Batch 4 P0-2 (Code-Commit `ec2c2fd`)

- 44 Dateien/503 Fälle; UI-Scope 4/50; `loc-cap` 50/72; 14 Manifeste/239 Mutanten, 239/239 getötet (Report `mutation-20261216T235530Z.json`); CLI-Timeout-Härtung mit `/dev/shm`-Fallback (isoliert 118 ms); Build 23 Module. Missions-UI, `job.assigned`-Refresh und Fehleranzeige eingeführt; Browser-Abnahme damals offen.

### Historie: Batch 4 P0-1 (Code-Commit `f61cfd7`)

- 43 Dateien/487 Fälle; `loc-cap` 48/71; 13 Manifeste/213 Mutanten, 213/213 getötet (Report `mutation-20261216T225324Z.json`); HTTP-Probe 22/22 Checks; Missions-HTTP eingeführt, UI/Browser damals offen.

### Historie: Batch 3 und Gate-Wahrheit

- 42 Dateien/477 Fälle; `loc-cap` 47/70; 12 Manifeste/195 Mutanten, 195/195 getötet (Report `mutation-20261216T221308Z.json`); Build 21 Module; historischer echter Provider-Lauf über `factory/cli/mission.mjs` (Mission `done`, 7 Stufen, Provider `nvidia`, ein Deliverable, angewendet in getrenntes Ziel; secret-freie Summary; kein aktueller F1-Beleg).

**Nicht nachgewiesen (bewusst offen):** ein CI-Lauf für F1; ein echter Provider-/Modellaufruf in F1 (die Keys-Datei für echte End-to-End-Abnahmen steht aus); Browser-/Produktionsbetrieb außerhalb des Headless-Chromium-Laufs; Workspace-Verwaltung in der UI; Chat/Threads, Graph und die Spielumgebung aus echten Runtime-Events (eigene Slices); Git-Werkzeuge, Issue- und Branch-Pipeline (eigene Slices); Router mit RPM-/Budget-/Parallelitätssteuerung (Modell-Diversität für Reviews ist als Pool-Rollentrennung vorhanden); Nemotron/Agnes für Tests; Asset-Integration/ARTSTYLE-Klärung; Owner-/Mandantentrennung; Worker-Parallelität; `?token=`-Entfernung; Altlasten wie CI-Trigger `mobile-rebuild-clean`, `flow:*`, ungenutztes `sharp` und fehlendes `prepare`.
