# Testgate — Testlinie, Cache, Mutation, Gates und CI

<!-- testkatalog:start -->
Automatisch erzeugt aus Tests, Mutationsmanifesten und Schema. Nicht von Hand aendern.

- Testdateien: 106 (fast: 86, hard: 20)
- Faelle: 1059, Pflichtfaelle: 1035
- Mutation: 49 Manifeste, 781 Mutanten, 75 Scopes
- Produktdateien: 139, erreichbar: 101, begruendet ausgenommen: 38
- Umfang: 139 Produktdateien mit 18903 Zeilen; 146 Werkzeug-/Testdateien mit 26924 Zeilen; 0 Legacy-Ausnahmen
- Details: docs/TESTKATALOG.md und docs/FEHLERINDEX.md
<!-- testkatalog:end -->

Stand: 19.12.2026. Die Marker oben und der [Testkatalog](TESTKATALOG.md) sind die einzige Wahrheit für aktuelle Zahlen; [docs/FEHLERINDEX.md](FEHLERINDEX.md) führt jeden Fehlercode mit Datei und Zeile. Messwerte und Bewertung stehen im [Testlinien-Audit](AUDIT_TESTLINIE.md). Discovery-Dokumente unter `docs/discovery/` sind datierte Schnappschüsse und keine aktuellen Zahlen.

## 0. Geteilte Testlinie

- **Lokal schnell, in CI hart:** Windows ist die lokale Arbeitsumgebung, Linux die Cloud. `npm run test:changed` wählt aus Git-Diff, relativem Importgraphen und geänderten Mutationsmanifesten nur betroffene Tests; reine Doku/Cache-Änderungen überspringen den Lauf, Infrastruktur oder nicht abbildbare Pfade fallen konservativ auf `fast-all`. `npm run gate` ist die schnellste lokale Vollprüfung (`test:changed`, Migration, LOC, Katalog, Fehlerindex) und enthält bewusst kein Mutations-Gate. `npm run test:fast` fährt den Fast-Tier explizit. `npm run gate:full` ist die volle Linie vor dem Push (`npm test`, Migration, LOC, Katalog, Fehlerindex, Mutation, `build:ui`). Harte Tests, Mutations-Shards und der Cache-Job laufen in CI.
- **Test-Schema automatisch:** `tests/test-schema.json` ordnet jede Testdatei genau einem Tier (`fast` oder `hard`) zu; Plattformen sind `win32` und `linux`. `catalog-gate.mjs --write` (Teil von `npm run docs:write`) synchronisiert das Schema: neue Testdateien landen in `fast`, explizite `hard`-Einträge bleiben erhalten, veraltete Einträge werden entfernt, doppelte Zuordnungen löst `hard` deterministisch auf. `--check` bleibt streng: Testdatei ohne Tier, Eintrag ohne Datei, doppelte Einträge oder kaputtes Schema sind rot. Beispiel: eine neue Datei unter `tests/core/` erscheint nach `docs:write` automatisch als `fast`, ohne manuelle Listenpflege; wer sie als `hard` will, trägt sie einmal in `hard` ein.
- **Abdeckung automatisch:** Der Katalog berechnet Erreichbarkeit ab allen Tests über relative Importe und führt jede Produktdatei. Erreichbare Dateien sind abgedeckt; nicht erreichbare Produktdateien brauchen einen Eintrag in `devtools/test-coverage-exempt.json` mit Grund und Owner aus der bekannten Menge. Ausnahmen für erreichbare oder unbekannte Dateien sind rot. `devtools/test-coverage-exempt.json` und `devtools/legacy-loc.json` sind Infrastruktur: Änderungen daran lösen lokal `fast-all` aus, nicht stilles Überspringen. Katalog, Marker und Ausnahmeliste werden erzeugt und bytegleich geprüft; ein wöchentlicher Coverage-Rework entfällt.
- **Test-Cache mit Overlay:** `tests/helpers/test-cache.mjs` cached nur grüne Dateien. Schlüssel umfassen Runner-/Harness-Stand, Node-Version, Plattform, Architektur, Node-Major, Testinhalt, transitive relative Importe und per String-Literal berührte Datenpfade (Dateien und Verzeichnisse). Basis ist die versionierte Datei `tests/.cache/test-cache.json` (in jedem Klon vorhanden). Lokal liest der Runner Basis plus das gitignorierte Overlay `tests/.cache/test-cache.local.json` und schreibt nur ins Overlay — lokale Läufe verschmutzen Git nicht. CI setzt `FACTORY_TEST_CACHE_FILE=tests/.cache/test-cache.json` und schreibt damit die versionierte Basis. Rote Dateien werden nie gecacht; `--no-cache` umgeht den Cache (Mutations-Gate immer), `--cache-file <pfad>` setzt einen expliziten Pfad; Fixture-Läufe mit `--tests-dir` schreiben nur mit explizitem `--cache-file`.
- **Fehlerformat statt Exit-Code-Raterei:** Jede rote Zeile hat das Format `datei:zeile E_CODE meldung`. Das Register steht in `devtools/gates/failure-format.mjs`; Runner und Gates drucken den Code direkt. `docs/FEHLERINDEX.md` wird von `devtools/gates/error-index.mjs` aus Register und Fundstellen erzeugt (Fundstellen dedupliziert, Commit-/Nachrichten-Gate ausgenommen). `npm run gate:errors` ist rot bei unbekanntem Code, unbenutztem Code oder Drift.
- **Doku-Automatik:** `npm run docs:write` schreibt Katalog, Schema-Sync, Marker und Fehlerindex; niemand zählt Test-, LOC- oder Mutantenzahlen von Hand. Doku-Subagents schreiben nur Doku, fahren nie die volle Testlinie und nutzen höchstens `docs:write`, `gate:catalog` und `gate:errors`; der Sammellauf nutzt `--list` und führt keine Testfälle aus.
- **Watcher:** `.github/workflows/watch.yml` liegt auf `main`, legt bei roten Push-Läufen des Gate-Workflows auf `sammel` oder `main` ein Issue an, kommentiert Folgefehler und schließt es beim nächsten grünen Lauf.

