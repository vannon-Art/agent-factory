# Testgate — Runner, Pflichtfälle, Mutationen, LOC-Cap, Nachrichten, CI

Stand: 16.12.2026, Branch `mobile-rebuild-clean`, Basis `6dbb429` (Batch 2), Batch 3, Slice Gate-Wahrheit (Code-Commit `b733f52`) und Batch 4 P0-1 Missions-HTTP (Code-Commit `f61cfd7`). Die aktuellen beobachteten Ergebnisse aus Batch 4 P0-1 und die historischen Vergleichswerte aus Batch 3 und Gate-Wahrheit stehen in Abschnitt 8.

## 1. Test-Runner: `npm test` = `node tests/run.mjs`

- **Discovery:** alle `tests/**/*.test.mjs`, ausgenommen `tests/meta/fixtures/**`. Optionen: `--scope <name>` (mehrfach erlaubt; trifft `rel === scope`, `rel` unter `scope/` oder `rel` mit Präfix `scope.`), `--json` (maschinenlesbare Ausgabe inkl. `totals` und `duplicates`), `--timeout <ms>` (Zeitlimit je Datei, Default 30 000), `--tests-dir <dir>` (für Fixtures). Unbekannte Optionen sind ein Fehler.
- **Scope-Strenge:** Jeder angefragte `--scope` wird einzeln gegen die gefundene Testdateiliste geprüft. Trifft ein Scope keine Datei, endet der Lauf rot mit `keine Testdateien gefunden fuer Scope: <name>` (Exit 1, auch in `--json` unter `errors`). Es reicht nicht, dass ein anderer Scope Dateien trifft.
- **Isolation:** Jede Testdatei läuft in einem eigenen Kindprozess (`tests/helpers/run-file.mjs`). Ein Hänger wird per Timeout beendet und als FAIL gezählt.
- **Test-API** (`tests/helpers/harness.mjs`): `test(id, fn)`, `eq(actual, expected, message?)`, `ok`, `notOk`, `includes`, `throws(fn, pattern?)`, `rejects(promise, pattern?)`, `match(text, regex, message?)`. Fälle dürfen synchron oder asynchron sein.
- **Pflichtfall:** Jede Testdatei exportiert `export const required = ['scope.modul.fall', ...]` (nicht leer). Jede required-ID muss im selben Lauf registriert sein.
- **Registry gesperrt:** Beim Start von `__runAll()` wird die Testregistrierung geschlossen; ein spätes `test()` wirft `Testregistrierung ist nach dem Start gesperrt` und der Lauf wird rot. `run-file.mjs` prüft nach dem Lauf zusätzlich, ob sich die Fallzahl gegenüber der Vorab-Sammlung verändert hat.
- **Eindeutige IDs über Dateien:** `tests/run.mjs` sammelt alle Fall-IDs über die gelaufenen Dateien. Ein Duplikat über Dateigrenzen macht den Lauf rot (`FAIL  doppelte Fall-ID ueber Dateien: ...`, `duplicates` im JSON).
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
Die Datei startet `tests/run.mjs` gegen Fixtures in `tests/meta/fixtures/` und prüft den Exit-Code. **19 Fälle** (gemessen):

| Fall | Beweist |
|---|---|
| `meta.runner.pass_exit0` | grüne Fixture endet mit Exit 0 und `GATE gruen` |
| `meta.runner.assertion_fail_exit1` | eine scheiternde Assertion ergibt Exit 1 |
| `meta.runner.no_required_exit1` | fehlendes `required` ergibt Exit 1 |
| `meta.runner.empty_required_exit1` | leeres `required` ergibt Exit 1 |
| `meta.runner.missing_required_id_exit1` | fehlende Pflicht-ID ergibt Exit 1 |
| `meta.runner.zero_cases_exit1` | Datei mit 0 registrierten Fällen ergibt Exit 1 |
| `meta.runner.duplicate_id_exit1` | doppelte Fall-ID innerhalb einer Datei ergibt Exit 1 |
| `meta.runner.import_error_exit1` | Importfehler ergibt Exit 1 |
| `meta.runner.timeout_exit1` | hängende Datei wird per Timeout rot |
| `meta.runner.no_test_files_exit1` | 0 Testdateien ergeben Exit 1 |
| `meta.runner.scope_filter` | `--scope` trifft nur die passenden Dateien |
| `meta.runner.scope_without_match_exit1` | `--scope` ohne Treffer ergibt Exit 1 |
| `meta.runner.json_output` | `--json` liefert Maschinenausgabe mit Ergebnis |
| `meta.runner.human_lists_pass_and_fail` | Textausgabe listet PASS und FAIL |
| `meta.runner.multi_scope_missing_exit1` | mehrere Scopes: ein fehlender Treffer macht den ganzen Lauf rot |
| `meta.runner.cross_file_duplicate_exit1` | gleiche Fall-ID in zwei Dateien ergibt Exit 1 |
| `meta.runner.dynamic_registration_fails` | spätes `test()` während des Laufs wird rot |
| `meta.runner.invalid_required_entries_exit1` | ungültige `required`-Einträge (Leerstring/Zahl) ergeben Exit 1 |
| `meta.runner.json_failure_path` | `--json` bei rotem Lauf: Exit 1, `ok: false`, `errors` nicht leer |

## 2. Testdateien und Scopes (gemessen)

