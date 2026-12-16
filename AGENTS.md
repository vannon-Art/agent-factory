# AGENTS.md — Factory_PreRelease (Arbeitsregeln)

## Git und Release — wichtig
- **Remote:** `origin` = `https://github.com/vannon-Art/agent-factory`; `main`
  ist der gemeinsame Stand. Das frühere GitLab-Projekt ist nicht mehr die
  Wahrheit dieses Baums.
- **`git fetch` vor und nach jedem Turn** (`npm run flow:fetch`). Es wird nie
  auf einem geratenen Stand gearbeitet: eigener Zweig, Sammelzweig und `main`
  werden gegen `origin` verglichen, vor und nach der Arbeit.
- **Ein Sammelzweig** (`sammel`, Env `FACTORY_SAMMEL_BRANCH`) ist der einzige
  primäre Sekundärzweig. Zu Beginn jedes Turns liegt er auf der aktuellen
  `main`-Basis und ist HEAD (`npm run flow:start`). Jeder Themenzweig wird nach
  dem Turn in ihn gemerged (`npm run flow:close -- --push`). **Jeder Commit
  erreicht `main` nur über `sammel`** — per Merge Request;
  `.githooks/pre-push` weist einen Push nach `main` von jedem anderen Zweig ab.
- **Nachrichten-Gate (Pflichtgate für jede Git-Operation)**
  (`.githooks/commit-msg`, `npm run gate:message`): die Kopfzeile ist ein
  vollständiger Satz — Großbuchstabe am Anfang, mindestens drei Wörter,
  Satzzeichen am Ende, höchstens 72 Zeichen. Nach dem Kopf steht genau eine
  Leerzeile, Rumpfzeilen bleiben unter 100 Zeichen (Links ausgenommen).
  **Der Rumpf hat mindestens 100 Wörter** und erklärt jede Änderung des
  Commits (was, warum, Beleg). Köpfe als Branch-Stichwort oder Prefix
  (`feat/…`, `merge/…`, `fix:`) sind verboten — der Kopf ist ein Satz,
  kein Etikett. Jeder Absatz im Rumpf ist ein vollständiger Satz
  (Großbuchstabe, Satzzeichen am Ende), und der Rumpf trägt
  Bildsprache (mindestens ein bildhafter Vergleich: „bildlich …“,
  „wie ein …“, „als ob“). Ein Merge-Kopf verlangt drei Sätze im
  Rumpf — was gesammelt wurde, welcher Gedanke dahinterstand und
  was das ändert; ein bloßes „Sammlung und Merge“ ohne diese
  Erklärung blockt das Gate. Ein PR-Body fasst alle Commits des PR in
  einem Body zusammen und nennt jeden Commit mit seiner Kopfzeile
  (`npm run gate:message:pr -- <nummer>`). **Der Merge-Body ist das
  Dev-Tagebuch in Prosa-Kurzgeschichten-Form**: Kopf „Dev-Tagebuch: …“,
  dann je Schritt „Schritt N (Hash): Kopfzeile“, der Body wörtlich, eine
  Begründung mit Warum-Wort (weil/denn/damit/darum/deshalb/sonst/ohne/um
  zu) und die Liste „Geaenderte Dateien: …“ aus `diff-tree` —
  `flow:close` baut ihn automatisch, das Gate prüft ihn mit `--diary`
  (`diaryProblem` in `factory/tools/message-gate.mjs`). Pre-Push und CI
  prüfen den Push-Bereich mit `--range`.
- **`Generated with`/`Co-Authored-By`-Trailer sind verboten** — im Kopf, im
  Rumpf, in Merge- und in PR-Nachrichten. Der Hook blockt sie ohne Ausnahme.
- Menschliche und agentische Änderungen gehen auf einen Themenzweig und werden
  über einen Merge Request geprüft. Keine Force-Pushes und keine direkten
  Arbeits-Commits auf `main`. Der automatische Versions-Bump in der CI ist eine
  eng begrenzte Ausnahme, kein allgemeines Schreibrecht. Die Version hebt nur
  ein Release (Zweig `release/*` oder Tag `rc-*`, mit CHANGELOG-Abschnitt);
  normale Merges bumpen nicht, und auf `main` darf die Version nie fallen
  (`version:check`).
