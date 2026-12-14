# 08 — GitLab-Gate und lokale Kurzlinie

Stand: 2026-12-13. Ziel: Ein Merge Request prüft nur die Bereiche, die er
anfasst. Ein voller Lauf bleibt dort, wo er hingehört: auf dem Default-Branch.

## 1. Ablauf der Pipeline

`trigger:` ist keine zweite Pipeline-Datei zum Pflegen. `plan` liest den Diff
und schreibt `scope.yml`; `scope` startet genau diese Jobs.

| Stage | Job | Wann | Was |
| --- | --- | --- | --- |
| plan | `plan` | MR, web | `node factory/tools/ci-plan.mjs --out scope.yml` |
| test | `scope` | MR, web | Child-Pipeline, ein Job je betroffenem Bereich |
| gate | `gate` | Default-Branch | `npm run test:native` (die Standardlinie) |
| gate | `separated` | Default-Branch | `npm run test:separated` (Mission, Delegation, Progression, Release lokal, poolKeys) |

`gate` und `separated` laufen parallel. Zusammen sind sie der Lauf, den
`verify.mjs` als `gate+separated` ausweist. Ein Push auf einen Neben-Branch
ohne MR startet nichts; `Run pipeline` (web) geht jederzeit.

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
`CI_MERGE_REQUEST_DIFF_BASE_SHA`, `CI_MERGE_REQUEST_TARGET_BRANCH_SHA`,
`CI_COMMIT_BEFORE_SHA` (Null-SHA wird übersprungen), `origin/main`, `HEAD~1`.
Neue, noch nicht hinzugefügte Dateien zählen mit (`git ls-files --others`).

Ein Pfad ohne Bereich ist ein benannter Abbruch, kein „dann eben alles“.
Doku und Inventar haben einen eigenen Bereich (`docs` → `baselineGate`), damit
ein Doku-Commit nicht ohne Gate 0 durchläuft.

## 3. Browser

`ui` und `release` enthalten Suiten mit `requires: 'chromium'`. Fehlt der
Browser, ist das laut `runner-gate.mjs` ein **Fehler**, kein Skip. Diese Jobs
installieren Chromium aus dem Lockfile (`npx --no-install playwright-core
install --with-deps chromium`); `factory/test/browser-pin.json` und die
Installation kommen so aus derselben Version. Alle Jobs laufen auf Node 26
(`node:sqlite`), auch das Gate. Das Playwright-Image bringt eine aeltere
Node-Version und scheitert an `engines`. Die genauen Images stehen in
`.gitlab-ci.yml` — hier nicht doppelt.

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