| Scope | Dateien | Fälle | Dateien |
|---|---|---|---|
| `api` | 6 | 52 | `api`, `apply-target`, `auth`, `integration`, `missions`, `sse` |
| `cli` | 1 | 7 | `mission` |
| `core` | 6 | 80 | `config`, `contract`, `events`, `keys`, `paths`, `status` |
| `delivery` | 5 | 56 | `apply`, `deliverable`, `fs-apply`, `report`, `udiff` |
| `devtools` | 2 | 28 | `gates`, `mutation-gate` |
| `events` | 1 | 9 | `log` |
| `meta` | 1 | 19 | `runner` |
| `runtime` | 10 | 123 | `apply-target`, `key-failover`, `llm-client`, `missions`, `providers`, `roles`, `service`, `store`, `tools`, `turn` |
| `skills` | 8 | 79 | `contract-consistency`, `engine`, `loader`, `model`, `one-engine`, `progression`, `run`, `select` |
| `ui` | 3 | 34 | `api`, `sse`, `store` |
| **Summe** | **43** | **487** | alle grün |

`tests/ui/*` prüfen die reinen Client-Module (`factory/app/client/*.mjs`) in Node, ohne DOM und ohne Browser; die JSX-Komponenten werden nicht gerendert. `tests/api/integration.test.mjs` und `tests/api/apply-target.test.mjs` fahren die echte Runtime mit Store, Event-Log, Skill-Engine, API auf Port 0 und geskriptetem Fake-LLM: Job → Turn → Deliverable → Events → SSE → getrenntes Ziel. `tests/api/apply-target.test.mjs` (6 Fälle `api.applyflow.*`) belegt getrenntes Ziel (`FACTORY_APPLY_DIR`, Default `factory/targets/default`) und unberührten Workspace, Persistenz über Store-Reopen, API-Snapshot mit `apply.ready` + Apply + 409 `already_applied`, fehlendes Ziel (`apply_target_missing`), Ziel im/gleich/umgebend um den Workspace (`apply_target_invalid`) und Konflikt ohne `applied`-Markierung. Der End-to-End-Pflichtfall `api.applyflow.*` lief zuerst in 4 von 6 Fällen rot (fehlende explizite `applied:false`-Felder), danach 6/6 grün. Kein Test liest `.env`, `factory/.env` oder `factory/keys.env`; Keys werden injiziert oder in synthetischen Temp-Dateien erzeugt. Die echte `factory/.env` wurde nur außerhalb der Tests strukturell geprüft (7266 Bytes, 134 Zeilen, 76 Kommentare, 30 Leerzeilen, 27 schlichte `NAME=wert`-Zeilen, 27 eindeutige Namen, keine Sonderformen) — sie war bereits vollständig lesbar; die frühere Abweichung war der Lookup-Pfad. `tests/api/missions.test.mjs` (9 Pflichtfälle `api.missions.*`, 400 Zeilen) fährt einen echten HTTP-Server auf Port 0 mit Store, Event-Log und Auth-Wand und prüft Start 201, Validierung 400/413 ohne Speichern, 404 `mission_missing`, 405 + `Allow`, 401/200 durch die Auth-Wand, Snapshot `missions`, `job.assigned`/SSE ohne `mission.*`, nicht blockierenden Tick, die echte Runtime-/Store-Kette und das `mission_exists`-Mapping.

Neue Pflichtfallgruppen in Batch 3 (Auszug):
- `tests/core/keys.test.mjs` hat **24 Fälle**, u. a. `core.keys.parse_bom_and_crlf`, `parse_continuation`, `parse_inline_comment_unquoted`, `parse_quoted_comment`, `parse_export_and_spaces`, `parse_unknown_names_kept`, `core.keys.factory_format_pattern` (27-Namen-Muster mit synthetischen Werten). Red-first: 3 Fälle waren vor der Parser-Härtung rot (Fortsetzung, Inline-Kommentar, Quote-Kommentar); Format-Muster/Export/Unbekannte waren Regressionen, kein künstlicher Rot-Fall.
- `tests/runtime/key-failover.test.mjs` (6 Fälle `runtime.keyfail.*`): Format-Muster-Kandidaten, 401-Wechsel auf zweiten Slot, 429/401-Wechsel auf dritten Slot, erschöpfte Keys secret-frei, nicht-retrybarer Abbruch, keyless-Metadaten. Vor der Rotation waren 5/6 rot.
- `tests/runtime/providers.test.mjs` (18 Fälle, 4 neue `candidates_*`), `tests/runtime/llm-client.test.mjs` (18 Fälle, 3 neue `http_429_redacts_key`/`http_status_meta`/`non_http_no_status`), `tests/runtime/tools.test.mjs` (`write_role_guard`, `editor_and_unknown_roles`), `tests/runtime/turn.test.mjs` (`write_only_editor`), `tests/runtime/roles.test.mjs` (9 Fälle, 5 neue Rollen-Vertragsprüfungen), `tests/runtime/apply-target.test.mjs` (3 Fälle), `tests/runtime/service.test.mjs` (14 Fälle), `tests/runtime/store.test.mjs` (14 Fälle, 3 neue `deliverable_apply_*`). Die 4 neuen Provider-Kandidatenfälle waren zuerst rot (`route.keys` fehlte; im Worklog `batch3-doku-drift.md` notiert); die Store-Fälle um `markDeliverableApplied` liefen vor der Implementierung rot (`is not a function`), ebenso die Store-/Service-Fälle A1/A2. Für die 3 neuen LLM-Statusfälle, die Rollen- und Write-Guard-Fälle sowie die UI-Store-Fälle ist kein roter Erstlauf protokolliert (Write-Guard: echter E2E-Fund, Fix im Rerun belegt).
- `tests/ui/store.test.mjs` (34 Fälle im Scope `ui`, 3 neue für persistiertes `applied`, Event-Felder und Refresh), `tests/cli/mission.test.mjs` (7 Fälle `cli.mission.*`), `tests/skills/contract-consistency.test.mjs` (7 Fälle `skills.consistency.*` gegen Legacy-Ausgabeformate in Skill-Markdowns).
- `tests/devtools/mutation-gate.test.mjs` (13 Fälle; 15 Fälle in `gates.test.mjs`, zusammen 28 im Scope `devtools`) prüfen die Gates. Sechs neue Pflichtfälle `devtools.mutation.report_killed`, `report_survivor`, `report_fatal`, `report_write`, `report_write_error` und `report_arg_error` decken Berichts-Payload, ehrliche Zählungen, Survivor/fatal, Schreiben, Schreibfehler und Argumentfehler ab; vor der Implementierung war der Scope rot (Importfehler: `buildReport`, `writeReport` und `parseReportArg` fehlten; 15 Fälle grün, Gate rot, Exit 1), danach 28/28 grün. Die Skip-Listen von `mutation-gate.mjs` (`.env`, `keys.env`, `factory/targets`, `factory/workspaces`, `factory/data`, ...) und `loc-cap.mjs` (`workspaces`, `targets`, ...) schließen Laufzeit- und Zielverzeichnisse aus, damit sie weder Tests noch LOC-Zählung vergiften.

