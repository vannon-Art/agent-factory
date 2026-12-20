# Testgate — Testlinie, Cache, Mutation, Gates und CI

<!-- testkatalog:start -->
Automatisch erzeugt aus Tests, Mutationsmanifesten und Schema. Nicht von Hand aendern.

- Testdateien: 143 (fast: 123, hard: 20)
- Faelle: 1226, Pflichtfaelle: 1198
- Mutation: 62 Manifeste, 944 Mutanten, 116 Scopes
- Produktdateien: 194, erreichbar: 130, begruendet ausgenommen: 64
- Umfang: 194 Produktdateien mit 25126 Zeilen; 188 Werkzeug-/Testdateien mit 32995 Zeilen; 0 Legacy-Ausnahmen
- Details: docs/TESTKATALOG.md und docs/FEHLERINDEX.md
<!-- testkatalog:end -->

Stand: 20.12.2026. Die Marker oben und der [Testkatalog](TESTKATALOG.md) sind die einzige Wahrheit für aktuelle Zahlen; [docs/FEHLERINDEX.md](FEHLERINDEX.md) führt jeden Fehlercode mit Datei und Zeile. Messwerte und Bewertung stehen im [Testlinien-Audit](AUDIT_TESTLINIE.md). Discovery-Dokumente unter `docs/discovery/` sind datierte Schnappschüsse und keine aktuellen Zahlen.

## 0. Geteilte Testlinie