## 1. Test-Runner

`npm test` = `node tests/run.mjs`. Optionen: `--scope <name>` (mehrfach), `--json`, `--timeout <ms>`, `--tests-dir <dir>`, `--tier fast|hard|all`, `--no-cache`, `--cache-file <datei>`, `--list` (Sammellauf ohne Ausführung).

- **Discovery:** alle `tests/**/*.test.mjs`, ausgenommen `tests/meta/fixtures/**`. Jede Testdatei exportiert `export const required = [...]` (nicht leer); jede required-ID muss im selben Lauf registriert sein. Unklassifizierte Datei oder kaputtes Schema sind rot.
- **Scope-Strenge:** jeder angefragte `--scope` muss einzeln mindestens eine Testdatei treffen (`rel === scope`, `rel` unter `scope/` oder Präfix `scope.`); sonst Exit 1 `E_TEST_NO_FILES`.
- **Isolation und Registrierung:** jede Datei läuft in einem eigenen Kindprozess mit Timeout; doppelte Fall-IDs über Dateigrenzen, späte Registrierung, Importfehler, 0 Fälle, fehlende/ungültige `required`, Timeouts und 0 gefundene Dateien sind rot. Kein Skip-Mechanismus.
- **Test-API:** `tests/helpers/harness.mjs` (`test`, `eq`, `ok`, `notOk`, `includes`, `throws`, `rejects`, `match`), synchron oder asynchron.
- **Ausgabe:** `PASS <id>`; rote Zeilen `FAIL  datei:zeile E_TEST_ASSERT <id> — Grund` bzw. `E_TEST_FILE`, `E_TEST_TIER`, `E_TEST_NO_FILES`, `E_TEST_USAGE`, `E_TEST_DIR`; Summenzeile und `GATE gruen`/`GATE fail`. Fehler werden direkt gelesen, nicht per Exit-Code oder JSON nachgefragt.
- **Metatests:** `tests/meta/runner.test.mjs` beweist die roten Ausgänge gegen Fixtures in `tests/meta/fixtures/` (Exit-Codes, strukturierte Fehlerzeilen, Timeout-Validierung, Doppel-IDs, JSON-Fehlerpfade).

## 2. Testlinien-Werkzeuge und Pflichtfälle