**Neue Pflichtfallgruppe Batch 4 P0-1 (Missions-HTTP):**
- `tests/api/missions.test.mjs` hat **9 Fälle** (`api.missions.*`): `api.missions.create_and_snapshot`, `api.missions.validation_bad_goal`, `api.missions.body_errors_and_limits`, `api.missions.method_and_not_found`, `api.missions.auth_wall`, `api.missions.non_blocking_tick`, `api.missions.events_and_sse`, `api.missions.real_runtime_flow`, `api.missions.error_mapping`; `tests/runtime/store.test.mjs` hat den neuen Fall `runtime.store.missions_listed` (15 Fälle).
- **Rot zuerst belegt:** Der API-Scope war vor der Implementierung **9/9 rot** (Exit 1, `GATE fail`; 404 statt 201/400/409, `missions` fehlte im Snapshot, `mission_missing` fehlte; keine Syntax-/Importkatastrophe). Der Store-Scope war **14/15** mit `FAIL runtime.store.missions_listed — s.listMissions is not a function` (Exit 1). Logs: `.freebuff/context/batch4-missions-red-api.log` und `.freebuff/context/batch4-missions-red-store.log`; Worklogs `batch4-missions-tests.md`, `batch4-missions-store-test.md`, `batch4-missions-red-verify.md`.
- **Ehrliche Trennung:** Die Auth-Wand selbst bestand bereits (bestehende Regression); der neue Auth-Integrationstest `api.missions.auth_wall` war vor der Implementierung rot, weil der gültige POST mit Token 201 erwartete und 404 erhielt. Die bestehenden 477 Fälle und 195 Mutanten sind Regression, kein künstlicher Rot-Fall. Nach der Implementierung: **43 Dateien, 487 Fälle grün**; die Live-HTTP-Probe `.freebuff/context/probe-missions.mjs` endete mit Exit 0 und 22/22 Checks (kein Browser).

## 3. Mutations-Gate: `npm run gate:mutation` = `node devtools/gates/mutation-gate.mjs`

- **Manifeste** in `tests/mutation/*.json` (**13 Dateien, 213 Mutanten**, gemessen):

| Manifest | Mutanten | Schwerpunkt in Batch 3/4 |
|---|---|---|
| `api.json` | 19 | Apply-Antwort, `apply.ready`, Fehlercode-Erhalt, 404-Mapping |
| `cli.json` | 6 | `ok`-Logik, Apply-Schleife, Args-Validierung, `apiKey`-Leak, Ziel-Feld |
| `core.json` | 16 | unverändert (Fundament) |
| `delivery.json` | 15 | unverändert (Lieferung) |
| `devtools.json` | 6 | unverändert (Gates) |
| `events.json` | 5 | unverändert (Event-Log) |
| `keys.json` | 26 | Lookup, Format-Härtung (Fortsetzung, Inline-Kommentar, Quote-Kommentar), Notiz-Pools, Meta |
| `llm.json` | 5 | Key-Redaktion, HTTP-Status-Metadaten, 429-Klassifikation |
| `missions.json` | 18 | **NEU Batch 4 P0-1:** Missions-Validierung, View, Routen, Snapshot, 404/`mission_exists`-Mapping, Store-Liste/Reihenfolge (Scopes `api/missions.test.mjs` 16, `runtime/store.test.mjs` 2) |
| `runner.json` | 2 | unverändert (Runner-Meta) |
| `runtime.json` | 53 | Provider-Kandidaten, Turn-Rotation/Metadaten, Store-`applied`, Service-Apply-Ziel, Apply-Ziel-Guard, Werkzeug-Schreibrecht |
| `skills.json` | 24 | Vertragskonsistenz der Skill-Markdowns |
| `ui.json` | 18 | `applied`/`appliedAt`/`appliedTo`/`applyReady`, Snapshot-Refresh, Event-Felder |

- **Format:**
  ```json
  { "mutants": [
    { "id": "runtime.service.mission_wrong_stage_role", "file": "factory/runtime/service.mjs",
      "find": "exakte einmalige Zeichenkette", "replace": "Ersatz", "scope": "runtime" }
  ] }
  ```