- **Lokal schnell, in CI hart:** Windows ist die lokale Arbeitsumgebung, Linux die Cloud. `npm run test:changed` wählt aus Git-Diff, relativem Importgraphen und geänderten Mutationsmanifesten nur betroffene Tests; reine Doku/Cache-Änderungen überspringen den Lauf, Infrastruktur oder nicht abbildbare Pfade fallen konservativ auf `fast-all`. `npm run gate` ist die schnellste lokale Vollprüfung (`test:changed`, Migration, LOC, Katalog, Fehlerindex) und enthält bewusst kein Mutations-Gate. `npm run test:fast` fährt den Fast-Tier explizit. `npm run gate:full` ist die volle Linie vor dem Push (`npm test`, Migration, LOC, Katalog, Fehlerindex, `build:ui`) und erzwingt lokal bewusst kein Mutations-Gate. Harte Tests, Mutations-Shards und der Cache-Job laufen in CI.
- **Test-Schema automatisch:** `tests/test-schema.json` ordnet jede Testdatei genau einem Tier (`fast` oder `hard`) zu; Plattformen sind `win32` und `linux`. `catalog-gate.mjs --write` (Teil von `npm run docs:write`) synchronisiert das Schema: neue Testdateien landen in `fast`, explizite `hard`-Einträge bleiben erhalten, veraltete Einträge werden entfernt, doppelte Zuordnungen löst `hard` deterministisch auf. `--check` bleibt streng: Testdatei ohne Tier, Eintrag ohne Datei, doppelte Einträge oder kaputtes Schema sind rot. Beispiel: eine neue Datei unter `tests/core/` erscheint nach `docs:write` automatisch als `fast`, ohne manuelle Listenpflege; wer sie als `hard` will, trägt sie einmal in `hard` ein.
- **Abdeckung automatisch:** Der Katalog berechnet Erreichbarkeit ab allen Tests über relative Importe und führt jede Produktdatei. Erreichbare Dateien sind abgedeckt; nicht erreichbare Produktdateien brauchen einen Eintrag in `devtools/test-coverage-exempt.json` mit Grund und Owner aus der bekannten Menge. Ausnahmen für erreichbare oder unbekannte Dateien sind rot. `devtools/test-coverage-exempt.json` und `devtools/legacy-loc.json` sind Infrastruktur: Änderungen daran lösen lokal `fast-all` aus, nicht stilles Überspringen. Katalog, Marker und Ausnahmeliste werden erzeugt und bytegleich geprüft; ein wöchentlicher Coverage-Rework entfällt.
- **Test-Cache mit Overlay:** `tests/helpers/test-cache.mjs` cached nur grüne Dateien (Schema `factory.test-cache.v2`). Schlüssel umfassen Runner-/Harness-Stand (Salt nur mit Node-Major `node:<major>`), Plattform, Architektur, Testinhalt, transitive relative Importe und per String-Literal berührte Datenpfade. `dataTargets` hasht Dateien immer, Verzeichnisse nur bei explizitem Slash oder quellcodefreiem Verzeichnis (keine `.mjs/.js/.jsx/.css`-Dateien), damit Pfad-Literale auf `factory/core` oder `devtools` nicht die halbe Suite invalidieren. Basis ist die versionierte Datei `tests/.cache/test-cache.json` (in jedem Klon vorhanden, erzeugt mit dem gepinnten Node 24.15.0); Einträge anderer Node-Majors oder alter Schemata werden ignoriert. Lokal liest der Runner Basis plus das gitignorierte Overlay `tests/.cache/test-cache.local.json` und schreibt nur ins Overlay — lokale Läufe verschmutzen Git nicht. CI setzt `FACTORY_TEST_CACHE_FILE=tests/.cache/test-cache.json` und schreibt damit die versionierte Basis. Rote Dateien werden nie gecacht; `--no-cache` umgeht den Cache (Mutations-Gate immer), `--cache-file <pfad>` setzt einen expliziten Pfad; Fixture-Läufe mit `--tests-dir` schreiben nur mit explizitem `--cache-file`. `merge-test-cache.mjs` führt die CI-Teile zusammen, filtert fremde Plattformen und alte Node-Majors, ordnet Einträge dem Tier des ausführenden Artefakts zu (Fast/Hard), verlangt per `--expect` die erwartete Artefaktliste und bricht bei leeren oder unvollständigen Cache-Teilen mit `E_CACHE_MERGE` ab.
- **Fehlerformat statt Exit-Code-Raterei:** Jede rote Zeile hat das Format `datei:zeile E_CODE meldung`. Das Register steht in `devtools/gates/failure-format.mjs`; Runner und Gates drucken den Code direkt. `docs/FEHLERINDEX.md` wird von `devtools/gates/error-index.mjs` aus Register und Fundstellen erzeugt (Fundstellen dedupliziert, Commit-/Nachrichten-Gate ausgenommen). `npm run gate:errors` ist rot bei unbekanntem Code, unbenutztem Code oder Drift.
- **Doku-Automatik:** `npm run docs:write` schreibt Katalog, Schema-Sync, Marker und Fehlerindex; niemand zählt Test-, LOC- oder Mutantenzahlen von Hand. Doku-Subagents schreiben nur Doku, fahren nie die volle Testlinie und nutzen höchstens `docs:write`, `gate:catalog` und `gate:errors`; der Sammellauf nutzt `--list` und führt keine Testfälle aus.
- **Watcher:** `.github/workflows/watch.yml` liegt auf `main`, legt bei roten Push-Läufen des Gate-Workflows auf `sammel` oder `main` ein Issue an, kommentiert Folgefehler und schließt es beim nächsten grünen Lauf.

## 1. Test-Runner

`npm test` = `node tests/run.mjs`. Optionen: `--scope <name>` (mehrfach), `--json`, `--timeout <ms>`, `--tests-dir <dir>`, `--tier fast|hard|all`, `--jobs <n>` (Worker-Pool, Default `max(1, min(4, verfügbare CPUs))`; Cache-Treffer belegen keinen Worker), `--no-cache`, `--cache-file <datei>`, `--list` (Sammellauf ohne Ausführung).

