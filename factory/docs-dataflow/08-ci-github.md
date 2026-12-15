# 08 — GitHub-Gate und lokale Kurzlinie

Stand: 2026-12-15. Ziel: Ein Pull Request prüft die Bereiche, die er anfasst; die volle Kette läuft zusätzlich auf `main` und in jedem Pull Request. Die GitHub-CI (`.github/workflows/ci.yml`) ist die maßgebliche Pipeline. Die frühere GitLab-Pipeline ist entfernt.

## 1. Ablauf der Pipeline

`plan` liest den Diff und schreibt die Matrix (`scope.json`); `scope` fährt genau diese Matrix-Zeilen. Die festen Jobs laufen daneben.

| Job | Wann | Was |
|---|---|---|
| `plan` | PR, Push auf `main`, manuell | `node factory/tools/ci-plan.mjs --out scope.json` |
| `scope` | PR, Push auf `main`, manuell | Matrix, ein Job je betroffenem Bereich; Chromium nur bei Browser-Bereichen |
| `gate` | PR, Push auf `main` | Gate 0 (`test:docs`), Nachrichten-Gate über den Commit-Bereich, volle Kette (`test:full`) |
| `separated` | PR, Push auf `main` | `npm run test:separated` (Mission, Delegation, Progression, Release lokal, poolKeys) |
| `benchmarks` | PR, Push auf `main` | `bench:metric`, `test:benchmark`, `test:scheduler` |
| `ui` | PR, Push auf `main` | `build:ui`, `test:ui`, `test:mockup`; Messbericht als Artefakt |
| `version` | PR, Push auf `main` | `version:check` gegen die Basis; kein Bump, kein Push |
| `experimental` | nur `workflow_dispatch` mit `vars.FACTORY_LIVE_BENCH == '1'` | Live-Benchmark und Harness mit Schlüsseln; `continue-on-error` und Etikett `bench-live` |

`gate` und `separated` laufen parallel. Zusammen sind sie der Lauf, den `verify.mjs` als `gate+separated` ausweist. Warnungen sind nur beim Live-Job vorgesehen; die Liste steht in `factory/shared/gate-policy.mjs` und `docs/GATE-POLICY.md`.

## 2. Wer entscheidet, welche Suiten laufen

Eine Wahrheit: `factory/test/scope.mjs` (Pfad → Bereich → Suiten). Der Planer liest sie; eine YAML-Liste mit Pfaden gibt es nicht.

- **Direkter Bereich** ist der Standard: `factory/lib/router.mjs` → `router`.
- **`--dependents`** nimmt zusätzlich den Import-Graph. Für das PR-Gate ist der direkte Bereich der Standard; der Import-Graph bleibt ein ausdrücklicher Zusatz.
- **`--fast`** (Default im Planer) schneidet auf die Suiten, die auch das Gate fährt. `--full` fährt alle Suiten des Bereichs.

Basis der Änderungen, in dieser Reihenfolge: `--base`, `origin/<GITHUB_BASE_REF>` (PR-Zielzweig), `github.event.before` (Null-SHA wird übersprungen), `origin/main`, `HEAD~1`. Neue, noch nicht hinzugefügte Dateien zählen mit (`git ls-files --others`).

Ein Pfad ohne Bereich ist ein benannter Abbruch, kein „dann eben alles“. Doku, Inventar, Root-Dokumente wie `ROADMAP.md` und Repo-Skills unter `.github/skills/` haben den Bereich `docs` → `baselineGate`, damit ein Doku-Commit nicht ohne Gate 0 durchläuft. Für neue Root-Dokumente oder Prozesspfade wird der Bereich in `scope.mjs` ergänzt.

## 3. Browser und Node

UI- und Release-Suiten mit `requires: 'chromium'` brauchen einen echten Browser. Fehlt er, ist das laut `runner-gate.mjs` ein Fehler, kein Skip. Die Jobs installieren Chromium aus dem Lockfile (`npx --no-install playwright-core install --with-deps chromium`); `factory/test/browser-pin.json` und die Installation kommen so aus derselben Version. Alle Jobs laufen auf Node 24 (`engines >=24.15.0`, `node:sqlite`). Die Node-Version steht im Workflow und im Planer (`NODE_VERSION`) — hier nicht doppelt.

## 4. Lokal

| Befehl | Was |
|---|---|
| `npm test` | Arbeitskopie gegen `HEAD`, sonst letzter Commit; nur schnelle Suiten im eigenen Bereich |
| `npm run test:scope -- --scope <bereich>` | ein Bereich, alle Suiten |
| `npm run test:docs` | Gate 0: Inventar, Pfade, Bytes, DB-Integrität |
| `npm run test:full` | das volle Gate plus die Vorprüfungen |
| `npm run test:separated` | der separierte Block allein |
| `node factory/tools/ci-plan.mjs --base origin/main` | zeigt die Jobs, die die CI fahren würde |

Der Pre-Push-Hook (`.githooks/pre-push`) fährt **keine** Bereichstests. Er prüft das Commit-Gate, das Nachrichten-Gate über den Push-Bereich, die Sammelzweig-Regel für `main` und eine Syntaxprüfung der geänderten `.mjs`/`.js`-Dateien. Die Tests laufen in der CI; lokal ruft man sie mit `npm test` oder `npm run test:full`.

## 5. Grenzen

- **Remote:** `origin` zeigt auf `https://github.com/vannon-Art/agent-factory`. Ein Push auf `main` startet die volle Kette; ein Pull Request startet zusätzlich den Bereichsplan. Der Planer nutzt `origin/main` als Fallback.
- **Kein Auto-Bundle:** `factory/ui-dist/` wird nur über den manuellen Workflow `ui-bundle.yml` aktualisiert. `uiBundleFresh` bleibt rot, solange der eingecheckte Stand nicht zum gebauten Bundle passt.
- **Keine echten Provider in den Bereichsläufen:** Sie nutzen lokale Stubs (`provider-env.mjs`), nie Ambient-Keys. Echte Schlüssel sieht nur der ausdrücklich freigegebene `experimental`-Job.
- **Kein automatischer Release:** Der Tag-Lauf prüft nur; ein Release wird über `release:thaw` und einen Merge Request geöffnet, nicht durch die Pipeline.
- Der `npm`-Cache (`.npm/`) ist ein CI-Cache, kein Baum-Inhalt.