- **Ablauf:** Der Gate kopiert den Projektbaum ohne `.git`, `node_modules`, `.freebuff`, `artifacts`, `docs`, `.env`, `keys.env` und ohne `factory/{ui,ui-dist,data,state,secrets,workspaces,targets}` in ein Temp-Verzeichnis, verlinkt `node_modules` und prüft **vor dem Mutieren die Baseline jedes eindeutigen Scopes**: `node tests/run.mjs --scope <scope> --json` muss Exit 0 liefern mit `ok: true`, `totals.files > 0` und `totals.cases > 0`. Ist eine Baseline rot, bricht das Gate mit `fatal` ab — ein falscher oder leerer Scope kann nie Mutanten „töten“.
- **Kill-Kriterium:** Je Mutant muss `find` in der Zieldatei genau einmal vorkommen; dann läuft `node tests/run.mjs --scope <scope> --json` (Datei-Timeout 120 s). Als **getötet** zählt nur: Exit ≠ 0 UND lesbares Runner-JSON UND mindestens ein wirklich gescheiterter Testfall (`totals.failed > 0` bzw. `cases[].ok === false`).
- **Rot** bei: überlebendem Mutanten (Suite bleibt grün), ungültigem Mutanten (`find` fehlt oder mehrdeutig), Pfadausbruch, fehlendem Manifest oder Manifest ohne Mutanten, Baseline rot, Timeout, fehlendem/unlesbarem JSON und reinem Import-/Syntaxfehler ohne gelaufene Testfälle (`error`/`invalid`/`fatal`, nie `killed`).
- **Flags:** `--only <substr>` filtert Mutanten-IDs (Teilstring, nicht Manifestname); `--self-test` prüft mit Fixture **7 Fälle** (gemessen): `killed_green`, `survivor_red`, `invalid_red`, `path_escape_red`, `wrong_scope_baseline_red`, `import_error_not_killed`, `baseline_red`.
- **Persistenter Report:** `node devtools/gates/mutation-gate.mjs --report <datei>` bzw. `npm run gate:mutation -- --report .freebuff/context/mutation-<zeitstempel>.json` schreibt zusätzlich ein JSON mit Schema `factory.mutation-report.v1`: `schema`, `generatedAt` (ISO-Zeitstempel), `command`, `argv`, `ok`, `exitCode` (0/1), `fatal`, `totals {total, killed, survived, invalid, error}` aus den tatsächlichen Statuswerten, `manifests` (Liste der 13 Manifeste) und `results` (213 Einträge mit `id`, `manifest`, `scope`, `status`, `ok`, `reason`); ein separates Feld `manifestCount` gibt es nicht. Der Report wird auch bei überlebenden, ungültigen oder fatal gescheiterten Läufen mit `ok: false` und `exitCode: 1` geschrieben; ein nicht schreibbarer Pfad oder ein fehlender Wert hinter `--report` beendet das Gate mit Exit ≠ 0, nie grün. Ohne `--report` bleibt das Verhalten unverändert.
- **Toter Schalter entfernt:** `FACTORY_MUTATION_RUN` wird nicht mehr gesetzt und nirgends ausgewertet.
- **Entwicklung in Batch 3 (historisch):** 141 → 195 Mutanten (+54: `keys.json` +5, `llm.json` +3, `runtime.json` +26, `skills.json` +3, `api.json` +5, `ui.json` +6, `cli.json` +6). Gesamtlauf: **195/195 getötet** (12 Manifeste). Kein Mutant wurde entfernt, um ein Gate grün zu bekommen; nicht tötbare Kandidaten wie ein BOM-Mutant (durch `trim()` nicht beobachtbar) wurden ehrlich weggelassen und begründet.
- **Entwicklung in Batch 4 P0-1 (aktuell):** 195 → **213 Mutanten** (+18 in `tests/mutation/missions.json`: 16 API-Mutanten für `api/missions.test.mjs`, 2 Store-Mutanten für `runtime/store.test.mjs`; bestehende 12 Manifeste unverändert). Teillauf `--only missions.`: **20/20 getötet** (18 neue `missions.*` plus 2 bestehende `runtime.missions.*`, die der Teilstringfilter trifft), 0 überlebt/ungültig/Fehler. Voller Lauf über **13 Manifeste / 213 Mutanten** mit Report: **213/213 getötet**, 0 überlebt, 0 ungültig, 0 Fehler, Exit 0; `generatedAt` 2026-12-16T23:05:39.076Z, Lauf 22:53:24Z–23:05:39Z (12 min 15 s), 213 `PASS  mutant`-Zeilen, 0 `FAIL`; Report `.freebuff/context/mutation-20261216T225324Z.json` (51 360 Bytes, 213 Results, 13 Manifeste, 18 `missions.*`-IDs), Log/Exit daneben (gitignored, nicht im Commit; regenerierbar mit `npm run gate:mutation -- --report <datei>`). Der Report wurde mit `.freebuff/context/validate-mutation-report.mjs` gegengeprüft (`PASS Report gueltig`, Exit 0).
- **Rot zuerst belegt in Batch 3/Gate-Wahrheit (nur die im Worklog dokumentierten Fälle):** 3 Keys-Parserfälle (`core.keys.parse_continuation`, `parse_inline_comment_unquoted`, `parse_quoted_comment`; vorher 21/24 grün), 4 neue Provider-Kandidatenfälle (`route.keys` fehlte; im Worklog `batch3-doku-drift.md` notiert), 5 von 6 `keyfail`-Fällen (vorher 1/6 grün), die Store-Fälle um `markDeliverableApplied` (`is not a function`), 4 von 6 `applyflow`-Fällen (fehlende explizite `applied:false`-Felder) und die Store-/Service-Fälle A1/A2. Im Slice Gate-Wahrheit kamen die 6 neuen `report_*`-Fälle hinzu (Importfehler, weil die Exporte fehlten; 15 Fälle grün, Gate rot, danach 28/28).
- **Rot zuerst belegt in Batch 4 P0-1:** 9/9 API-Pflichtfälle und der neue Store-Fall `runtime.store.missions_listed` waren vor der Implementierung rot (Details in Abschnitt 2); die Auth-Wand und die bestehenden 477/195-Regressionen waren vorher grün.
- **Regression, schon vorher grün (Batch 3):** `core.keys.parse_bom_and_crlf`, `parse_export_and_spaces`, `parse_unknown_names_kept` und das 27-Namen-Format-Muster `core.keys.factory_format_pattern` (Format-Muster, `export`, unbekannte Namen) — ehrlich als Regressionstests geführt, kein künstlicher Rot-Fall.
- **Kein roter Erstlauf protokolliert (Batch 3):** LLM-Status-, Rollen-, Skill-Konsistenz-, CLI- und UI-Store-Tests sowie die Write-Guard-Tests; sie gelten als grün abgenommen, nicht als Rot→Grün-Beleg. Der Write-Guard entstand aus einem echten E2E-Fund (`crosscheck` und `test-agent` schrieben Dateien), der Fix wurde im sauberen Rerun belegt.
- **Gate-Wahrheit (historisch):** Die zwölf Manifeste bleiben bei 195 Mutanten; die neue Report-Regel ist durch die sechs Pflichtfälle und den Selbsttest (7/7) abgesichert, ohne neue Mutanten. Der vollständige Lauf mit Report ist in Abschnitt 8 belegt.