- **Version ist eingefroren** (`factory/release.json`): Stand `0.0.1-alpha`,
  `thawed: false`. Solange nicht „wir pushen den release“ gilt, bleibt die Zahl
  stehen. Dieses Kommando ist der einzige Anlass für einen Bump:
  `npm run release:thaw` setzt den internen Stand auf den nächsten Patch
  (`0.0.2-alpha`) und hebt ihn bis zum nächsten Release; danach friert
  `npm run release:freeze -- <stand>` wieder ein. Zwischen Releases
  identifiziert sich ein Commit über seinen Hash, nicht über eine Version.
- Der Baum ist **historienfrei**: ein Root-Commit, Tag `rc-0.0.1-alpha`. Das
  alte Tag `v1.0.0` war falsch (dies ist ein Pre-Release, keine 1.0.0) und ist
  entfernt; die alte Historie liegt nur als lokale Sicherung
  `archive/v1.0.0-history` und wird nie gepusht.
- Hooks (`npm run hooks:install` → `.githooks/`): pre-commit = Eskalations-
  Gate (`commit-gate --normalize`); commit-msg = Nachrichten-Gate; pre-push =
  Eskalations-Gate + Sammelzweig-Regel + nur Syntaxprüfung geänderter
  `.mjs/.js`. Die echten Suiten laufen in der CI (`.github/workflows/ci.yml`);
  lokal `npm test` (Scope) bzw. `test:full` (voll).

## Workstreams (parallel)
- Es gibt zwei Workstreams: **Runtime** (Phase 3/Härtung) und **UI**
  (Phase 4 „Büro 2.0“). Dieser Ordner wird von beiden parallel bearbeitet.
- Der UI-Workstream fasst **nur** UI-Dateien an (`factory/web/`,
  `factory/ui/` inkl. `factory/ui/scheduler.js` = UI-Animationsscheduler).
  Runtime-Dateien (`factory/lib/`, `factory/server/`) gehören dem
  Runtime-Agenten. `factory/shared/` ist die gemeinsame Wahrheit beider
  Workstreams (reine Regeln, sichtbare Sätze): Änderungen dort sind
  UI-Änderungen, wenn die Oberfläche sie liest (`scope.mjs` Bereich `ui`
  führt `factory/shared/`), und Runtime-Änderungen, wenn der Daemon sie
  ausführt. Wer `shared/` anfasst, liest die Datei vorher neu und prüft
  beide Seiten — keine Seite verweigert eine notwendige `shared/`-Änderung,
  keine überschreibt still die Arbeit der anderen.
- Vor jeder Änderung an einer Datei, die der andere Workstream geändert
  haben könnte: **SHA-256 der Arbeitskopie prüfen und Datei erneut lesen**.
  Keine stillen Überschreibungen, keine gleichzeitigen Schreibzugriffe auf
  dieselbe Datei.
- Fan-out nur über Subagents: max. 4 gleichzeitig, enge Aufträge, knappe
  Rückgabe ohne lange Ergebnisse im Hauptkontext.

## Was das ist

Lokaler Agenten-Daemon (Node ≥24.15, ESM, kein Framework): ein HTTP-Prozess,
Worker-Pool (Default 3, bis 8), SQLite je Workspace via `node:sqlite`
(WAL, `synchronous=FULL`), MCP über stdio. Standardadresse
`http://127.0.0.1:7717`. Einzige Runtime-Dep ausser Node ist nichts — React 19
und Vite 8 sind nur für die UI (`factory/web/` → `factory/ui-dist/`).
Betreiber-Handbuch mit allen Details: `factory/README.md` (nicht hier
wiederholen, dort nachschlagen).

**Einstiegspunkte:** `factory/server.mjs` (Bootstrap, Auth-Gates, Routenfolge),
`factory/lib/orchestrator/` (Pump, Heartbeat, Turn-Ausführung, Wiederaufnahme),
`factory/mcp.mjs` (MCP, startet Daemon bei Bedarf mit `--ensure`),
`factory/web/main.jsx` (UI-Entry, gebaut nach `factory/ui-dist/l4-app.js`).

