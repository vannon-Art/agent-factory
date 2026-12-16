# Testgate — Runner, Pflichtfälle, Mutationen, LOC-Cap, Nachrichten, CI

Stand: 16.12.2026, Branch `mobile-rebuild-clean`, Basis `c2eab42`, nach Batch 2. Alle Befehle wurden in dieser Runde lokal ausgeführt; die beobachteten Ergebnisse stehen in Abschnitt 8.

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
| `api` | 4 | 34 | `api`, `auth`, `integration`, `sse` |
| `core` | 6 | 73 | `config`, `contract`, `events`, `keys`, `paths`, `status` |
| `delivery` | 5 | 56 | `apply`, `deliverable`, `fs-apply`, `report`, `udiff` |
| `devtools` | 2 | 22 | `gates`, `mutation-gate` |
| `events` | 1 | 9 | `log` |
| `meta` | 1 | 19 | `runner` |
| `runtime` | 8 | 91 | `llm-client`, `missions`, `providers`, `roles`, `service`, `store`, `tools`, `turn` |
| `skills` | 7 | 72 | `engine`, `loader`, `model`, `one-engine`, `progression`, `run`, `select` |
| `ui` | 3 | 31 | `api`, `sse`, `store` |
| **Summe** | **37** | **407** | alle grün |

`tests/ui/*` prüfen die reinen Client-Module (`factory/app/client/*.mjs`) in Node, ohne DOM und ohne Browser; die JSX-Komponenten werden nicht gerendert. `tests/api/integration.test.mjs` fährt die echte Runtime mit Store, Event-Log, Skill-Engine, API auf Port 0 und geskriptetem Fake-LLM: Job → Turn → Deliverable → Events → SSE → Apply, außerdem `no_key` (Exit 3) und kaputten Vertrag (Exit 95 mit genau drei Generationen). Kein Test liest `.env`, `factory/.env` oder `factory/keys.env`; Keys werden injiziert oder in Temp-Dateien erzeugt. `tests/core/keys.test.mjs` hat **17 Fälle**, darunter die Notiz-Dump-Fälle `core.keys.dump_freetext_prefixes`, `core.keys.dump_explicit_wins`, `core.keys.dump_bounds_and_meta` sowie die Fundort-Fälle `core.keys.factory_env_lookup` und `core.keys.factory_env_assignment_format` (synthetische Temp-Dateien, keine echte `.env`). `tests/runtime/roles.test.mjs` (4 Fälle) prüft `CONTRACT_RULES`, den JSON-Vertrag der sieben Stufen-Rollen, rohe Platzhalter in allen 35 Rollen und die Skill-Einbindung. `tests/devtools/mutation-gate.test.mjs` (7 Fälle) prüft das Mutations-Gate gegen Temp-Fixtures.

## 3. Mutations-Gate: `npm run gate:mutation` = `node devtools/gates/mutation-gate.mjs`

- **Manifeste** in `tests/mutation/*.json` (**11 Dateien, 141 Mutanten**, gemessen):

| Manifest | Mutanten | Scope-Werte im Manifest |
|---|---|---|
| `api.json` | 14 | `api` |
| `core.json` | 16 | `core` |
| `delivery.json` | 15 | `delivery` |
| `devtools.json` | 6 | `devtools` (3), `devtools/mutation-gate.test.mjs` (3) |
| `events.json` | 5 | `events` |
| `keys.json` | 21 | `core/keys.test.mjs` (15), `core/config.test.mjs` (6) |
| `llm.json` | 2 | `runtime/llm-client.test.mjs` (2) |
| `runner.json` | 2 | `meta` (2) |
| `runtime.json` | 27 | `runtime` |
| `skills.json` | 21 | `skills` (14), `skills/progression.test.mjs` (7) |
| `ui.json` | 12 | `ui` |

- **Format:**
  ```json
  { "mutants": [
    { "id": "runtime.service.mission_wrong_stage_role", "file": "factory/runtime/service.mjs",
      "find": "exakte einmalige Zeichenkette", "replace": "Ersatz", "scope": "runtime" }
  ] }
  ```