- **Discovery:** alle `tests/**/*.test.mjs`, ausgenommen `tests/meta/fixtures/**`. Jede Testdatei exportiert `export const required = [...]` (nicht leer); jede required-ID muss im selben Lauf registriert sein. Unklassifizierte Datei oder kaputtes Schema sind rot.
- **Scope-Strenge:** jeder angefragte `--scope` muss einzeln mindestens eine Testdatei treffen (`rel === scope`, `rel` unter `scope/` oder Präfix `scope.`); sonst Exit 1 `E_TEST_NO_FILES`.
- **Isolation und Registrierung:** jede Datei läuft in einem eigenen Kindprozess mit Timeout; doppelte Fall-IDs über Dateigrenzen, späte Registrierung, Importfehler, 0 Fälle, fehlende/ungültige `required`, Timeouts und 0 gefundene Dateien sind rot. Kein Skip-Mechanismus.
- **Test-API:** `tests/helpers/harness.mjs` (`test`, `eq`, `ok`, `notOk`, `includes`, `throws`, `rejects`, `match`), synchron oder asynchron.
- **Ausgabe:** `PASS <id>`; rote Zeilen `FAIL  datei:zeile E_TEST_ASSERT <id> — Grund` bzw. `E_TEST_FILE`, `E_TEST_TIER`, `E_TEST_NO_FILES`, `E_TEST_USAGE`, `E_TEST_DIR`; Summenzeile und `GATE gruen`/`GATE fail`. Fehler werden direkt gelesen, nicht per Exit-Code oder JSON nachgefragt.
- **Metatests:** `tests/meta/runner.test.mjs` beweist die roten Ausgänge gegen Fixtures in `tests/meta/fixtures/` (Exit-Codes, strukturierte Fehlerzeilen, Timeout-Validierung, Doppel-IDs, JSON-Fehlerpfade, paralleler Worker-Pool und `--jobs`-Validierung).

## 2. Testlinien-Werkzeuge und Pflichtfälle

- `tests/devtools/affected-tests.test.mjs`: Importgraph, Direkt-Test, Manifest-Scopes, Doku-/Cache-Skip, konservative Fallbacks, Runner-Argumente ohne `tests/`-Präfix, Aufruffehler.
- `tests/devtools/test-cache.test.mjs`: Cache-Treffer, Inhalts-/Import-/Daten-Invalidierung, rote Dateien ohne Cache, `--no-cache`, Matrix-Merge mit Filter für alte Node-Majors/fremde Plattformen, erwarteter Artefaktliste, leerer/unvollständiger Teile, Tier-Owner, Overlay-Dateien, Merge-Reihenfolge, Salt nur mit Node-Major und Datenverzeichnis-Filter.
- `tests/devtools/failure-index.test.mjs`: Format `datei:zeile CODE meldung`, unbekannte/unbenutzte Codes, Deduplizierung der Fundstellen, bytegleicher Index.
- `tests/devtools/test-catalog.test.mjs`: Sammellauf ohne Ausführung, Tier-Filter, Importgraph/Erreichbarkeit, Validierungsfehler, Ausnahmen mit Grund/Owner, Marker/Drift, Schema-Sync, aktueller Gate-Lauf.
- `tests/devtools/gates.test.mjs`: Geheimnis-Gate, CI-Trigger/Schritte/Cache-Reihenfolge, Upload-Schutz (`include-hidden-files: true`, `if-no-files-found: error`), Fast-/Hard-Aufteilung, Watcher-Regeln, Hook-Pfade, leere Legacy-Liste.
- `tests/mutation/testline.json` sichert Testauswahl, Cache, Overlay, Fehlerindex, CI-Reihenfolge, lokales Gate und Schema-Sync mit Mutanten. Jede Regel braucht Pflichtfall und Mutant; Testläufe nutzen ausschließlich Temp-Dateien/ injizierte Werte und lesen nie `.env`, `factory/.env` oder `factory/keys.env`.

## 3. Mutations-Gate

`npm run gate:mutation` = `node devtools/gates/mutation-gate.mjs`.

