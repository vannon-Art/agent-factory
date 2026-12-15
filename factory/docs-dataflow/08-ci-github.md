# 08 — GitHub-Gate und lokale Kurzlinie

Stand: 2026-12-15. Ziel: Ein Pull Request prüft nur die Bereiche, die er
anfasst. Ein voller Lauf bleibt dort, wo er hingehört: auf dem Default-Branch.
Die GitHub-CI (`.github/workflows/ci.yml`) ist die einzige Wahrheit; die
frühere GitLab-Pipeline (Node 26) ist entfernt.

## 1. Ablauf der Pipeline

`plan` liest den Diff und schreibt die Matrix (`scope.json`); `scope` fährt
genau diese Matrix-Zeilen. Die volle Kette (`gate`, `separated`, Benchmarks,
UI, Version) läuft daneben auf `main` und in jedem Pull Request.

| Job | Wann | Was |
| --- | --- | --- |
| `plan` | PR, Push auf `main`, manuell | `node factory/tools/ci-plan.mjs --out scope.json` |
| `scope` | PR, Push auf `main`, manuell | Matrix, ein Job je betroffenem Bereich |
| `gate` | PR, Push auf `main` | `npm run test:full` (gate-probe, model-health, cast, verify) |
| `separated` | PR, Push auf `main` | `npm run test:separated` (Mission, Delegation, Progression, Release lokal, poolKeys) |

`gate` und `separated` laufen parallel. Zusammen sind sie der Lauf, den
`verify.mjs` als `gate+separated` ausweist.

## 2. Wer entscheidet, welche Suiten laufen

Eine Wahrheit: `factory/test/scope.mjs` (Pfad → Bereich → Suiten). Der Planer
liest sie, eine YAML-Liste mit Pfaden gibt es nicht.

- **Direkter Bereich** ist der Standard. `factory/lib/router.mjs` → `router`.
- **`--dependents`** nimmt zusätzlich den Import-Graph. Eine Router-Änderung
  wurde damit zu 83 Suiten in 8 Bereichen; für ein MR-Gate ist das kein
  Geschwindigkeitsgewinn, sondern ein Vollauf mit Umweg.
- **`--fast`** (Default im Planer) schneidet auf die Suiten, die auch das Gate
  fährt. `--full` fährt alle Suiten des Bereichs.

Basis der Änderungen, in dieser Reihenfolge: `--base`,
`origin/<GITHUB_BASE_REF>` (PR-Zielzweig), `github.event.before`
(Null-SHA wird übersprungen), `origin/main`, `HEAD~1`.
Neue, noch nicht hinzugefügte Dateien zählen mit (`git ls-files --others`).

Ein Pfad ohne Bereich ist ein benannter Abbruch, kein „dann eben alles“.
Doku und Inventar haben einen eigenen Bereich (`docs` → `baselineGate`), damit
ein Doku-Commit nicht ohne Gate 0 durchläuft.

## 3. Browser

`ui` und `release` enthalten Suiten mit `requires: 'chromium'`. Fehlt der
Browser, ist das laut `runner-gate.mjs` ein **Fehler**, kein Skip. Diese Jobs
installieren Chromium aus dem Lockfile (`npx --no-install playwright-core
install --with-deps chromium`); `factory/test/browser-pin.json` und die
Installation kommen so aus derselben Version. Alle Jobs laufen auf Node 24
(`engines >=24.15.0`, `node:sqlite`), auch das Gate. Die Node-Version steht
im Workflow (`node-version: '24'`) und im Planer (`NODE_VERSION`) — hier
nicht doppelt.

## 4. Lokal

| Befehl | Was | Dauer (gemessen) |
| --- | --- | --- |
| `npm test` | Arbeitskopie gegen `HEAD`, sonst letzter Commit; nur schnelle Suiten | ~10–20 s je nach Bereich |
| `npm run test:scope -- --scope <bereich>` | ein Bereich, alle Suiten | Bereichsabhängig |
| `npm run test:docs` | Gate 0 (Inventar, Pfade, DB-Integrität) | ~1 s |
| `npm run test:full` | das volle Gate plus die Vorprüfungen | ~1–2 min |
| `npm run test:separated` | der separierte Block allein | ~9,5 min (Summe der estMs) |
| `node factory/tools/ci-plan.mjs --base origin/main` | zeigt die Jobs, die die CI fahren würde | <1 s |

Der Pre-Push-Hook (`.githooks/pre-push`) fährt dieselbe Kurzlinie: Merge-Base
gegen `origin/main` (ohne Remote: `HEAD~1`), Bereichslauf, `--fast`.

## 5. Grenzen

- **Remote:** `origin` zeigt auf das private GitLab-Projekt; den aktuellen
  Pfad nennt `git remote -v`. Ein Push auf `main` startet `gate` und danach
  `separated`; ein Merge Request startet den Bereichsplan. Der Planer nutzt
  `origin/main` als Fallback.
- **`uiBundleFresh` bleibt rot**, solange der eingecheckte UI-Stand nicht zum
  gebauten Bundle passt. Der Bereich gehoert dem UI-Stream; ohne `build:ui` im
  Runtime-Bereich ist das kein CI-Fehler, den dieser Lauf beheben darf.
- **Keine echten Provider.** Bereichsläufe nutzen lokale Stubs
  (`provider-env.mjs`), nie Ambient-Keys.
- **Kein Release.** `mission.release_ready` bleibt rot, solange kein
  Release-Snapshot freigegeben ist; das ist eine Eigenschaft des Baums, keine
  CI-Lücke.
- Der `npm`-Cache (`.npm/`) ist ein CI-Cache, kein Baum-Inhalt.