## Wesentliche Befehle

```bash
npm start                 # Daemon detached (--ensure), wartet auf /api/health
npm run daemon            # Daemon im Vordergrund
npm run daemon:restart    # Daemon neu starten (factory/tools/daemon-restart.mjs)
npm run mcp               # MCP-Server über stdio
npm run build:ui          # Vite-Build → factory/ui-dist (wird vom Daemon ausgeliefert)
npm run dev:ui            # Vite-Dev-Server, proxyt /api + /ui auf 127.0.0.1:7717
npm run bootstrap         # einmaliges Setup (factory/tools/bootstrap.mjs)
npm run hooks:install     # git config core.hooksPath .githooks (pre-push-Gate)
npm run assets:check      # Asset-Store-Prüfung (factory/tools/assets-check.mjs)
```

Konfiguration: `factory/config.json` (Port, Worker, Budgets) und
`factory/.env` (Vorlage `factory/.env.example`, per `.gitignore` ausgeschlossen;
Schlüssel-Reihenfolge process → data-Overlay → project → `/run/secrets/<NAME>`).
Niemals Keys loggen, tracken oder zurückgeben — sichtbar sind nur Name, Quelle,
Anzahl und `provider#key#n`.

## Architektur und Datenfluss

```
UI (factory/web/*.jsx, factory/ui/*.js)
  └─ HTTP (/api/*, SSE /api/events) ──> factory/server.mjs
        ├─ server/shared.mjs   Bindung, Token-, Host-, Origin-Gates
        ├─ server/static.mjs   liefert factory/ui-dist aus
        └─ server/routes/{system,agents,flow,github}.mjs
              └─> factory/lib/orchestrator/  (Pump/Heartbeat/Turn)
                    ├─ lib/intake.mjs + lib/intake/classify.mjs  Leiter: chat | quick | Mission (7 Stufen)
                    ├─ lib/router.mjs, lib/llm/, lib/routing*    Provider-/Modellwahl, Fallback, RPM
                    ├─ lib/db/ + stores.mjs                     SQLite-Routing (AsyncLocalStorage)
                    └─ lib/tools/, lib/github/, lib/release/   Werkzeuge, Konnektor, Releases
```

- **Persistenz:** Ein Store je Workspace. Global (`factory/data/factory.db`):
  Registry, Schlüssel-Overlay, Gilde, Events. Pro Session/Workspace:
  `factory/data/stores/<id>/factory.db` (Sessions, Jobs, Missionen,
  Eskalationen). Geroutet über `factory/lib/db/stores.mjs` (Default global);
  Altbestand migriert beim Start idempotent (`migrateWorkspaceStores`).
  Ein Schreiber: der Daemon. UI nur HTTP, MCP startet den Daemon.
  Schema/Output-Contract sind global v1 und werden nur additiv erweitert.
- **Gemeinsame Wahrheit UI↔Runtime:** reine Regeln in `factory/shared/`
  (`domain.mjs`, `ereignis-sprache.mjs` für sichtbare Sätze — nie Rohtext des
  Modells, `guild-icons.mjs`, `runtime-mode.mjs`). Runtime- und UI-Code teilen
  sich diese Dateien; `factory/shared/` gehört damit beiden Workstreams
  (Scope-Zuordnung `ui` in `factory/test/scope.mjs`, siehe Tests).
- **Rollen/Skills/Contracts:** Rollen als Textprofile in `factory/roles/*.txt`,
  Skills in `factory/skill/*.md` (+ `factory/skill/factory-daemon/`), Contracts
  in `factory/contracts/` (7 Stufen `stage-1`…`stage-7` + `output.json`),
  Providerprofile versioniert in `factory/providers/index.json`, gelernte
  Modelle/Scores im DB-Overlay (`provider_models` — Capability-Fakten und
  Scores sind getrennte Tabellen, nie vermischen).
