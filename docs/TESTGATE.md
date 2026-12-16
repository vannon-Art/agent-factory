# Testgate — Runner, Pflichtfaelle, Mutationen, LOC-Cap, Nachrichten

Stand: 16.12.2026, Branch `sammel`, nach Batch 1. Alle Befehle sind lokal ausgefuehrt; Ergebnisse stehen am Ende.

## 1. Test-Runner: `npm test` = `node tests/run.mjs`

- **Discovery:** alle `tests/**/*.test.mjs`, ohne `tests/meta/fixtures/**`. `--scope core` (mehrfach erlaubt) filtert nach Pfadsegment; `--json` liefert maschinenlesbare Ausgabe; `--timeout <ms>` setzt das Zeitlimit je Datei (Default 30 s); `--tests-dir <dir>` fuer Fixtures.
- **Isolation:** Jede Testdatei laeuft in einem eigenen Kindprozess (`tests/helpers/run-file.mjs`). Ein Haenger wird per Timeout beendet und als FAIL gezaehlt.
- **Test-API** (`tests/helpers/harness.mjs`): `test(id, fn)`, `eq(actual, expected, message?)`, `ok`, `notOk`, `includes`, `throws(fn, pattern?)`, `rejects(promise, pattern?)`, `match(text, regex, message?)`. Faelle duerfen synchron oder asynchron sein.
- **Pflichtfall:** Jede Testdatei exportiert `export const required = ['scope.modul.fall', ...]` (nicht leer). Jede required-ID muss im selben Lauf registriert sein.
- **Kein Skip:** Es gibt keinen Skip-Mechanismus und kein `|| true` im CI.

### Was den Lauf rot macht (Exit != 0)
- mindestens eine scheiternde Assertion oder ein geworfener Fehler,
- Importfehler einer Testdatei,
- 0 registrierte Faelle in einer Datei,
- `required` fehlt, ist kein Array oder leer,
- eine required-ID ist nicht registriert,
- doppelte Fall-ID innerhalb einer Datei,
- Timeout einer Datei,
- 0 gefundene Testdateien (auch bei `--scope` ohne Treffer),
- fehlende Tests sind rot, nie still gruen.

Ausgabe: `PASS <id>`, `FAIL <id> — Grund`, Summenzeile `tests: N Dateien, N Faelle, ...`, `GATE gruen` oder `GATE fail: ...`.

## 2. Mutations-Gate: `npm run gate:mutation` = `node devtools/gates/mutation-gate.mjs`

- **Manifeste:** `tests/mutation/*.json` (aktuell `core.json` 16, `keys.json` 14, `skills.json` 14, `delivery.json` 11 = 55 Mutanten).
- **Format:**
  ```json
  { "mutants": [
    { "id": "core.status.exit_map", "file": "factory/core/status.mjs",
      "find": "exakte einmalige Zeichenkette", "replace": "Ersatz", "scope": "core" }
  ] }
  ```
- **Ablauf:** Der Gate kopiert den Projektbaum (ohne `.git`, `node_modules`, `.freebuff`, `artifacts`, `docs`, `.env`, `factory/ui`, `factory/ui-dist`, `factory/data|state|secrets|workspaces`) in ein Temp-Verzeichnis, verlinkt `node_modules`, prueft je Mutant, dass `find` in der Zieldatei genau einmal vorkommt, ersetzt es und ruft `node tests/run.mjs --scope <scope>`.
- **Rot** bei: ueberlebendem Mutanten (Suite bleibt gruen), ungueltigem Mutanten (`find` fehlt oder mehrdeutig), Pfadausbruch, fehlenden Manifesten (0 Mutanten = rot).
- `--only <substr>` filtert Mutanten-IDs; `--self-test` prueft mit eingebautem Fixture vier Faelle: getoetet gruen, ueberlebender Mutant rot, ungueltiger Mutant rot, Pfadausbruch rot.
- **Regel bei ueberlebendem Mutanten:** Test schaerfen (isolierten Fall ergaenzen), nicht Mutant entfernen. In Batch 1 waren zwei Delivery-Mutanten zuerst ueberlebend, weil Tests nur ueber einen Zweitfehler rot wurden; nach Praezisierung 55/55 getoetet.

## 3. LOC-Cap-Gate: `npm run gate:loc` = `node devtools/gates/loc-cap.mjs`

