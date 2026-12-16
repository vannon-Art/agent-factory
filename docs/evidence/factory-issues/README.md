# Factory-Issue-Belege

Diese Belege stammen aus autonomen Editor-Läufen der Agent Factory auf
gepinnten Klonen öffentlicher Fremd-Repositories. Jeder Lauf startete mit
einer frischen Factory-DB (`freshDb: true`) und im Debug-Modus
(`FACTORY_DEBUG=1`, eigener Debug-Port). Der Lauf-Harness liegt unter
`factory/test/.task-runs/` und ist nicht Teil des Commits; die Belege sind die
JSON-Dateien mit Job, Trace und Abnahme sowie die extrahierten Patch-Dateien.

Basis-HEAD der drei aktuellen Discovery-Läufe:
`a097be163db162edd03750cd790f6199208d8045` auf `sammel`. Frühere Läufe
bleiben in der `attempts`-Liste der JSON-Dateien erhalten; der Live-Lauf zu
agent-cost-replay#1 ist weiterhin die dokumentierte Ausnahme.

## Ergebnis

| Stufe | Issue | Lauf | Job | Zustand | Patch | Testabnahme | Trace |
| --- | --- | --- | --- | --- | --- | --- | --- |
| easy | [RobinBeraud/hermes-skills #42](https://github.com/RobinBeraud/hermes-skills/issues/42), offen | r9 | `job-mxpnmw00-bc738d` | `complete`, Exit 0 | `hermes-skills-42.patch`, 5625 B, SHA256 `9f91c8c31cd06b9b6306ee68f54f65e41b3e910de45dc453f808aa350cf62fb8` | `python3 -m unittest discover -s tests -v`: 53 Tests, 5 Skips, Exit 0 | 138 Events |
| mid | [cartiq-ai/cartiq-crawler #12](https://github.com/cartiq-ai/cartiq-crawler/issues/12), upstream geschlossen seit 15.12.2026 | r9 | `job-mxpnoi34-72bd7e` | `complete`, Exit 0 | `cartiq-crawler-12.patch`, 8653 B, SHA256 `7b599b50da5f24158f2b58251c1f021ead7f6e1529ef2ad781370ab523ada218` | `.venv/bin/python -m pytest -q`: 52 Tests, Exit 0 | 403 Events |
| hard | [nakita628/wakusei #81](https://github.com/nakita628/wakusei/issues/81), historisch geschlossen (Upstream-Fix PR #86) | r10 | `job-mxpo7qsn-83cb3b` | `complete`, Exit 0 | `wakusei-81.patch`, 4922 B, SHA256 `dfe1f1fc5ac04718c38223f2f7854f8b5e7153b969d67a165494272d98952f16` | `corepack pnpm --filter wakusei test`: 18 Dateien, 301 Tests, Exit 0 | 141 Events |
| mid | [sonnypyo/agent-cost-replay #1](https://github.com/sonnypyo/agent-cost-replay/issues/1), offen | gen3 (Kette) | `job-mxp5w1op-d5a398` | `complete`, Exit 0 | `agent-cost-replay-1.patch`, 4578 B, SHA256 `0e87cdb166b4bc0b8a47d71c28c3b71093255817d47c24277199a4798465f20b` | `npm test` (frischer Klon, LF): 25 Tests, Exit 0; Demo: Fresh −0.0476, Cache-Read +0.036 | 219 Events |

Der Lauf zu agent-cost-replay#1 ist die Ausnahme in dieser Liste: Er lief
gegen den normalen Live-Daemon (keine frische DB, kein Debug-Port) über die
repo-Bindung eines einzelnen `POST /api/jobs`. Die Kette umfasst drei
Generationen: Generation 1 scheiterte am Lesezugriff in den Klon,
Generation 2 am Werkzeugbudget nach erneuter Volllektüre, Generation 3
setzte das Board des Vorgängers direkt um. Die dabei in der Factory
behobenen Ursachen stehen in der JSON-Datei unter `blockersFixed`; jede
wurde als eigener Commit über `sammel` ausgeliefert, bevor die nächste
Generation startete. Eingegriffen wurde während der Kette nur an der
Factory, nie an den Zieldateien des Fremd-Repos.

Die JSON-Dateien enthalten zusätzlich `baseCommit`, `factoryHead`,
`factoryBranch`, `freshDb`, `debugMode`, `debugPort`, `factoryDb`, `job`,
`traceEvents`, `traceTypes`, `changedFiles`, `patchSha256`, `patchBytes`,
`testCommand`, `testExit`, `testOutputTail`, `taskText`, `taskSha256`,
`taskHasIssueReference`, `discovery`, `discoveryCount` und `issueUrl` sowie
`issueState` als Verifikationsziel. Die Patch-Dateien sind nicht leer; der
Finalizer wendet jede Patch-Datei auf einen frischen Klon am jeweiligen
Basis-Commit an und führt dort die Repo-Tests aus.

## Discovery-Nachweis

Die drei aktuellen JSON-Dateien belegen die Issue-Suche direkt:
`taskHasIssueReference: false`, `taskText` enthält keine Issue-URL und keine
Issue-Nummer, `discovery.required` ist `true`, und `discovery.events[]`
enthält `github.issues.listed` mit `repo`, `state`, `query`, `count`,
`numbers` sowie `github.issue.selected` mit `repo`, `number`, `title`, `url`,
`state` und `labels`. `discoveryCount` nennt die Zahl der Discovery-Events,
`discovery.selectedIssue` wiederholt das Auswahl-Event.

- **easy:** `github.issues.listed` mit `repo=RobinBeraud/hermes-skills`,
  `state=open`, `query="unit tests"`, `count=1`, `numbers=[42]`; danach
  `github.issue.selected` mit `number=42`, `state=open`,
  `url=https://github.com/RobinBeraud/hermes-skills/issues/42`.
- **mid:** Die offenen Suchen lieferten zunächst 0 Treffer oder nur #26.
  `github.issues.listed` mit `state=all`, `query="rate limiter"` lieferte
  `count=2`, `numbers=[26,12]`, danach `query="bucket"` `count=1`,
  `numbers=[12]`; `github.issue.selected` wählte #12 im Zustand `closed`
  (upstream am 15.12.2026 um 23:26 UTC geschlossen).
- **hard:** `github.issues.listed` mit `state=all`,
  `query="regenerating handler stub"`, `count=2`, `numbers=[88,81]`;
  `github.issue.selected` wählte #81 im Zustand `closed` (historisch, der
  gepinnte Basis-Commit liegt vor dem Upstream-Fix PR #86).

Der Finalizer prüft genau diese Felder und bricht ab, wenn der Startauftrag
doch eine Issue-Referenz enthält, `github.issues.listed` oder
`github.issue.selected` fehlt oder die Auswahl nicht zum Verifikationsziel
passt.

## Issue-Bezug

- **easy:** `tests/test_csv_insights.py` testet das reale Skript
  `data-analysis/csv-quick-insights/scripts/csv_insights.py` in drei Fällen:
  normale CSV-Analyse, leere Datei und reine Kopfzeile. Keine
  Produktionslogik geändert.
- **mid:** `app/services/rate_limiter.py` speichert den Initial-Bucket mit
  `json.dumps` statt `str()` und dokumentiert die Entscheidung, dass der erste
  Request kein Token verbraucht. `tests/test_rate_limiter.py` deckt ersten und
  zweiten Aufruf, Erschöpfung, Refill über `monkeypatch` von `time.time` sowie
  `get_throttle_guidance` für leeren und fast leeren Bucket ab. Der Editor
  konnte den letzten Testlauf im Job nicht abschließen, weil die Shell-Sperre
  den Systempfad `/usr/bin/python3.12` ablehnte; der Finalizer hat den Patch
  im frischen Klon angewandt und dort 52 Tests grün ausgeführt.
- **hard:** `packages/wakusei/src/merge/index.ts` erhält Expression-Arrow- und
  Named-Handler-Argumente beim Regenerieren; nur erkennbare leere Stubs werden
  ersetzt, der zweite Lauf ist idempotent. Zwei Regressionstests in
  `packages/wakusei/src/merge/index.test.ts` belegen beide Formen. Das Issue
  wurde upstream durch PR #86 geschlossen; der gepinnte Basis-Commit
  `f6b94072c191e893f35457ef3806dc28006d35ac` liegt davor und das Issue enthielt
  eine Reproduktion. Der Beleg weist den historischen Issue-Stand aus.

## Fehlversuche und Reparaturen

Die JSON-Dateien enthalten die vollständige `attempts`-Liste. Wesentliche
Fehlversuche und ihre Ursachen:

- **easy r1:** Testfehler, weil ein `CompletedProcess` wie ein String
  behandelt wurde; der Test wurde auf `.stdout`/`.stderr` umgestellt.
- **easy r2:** Exit 96 (`partial`) ohne belastbaren Eingang; der Auftrag wurde
  auf eine klare Testdatei und echte Skriptfälle zugeschnitten.
- **mid r1:** Exit 88, kein Diff; der Auftrag verlangte zuerst eine
  Entscheidung ohne Schreibbeleg.
- **mid r2:** Exit 95, blockierte Schreibaufrufe auf Contract-Dateien; die
  Prompt-Regeln verbieten Hilfsdateien und verlangen den Contract als Text.
- **mid r4:** Testfehler; die Testdatei wurde erst nach dem letzten Lauf
  korrigiert.
- **mid r6:** Exit 95, obwohl beide Dateien geschrieben waren und 51 Tests
  grün liefen. Die Runtime zählte drei fehlgeschlagene `replace_in_file`-
  Aufrufe (`oldString` nicht gefunden bzw. mehrdeutig) als vom Guard
  blockierte Schreibaufrufe. Das ist ein Eingabefehler des Modells, keine
  Sperre. `blockedWritesOf` ignoriert diese Editierfehler jetzt; echte
  Guard-Ablehnungen (`blockiert`, `gesperrt`, `nicht freigegeben`) bleiben
  gezählt. Regressionstest: `result.trace_ignores_edit_input_errors`.
- **hard r1:** Lauf lief in den Timeout; der Auftrag wurde auf wenige
  Tool-Runden und die zwei Handler-Formen begrenzt.
- **hard r2:** Testfehler; die Merge-Erwartung wurde am tatsächlichen
  Parser-Offset ausgerichtet.
- **hard r3:** Exit 95 wegen eines nicht mehr vorhandenen `oldString`; die
  Prompt-Regel „vor jeder Ersetzung neu lesen“ wurde verschärft.
- **hard r9:** `blocked`, Exit 96. Das Modell entfernte beim großflächigen
  Umbau `extractCustomization` und `hasUserCode`, ließ die Datei
  nicht kompilierbar und meldete selbst `blocked`; die Factory hat den
  Vertrag korrekt abgelehnt, es gab keinen False Positive. Zwischen den
  Läufen wurde der Auftrag auf chirurgische Edits, Tests nach jeder Änderung
  und höchstens 12 Tool-Runden geschärft und das größere super-vl-Modell
  gewählt; r10 lief danach `complete` mit Exit 0.

## Debug- und Vorschau-Prüfung

Die Debug-Fehler aus dem laufenden Betrieb sind an der Ursache behoben:

- `factory/lib/debug-status.mjs` erkennt jetzt die `.git`-Datei eines
  Worktrees, `commondir` und `hooksPath` im gemeinsamen Git-Verzeichnis.
- `factory/server/debug.mjs` beendet offene SSE-Verbindungen beim Schließen
  (`closeAllConnections`), damit der Debug-Server den Shutdown nicht blockiert.
- `factory/server.mjs` setzt bei `SIGTERM`/`SIGINT` einen harten
  1500-ms-Exit-Timer vor die asynchronen Aufräumarbeiten.
- `factory/server/debug-page.mjs` liefert einen Data-URI-Favicon-Link, damit
  `/debug` keine 404-Anfrage mehr erzeugt.

Die Vorschau wurde am 16.12.2026 auf dem Discovery-Stand erneut manuell im
Browser geöffnet. App und `/debug` zeigten keine Console- oder HTTP-Fehler;
der Debug-Snapshot meldete `issues: []` und keine
Plausibilitäts-Auffälligkeiten. Screenshots:
`artifacts/preview/current.png` und `artifacts/preview/debug.png`.

## Prüfbefehle

```bash
node factory/test/result-evidence.mjs
node factory/test/debug-interface.mjs
npm test
node factory/test/baseline-gate.mjs
node factory/test/loc-limit.mjs
```

Die Patch-Dateien lassen sich zusätzlich mit `git apply --check` gegen den
jeweiligen `baseCommit` prüfen; der Finalizer hat diese Anwendung bereits
ausgeführt und die Tests im frischen Klon bestanden.