## 4. LOC-Cap-Gate: `npm run gate:loc` = `node devtools/gates/loc-cap.mjs`

- **Grenzen:** Produktdateien unter `factory/` (`.mjs`, `.js`, `.jsx`, `.css`, ohne `ui-dist`, `data`, `state`, `secrets`, `workspaces`, `targets`) höchstens **300** Zeilen; `devtools/` und `tests/` (gleiche Endungen) höchstens **400** Zeilen. Gemessen (Batch 4 P0-1): **48 Produktdateien, 71 Werkzeug-/Testdateien, 0 Legacy-Einträge**.
- **Neue Produktdateien in Batch 3 (historisch):** `factory/runtime/apply-target.mjs` (69 Zeilen), `factory/cli/mission.mjs` (247 Zeilen). `factory/runtime/turn.mjs` liegt mit genau 300 Zeilen an der Grenze; `tests/core/keys.test.mjs` und `tests/api/api.test.mjs` mit 400 Zeilen an der Testgrenze.
- **Nach Gate-Wahrheit (historisch):** `devtools/gates/mutation-gate.mjs` 349 Zeilen, `tests/devtools/mutation-gate.test.mjs` 262 Zeilen (beide ≤ 400); gemessen damals 47 Produkt-/70 Werkzeugdateien, 0 Legacy.
- **Batch 4 P0-1 (aktuell):** `factory/api/missions.mjs` 62 Zeilen (neu), `factory/api/routes.mjs` 253, `factory/runtime/store.mjs` 218; `tests/api/missions.test.mjs` 400 (neu, exakt am Limit), `tests/runtime/store.test.mjs` 262, `tests/api/api.test.mjs` weiterhin exakt 400 (Mock inline), `tests/api/sse.test.mjs` 194; gemessen **48 Produktdateien, 71 Werkzeug-/Testdateien, 0 Legacy**.
- **Legacy-Liste:** `devtools/legacy-loc.json` ist `{}`. Es gibt keine eingefrorenen Ausnahmen mehr; jede Produktdatei über 300 Zeilen ist rot. `--write` verweigert jeden Zuwachs oder neue Monster (Exit 1).
- **Konvention statt Gate:** Funktionen höchstens 60 Zeilen sind eine Stilregel; das Gate prüft nur Dateilängen.
- **Flags:** `--write`, `--self-test`.
- **Selbsttest (8 Fälle, gemessen):** Legacy-Wachstum rot, neues Produkt-Monster rot (301), genau 300 grün, Legacy-Schrumpfen grün, gelöschtes Legacy grün, nicht gelistetes Legacy rot, Werkzeug genau 400 grün, Werkzeug 401 rot.

## 5. Nachrichten-, Commit- und Geheimnis-Gate