- **Manifeste:** `tests/mutation/*.json` mit `{ "mutants": [{ "id", "file", "find", "replace", "scope" }] }`. `find` muss exakt einmal in der Zieldatei vorkommen; `scope` ist ein echter Runner-Scope. Manifeste ohne Mutanten, unbekannte Scopes oder kaputte Dateien sind rot.
- **Scope-Verengung:** Breite Scopes werden statisch per Importgraph auf die importierenden Fast-Tests verengt; Hard-Dateien laufen nur bei explizitem Dateiscope oder Hard-only-Breitscope (`cli`, `meta`). Überlebt ein Mutant, wird der Scope enger gefasst oder der Fast-Test geschärft, nie der Mutant entfernt.
- **Ablauf:** Der Gate kopiert den Baum ohne `.git`, `node_modules`, `.freebuff`, `artifacts`, `.env`, `keys.env` und die Laufzeitordner unter `factory/` (`ui`, `ui-dist`, `data`, `state`, `secrets`, `workspaces`, `targets`) in ein Temp-Verzeichnis, verlinkt `node_modules` und prüft vor dem Mutieren je Shard eine kombinierte Baseline aller aufgelösten Scopes (grün, Dateien > 0, Fälle > 0). Die Shard-Verteilung gruppiert nach Scope und verteilt die Gruppen gewichtet (LPT), damit kleine Scope-Gruppen zusammenbleiben und die Last je Shard ähnlich ist.
- **Kill-Kriterium:** getötet zählt nur Exit ≠ 0 mit lesbarem Runner-JSON und mindestens einem gescheiterten Testfall. Import-/Syntaxfehler ohne Testfälle, Timeout, fehlendes JSON, falscher Scope, überlebende oder ungültige Mutanten sind rot. Ein überlebender Mutant wird mit einem schärferen Test getötet, nicht entfernt.
- **Flags:** `--only <substr>`, `--shard i/n`, `--report <datei>` (`factory.mutation-report.v1`), `--self-test`. Läuft immer mit `--no-cache`.
- **CI:** `mutation` wartet auf `[quick, hard]` und läuft als 8er-Shard-Matrix auf Ubuntu; `aggregate` prüft die Shard-Reports gegen die erwartete Mutantenmenge aus den Manifesten. Der CI-Job `cache` wartet auf `[quick, hard, mutation, aggregate]`.

## 4. Gates, LOC und Fehlerindex

- **Migration:** `npm run gate:migration` prüft Register (1035 Pfade, gepinnte Anker, Statusregeln) und ist in `npm test`/CI verdrahtet.
- **LOC-Cap:** `npm run gate:loc`: Produktdateien unter `factory/` (`.mjs/.js/.jsx/.css`, ohne Laufzeit/Build) höchstens 300 Zeilen; `devtools/` und `tests/` höchstens 400. `devtools/legacy-loc.json` ist leer; `--write` verweigert Zuwachs. Funktionen ≤ 60 Zeilen sind Konvention.
- **Testkatalog:** `npm run gate:catalog` = `catalog-gate.mjs --check`: bytegleicher Katalog (`docs/TESTKATALOG.md`, `docs/testkatalog.json`), Marker in AGENTS/TESTGATE/README, gültiges Schema, gültige Manifest-Scopes, Erreichbarkeit/Ausnahmen. `docs:write` synchronisiert das Schema und schreibt nur geänderte Bytes; `docs:write` nutzt denselben Sammellauf ohne Testausführung.
- **Fehlerindex:** `npm run gate:errors` = `error-index.mjs --check`: jeder `E_*`-Code im Code ist registriert, jeder registrierte Code wird benutzt, `docs/FEHLERINDEX.md` ist bytegleich.
- **Nachrichten-, Commit- und Geheimnis-Gate (nicht aufweichen):** `message-gate.mjs` verlangt vollständigen Kopf (≤ 72 Zeichen), Leerzeile, Rumpf ≥ 100 Wörter, Zeilen < 100, vollständige Sätze, Bildsprache, keine Trailer. `commit-gate.mjs` blockt `.env*` (außer `.env.example`), `keys.env`, `factory/secrets/**` im Index. Hooks: `pre-commit` Geheimnis-Gate, `commit-msg` Nachrichten-Gate, `pre-push` Geheimnis-Gate + Nachrichten-Range + `main` nur aus `sammel` + Syntaxcheck. Aktivierung `npm run hooks:install` (kein `prepare`).

## 5. CI, Release und Cache-Job

`.github/workflows/ci.yml` läuft auf Push (`main`, `sammel`), Pull Requests und `workflow_dispatch`; Push-Läufe auf `sammel` werden nicht abgebrochen, nur PR-Läufe dürfen sich ersetzen. Kein `|| true`, kein `continue-on-error`, kein Browser-/E2E-Job.