- **Benchmarks:** `factory/bench/` (Engine/Judge/Mechanismen/Preise/Report);
  gepaarte Läufe, keine zweiten Messstände — Zahlen aus `bench/README.md` und
  `docs-dataflow/08-benchmark-metric.md`.
- **Sandbox-Pfad:** Arbeit läuft in Workspace-Git-Worktrees; Änderungen nur als
  Patches über `factory/patch.mjs` (JSON, Ziel nur unter `FACTORY_PATCH_ROOT`)
  und nur mit Freigabe übernehmen. Originalcode nie direkt anfassen.

## UI-Wahrheit

- Genau eine Oberfläche: `factory/web/main.jsx` mountet `NeuApp.jsx`
  (`factory/web/neu/`). Boot-Kette: `factory/ui/l4-boot.js` lädt
  `/ui-dist/l4-app.js` (gebaut aus `main.jsx`); im Dev-Server lädt der Boot
  die Quellen statt des Bundles. Es gibt keine zweite Stage-Registry und
  keine `bureau`-Stage — das Wort kommt nur noch in Asset-Credits vor.
- Genau eine Ansichten-Registry (`factory/web/neu/registry.mjs`, `VIEWS`:
  chat/quests/missions/figures/fusion/forum). Neue Ansichten werden dort
  registriert (id, Label, Reihenfolge, `pane`) und in `NeuApp.jsx`
  verdrahtet — die Registry ist reine Daten, kein React, kein DOM.
- Nur echte Runtime-Daten über die bestehenden Endpunkte, gelesen in
  `factory/web/neu/api.js` (`/api/status`, `/api/jobs/:id`, `/api/board`,
  `/api/forum`, `/api/progression`, `/api/agents`, `/api/escalations`,
  `/api/health`). Chat, Board und Forum getrennt. `/api/status` ist
  session-scharf (`?sessionId=`), `/api/board` ebenso; ohne Parameter der
  globale Bestand. Was die API nicht liefert, bleibt `null` und wird als
  „unbekannt“ angezeigt — keine erfundenen Werte.
- Animationen nur über den zentralen Scheduler (`factory/ui/scheduler.js`,
  Suite `uiScheduler`); die Bühne (`Scene.jsx`/`StageCanvas.jsx`) liest
  ihre Dauern und Farben daraus, keine zweite Animationslogik. Ereignisse
  entstehen nur aus echten Zustandswechseln (`neu/events.mjs`), nie aus
  einem Dauer-Timer.
- Modulgrenze ist verbindlich in `docs/UI-ARCHITECTURE.md` (eine Datei = eine
  Verantwortung, Abhängigkeitsrichtung Runtime → Adapter (`api.js`) →
  Szene (`stage-graph.mjs`, reine Daten) → Darstellung/Interaktion) und
  `docs/BUREAU-CONTRACT.md` (Eingang der Bühne, Verbindungzustände
  live/offline/prüft). Darstellung liest keine Runtime-Interna; Animation
  ändert kein fachliches Ereignis.
- Vite-Aliase (`vite.config.js`) sind Teil der Wahrheit: `/ui/domain.js` →
  `factory/shared/domain.mjs`, `/ui/release-domain.js` → `lib/domain/release.mjs`,
  `/ui/weights.js` → `lib/weighting-core.mjs` (die reine Hälfte;
  `weighting.mjs` importiert den Store), `/ui/guild-icons.js` →
  `shared/guild-icons.mjs`, `/ui/gate-policy.js` → `shared/gate-policy.mjs`,
  Rest `/ui/*` → `factory/ui/*`. Im Dev-Server lädt der Boot die Quellen
  statt des Bundles. Proxy ohne `changeOrigin` (sonst 403 auf
  Schreibrouten); Dev-Origin muss der Daemon in `FACTORY_EXTRA_ORIGINS`
  führen.

## Assets

- Einzige Store-Quelle: `https://github.com/vannon-Art/factory-assets`,
  Referenz-Commit `497a76c8a045113669d58f8278d0b2d52ccfbae1`.
