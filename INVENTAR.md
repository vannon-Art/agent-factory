# Inventar — Agent Factory (PreRelease)

Stand: 2026-12-13
Wurzel: `Factory_PreRelease/`

## 1. Zweck

Das Paket enthält den Daemon samt Leitstand, Rollen, Contracts, Harness und
Werkzeugen.

Inhalt:

- **Env-Daten:** `.env.example`, `.env.docker.example`, `config.json`,
  Schlüsselquellen und Provider-Profile.
- **Harness:** `factory/test/`, `factory/tools/`, Suiten, Fixtures, Baselines.
- **UI:** `factory/web/` (React), `factory/ui/` (Module, CSS, Fonts),
  `factory/ui-dist/l4-app.js` (gebaut).
- **Funktionen:** `factory/lib/`, `factory/server/`, `factory/shared/`,
  Rollen, Jobs, Contracts, Skills.

## 2. Assets

- Bilder kommen aus dem Asset-Store-Repository, nachdem sie sichtgeprüft
  wurden.
- Erwartete Namen: `agent-*.png`, `agent-*-cut.png`, `state-*-cut.png`,
  `room-*.png`, `room-*-stage.png`, `prop-*.png`, `guild-*.png`.
- Nach dem Abruf: `npm run assets:check`. Das Werkzeug prüft Existenz, leere
  Dateien und das Format der Bühnenfassung (`STAGE_W` × `STAGE_H`).
- Fehlt ein Bild, zeigen Avatare Initialen und die Bühne bleibt leer. Es wird
  kein Bild erfunden.

## 3. Module und Features

Alle genannten Bereiche sind vorhanden und verdrahtet.

| Bereich | Hauptdateien | Verdrahtung |
|---|---|---|
| Skill-Katalog, -Aktivierung, -Fusion | `lib/skills/{catalog,match,fusion}.mjs` | `turn/context.mjs` aktiviert; `POST /api/agents/:id/skills/fuse`; Auto-Fusion in `consolidation.mjs` und `outjob-apply.mjs` |
| Skill-Telemetrie, Progression | `lib/skill-telemetry.mjs`, `lib/progression.mjs`, `lib/progression/{ledger,rules,snapshot}.mjs` | `turn/settle.mjs` schreibt Telemetrie und Progression; `GET /api/progression` |
| Model Health, Routing-Keystore | `lib/routing/model-health.mjs`, `lib/routing/keystore.mjs` | `model-router.mjs` rankt mit Health; `router.mjs` liest Keys |
| DB-Schichten | `lib/db/layers.mjs`, `lib/db/stores.mjs`, `lib/permissions-store.mjs` | Projekt, Regeln und Contracts im Workspace-Store; Lernen und Registry global; Isolationstest `workspace-isolation.mjs` |
| Scheduler, Queue, Recovery, Handoff | `orchestrator/{scheduler,pool,queue-guard,recovery,restart}.mjs`, `orchestrator/manager/handoff.mjs` | `tick.mjs` reiht ein und pumpt; `pool.mjs` nutzt Recovery; `manager.mjs` exportiert Handoff |
| Board, Forum, Events | `lib/board-repo.mjs`, `lib/forum/*`, `lib/events/*` | HTTP-Routen, Event-Handler, UI-Panels |
| RPM-Fenster, Key-Waiter, RPM-Experiment | `lib/routing/window.mjs`, `lib/llm/key-wait.mjs`, `experiments/rpm-baseline.mjs` | `router.mjs` und `llm.mjs`; das Experiment ist ein CLI-Lauf ohne Produktpfad |
| L4-Bühne, Gildenansicht, Smart-Router-Graph | `web/StageIsland.jsx`, `web/ui/stage/*`, `web/GuildHall.jsx`, `web/SmartRouterGraph.jsx` | `App.jsx` und `panels.jsx`; DOM-ID `#smart-router-graph` |
| Einstiege | `factory/server.mjs`, `factory/mcp.mjs`, `web/main.jsx`, `vite.config.js` | Server mountet System/Agents/Flow/GitHub und Static; MCP hat 19 Tools |

## 4. Testkette

- **143 registrierte Suiten:** 141 native und 2 Self-Suiten.
- **39 Suiten** laufen im Standard-Gate (`fast`), **4** im getrennten Block,
  **5** brauchen eine Umgebung (`chromium` oder `posix`).
- **79 Manifest-Blöcke** mit **1.321** Prüfnamen in `factory/test/checks.mjs`.
- **174 Testdateien** (`*.mjs`). **20** Dateien sind Hilfsmodule oder nicht
  registriert; sie laufen nicht als eigene Suite.