- **Ablauf:** Der Gate kopiert den Projektbaum ohne `.git`, `node_modules`, `.freebuff`, `artifacts`, `docs`, `.env` und ohne `factory/{ui,ui-dist,data,state,secrets,workspaces}` in ein Temp-Verzeichnis, verlinkt `node_modules` und prüft **vor dem Mutieren die Baseline jedes eindeutigen Scopes**: `node tests/run.mjs --scope <scope> --json` muss Exit 0 liefern mit `ok: true`, `totals.files > 0` und `totals.cases > 0`. Ist eine Baseline rot, bricht das Gate mit `fatal` ab — ein falscher oder leerer Scope kann nie Mutanten „töten“.
- **Kill-Kriterium:** Je Mutant muss `find` in der Zieldatei genau einmal vorkommen; dann läuft `node tests/run.mjs --scope <scope> --json` (Datei-Timeout 120 s). Als **getötet** zählt nur: Exit ≠ 0 UND lesbares Runner-JSON UND mindestens ein wirklich gescheiterter Testfall (`totals.failed > 0` bzw. `cases[].ok === false`).
- **Rot** bei: überlebendem Mutanten (Suite bleibt grün), ungültigem Mutanten (`find` fehlt oder mehrdeutig), Pfadausbruch, fehlendem Manifest oder Manifest ohne Mutanten, Baseline rot, Timeout, fehlendem/unlesbarem JSON und reinem Import-/Syntaxfehler ohne gelaufene Testfälle (`error`/`invalid`/`fatal`, nie `killed`).
- **Flags:** `--only <substr>` filtert Mutanten-IDs (Teilstring, nicht Manifestname); `--self-test` prüft mit Fixture **7 Fälle** (gemessen): `killed_green`, `survivor_red`, `invalid_red`, `path_escape_red`, `wrong_scope_baseline_red`, `import_error_not_killed`, `baseline_red`.
- **Toter Schalter entfernt:** `FACTORY_MUTATION_RUN` wird nicht mehr gesetzt und nirgends ausgewertet.
- **Regel bei überlebendem Mutanten:** Test schärfen (isolierten Fall ergänzen), nicht Mutant entfernen. In Batch 1 waren 55 Mutanten grün; Batch 2 endet bei 141 (+86), darunter Missions-Mutanten (`runtime.service.mission_*`), Notiz-Key- und Fundort-Mutanten (`core.keys.*`), Provider-Slot-Mutanten, Key-Redaktions-Mutanten in `llm.json`, zwei Runner-Mutanten in `runner.json`, API-Fix-Mutanten (`unknown_stage`, SSE-after), UI-Fix-Mutanten (Zustand aus Payload, Snapshot-Refresh, Berichtsevidenz) und drei Mutanten für die gehärtete Mutations-Gate-Logik selbst.

## 4. LOC-Cap-Gate: `npm run gate:loc` = `node devtools/gates/loc-cap.mjs`

- **Grenzen:** Produktdateien unter `factory/` (`.mjs`, `.js`, `.jsx`, `.css`, ohne `ui-dist`, `data`, `state`, `secrets`, `workspaces`) höchstens **300** Zeilen; `devtools/` und `tests/` (gleiche Endungen) höchstens **400** Zeilen. Gemessen: **45 Produktdateien, 64 Werkzeug-/Testdateien**.
- **Legacy-Liste:** `devtools/legacy-loc.json` ist `{}`. Es gibt keine eingefrorenen Ausnahmen mehr; jede Produktdatei über 300 Zeilen ist rot. `--write` verweigert jeden Zuwachs oder neue Monster (Exit 1).
- **Konvention statt Gate:** Funktionen höchstens 60 Zeilen sind eine Stilregel; das Gate prüft nur Dateilängen.
- **Flags:** `--write`, `--self-test`.
- **Selbsttest (8 Fälle, gemessen):** Legacy-Wachstum rot, neues Produkt-Monster rot (301), genau 300 grün, Legacy-Schrumpfen grün, gelöschtes Legacy grün, nicht gelistetes Legacy rot, Werkzeug genau 400 grün, Werkzeug 401 rot.