- Nur Manifest-Einträge mit Status `keep` sind Produktionskandidaten.
  `prototype`/`regenerate`/`superseded`/`drop` und Nicht-Manifest-Einträge
  nicht verwenden. **Dokumentierte Ausnahme:** die 25 Rollen-Porträts nutzen
  Store-Prototypen (`store-prototype`, siehe `factory/ui/ASSET-CREDITS.md`)
  — sie sind der ehrliche Ist-Stand, bis der Store sie freigibt; neue
  Prototyp-Nutzung darüber hinaus ist nicht erlaubt. Jenova hat keinen
  Character-Lock; für sie liegt ein Store-Prototyp-Porträt vor, das die
  README als bestes vorhandenes Bild nutzt. Die Oberfläche zeigt in diesem
  Stand das neutrale Glyph aus `cast.js`. Für die README sind zusätzlich sechs
  generierte Szenenillustrationen dokumentiert
  (`docs/assets/readme/SOURCES.md`); sie sind keine Store-Assets, sondern an
  den Store-Büsten abgeglichene, als generiert gekennzeichnete Szenen.
- `MANIFEST.json` nie handeditieren (generiert). Neue Assets nach der
  `AGENTS.md` des Stores registrieren.
- Attribution: Vannon (vannon-Art), CC BY 4.0.
- Fehlendes Asset = neutrale Darstellung. Nichts erfinden: keine Agenten,
  Jobs, XP, Drops oder Character-Locks, die es in den echten Daten nicht gibt
  (Jenova hat aktuell keinen Character-Lock im Store und darum auch kein
  freigegebenes Bild).
- Erwartete Namen kommen aus `factory/ui/cast.js` und
  `factory/web/neu/portraits.js` (`agent-*`, `state-*`, `room-*`, `prop-*`,
  `guild-*`); Cast-Wahrheit ist `cast.js` (`CORE`:
  Shinon/Vannon/Lhytaria/Lillith/Jenova) — keine zweite Namensliste. Nach
  Abruf: `npm run assets:check` muss 0 Verstösse zeigen.

## Tests — wie das Gate wirklich läuft

Kein Testframework, keine Jest/Vitest-Konfig: jede Suite ist ein eigenständiges
Node-Skript unter `factory/test/*.mjs` (185 Dateien), getrieben von
`factory/test/verify.mjs` mit begrenztem Worker-Pool. Die Kette (Suiten,
`estMs`, Sperren) steht als reine Daten in `factory/test/suites.mjs`; welche
Fälle Pflicht sind, in `factory/test/checks.mjs` (geschrieben von
`npm run checks:record` aus echten Läufen — fehlender Pflichtfall = rot,
neuer Fall = Warnung). **Nie eine zweite Suite-Liste erfinden.**

```bash
npm test                    # Gate: nur eigene Änderungen, nur schnelle Suiten
                            # (= verify.mjs --scope auto --base HEAD --fast)
                            # danach seriell+ohne Wanduhr: separated-Block
npm run test:scope          # betroffene Bereiche, alle Suiten (kein --fast)
npm run test:scope:auto     # Bereiche aus Diff gegen origin/main
npm run test:full           # volles Gate (gate-probe, model-health, l4, cast, verify)
npm run test:separated      # nur der serialisierte Block (Mission/Release/Progression/Delegation/poolKeys; echte Daemons, Git, HTTP)
npm run test:native         # fast-Pool allein (--pool-only)
npm run test:deep           # gate-probe + verify --deep | test:deep:e2e, test:e2e:live separat
npm run test:ui             # Layout/Projektion/Assets/Scheduler/Klick (BRAUCHT Chromium)
npm run test:ui:install     # einmalig: Playwright-Chromium installieren
npm run test:ui:libs        # einmalig: Browser-Libs (factory/tools/browser-libs.mjs)
npm run gate:commit         # Eskalations-Gate mechanisch prüfen (Pre-Push-Kern)
npm run bench:metric        # Benchmark-Metrik-Lauf (factory/bench/run.mjs)
npm run test:benchmark      # Benchmark-Suite (factory/test/benchmark-metric.mjs)
```