- `tests/devtools/affected-tests.test.mjs`: Importgraph, Direkt-Test, Manifest-Scopes, Doku-/Cache-Skip, konservative Fallbacks, Runner-Argumente ohne `tests/`-Präfix, Aufruffehler.
- `tests/devtools/test-cache.test.mjs`: Cache-Treffer, Inhalts-/Import-/Daten-Invalidierung, rote Dateien ohne Cache, `--no-cache`, Matrix-Merge, Overlay-Dateien und Merge-Reihenfolge.
- `tests/devtools/failure-index.test.mjs`: Format `datei:zeile CODE meldung`, unbekannte/unbenutzte Codes, Deduplizierung der Fundstellen, bytegleicher Index.
- `tests/devtools/test-catalog.test.mjs`: Sammellauf ohne Ausführung, Tier-Filter, Importgraph/Erreichbarkeit, Validierungsfehler, Ausnahmen mit Grund/Owner, Marker/Drift, Schema-Sync, aktueller Gate-Lauf.
- `tests/devtools/gates.test.mjs`: Geheimnis-Gate, CI-Trigger/Schritte/Cache-Reihenfolge, Watcher-Regeln, Hook-Pfade, leere Legacy-Liste.
- `tests/mutation/testline.json` sichert Testauswahl, Cache, Overlay, Fehlerindex, CI-Reihenfolge, lokales Gate und Schema-Sync mit Mutanten. Jede Regel braucht Pflichtfall und Mutant; Testläufe nutzen ausschließlich Temp-Dateien/ injizierte Werte und lesen nie `.env`, `factory/.env` oder `factory/keys.env`.

## 3. Mutations-Gate

`npm run gate:mutation` = `node devtools/gates/mutation-gate.mjs`.

- **Manifeste:** `tests/mutation/*.json` mit `{ "mutants": [{ "id", "file", "find", "replace", "scope" }] }`. `find` muss exakt einmal in der Zieldatei vorkommen; `scope` ist ein echter Runner-Scope. Manifeste ohne Mutanten, unbekannte Scopes oder kaputte Dateien sind rot.
- **Ablauf:** Der Gate kopiert den Baum ohne `.git`, `node_modules`, `.freebuff`, `artifacts`, `docs`, `.env`, `keys.env` und Laufzeitordner in ein Temp-Verzeichnis, verlinkt `node_modules` und prüft vor dem Mutieren die Baseline jedes Scopes (grün, Dateien > 0, Fälle > 0).
- **Kill-Kriterium:** getötet zählt nur Exit ≠ 0 mit lesbarem Runner-JSON und mindestens einem gescheiterten Testfall. Import-/Syntaxfehler ohne Testfälle, Timeout, fehlendes JSON, falscher Scope, überlebende oder ungültige Mutanten sind rot. Ein überlebender Mutant wird mit einem schärferen Test getötet, nicht entfernt.
- **Flags:** `--only <substr>`, `--shard i/n`, `--report <datei>` (`factory.mutation-report.v1`), `--self-test`. Läuft immer mit `--no-cache`.
- **CI:** `mutation` wartet auf `quick` und läuft als 8er-Shard-Matrix auf Ubuntu; `aggregate` prüft die Shard-Reports gegen die erwartete Mutantenmenge aus den Manifesten. Der CI-Job `cache` wartet zusätzlich auf `aggregate`.

## 4. Gates, LOC und Fehlerindex

- **Migration:** `npm run gate:migration` prüft Register (1035 Pfade, gepinnte Anker, Statusregeln) und ist in `npm test`/CI verdrahtet.
- **LOC-Cap:** `npm run gate:loc`: Produktdateien unter `factory/` (`.mjs/.js/.jsx/.css`, ohne Laufzeit/Build) höchstens 300 Zeilen; `devtools/` und `tests/` höchstens 400. `devtools/legacy-loc.json` ist leer; `--write` verweigert Zuwachs. Funktionen ≤ 60 Zeilen sind Konvention.
- **Testkatalog:** `npm run gate:catalog` = `catalog-gate.mjs --check`: bytegleicher Katalog (`docs/TESTKATALOG.md`, `docs/testkatalog.json`), Marker in AGENTS/TESTGATE/README, gültiges Schema, gültige Manifest-Scopes, Erreichbarkeit/Ausnahmen. `docs:write` synchronisiert das Schema und schreibt nur geänderte Bytes; `docs:write` nutzt denselben Sammellauf ohne Testausführung.
- **Fehlerindex:** `npm run gate:errors` = `error-index.mjs --check`: jeder `E_*`-Code im Code ist registriert, jeder registrierte Code wird benutzt, `docs/FEHLERINDEX.md` ist bytegleich.
- **Nachrichten-, Commit- und Geheimnis-Gate (nicht aufweichen):** `message-gate.mjs` verlangt vollständigen Kopf (≤ 72 Zeichen), Leerzeile, Rumpf ≥ 100 Wörter, Zeilen < 100, vollständige Sätze, Bildsprache, keine Trailer. `commit-gate.mjs` blockt `.env*` (außer `.env.example`), `keys.env`, `factory/secrets/**` im Index. Hooks: `pre-commit` Geheimnis-Gate, `commit-msg` Nachrichten-Gate, `pre-push` Geheimnis-Gate + Nachrichten-Range + `main` nur aus `sammel` + Syntaxcheck. Aktivierung `npm run hooks:install` (kein `prepare`).