## 5. Nachrichten-, Commit- und Geheimnis-Gate

- **`devtools/gates/message-gate.mjs`**: Kopf ist ein vollständiger Satz (Großbuchstabe, mindestens drei Wörter, Satzzeichen, höchstens 72 Zeichen; keine Prefixe wie `feat:`/`fix:`; Merge-Köpfe als Ausnahme). Danach genau eine Leerzeile. Rumpf: mindestens 100 Wörter, Zeilen unter 100 Zeichen (Links ausgenommen), jeder Prosa-Absatz beginnt groß und endet mit Satzzeichen, mindestens ein bildhafter Vergleich („bildlich“, „wie ein …“, „als ob“, „gleichsam“), keine Trailer (`Generated with`, `Co-Authored-By`, `Codebuff`). Merge-Köpfe verlangen zusätzlich die drei Erklärungs-Sätze und ein Dev-Tagebuch. Modi: `--file`, `--message`, `--stdin`, `--pr <n>`, `--range <base..head>`, `--diary <merge> <zweig>`. Ein `--self-test`-Flag gibt es nicht.
- **`devtools/gates/commit-gate.mjs`** (`.githooks/pre-commit`, `--normalize`): exportiert `secretHits`, `secretStaged`, `selfTest`; blockt im Index `.env`, `.env.*` (außer `.env.example`), `keys.env` und `factory/secrets/**`. Über den Basisnamen `.env` ist auch `factory/.env` blockiert (Test `devtools.secret.factory_env_blocked` in `tests/devtools/gates.test.mjs`). CLI prüft `git diff --cached --name-only --diff-filter=ACMR`; `--self-test` mit 8 Fällen. Kein Legacy-Import mehr. `.gitignore` ignoriert `.env`, `.env.*` (außer `.env.example`), `factory/.env`, `factory/.env.*` und `factory/keys.env`.
- **Vorlage:** `factory/keys.example` (Leerwerte und Kommentare, keine echten Keys); die alte `factory/.env.example` ist gelöscht.
- **Hooks** (`.githooks/`, ausführbar):
  - `pre-commit` → `commit-gate.mjs --normalize`,
  - `commit-msg` → `message-gate.mjs --file "$1"`,
  - `pre-push` → `commit-gate.mjs`, dann für jede gepushte Ref: Verweigerung von Push nach `main` aus einem anderen Zweig als `sammel`, Nachrichten-Gate über `base..local_sha` (Basis: Remote-Sha oder Merge-Base mit `origin/sammel`/`origin/main`), `node --check` für geänderte `.mjs`/`.js` des gepushten HEAD.
  - Aktivierung: `npm run hooks:install` setzt lokal `core.hooksPath=.githooks`, überschreibt keine fremde Einstellung und bricht nie ab. `package.json` hat derzeit kein `prepare`-Skript; die Hooks werden also nicht automatisch bei `npm ci` aktiviert. Der Kommentar in `devtools/install-hooks.mjs` sagt das jetzt ohne `prepare`-Behauptung.
- **Git-Flow:** `devtools/flow/git-flow.mjs` (`npm run flow:*`) ist der `sammel`-Fluss aus Batch 1 und nicht der Ablauf für `mobile-rebuild-clean`.

## 6. CI und Branches

- **`.github/workflows/ci.yml`**: `on.push.branches: [main, sammel, mobile-rebuild-clean]`, `pull_request`, `workflow_dispatch`; Job `gate` auf `ubuntu-latest`, Node 24, Timeout 20 min; Schritte `npm ci --prefer-offline --no-audit --no-fund`, `npm test`, `npm run gate:loc`, `npm run gate:mutation`, `npm run build:ui`. Kein `|| true`, kein `continue-on-error`, kein Skip.
- **Geprüft:** Die Datei enthält `mobile-rebuild-clean` in `push.branches`; die Zeichenketten `|| true` und `continue-on-error` kommen nicht vor (Tests `devtools.ci.no_bypass` und `devtools.ci.branch_present` in `tests/devtools/gates.test.mjs`).
- **Nicht beobachtet:** ein Lauf auf GitHub nach dem Push. Der Workflow ist konfiguriert, nicht ausgeführt.