- **Bereichs-Zuordnung:** `factory/test/scope.mjs` mappt Pfade (und Import-Graph)
  auf Bereiche und Suiten (`orchestrator`, `router`, `ui`, `mission`, `db`,
  `tools`, `patches`, `session`, `release`, `github`, `skills`, …). Eine Datei
  ohne Bereich bricht den Lauf ab — sie wird benannt, nicht still alles
  gefahren. Neuer Bereich muss dort explizit eingetragen werden
  (`gate-budget-scope.mjs` prüft, dass jede Gate-Suite einem Bereich gehört).
- **Zeitbudget ist kein weicher Fehler:** Reiss „testzeit“ → benannter FAIL,
  kein `--no-verify`. `--fast` gilt nur mit `--scope`, sonst Exit 1.
  `--jobs N` / `FACTORY_TEST_JOBS` überschreibt (Default Windows 2, sonst 4);
  fremde Läufe senken automatisch (`FACTORY_TEST_YIELD`, Default auto).
  Suiten mit gemeinsamem Zustand tragen in `suites.mjs` eine Sperre (`tmp-root`,
  `port-7814`) und laufen nie parallel.
- **Vor Push** laufen nur Eskalations-Gate (`factory/tools/commit-gate.mjs`,
  `npm run gate:commit`) und Syntaxprüfung der geänderten JS/MJS-Dateien
  (`.githooks/pre-push`); die echten Suiten laufen in der GitHub-CI. Lokal
  denselben Scope mit `npm test` fahren, voll mit `test:full`. Ein roter
  Budget- oder Pflichtfall ist ein Befund an der Änderung, nicht am Gate.
- **Einzel-Suiten** direkt mit `node factory/test/<name>.mjs` fahren (z. B.
  `npm run test:routing`, `test:patches`, `test:exit-codes`). Neue Prüfungen in
  bestehende Suiten einbauen und per `checks:record` ins Manifest eintragen,
  statt neue Aufrufer zu erfinden (siehe `factory/README.md` „Testmatrix“).
- **Neue Suite — Checkliste** (alle vier Stellen, sonst läuft sie im Gate
  nicht oder bricht den Planer): 1) Eintrag in `factory/test/suites.mjs`
  (`key`, `script`, `estMs`; `fast: true` nur, wenn sie in die Standardlinie
  gehört). 2) Bereich in `factory/test/scope.mjs` (`suites`-Liste des
  Bereichs; eine Gate-Suite ohne Bereich ist rot). 3) Pflichtfälle per
  `npm run checks:record` aus einem echten `verify`-Lauf ins Manifest
  (`factory/test/checks.mjs`) schreiben. 4) Optional `test:<name>`-Skript in
  `package.json` für den Einzelaufruf. Danach `npm test` (Scope) fahren.
- CI (`.github/workflows/ci.yml`) ist die einzige Wahrheit: auf `main` und
  in jedem Pull Request läuft die volle Kette (`test:docs` Gate 0,
  `test:full`, `test:separated`, Benchmarks/Scheduler, UI mit Chromium,
  `version:check`); `FACTORY_STRICT_REQUIRED=1` — fehlende Pflichtfälle
  werden sofort rot, keine stillen Skips. Node 24 (`engines >=24.15.0`);
  Chromium kommt aus dem Lockfile/Pin (`browser-pin.json`), nicht aus dem
  Playwright-Image. Die frühere GitLab-Pipeline (`.gitlab-ci.yml`, Node 26)
  ist entfernt — GitHub ist das einzige Remote.

## Konventionen und Gotchas

- **Sprache/Stil:** Code-Kommentare und Doku sind deutsch, kurz und begründen
  das *Warum* (siehe die Kopfkommentare in `verify.mjs`, `vite.config.js`,
  `server.mjs`). Identifikatoren und Dateinamen sind der Bestand — Suiten,
  `checks.mjs` und Scope-Tabellen hängen an exakten Namen (`test:cast` vs.
  `test:identities` sind verschiedene Dinge). Keine Umbenennung ohne
  Scope-/Suite-Nachzug.
- **ESM überall** (`"type": "module"`), Imports mit voller Endung (`.mjs`/`.js`).
  Keine Build-Schritte für Runtime; nur die UI wird via Vite gebaut.