- **118 npm-Skripte**, **0** fehlende Node-Ziele.
- Der letzte vollständige Gate-Lauf ist in `factory/docs-dataflow/06-runtime-status.md` mit Zähler, Dauer und Exit protokolliert. Dieses Inventar behauptet keine Zahl ohne Lauf.

### Gate 1: Ausführungszyklus

Die Szenarien laufen als benannte Fälle im Gate, nicht als Behauptung:

| System | Beleg |
|---|---|
| Job Lifecycle | `gapsOrchestrator`, `jobContract`, `transitions` |
| Scheduler | `scheduler`, `pumpGuard` |
| Queue / Wake | `outbox`, `delegation` (`loop.heartbeat_wake`) |
| Workspace Locks | `scheduler` (Lock-Service), `workspaceIsolation` (Store-Trennung) |
| Recovery | `recovery`, `restartResume` |
| Handoff | `delegation` (Kind mit Contract weckt Parent), `gapsOrchestrator` |
| Board Wake | `delegation` (`loop.board_activity_wake`) |
| Fehlerklassifikation | `providerOutage` (500 → Exit 90, kein Contract-Fehler), `llmAuth`, `exitCodes`, `statusTable` |
| Kompression | `compression`, `contextLifecycle`, `contextGamma` |
| Events / Trace | `events`, `outbox`, `ledgerOrphans` |

Der Provider-Fall fährt den echten Daemon mit einem 500er-Stub: Der Job endet
`failed/90`, `contractError` bleibt `null`, die Outbox trägt `job.end` mit
Exit 90, und der Versuch wird wiederholt. Eine Gegenprobe mit Prosa ohne
CONTRACT-Block endet mit 95; damit ist die Prüfung falsifizierbar. Ein
Providerausfall wird nicht als `invalid_contract` (95) oder als fachlicher
Agentenfehler verbucht.

## 5. Bestand

Gezählt ohne `node_modules` und ohne die beiden Inventardateien.

| Bereich | Dateien | Zeilen | KiB | Inhalt |
|---|---:|---:|---:|---|
| `root` | 7 | 2.547 | 94 | `package.json`, Lockfile, Vite-Config, `.npmrc`, Lizenz, `.gitignore`, `.githooks/pre-push` |
| `factory (Dateien)` | 13 | 2.208 | 104 | Daemon-Einstieg, `config.json`, Env-Vorlagen, Identity-CSV, Benchmark-Harness |
| `factory/lib` | 266 | 42.041 | 1.819 | Laufzeitlogik: Orchestrator, Router, DB, Release, Tools, Workspaces |
| `factory/server` | 6 | 1.791 | 72 | HTTP-Server und Routen |
| `factory/shared` | 4 | 1.440 | 58 | Regeln für Node und Browser, Ereignissprache |
| `factory/web` | 40 | 7.817 | 310 | React-Leitstand |
| `factory/ui` | 47 | 16.150 | 695 | UI-Module, CSS, Fonts, Avatar-Manifest |
| `factory/ui-dist` | 1 | 21.199 | 710 | Gebautes UI-Bundle |
| `factory/test` | 191 | 39.660 | 1.986 | Harness, Suiten, Fixtures, Baselines |
| `factory/tools` | 22 | 3.384 | 143 | Betriebswerkzeuge inkl. Asset-Prüfung |
| `factory/roles` | 40 | 1.055 | 46 | Rollen-Prompts |
| `factory/jobs` | 35 | 175 | 7 | Job-Vorlagen |
| `factory/contracts` | 8 | 567 | 28 | Stufen-Contracts und Output-Vertrag |
| `factory/providers` | 2 | 788 | 29 | Provider-Templates und Betriebsregeln |
| `factory/skill` | 20 | 884 | 44 | Skill-Dokumente |
| `factory/patches` | 3 | 237 | 23 | Angewendete Patch-Bundles (Historie) |
| `factory/metrics` | 1 | 330 | 12 | Metrik-Synchronisation |
| `factory/experiments` | 1 | 307 | 11 | RPM-Baseline |
| `factory/hooks` | 3 | 225 | 9 | Interne Hooks und IDE-Adapter |
| `factory/workspaces` | 3 | 8 | 0 | Read-only-Marker und Edit-Platzhalter |

Dazu kommen `INVENTAR.md` und `INVENTAR.csv`. Die vollständige Dateiliste mit
Bytes, Zeilen, Typ und Kurzzweck steht in **`INVENTAR.csv`**; die Zahlen dort werden aus dem getrackten Baum erzeugt, nicht gepflegt.

## 6. Einstiege