## 7. Branch-Lage (gemessen)

`git ls-remote --heads origin` bei der Messung vor dem Push: `main` = `332b5d9`, `sammel` = `4a5f784`, `mobile-rebuild-clean` = `c2eab42`. Der Batch-2-Commit lag zuerst lokal als `e7b25cd` vor, wurde vor dem Push auf `9a237ae` amendiert (Doku-Korrekturen, Entfernen der alten Vorlage `factory/.env.example` und der drei alten Workspace-Marker) und fast-forward auf `origin/mobile-rebuild-clean` gepusht (`c2eab42..9a237ae`). Nach dem Push: `main` = `332b5d9`, `sammel` = `4a5f784`, `mobile-rebuild-clean` = `9a237ae`. Diese Doku-Korrektur folgt als eigener Commit. `origin/sammel` wanderte während Batch 2 extern über neun Commits von `1439e4d` bis `4a5f784` (nur Legacy-Dateien/alte Doku, kein Cherry-Pick, Details in `.freebuff/context/batch2-sammel-neu.md`). `origin/main` blieb unverändert.

## 8. Beobachtete Ergebnisse (16.12.2026, Batch 2)

| Befehl | Exit | Ergebnis |
|---|---|---|
| `npm test` | 0 | 37 Dateien, 407 Fälle, 407 bestanden, 0 gescheitert, `GATE gruen` |
| `node tests/run.mjs --json` | 0 | `totals {files:37, cases:407, passed:407, failed:0}` |
| `node tests/run.mjs --scope meta` | 0 | 1 Datei, 19 Fälle, 19 bestanden, `GATE gruen` |
| `npm run gate:loc` | 0 | 45 Produktdateien, 64 Werkzeug-/Testdateien, 0 Legacy-Einträge, `LOC GATE pass — Grenze 300/400` |
| `node devtools/gates/loc-cap.mjs --self-test` | 0 | 8/8 Fälle, `LOC GATE pass — Selbsttest 8 Faelle.` |
| `npm run gate:mutation` | 0 | 141/141 Mutanten getötet, `MUTATION GATE pass` (11 Manifeste) |
| `node devtools/gates/mutation-gate.mjs --self-test` | 0 | 7/7 Fälle, `MUTATION GATE pass — Selbsttest 7 Faelle.` |
| `npm run build:ui` | 0 | 21 Module; `factory/ui-dist/index.html` 0,45 kB, CSS 5,59 kB, JS 235,82 kB; 90 ms |
| `node devtools/gates/commit-gate.mjs --self-test` | 0 | 8/8 Fälle, `COMMIT GATE pass — Selbsttest 8 Faelle.` |
| `node devtools/gates/commit-gate.mjs` | 0 | `COMMIT GATE pass — keine Geheimnisse im Index.` |
| `node devtools/gates/message-gate.mjs --message "Kurzer Kopf."` | 1 | BLOCK: Kopf zu kurz, Rumpf 0 Wörter |
| `node devtools/gates/message-gate.mjs --file .freebuff/context/commitmsg-batch1.txt` | 0 | `MESSAGE GATE pass` |
| `git ls-remote --heads origin` | 0 | vor dem Push: `main` = `332b5d9`, `sammel` = `4a5f784`, `mobile-rebuild-clean` = `c2eab42`; nach dem Push: `mobile-rebuild-clean` = `9a237ae` |

Nicht nachgewiesen: ein CI-Lauf nach dem Push, ein Browser-Klicklauf der UI, ein echter Provider-Aufruf mit der Keys-Datei, ein Branch-Schutz auf GitHub.