- **Längen-Wächter:** `factory/test/loc-limit.mjs` — max. 400 physische Zeilen
  je Datei (`factory/lib`, `factory/ui`, `factory/web`; Tests ausgenommen).
  Bestand steht in `factory/test/loc-baseline.json` als Ratchet: eine gelistete
  Datei darf weder wachsen noch schrumpfen ohne `--write`
  (`node factory/test/loc-limit.mjs --write`, verweigert Zuwachs). Dazu:
  keine Datei über 300 / Funktion über 60 Zeilen im Orchestrator-Schnitt
  (`orchestrator-module.mjs`). Neue Monsterdatei = rot.
- **Kein leerer Catch ohne Grund:** `catch-hygiene`/`catch-logs`-Suiten fordern
  Begründung oder Trace. Fehlerform der API ist immer
  `{ error, code, feld?, nextAction? }`.
- **Auth ist eine Wand, keine Liste:** auf exponierter Bindung gilt der Token
  für *jede* `/api`-Route (Ausnahmen: `/api/health`, GitHub-OAuth-Callback);
  zuerst Host-Check, dann Token, dann (nur mutierend) Same-Origin. Loopback
  ist frei, Wildcard-Bindings werden abgewiesen. `requireToken` auf Loopback
  ist No-op — Tests, die Auth prüfen, müssen exponiert binden.
- **Job-Exit-Codes** sind Vertrags-Semantik, keine Shell-Konvention:
  0 gültig, 95 Contract fehlt/ungültig, 96 gültig aber blocked/partial,
  97 Rolle unbekannt, 99 Laufzeitfehler, 3 keine Keys (Details:
  `factory/README.md` „Exit-Codes der Jobs“). Contract prüft Struktur, nicht
  inhaltliche Wahrheit.
  96 ist nur als `partial` **offen, nicht gescheitert**: `isOpenJob`
  (`domain/hierarchy.mjs`) trennt „wartet auf Eingang“ von „blockiert“ — ein
  wartendes Kind zählt im Kind-Urteil und im Missionsbaum als `open` und macht
  den Parent `complete_with_warnings` (Exit 0), ein `blocked`-Kind blockiert
  weiter; wer 96 als Fehlschlag liest, killt den Stamm an einem Blatt, das
  lediglich wartet. Ein eigenstaendiger offener Job (blocked/96) oder ein
  Vertragsfehler (failed/complete_with_errors, Exit 95/88 mit benanntem
  `contract_error`) wird im Heartbeat-Sweep autonom fortgesetzt: neuer Spawn
  unter demselben Auftrag, gleiche Rolle/Session/Workspace/Mission,
  `replaces_job_id`-Kette, maximal drei Generationen, dedupliziert, nur mit
  Auto-Repair-Opt-in oder Schreibrecht im Workspace. Provider-, Auth- und
  Kapazitaetsfehler (3/90/91/93/94) bleiben aussen vor. Trace:
  `continuation.queued`, `continuation.limit_reached`,
  `continuation.approval_pending`, `continuation.sweep_error`.
- **Editor-Shell und Pfadschutz:** Der Editor hat im schreibbaren Workspace
  Schreibrecht; nur Analyse-Rollen sind read-only. `write_file`,
  `replace_in_file` und `shell` teilen `PROTECTED_PATHS` und
  `WRITE_PROTECTED_PATHS` (`factory/lib/paths.mjs`); die Editor-Shell sperrt
  zusaetzlich Git- und Veroeffentlichungsbefehle, prueft Redirektionen,
  Symlinks und verschachtelte Aufrufe und nennt die gefundene Shell-Version
  im Ergebnis. Einheitliche Auswahl in `factory/lib/shell-runtime.mjs`: bash
  bevorzugt (Linux und Windows/Git Bash), Fallback `/bin/sh`, PowerShell und
  zuletzt `cmd.exe`; `FACTORY_SHELL` ueberschreibt sie. Die Pruefung ist
  statisch und kein Container; Secrets gehoeren nicht in den Workspace.