- **quick:** Matrix `ubuntu-latest` und `windows-latest` mit denselben Schritten: `npm ci`, `npm run test:fast` mit `FACTORY_TEST_CACHE_FILE=tests/.cache/test-cache.json`, Upload des Cache-Teils (`include-hidden-files: true`, `if-no-files-found: error`), `gate:migration`, `gate:loc`, `gate:catalog`, `gate:errors`, `build:ui`.
- **hard:** einmal auf `ubuntu-latest` mit `node tests/run.mjs --tier hard` und Cache-Datei; lädt den Cache-Teil `test-cache-linux-hard` mit demselben Upload-Schutz hoch.
- **mutation:** `needs: [quick, hard]`, 8 Shards `--shard i/8 --report reports/shard-i.json`, Upload der Reports; **aggregate:** `needs: mutation`, prüft alle Shards mit `mutation-aggregate.mjs`.
- **cache:** `needs: [quick, hard, mutation, aggregate]` und `if` verlangt ausdrücklich `push` auf `refs/heads/sammel` sowie `success` aller vier Jobs. Lädt die Cache-Teile als Artefakte, führt sie mit `--from-dir cache-parts --expect test-cache-ubuntu-latest,test-cache-windows-latest,test-cache-linux-hard` plattform- und tiergetrennt über `devtools/tools/merge-test-cache.mjs` zusammen (fehlende, leere oder unvollständige Teile sind rot), schreibt eine gate-konforme Nachricht (`[skip ci]` im Rumpf), prüft sie mit `message-gate.mjs`, committet nur bei Änderung und pusht mit Rebase-Retry (3 Versuche). Das ist die einzige Bot-Ausnahme; sie schreibt nie auf `main`.
- **Release-Regel:** Zielbild ist, dass `sammel` und `main` denselben Workflow fahren und `main` ausschließlich freigegebene, grüne Stände aus `sammel` per Merge bekommt. Nutzerentscheidung 20.12.2026: Bis die Migration abgeschlossen ist, bleibt `main` bewusst der alte Stand; Release-Merges sind bis dahin zurückgestellt. Keine direkten Feature-Commits auf `main`, kein Force-Push.
- **Watcher:** `.github/workflows/watch.yml` auf `main` reagiert auf `workflow_run` des Gate-Workflows für Push-Läufe auf `sammel`/`main`, öffnet bei `failure`/`timed_out` ein Issue, kommentiert bei Wiederholung und schließt bei `success`.

## 6. Windows/Linux-Parität

Windows ist die lokale Umgebung, Linux die Cloud; beide müssen dieselben Skripte gleich ausführen. Abgesichert durch: `.gitattributes` (`* text=auto eol=lf`, Binärformate markiert), `.node-version` (Node 24), CI-Matrix Ubuntu/Windows mit identischen Schritten, CRLF-Normalisierung im Mutations-Gate und bei Doku-Vergleichen, Junction statt Symlink für Verzeichnisse unter Windows, echte Host-Roots in Pfadtests, SQLite-Handles werden bei Schemafehlern geschlossen, Temp-Pfade über `os.tmpdir()`, Runner-Tests mit `--tests-dir` und explizitem `--cache-file`. Neue Werkzeuge dürfen keine POSIX-only-Annahmen in gemeinsamen Skripten einführen; plattformspezifische Shell nur in Läufen, die der jeweilige Runner garantiert (der Cache-Job ist Ubuntu-only, die schnelle Linie läuft auf beiden). **Bekanntes Windows-Risiko:** `.node-version` pinnt Node 24.15.0; genau diese Version trägt einen libuv-Stackcookie-Bug in `uv__tcp_connect` (`RtlGetVersion`, Exit 0xC0000409, ab Node 24.16.0 behoben), der bei vielen lokalen HTTP-Verbindungen wie in `tests/api/workspaces.test.mjs` sporadisch nativ abstürzen kann. Der Cache-Schlüssel hängt nur am Node-Major, ein Pin-Wechsel auf ≥ 24.16.0 bleibt also cachekompatibel.

## 7. Belege und Audit

Aktuelle Zahlen stehen ausschließlich in den Markern oben und in `docs/TESTKATALOG.md`; `npm run docs:write` erzeugt sie. Beobachtete lokale Läufe (Linux) werden im [Testlinien-Audit](AUDIT_TESTLINIE.md) mit Datum und Messwerten geführt; ein Windows- oder CI-Lauf gilt erst nach Beobachtung als belegt. Browser- und E2E-Tests werden manuell in eigenen Umgebungsmöglichkeiten ohne vordefinierte Skripte ausgeführt.