- **`devtools/gates/message-gate.mjs`**: Kopf ist ein vollständiger Satz (Großbuchstabe, mindestens drei Wörter, Satzzeichen, höchstens 72 Zeichen; keine Prefixe wie `feat:`/`fix:`; Merge-Köpfe als Ausnahme). Danach genau eine Leerzeile. Rumpf: mindestens 100 Wörter, Zeilen unter 100 Zeichen (Links ausgenommen), jeder Prosa-Absatz beginnt groß und endet mit Satzzeichen, mindestens ein bildhafter Vergleich („bildlich“, „wie ein …“, „als ob“, „gleichsam“), keine Trailer (`Generated with`, `Co-Authored-By`, `Codebuff`). Merge-Köpfe verlangen zusätzlich die drei Erklärungs-Sätze und ein Dev-Tagebuch. Modi: `--file`, `--message`, `--stdin`, `--pr <n>`, `--range <base..head>`, `--diary <merge> <zweig>`. Ein `--self-test`-Flag gibt es nicht.
- **`devtools/gates/commit-gate.mjs`** (`.githooks/pre-commit`, `--normalize`): exportiert `secretHits`, `secretStaged`, `selfTest`; blockt im Index `.env`, `.env.*` (außer `.env.example`), `keys.env` und `factory/secrets/**`. Über den Basisnamen `.env` ist auch `factory/.env` blockiert (Test `devtools.secret.factory_env_blocked` in `tests/devtools/gates.test.mjs`). CLI prüft `git diff --cached --name-only --diff-filter=ACMR`; `--self-test` mit 8 Fällen. Kein Legacy-Import mehr. `.gitignore` ignoriert `.env`, `.env.*` (außer `.env.example`), `factory/.env`, `factory/.env.*`, `factory/keys.env`, `factory/targets/`, `factory/workspaces/` und `factory/data/`.
- **Vorlage:** `factory/keys.example` (Leerwerte und Kommentare, keine echten Keys; Stand Batch 3: Formatregeln, Lookup-Reihenfolge, Kandidaten/Rotation, ehrliche Hinweise); die alte `factory/.env.example` ist gelöscht.
- **Hooks** (`.githooks/`, ausführbar): `pre-commit` → `commit-gate.mjs --normalize`, `commit-msg` → `message-gate.mjs --file "$1"`, `pre-push` → `commit-gate.mjs`, dann für jede gepushte Ref: Verweigerung von Push nach `main` aus einem anderen Zweig als `sammel`, Nachrichten-Gate über `base..local_sha`, `node --check` für geänderte `.mjs`/`.js` des gepushten HEAD. Aktivierung: `npm run hooks:install` setzt lokal `core.hooksPath=.githooks`, überschreibt keine fremde Einstellung und bricht nie ab. `package.json` hat weiterhin kein `prepare`-Skript; die Hooks werden nicht automatisch bei `npm ci` aktiviert.
- **Git-Flow:** `devtools/flow/git-flow.mjs` (`npm run flow:*`) ist der `sammel`-Fluss aus Batch 1 und nicht der Ablauf für `mobile-rebuild-clean`.

## 6. CI und Branches

- **`.github/workflows/ci.yml`**: `on.push.branches: [main, sammel, mobile-rebuild-clean]`, `pull_request`, `workflow_dispatch`; Job `gate` auf `ubuntu-latest`, Node 24, Timeout 20 min; Schritte `npm ci --prefer-offline --no-audit --no-fund`, `npm test`, `npm run gate:loc`, `npm run gate:mutation`, `npm run build:ui`. Kein `|| true`, kein `continue-on-error`, kein Skip.
- **Geprüft:** Die Datei enthält `mobile-rebuild-clean` in `push.branches`; die Zeichenketten `|| true` und `continue-on-error` kommen nicht vor (Tests `devtools.ci.no_bypass` und `devtools.ci.branch_present` in `tests/devtools/gates.test.mjs`).
- **Nicht beobachtet:** ein Lauf auf GitHub nach dem Push. Der Workflow ist konfiguriert, nicht ausgeführt.

## 7. Branch-Lage (gemessen)

`git ls-remote --heads origin` zu Beginn von Batch 3: `main` = `332b5d9`, `sammel` = `d1f1517`, `mobile-rebuild-clean` = `6dbb429` (Batch-2-Stand). `origin/sammel` wanderte extern von `4a5f784` auf `d1f1517` (`b4b60d4` „Schleifen brechen jetzt von selbst …“ plus Merge `d1f1517`); beide Commits betreffen ausschließlich Legacy-Pfade (`factory/lib/**`, `factory/test/**`, `factory/ui-dist/l4-app.js`, `docs/audits/*`, `INVENTAR.csv`), die es auf `mobile-rebuild-clean` nicht gibt. Sie wurden nur gelesen, nicht per Cherry-Pick übernommen; die Schleifen-Idee liegt als offener Punkt im Kontext. `origin/main` blieb `332b5d9`. Die Batch-3-Commits entstehen sequenziell auf `mobile-rebuild-clean` und werden nach grünem Gate und Auditor-Doku nur dorthin gepusht; `main` und `sammel` werden nicht bewegt. Zu Beginn von Batch 4 P0-1: `origin/mobile-rebuild-clean` = `87baa16`, `main` = `332b5d9`, `sammel` = `d1f1517` (unverändert); der Code-Commit `f61cfd7` entstand auf `mobile-rebuild-clean`. Ein Push ist hier nicht behauptet; er folgt nach Doku-Prüfung und Doku-Commit nur auf `mobile-rebuild-clean`.

## 8. Beobachtete Ergebnisse (16.12.2026, Batch 3, Gate-Wahrheit und Batch 4 P0-1)

### Aktueller Stand Batch 4 P0-1 (Missions-HTTP, Code-Commit `f61cfd7`)