- **Daten nie anfassen:** `factory/data/`, `factory/state/`, `factory/secrets/`
  und `factory/.env*` sind gitignored und Laufzeitstand. Nichts von dort
  lesen, um „Testdaten“ zu erfinden — Neutrale Darstellung statt Erfindung.
- **Windows-Host:** Prozessstart ist der Flaschenhass (Test-Jobs Default 2);
  SQLite-Handles in Test-Tmp-Bäumen (`factory/test/.routing-*` u. a.) bleiben
  kurz nach dem Lauf gesperrt. Pfade in Befehlen mit Forward-Slashes.

## Arbeitsweise aus der Session-Historie (Chronicle, 15.12.2026)

Diese Regeln stehen hier, weil dieselbe Reibung in mehreren Sessions
auftrat; sie ergänzen die Abschnitte oben, sie ersetzen sie nicht.

- **Branch und Scope zuerst klären, dann arbeiten.** Vor jedem Review,
  Audit oder Merge `git fetch` + `git branch -a` lesen und den tatsächlich
  gemeinten Zweig benennen (`sammel` gegen `main`, nicht einen geratenen
  Namen). Existiert der genannte Zweig nicht, ist das der erste Befund —
  nicht still auf einen anderen ausweichen. „Nicht mergen“ heißt dann auch:
  keine Merge-Commits erzeugen, sondern Fehler, Redundanz und Konflikte an
  der Wurzel beheben.
- **`sammel` ist der geprüfte Zweig.** Die CI (`.github/workflows/ci.yml`)
  läuft auf Push nach `main` **und** `sammel` sowie auf jedem PR mit der
  vollen Kette. Wer auf `sammel` arbeitet, rechnet mit diesem Lauf; ein
  lokaler Scope-Lauf (`npm test`) ersetzt ihn nicht.
- **UI nur gegen die benannte Referenz.** Bei Bühne, Figuren und Graph gilt:
  Porträts statt Ganzkörper, wenn der Auftrag Porträts sagt; die interaktive
  Dynamik des Single-HTML-Presets ist die Vorlage, nicht eine freie
  Interpretation. Vor der Abnahme Screenshot gegen die Referenz legen und
  Abweichungen benennen, statt sie als fertig zu melden.
- **Gegen Code prüfen, nicht gegen Doku.** Behauptungen über tote Module,
  fehlende Panels oder leere Metriken erst per Basisname, Import-Graph und
  Laufzeit-Probe belegen (relative Imports wie `./battle-rules.mjs` enthalten
  keinen Ordnernamen). Ein grünes Gate ohne den Fehlerfall ist kein Beweis;
  die Fehlerbedingung herstellen, die kein Test herstellt.
- **Kurz und strukturiert antworten.** Reviews und Audits in knapper
  Gliederung (Befund, Beleg, Datei:Zeile), keine langen Fließtexte. Lange
  Terminal-Ausgaben filtern (`head`, `grep`, `tail`), statt sie roh in den
  Kontext zu kippen.

## Wohin mit was (kanonische Doku statt Kopie)

| Frage | Wahrheit steht in |
|---|---|
| Betrieb, Start, HTTP, Grenzen, Exit-Codes | `factory/README.md` |
| Providerprofile und Modelle | `factory/providers/README.md` |
| Interne Hooks und Rechte | `factory/hooks/README.md` |
| Leitstand-/UI-Design und Modulgrenze | `docs/UI-ARCHITECTURE.md`, `factory/ui/DESIGN.md` |
| Bühnen-Vertrag (Eingang, Zustände; Datei heißt historisch `BUREAU-CONTRACT.md`) | `docs/BUREAU-CONTRACT.md` |
| Skill-Format | `factory/skill/README.md` |
| Besetzung, Rollen, Identitäten | `factory/identities.csv`, `factory/ui/cast.js` |
| Phase-4-Vorbereitung, SHA-Baselines, Befunde | `PHASE4-VORBEREITUNG.md`, `INVENTAR.md` |
| Testkette, Bereiche, Pflichtfälle | `factory/test/suites.mjs`, `scope.mjs`, `checks.mjs`, `budgets.mjs` |