- **Grenzen:** Produktdateien unter `factory/` (`.mjs`, `.js`, `.jsx`, `.css`, ohne `ui-dist`, `data`, `state`, `secrets`) hoechstens **300** Zeilen; `devtools/` und `tests/` hoechstens **400** Zeilen.
- **Legacy-Ratchet:** `devtools/legacy-loc.json` friert 65 bestehende Legacy-Dateien ueber 300 Zeilen mit ihrer Zeilenzahl ein. Sie duerfen schrumpfen, nicht wachsen. Geloeschte Eintraege sind erlaubt. Jede nicht gelistete Datei ueber 300 ist rot.
- `--write` schreibt die Legacy-Liste nur bei Schrumpfung fort und verweigert jeden Zuwachs oder neue Monster (Exit 1).
- `--self-test` beweist 8 Faelle (Wachstum rot, neues Monster rot, 300 gruen, Schrumpfen gruen, geloeschtes Legacy gruen, ungelistetes Legacy rot, 400 Werkzeug gruen, 401 rot).

## 4. Nachrichten- und Commit-Gate

- **`devtools/gates/message-gate.mjs`** (`.githooks/commit-msg`): Kopf ist ein vollstaendiger Satz (Grossbuchstabe, mindestens 3 Woerter, Satzzeichen, max. 72 Zeichen; keine Prefixe wie `feat:`/`fix:`). Danach genau eine Leerzeile. Rumpf: mindestens 100 Woerter, Zeilen unter 100 Zeichen (Links ausgenommen), jeder Absatz ein vollstaendiger Satz, Bildsprache („wie ein …“, „bildlich …“, „als ob“), keine Trailer (`Generated with`, `Co-Authored-By`). Merge-Koepfe verlangen das Dev-Tagebuch (Schritte mit Hash/Kopf/Body, Begruendung, Dateiliste). Modi: `--file`, `--message`, `--stdin`, `--pr`, `--range base..head`, `--diary <merge> <branch>`.
- **`devtools/gates/commit-gate.mjs`** (`.githooks/pre-commit`, `--normalize`): offene Eskalationen blockieren den Commit. Importiert aktuell noch `factory/lib/domain/escalation.mjs` (Legacy) — muss beim Umbau der Eskalations-Domaene entkoppelt werden.
- **`.githooks/pre-push`**: Commit-Gate, liest gepushte Refs von stdin, verweigert Push nach `main` von einem anderen Zweig als `sammel`, prueft das Nachrichten-Gate ueber den Push-Bereich und `node --check` fuer geaenderte `.mjs/.js`.
- **Aktivierung:** `npm run hooks:install` setzt lokal `core.hooksPath=.githooks`, ueberschreibt keine fremde Einstellung und bricht `npm ci` nie ab.

## 5. Git-Flow und CI

- **`devtools/flow/git-flow.mjs`** (`npm run flow:*`): `fetch`, `start` (sammel als HEAD, auf main-Basis), `close` (Themenzweig nach sammel mergen, Dev-Tagebuch automatisch), `status`. Kein Force.
- **`.github/workflows/ci.yml`**: Trigger push auf `main`/`sammel`, Pull Requests, `workflow_dispatch`; Job `gate` auf Node 24: `npm ci`, `npm test`, `npm run gate:loc`, `npm run gate:mutation`; Timeout 20 min; keine Lockerung, kein Skip.

## 6. Beobachtete Ergebnisse (16.12.2026, Batch 1)

| Befehl | Ergebnis |
|---|---|
| `node tests/run.mjs` | Exit 0 — 16 Dateien, 180 Faelle, 180 bestanden, 0 gescheitert, `GATE gruen` |
| `node devtools/gates/mutation-gate.mjs` | Exit 0 — 55/55 Mutanten getoetet |
| `node devtools/gates/mutation-gate.mjs --self-test` | Exit 0 — Selbsttest 4 Faelle |
| `node devtools/gates/loc-cap.mjs` | Exit 0 — 435 Produktdateien, 38 Werkzeug-/Testdateien, 65 Legacy-Eintraege |
| `node devtools/gates/loc-cap.mjs --self-test` | Exit 0 — Selbsttest 8 Faelle |
| `node devtools/gates/commit-gate.mjs` | Exit 0 — keine offene Eskalation |
| `node devtools/gates/message-gate.mjs` | kaputte Nachricht Exit 1, gueltige Satz-Nachricht Exit 0 |

Nicht nachgewiesen: ein Branch-Schutz auf GitHub, ein CI-Lauf nach dem Push (folgt mit dem Push), Browser- oder Live-Provider-Laeufe.