| Befehl | Exit | Ergebnis |
|---|---|---|
| `node tests/run.mjs --json` | 0 | **43 Dateien, 487 Fälle, 487 bestanden, 0 gescheitert**, `GATE gruen`, `errors` leer, `duplicates: []` |
| `node tests/run.mjs --scope api` | 0 | **6 Dateien, 52 Fälle**, inkl. `api/missions.test.mjs` 9/9, `GATE gruen` |
| `node tests/run.mjs --scope runtime` | 0 | **10 Dateien, 123 Fälle**, inkl. `runtime/store.test.mjs` 15/15, `GATE gruen` |
| `node devtools/gates/loc-cap.mjs` | 0 | **48 Produktdateien, 71 Werkzeug-/Testdateien, 0 Legacy**, `LOC GATE pass — Grenze 300/400` |
| `node devtools/gates/mutation-gate.mjs --report .freebuff/context/mutation-20261216T225324Z.json` | 0 | **213/213 Mutanten getötet**, 0 überlebt, 0 ungültig, 0 Fehler, **13 Manifeste** (inkl. `missions.json` 18, davon 18 `missions.*`); `generatedAt` 2026-12-16T23:05:39.076Z, Lauf 22:53:24Z–23:05:39Z (12 min 15 s), 213 `PASS  mutant`-Zeilen, 0 `FAIL`; Report 51 360 Bytes, 213 Results; validiert mit `.freebuff/context/validate-mutation-report.mjs` (`PASS Report gueltig`, Exit 0, 18 `missions.*`-IDs); Report/Log/Exit unter `.freebuff/context/mutation-20261216T225324Z.{json,log,exit}` (gitignored, nicht im Commit) |
| `node devtools/gates/mutation-gate.mjs --only missions.` | 0 | Teillauf **20/20 getötet** (18 neue `missions.*` + 2 bestehende `runtime.missions.*`), 0 überlebt/ungültig/Fehler |
| `node devtools/gates/mutation-gate.mjs --self-test` | 0 | 7/7 Fälle (unverändert) |
| `node devtools/gates/loc-cap.mjs --self-test` | 0 | 8/8 Fälle (unverändert) |
| `npm run build:ui` | 0 | 21 Module; `index.html` 0,45 kB, CSS 5,59 kB, JS 236,49 kB; gebaut in 99 ms |
| `node .freebuff/context/probe-missions.mjs` | 0 | echter HTTP-Probe gegen API auf Port 0: **22/22 Checks grün** (401 ohne/falsches/Query-Token, 400 bei ungültigem Goal, 201 + Mission-ID, Snapshot `missions`, 404 `mission_missing`, `job.assigned`/keine `mission.*`-Events); kein Browser, kein Provider-/Modellaufruf; gitignored Kontextskript |
| `git ls-remote --heads origin` (Beginn Batch 4 P0-1) | 0 | `main` 332b5d9, `sammel` d1f1517 unverändert; `mobile-rebuild-clean` 87baa16 vor dem Slice, Code-Commit f61cfd7 lokal |

### Vergleichswerte Batch 3 und Gate-Wahrheit (historisch)

| Befehl | Exit | Ergebnis |
|---|---|---|
| `npm test` (Batch 3 / Gate-Wahrheit) | 0 | 42 Dateien, 477 Fälle, 477 bestanden, 0 gescheitert, `GATE gruen` |
| `node tests/run.mjs --scope devtools` | 0 | 2 Dateien, 28 Fälle, 28 bestanden, `GATE gruen`; 6 neue `report_*`-Pflichtfälle (zuerst rot durch fehlende Exporte) |
| `node tests/run.mjs --scope meta` | 0 | 1 Datei, 19 Fälle, 19 bestanden, `GATE gruen` |
| `npm run gate:loc` | 0 | 47 Produktdateien, 70 Werkzeug-/Testdateien, 0 Legacy-Einträge, `LOC GATE pass — Grenze 300/400` |
| `node devtools/gates/loc-cap.mjs --self-test` | 0 | 8/8 Fälle (unverändert) |
| `node devtools/gates/mutation-gate.mjs --report .freebuff/context/mutation-20261216T221308Z.json` | 0 | 195/195 Mutanten getötet, 0 überlebt, 0 ungültig, 0 Fehler, 12 Manifeste; `generatedAt` 2026-12-16T22:20:04.691Z, Lauf 22:13:08Z–22:20:04Z (6 min 56 s), 197 Log-Zeilen (195 `PASS  mutant`, 0 `FAIL`); Report, Log und Exit-Datei unter `.freebuff/context/mutation-20261216T221308Z.{json,log,exit}` (gitignored, nicht im Commit; regenerierbar mit `npm run gate:mutation -- --report <datei>`) |
| `node devtools/gates/mutation-gate.mjs --self-test` | 0 | 7/7 Fälle (unverändert) |
| `npm run build:ui` | 0 | 21 Module; `index.html` 0,45 kB, CSS 5,59 kB, JS 236,49 kB; gebaut in 219 ms |
| `node devtools/gates/commit-gate.mjs --self-test` | 0 | 8/8 Fälle (unverändert) |
| Echter E2E-Lauf (`npm run mission -- --goal ... --workspace factory/workspaces/e2e-run --target factory/targets/e2e-run --data-dir factory/data/e2e-run --provider nvidia --apply --json`) | 0 | Mission `done`, 7 Stufen, Provider `nvidia`, Modell `nvidia/nemotron-3.5-super-vl-120b-a12b`, Key-Slot `NVIDIA_API_KEY`, ein Deliverable, angewendet ins Ziel; Details unten |
| `git -C factory/targets/e2e-run status --short` / `diff` | 0 | `M greeting.txt`; `+Die Factory war hier` (eine eingefügte Zeile, kein Punkt/Newline am Ende — Modellabweichung vom exakten Wortlaut, Patch gültig) |