## 5. CI, Release und Cache-Job

`.github/workflows/ci.yml` läuft auf Push (`main`, `sammel`), Pull Requests und `workflow_dispatch`; Push-Läufe auf `sammel` werden nicht abgebrochen, nur PR-Läufe dürfen sich ersetzen. Kein `|| true`, kein `continue-on-error`, kein Browser-/E2E-Job.

- **quick:** Matrix `ubuntu-latest` und `windows-latest` mit denselben Schritten: `npm ci`, `npm test` mit `FACTORY_TEST_CACHE_FILE=tests/.cache/test-cache.json`, Upload des Cache-Teils, `gate:migration`, `gate:loc`, `gate:catalog`, `gate:errors`, `build:ui`.
- **mutation:** `needs: quick`, 8 Shards `--shard i/8 --report reports/shard-i.json`, Upload der Reports; **aggregate:** `needs: mutation`, prüft alle Shards mit `mutation-aggregate.mjs`.
- **cache:** `needs: [quick, mutation, aggregate]` und `if` verlangt ausdrücklich `push` auf `refs/heads/sammel` sowie `success` aller drei Jobs. Lädt beide Plattform-Cache-Teile, führt sie plattformgetrennt mit `devtools/tools/merge-test-cache.mjs` zusammen, schreibt eine gate-konforme Nachricht (`[skip ci]` im Rumpf), prüft sie mit `message-gate.mjs`, committet nur bei Änderung und pusht mit Rebase-Retry (3 Versuche). Das ist die einzige Bot-Ausnahme; sie schreibt nie auf `main`.
- **Release-Regel:** `sammel` und `main` fahren denselben Workflow. `main` bekommt ausschließlich freigegebene, grüne Stände aus `sammel` per Merge; derselbe Baum läuft durch denselben Workflow, also folgt aus grünem `sammel` nach dem Merge grünes `main`. Keine direkten Feature-Commits auf `main`, kein Force-Push.
- **Watcher:** `.github/workflows/watch.yml` auf `main` reagiert auf `workflow_run` des Gate-Workflows für Push-Läufe auf `sammel`/`main`, öffnet bei `failure`/`timed_out` ein Issue, kommentiert bei Wiederholung und schließt bei `success`.

## 6. Windows/Linux-Parität

Windows ist die lokale Umgebung, Linux die Cloud; beide müssen dieselben Skripte gleich ausführen. Abgesichert durch: `.gitattributes` (`* text=auto eol=lf`, Binärformate markiert), `.node-version` (Node 24), CI-Matrix Ubuntu/Windows mit identischen Schritten, CRLF-Normalisierung im Mutations-Gate und bei Doku-Vergleichen, Junction statt Symlink für Verzeichnisse unter Windows, echte Host-Roots in Pfadtests, SQLite-Handles werden bei Schemafehlern geschlossen, Temp-Pfade über `os.tmpdir()`, Runner-Tests mit `--tests-dir` und explizitem `--cache-file`. Neue Werkzeuge dürfen keine POSIX-only-Annahmen in gemeinsamen Skripten einführen; plattformspezifische Shell nur in Läufen, die der jeweilige Runner garantiert (der Cache-Job ist Ubuntu-only, die schnelle Linie läuft auf beiden).

## 7. Belege und Audit

Aktuelle Zahlen stehen ausschließlich in den Markern oben und in `docs/TESTKATALOG.md`; `npm run docs:write` erzeugt sie. Beobachtete lokale Läufe (Linux) werden im [Testlinien-Audit](AUDIT_TESTLINIE.md) mit Datum und Messwerten geführt; ein Windows- oder CI-Lauf gilt erst nach Beobachtung als belegt. Browser- und E2E-Tests werden manuell in eigenen Umgebungsmöglichkeiten ohne vordefinierte Skripte ausgeführt.