| Kommando | Zweck | Voraussetzung |
|---|---|---|
| `node factory/server.mjs --ensure` | Daemon starten und auf `/api/health` warten | Node ≥ 24.15 |
| `node factory/server.mjs` | Daemon im Vordergrund | Node ≥ 24.15 |
| `node factory/mcp.mjs` | MCP-Server über stdio | Node ≥ 24.15 |
| `npm run build:ui` | Leitstand nach `factory/ui-dist` bauen | `npm ci` |
| `npm run dev:ui` | Vite-Dev-Server mit API-Proxy | laufender Daemon (Port 7717) |
| `npm test` | Standardlinie | `npm ci`; Browser-Teile siehe Abschnitt 8 |
| `npm run test:deep` | Tiefenlauf | `npm ci` |
| `npm run test:separated` | Mission, lokales Release, Progression seriell | `npm ci` |
| `npm run assets:check` | Bilder aus dem Asset-Store prüfen | abgerufene Bilder |

Standardadresse: `http://127.0.0.1:7717`. Port, Worker und Grenzen stehen in
`factory/config.json`.

## 7. Konfiguration und Laufzeitdaten

- Env-Quellen: `process` → `data` (Overlay) → `project` (`factory/.env`) →
  `secret` (`/run/secrets/<ENV_NAME>`). Vorlagen:
  `factory/.env.example`, `factory/.env.docker.example`.
- Provider und Modelle: `factory/providers/index.json`, Overlay in SQLite.
- Release-Identity: standardmäßig leer. Der Commit nutzt dann die
  Git-Konfiguration des Repos. Eine halbe Identity ist ein Fehler, kein
  stiller Fallback.
- Laufzeitdaten entstehen unter `factory/data` (DB, Stores, Env-Overlay),
  `factory/state` (Hooks-Evidenz), `factory/secrets` und `factory/test/.tmp*`.
  Sie sind nicht im Paket und per `.gitignore` geschützt.
- `factory/state` ist ein geschützter Release-Pfad.
- Der Daemon schreibt SQLite über `node:sqlite` (WAL). Ein Store je Workspace.

## 8. Prüfungen (2026-12-13)

Grün:

| Prüfung | Ergebnis |
|---|---|
| `npm run build:ui` | 726.654 Bytes, Bundle frisch (`ui-bundle-fresh`) |
| `node factory/test/releases.mjs` | Release-Gate grün, neutrale Test-Identity |
| `node factory/test/guild.mjs` | 40/40 PASS |
| `node factory/test/hooks.mjs` | 71 PASS, 0 FAIL |
| `node factory/test/scope.mjs` | grün |
| `node factory/test/portraits.mjs` | 34 PASS, 0 FAIL |
| `node factory/test/cast-consistency.mjs` | 12/12 PASS |
| `node factory/test/catalog-drift.mjs` | grün |
| `node factory/test/ui-modules.mjs` | 36 PASS, 0 FAIL |
| `node factory/test/ui-bundle-fresh.mjs` | grün |
| `node factory/test/patches.mjs` | grün |
| `node factory/test/l4-selectors.mjs` | grün |
| `node factory/test/panel-logic.mjs` | 54 PASS |
| `node factory/test/gate-probe.mjs` | grün |
| `node factory/test/prompt-plan.mjs` | 13 PASS, 0 FAIL |
| `node factory/test/weights-decay.mjs` | grün |
| `node factory/test/metrics-sync.mjs` | grün |
| `node factory/test/verify.mjs` | letzter vollständiger Lauf: Zähler, Dauer und Exit in `factory/docs-dataflow/06-runtime-status.md` |
| `node factory/test/workspace-isolation.mjs` | 7/7 PASS: parallele Workspaces getrennt, Lernen global |
| `node factory/test/baseline-gate.mjs` | 15/15 PASS: Gate 0 Inventar und Gate 0.5 DB-Integritaet |

Rot oder nicht abgeschlossen:

- `npm run assets:check`: rot, solange die Bilder nicht aus dem Asset-Store
  abgerufen sind. Das ist der gewünschte Zustand des Quellpakets.

## 9. Offene Punkte

1. Sichtgeprüfte Bilder aus dem Asset-Store abrufen, dann `npm run assets:check`.
2. Für UI-Suiten: Chromium über `npm run test:ui:install` und die Systemlibs
   über `npm run test:ui:libs` bereitstellen. Beides liegt nicht im Paket.
3. Nicht registrierte Test- und Hilfsdateien prüfen (u. a. `dice-*`,
   `ui-polish-*`, `gaps-mutation`): verdrahten oder löschen.
4. `.githooks/pre-push` in einem echten Klon prüfen; im Tarball ohne `.git`
   läuft der Hook nicht.