**Echter Provider-Lauf (secret-frei belegt).** Vorbereitet mit `node devtools/e2e/prepare-run.mjs --name e2e-run` (Ziel-Repo mit Basis-Commit `de690d5`, `greeting.txt` = `Hallo Welt`, gleiche Basis im Agenten-Workspace, leeres Datenverzeichnis; alle drei Pfade unter `factory/{targets,workspaces,data}` und gitignored). Der Lauf über `factory/cli/mission.mjs` (Mission `mission-mxpw7kwu-4f232d`) endete mit Exit 0 und `ok: true`: sieben `provider.resolved`-Events meldeten `nvidia` / `nvidia/nemotron-3.5-super-vl-120b-a12b` / `keyName: NVIDIA_API_KEY` / `keyNames: [NVIDIA_API_KEY, NVIDIA_API_KEY_2, CCR_NVIDIA_API_KEY]`; `attempts` blieben überall leer (der erste Slot griff, keine Rotation nötig). Die sieben Jobs: `plan`/`orchestrator` complete, `plan-review`/`crosscheck` complete, `implement`/`editor` complete (genau hier entstand das Deliverable `dlv-02d10ec72f7e`: Datei `greeting.txt`, Status `complete`, Report-Summary „Die Datei greeting.txt wurde mit genau zwei Zeilen neu geschrieben und durch read_file kontrolliert.“, Test „read_file-Kontrolle greeting.txt“ mit Status `passed`), `adversarial-review`/`evil-twin` complete, `harden`/`test-agent` complete, `final-gate`/`gate` `complete_with_warnings` Exit 0, `push`/`publish` complete; 70 Events, keine Apply-Fehler. Das Deliverable wurde nach `factory/targets/e2e-run` angewendet (`applied: true`, `appliedAt: 2026-12-16T08:57:23.354Z`, `appliedTo: factory/targets/e2e-run`), im Ziel-Repo liegt die Änderung real auf der Platte. Die Whitelist-Summary (`3860` Bytes) enthält nur Metadaten (`mission`, `providerEvents`, `jobs`, `deliverables`, `applied`, `applyErrors`, `events`, `ok`) — kein `apiKey`-Feld, keine Header, keine Bodies, keine rohen Verträge; ein Muster-Scan in Summary, stderr, Events und DB-Struktur fand keine Key-Muster. Ein erster Lauf vor dem Write-Guard zeigte den Fehler, dass `crosscheck` und `test-agent` Dateien schrieben (zwei Deliverables); `WRITE_ROLES = ['editor']` in `factory/runtime/tools.mjs` behebt das technisch, der dokumentierte Lauf ist der saubere Rerun danach. Der Lauf erfand keine Tests: der Editor belegte die read_file-Kontrolle, `final-gate` blieb ehrlich bei `complete_with_warnings` (die Mission läuft bei `complete_with_warnings` weiter). Rot zuerst belegt (Worklogs `.freebuff/context/batch3-*.md`): 3 Keys-Parserfälle (Fortsetzung, Inline-Kommentar, Quote-Kommentar), 4 Provider-Kandidatenfälle (`route.keys` fehlte; im Doku-Drift-Worklog notiert), 5 von 6 `keyfail`-Fällen, `markDeliverableApplied`-Store-Fälle (`is not a function`), 4 von 6 `applyflow`-Fällen (fehlende explizite `applied:false`-Felder) sowie Store-/Service-Fälle A1/A2; im Slice Gate-Wahrheit die 6 neuen `report_*`-Fälle (Importfehler, Exporte fehlten; 15 Fälle grün, Gate rot, danach 28/28). Regression, war schon vorher grün: das 27-Namen-Format-Muster, `export` und unbekannte Namen. Nicht als roter Erstlauf protokolliert: LLM-Status-, Rollen-, Skill-Konsistenz-, CLI-, UI-Store- und Write-Guard-Fälle (Write-Guard: echter E2E-Fund, Fix im Rerun belegt). Details in `.freebuff/context/batch3-keys-format.md`, `batch3-key-rotation.md`, `batch3-apply-target.md`, `batch3-applied-persistenz.md`, `batch3-e2e-run.md` und `gate-truth-reporter.md`.

**Batch 4 P0-1 (Missions-HTTP, aktuell) — Rot→Grün und Grenzen.** Die neuen Pflichtfälle waren zuerst rot: `tests/api/missions.test.mjs` mit 9/9 Fällen (Exit 1; 404 statt 201/400/409, `missions` fehlte im Snapshot, `mission_missing` fehlte) und `tests/runtime/store.test.mjs` mit 14/15 (nur `runtime.store.missions_listed` rot: `s.listMissions is not a function`). Danach waren 43 Dateien mit 487 Fällen grün; die 18 neuen Mutanten wurden im Vollauf mit 213/213 getötet (0 überlebt). Die Auth-Wand und die bestehenden 477 Fälle/195 Mutanten sind Regression, kein künstlicher Rot-Fall. Der Live-Probe gegen den echten HTTP-Server auf Port 0 belegte 22/22 Checks, ist aber kein Browser-Test. Missions-UI, Startknopf, `job.assigned`-Refresh und Browser-Abnahme bleiben offen.

Hinweis zur Umgebung: `npm ci --prefer-offline --no-audit --no-fund` installierte 27 Pakete aus dem unveränderten Lockfile, weil `node_modules` in der Umgebung fehlte; es kamen keine neuen Abhängigkeiten hinzu. Batch 4 P0-1 ergänzt keine Abhängigkeit; `package.json` und Lockfile blieben unverändert. Der Mutations-Report liegt gitignored unter `.freebuff/context/` und ist nicht Teil des Commits.

Nicht nachgewiesen: ein CI-Lauf nach dem Push, ein Browser-/DOM-Klicklauf der UI (und der künftigen Missionssicht), ein Missionsbereich oder Missionsknopf in der UI, ein `job.assigned`-Refresh in `SNAPSHOT_REFRESH_EVENTS`, eine Mehrbenutzer-/Owner-Trennung (die globale Auth-Wand schützt alle `/api`-Routen; unbekannte/fremde Mission-IDs sind mit gültigem Token 404 `mission_missing`), `mission.*`-Events (Missionen laufen über `job.assigned` + Snapshot), ein Key-Rotationslauf mit echtem 401/429 (die Mechanik ist nur mit synthetischen Keys und Fake-LLM belegt), ein Schema-Wächter für fremde/alte SQLite-Dateien, ein Lauf mit dem Legacy-Ziel `factory/data/factory.db` (bleibt unberührt).
