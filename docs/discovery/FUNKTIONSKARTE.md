# Funktionslandkarte — was heute wirklich läuft

**Stand:** 18.12.2026 · `sammel` @ `5e6951a` · Vergleich `main` @ `332b5d9` · Original `vannon091118/agent-factory` @ `2cdf4b7`.
Nur Discovery, kein Produktcode. Baseline war der saubere Checkout von `5e6951a`, nicht der WIP-Hauptbaum.

## In einem Atemzug

Die Factory nimmt Jobs, Missionen und Chat-Nachrichten per HTTP an, führt sie in einer SQLite-Queue mit drei Worker-Schleifen aus, ruft ein Modell über einen von 14 Providern im Katalog, gibt ihm drei Werkzeuge (`list_files`, `read_file`, `write_file`), prüft das Ergebnis gegen einen Vertrag und legt Jobs, Deliverables, Events und Lernzustand ab. Der Leitstand zeigt fünf Tabs (Chat, Quests, Missionen, Figuren, Beute), eine Bühne aus echten Job-/Thread-Zuständen und einen Event-Strom per SSE.

**Was fehlt, ist genauso wichtig:** Delegation als Job-Baum, Kommandos, Lease/Heartbeat, Checkpoint/Kompression, Cancel/Resume, Crash-Recovery, Graph, Evolution-UI, MCP, GitHub/Release-Service, RPM/TPM-Budgets und die RPG-Domänen Gacha/Gilden/Beziehungen/Battle. Diese Lücken sind kein Doku-Problem, sondern Backlog (siehe [BACKLOG.md](BACKLOG.md)).

## Flusskanten Input → Lernen

| Kante | Owner (Datei · Funktion) | Rechte | Persistenz | Fehlerpfad | Ist |
|---|---|---|---|---|---|
| Input → Runtime | `factory/api/routes.mjs` · `route` (130–233); `api/missions.mjs`, `api/threads.mjs`; `runtime/service.mjs` · `submitJob` (106), `submitMission` (144) | Auth-Wand `api/auth.mjs:51–73`: Token außer `/api/health`, Loopback ohne Token frei, exponierter Host ohne Token startet nicht; Workspace `readOnly` über `writeContext` | Job/Mission/Thread in SQLite; `job.assigned`/`thread.*` in `events.jsonl` | 400/401/404/405/409/413/422/500; kaputtes JSON 400; Body > 1 MiB 413 | **teilweise**: HTTP robust, aber kein Idempotenz-/Dedupe-Schlüssel; Job und Event nicht atomar |
| Runtime → Queue/Worker | `runtime/service.mjs` · `runNext` (192), `tick` (220); `store.mjs` · `claimNextJob` (104), `claimJob` (112) | Rollenprüfung beim Submit; `config.workers` = 3 | `jobs.state queued→running→state`; Events `job.started/completed/failed/blocked/waiting` | Kein Key/Provider → Exit 3/90/91/95/96/97/99; Loop-Guard setzt `result.loopGuard` | **teilweise**: atomarer Claim, aber kein Lease/Heartbeat/Requeue; Crash lässt `running` für immer liegen |
| Runtime → Delegation | `runtime/missions.mjs` · feste 7 Stufen (5–56); `service.mjs` · `advanceForMission` (152) | keine Delegationsrechte, kein Kommando-Bus, keine Capability-Policy | nur `missions.stage_index/state`; keine Kind-Jobs, kein `parent_id`, keine Kommandos | unbekannte Stufe `unknown_stage` 400; Fortschritt nur aus Job-Status | **fehlt** für Job-Baum/Delegation; die feste Missionskette ist vorhanden |
| Runtime → Agent/Tool | `runtime/turn.mjs` · `runTurn` (186–278); `runtime/routing.mjs` · `chooseRoute` (34), `runWithRoutes` (116); `runtime/tools.mjs` (9–98) | nur `editor` darf `write_file` (`WRITE_ROLES`); Pfadwächter `core/paths.mjs` + Symlink-Prüfung `workspace.mjs:76–83`; Workspace-Isolation je Store | Tool-Wirkung im Workspace; Ergebnis/Events in Store/Log | `tool_forbidden`, `tool_unknown`, `tool_failed`, `path_*`; Provider-/Vertragsfehler Exit 90/91/95/99 | **teilweise**: 3 Werkzeuge, Rechte, Key-Rotation real; keine Shell/MCP/Sandbox, keine Grant-Policy, kein Write-Denial-Audit |
| Agent/Tool → Contract/Evidenz | `core/contract.mjs` (1–166); `turn.mjs` · `extractContract` (83), `finishWithContract` (137), `validateContract` (243); `delivery/*` | Vertrag aus Modelltext; Skill-Validatoren; `complete` ohne Test → `partial` bei Dateiänderung | `result.contract`, `skillFindings`, `provider`, `attempts`, Deliverable-Paket | `contract_invalid` 95; ungültiger Vertrag → failed; Delivery-Fehler 99 | **teilweise**: strukturelle Prüfung + Deliverable/Apply real; keine Vertragsversion, Receipts, durchgesetzte Review-Unabhängigkeit |
| DB/Event → API/UI/RPG | `runtime/store.mjs`, `store-schema.mjs`, `events/log.mjs`, `core/events.mjs`; `api/routes.mjs` Snapshot (121), Events (195), SSE (202); `factory/app/*` | globaler Token; Workspace-Scope `?workspace`; UI nur Projektion | 11 Workspace-Tabellen + `events.jsonl`; 21 Event-Typen; SSE-Replay + Heartbeat | 400/404/409; SSE `after>lastSeq` 400; UI-Fehler als Alert/Notice | **teilweise**: eine Erzählwahrheit für Jobs/Threads/Events; **kein Graph** (`GET /api/graph` 404), Evolution-Events im Stream nur roh |
| DB/Event → Lernen | `turn.mjs:163–184`; `skills/progression.mjs`; `evolution/service.mjs`; `evolution/routine.mjs` | Skill-Auswahl max. 3; Routine nach jedem Projekt-/Chat-Turn | `skill_progress(role,skill_id,xp,level)`; `prompt_blocks`/`skill_blocks`/`routine_*`; Events `skill.*`, `progression.level_up`, `evolution.*` | Routine-Fehler → `failed`-Run + Event; Skill-Fehler → Findings | **teilweise**: XP/Level und Prompt-/Skill-Blöcke real; kein append-only Ledger/Idempotenz; XP ändert Auswahl/Routing nicht |

## Domänenstatus

Legende: **vollständig** = Pfad, Aufrufer, Test und Verhalten belegt · **teilweise** = Kern da, Lücken belegt · **nur Prompt-UI** = Text/Anzeige ohne Runtime-Wirkung · **fehlt** = kein Modul/Pfad · **unklar** = nicht abschließend belegt.

### Runtime, DB, Recovery

| Domäne | Status | Beleg (Pfad · Aufrufer · Test · Verhalten) |
|---|---|---|
| Job-Queue/Worker | teilweise | `service.mjs:106/192/220`, `store.mjs:93–128`, `config.workers` 3; Tests `runtime.service.*`, `runtime.keypool.*`; parallele Worker + Claim, keine Lease/Dedupe |
| Fortsetzung/Loop-Guard | teilweise | `service.mjs:26–27,166–219`, `loop-guard.mjs:5–95`; 7 Fälle `runtime.loops.*`, `runtime.service.contract_error_continues_once`; max. 3 Generationen, Stopp bei `errors_repeat`/`open_tasks_repeat` |
| Lease/Heartbeat | fehlt | kein Runtime-Treffer; `heartbeatMs` in `core/config.mjs` ist ein toter Schalter |
| Checkpoint/Kompression/Cancel/Resume | fehlt | keine Runtime-Module/Funktionen; Chat-Historie nur letzte 20 Nachrichten |
| Kommando-Bus/Capability-Policy | fehlt | keine `job_commands`/`commands.mjs`/`policy.mjs`; Rechte nur statisch in `tools.mjs`/`paths.mjs` |
| Crash-Recovery | fehlt | kein Requeue-Sweep beim Start/Tick; `claimJob` setzt `running` |
| Missionsstufen | teilweise | `missions.mjs:5–56`, `service.mjs:152–164`; 10 Fälle `runtime.missions.*`, `runtime.service.mission_runs_all_stages`; feste 7 Stufen ohne Zwischenfreigabe |
| Workspace-Trennung | teilweise | `workspaces.mjs`, `store-router.mjs`, `service-workspaces.mjs`, `workspace.mjs`; getrennte DB/Logs, `readOnly`, Pfadschutz; keine Owner-Trennung |
| Deliverable/Apply | teilweise | `turn.mjs:137–162`, `service.mjs:245–274`, `delivery/*`; Apply in getrenntes Ziel + Persistenz `applied`; kein Git, kein Crash-Rollback |
| Events/SSE | teilweise | `core/events.mjs` 21 Typen, `events/log.mjs`, `api/sse.mjs`; monotone Sequenz, Replay + Heartbeat; kein Outbox/Retry/Korrelation |
| Auth/Rechte | teilweise | `api/auth.mjs:41–74`, `tools.mjs:9`, `paths.mjs`; `api/auth.test.mjs`; Token-Wand + Loopback-Regel, keine Rollen-/User-Identität |
| Graph/Delegation | fehlt | kein `factory/core/graph.mjs`, `GET /api/graph` live 404, kein `snapshot.graph`, kein Tab |

### Skills, Prompts, Lernen, RPG

| Domäne | Status | Beleg (Pfad · Aufrufer · Test · Verhalten) |
|---|---|---|
| Eine Skill-Engine | vollständig | `skills/index.mjs` einzige Definition; 22 Markdown-Skills + 3 Builtins = 25 (`/api/skills` live 25); `tests/skills/one-engine.test.mjs` 9 Fälle; 35 Rollen |
| Prompt-Zerlegung/-Assembler | vollständig (Kern) | `evolution/prompts.mjs:19–43,135–180`; Test `goal_text_does_not_change_plan`: Auftragstext ändert den Plan nicht; Budget 6000 Zeichen |
| Skill-Auswahl | teilweise | `skills/select.mjs:15–66`: max. 3, Rolle 3/Stufe 2/**`text.includes(keyword)`** auf `job.goal`; `skills.select.*` 10 Fälle; widerspricht „kein Wort-Intent-System“ |
| Skill-Validatoren/XP | teilweise | `skills/progression.mjs:5–13`, `turn.mjs:163–183`; XP 10/6/2/0, Level `[0,30,80,150,250,400]`; live `/api/agents`: editor 30 XP, Skill Lv 2; XP ohne Wirkung auf Auswahl/Routing |
| Zwei-Phasen-Evolution | vollständig (Kern), teilweise (Betrieb) | `evolution/routine.mjs:182–280`, `evidence.mjs`, `blocks.mjs`; Phase 2 sieht Dossier nicht; Fehler schreiben nichts; 6 `evolution.*`-Events; Drain nur in `tick()`, kein Rollback/Retire |
| Modellwahl Evolution | vollständig | `evolution/service.mjs:55–123`, `api/evolution.mjs`; `runtime_settings` > Env > Auto; Live: nvidia/nemotron-3.5-super-vl-120b-a12b, 9 Provider, keine Keys im Snapshot |
| Intents | teilweise | `routine.mjs:55–58`, `prompts.mjs:60–106,150–168`; strukturiert, aber wirken nur als Bonus für Blöcke mit gleichem `part`; ohne Block wirkungslos, `plan.intentIds` führt sie trotzdem |
| Gelernte Skill-Blöcke | teilweise | `skills/blocks.mjs:65–86`, `turn.mjs:200–202`; Test `learned_skill_selected_next_turn`; kombinierte Engine real, keine Gewichte/Historie |
| Evolution-UI | fehlt | `/api/evolution` 200 (2 Runs, 2 Prompt-/2 Skill-Blöcke, 1 Intent, 1 Notiz), aber 5 Tabs ohne Evolution; `EVENT_LABELS` kennt `evolution.*` nicht → Rohtyp im Stream, Store zählt `skipped` |
| Gewichte/Historie/Telemetrie | fehlt | keine `weight_history`, `model_scores`, `skill_activations`, `agent_work_telemetry` im Schema v3 |
| Skill-Fusion | fehlt | kein Modul in sammel; main/original `lib/skills/fusion.mjs` (400 Z.) nicht portiert; `skill.fused` entfernt |
| Gacha | fehlt | kein Modul/Tabelle/API/UI; main `lib/gacha.mjs` (130 Z., `gacha_pulls`, deterministisch per `requestId`) nicht portiert |
| Gilden/Beziehungen/Battle | fehlt | keine Tabellen/Module; `cast.mjs` ist statische Bühnenbesetzung, kein Lernprofil |
| XP-Zähler ohne Runtime-Effekt | Regel | UI-Zähler ohne Auswahl-/Routing-Wirkung zählt als **fehlend** für Lernen; Progression ist nur teilweise |

### Router, Provider, Rechte, Integrationen

| Domäne | Status | Beleg (Pfad · Aufrufer · Test · Verhalten) |
|---|---|---|
| Auth-Wand | vollständig | `api/auth.mjs:51–73`; `tests/api/auth.test.mjs` 9 Fälle (Loopback, Token nötig, falscher Token 401, Query-Token 401, Health frei) |
| Keys/Hot-Reload/Redaction | vollständig | `core/keys.mjs:37–212`, `llm-client.mjs:36–48`, `providers.mjs:31–55`; `core.keys.*` 24 Fälle; Provenienz-Env schlägt Datei, frische Abfrage |
| Provider-Katalog | vollständig (Katalog), teilweise (Runtime) | 14 Anbieter in `providers/index.json`; nvidia 2, agnes 2, 5 ohne Katalogmodelle; `provider-models.test` 5 + `providers.test` 21 Fälle; `github` retired |
| Key-Pool/Worker | vollständig (In-Memory) | `runtime/key-pool.mjs:17–84`; `key-pool.test` 8 + `key-failover.test` 6 Fälle; Lease nur im Prozess |
| Routing/Review-Trennung | teilweise | `runtime/routing.mjs:34–56,116–182`; Prüfrollen meiden Ersteller-Modell; `provider-pool.test` 11 Fälle; keine Health-basierte Route |
| RPM/TPM/Cooldown/Health | fehlt | Katalogmetadaten ungenutzt; kein Verbraucher für `rpmLimit`/`tpmLimit`/`inflightLimit`; `budgets.turnTokens` validiert, aber tot |
| Budgets | teilweise | `core/config.mjs:77–93`, `service.mjs:64,73`; `requestTimeoutMs` wirkt, Token-/Kosten-/Kontextbudget fehlt |
| MCP | fehlt | keine Datei/Route; `/api/mcp` 404; main `factory/mcp.mjs` 426 Z., 19 Tools, stdio |
| GitHub-Connector | fehlt | nur retired Provider-Eintrag; `git-*`-Rollen sind Prompts ohne Werkzeuge; main hat vollständigen Connector + Push-Guards |
| Release/Git-Tools | nur Prompt | `roles/publish.txt` sagt „keine Git- oder Netzbefehle“; Stufe `push` nutzt Rolle `publish`; lokaler Apply-Rollback in `delivery/fs-apply.mjs` |
| Rechte/Permissions/Shell | teilweise | nur `WRITE_ROLES` + Pfadwächter; keine Grants/Shell-Policy/`write_denials` |
| CI/Gates | teilweise | `.github/workflows/ci.yml`: Tests, Migration, LOC, Mutation, UI-Build; kein Message-/Docs-/Browser-E2E-Gate; kein CI-Lauf beobachtet |

## UI, Graph, Chat und SSE (Priorität des Nutzers)

| Prüfpunkt | Befund | Quelle / Zielphase |
|---|---|---|
| Graph | **fehlt komplett**: kein Tab, keine `GraphView`, `/api/graph` 404, kein `snapshot.graph`, keine Delegationskanten | `SideRail.jsx:4–10`, `api/routes.mjs` → Phase 2/8 |
| Chat-Traceability | Chat zeigt echte Nachrichten, aber keinen Job-/Event-Bezug (obwohl `jobId` in Runtime/Message steckt); StageDetail verschweigt `result.error`/`loopGuard` (Jenova: nur failed/Exit 95) | `ChatView.jsx:190–207`, `StageDetail.jsx` → Phase 3/4/8 |
| Event-Strom | 15 Labels; 6 `evolution.*` erscheinen roh, 4/6 ohne Detail; keine Job-/Thread-Korrelation | `client/leitstand.mjs:10–26,121–159` → Phase 5/8 |
| SSE | verbunden, Replay liefert echte Frames, Resync bei Lücke; Replay löst aber 6 `/api/snapshot`-Requests aus; `evolution.*` → `skipped`; kein mutierender Live-Test | `App.jsx:99–143`, `client/store.mjs:18–25,206–256`; D/E-Live-Messung → Phase 2/8 |
| Mobil 390×844 | Tabs erst bei y≈1400–1582 (nicht im ersten Viewport), KPI-Strip `scrollW 432` bei `clientW 374`, Thread-Klick lässt Chat bei y≈−883, StageDetail öffnet bei y≈2141 außerhalb | D/E-Screenshots, `App.jsx`, CSS → Phase 8 |
| Evolution-UI | API 200, UI fehlt; getrennte Routine nicht sichtbar | `SideRail.jsx`, `/api/evolution` → Phase 5/8 |
| Ehrliche Daten | alle sichtbaren Werte aus Snapshot/SSE/Threads/API; keine Mock-Werte, keine Keys; ehrliche Leerzustände | D/E-Berichte, Live-API |

## Pflichtlektüre — Lesebeleg

Vollständig gelesen (siehe auch [PHASE1_BERICHT.md](PHASE1_BERICHT.md)):

- `AGENTS.md`, `README.md` (Altstand), `package.json`, `.github/workflows/ci.yml`, `factory/api/main.mjs`, `tests/run.mjs`.
- Runtime/DB/Recovery (Mapper A): `api/{routes,sse,auth,http,route-helpers,threads,missions}.mjs`, `core/{contract,status,config,paths,events}.mjs`, `events/log.mjs`, `runtime/{store,store-schema,store-router,thread-store,evolution-store,service,service-workspaces,workspace,workspaces,apply-target,turn,routing,tools,loop-guard,missions,chat,chat-service}.mjs`.
- Skills/Prompts/Lernen/RPG (Mapper B): alle `factory/evolution/{blocks,evidence,prompts,routine,service}.mjs`, alle `factory/skills/{blocks,builtins,index,loader,model,progression,run,select}.mjs`, `runtime/evolution-store.mjs`, `api/evolution.mjs`, einschlägige Tests (`evolution.test`, `prompts.test`, `select.test`, `api/evolution.test`, `learned-blocks.test`).
- Router/Parität (Mapper C): `core/{keys,config}.mjs`, `runtime/{providers,llm-client,key-pool,routing}.mjs`, `api/{auth,static,routes}.mjs`, `providers/index.json` (14 Anbieter), `contracts/output.json`, `devtools/migration/*`, `devtools/gates/migration-register-gate.mjs`, Register (Skriptanalyse 1035 Einträge), main-/Upstream-Vergleichsmodule.
- UI (D/E): `factory/app/{App,ChatView,SideRail,EventStream,GameStage,StageDetail,TopBar,WorkspaceSelect,views,MissionsView}.jsx`, `client/{api,store,sse,chat,threads,leitstand,workspaces,missions}.mjs`, `cast.mjs`, `assetMap.mjs`.

**Ungelesen/offen markiert:** 21 Top-Level-Skill-MDs + `factory-daemon/SKILL.md` und 35 Rollenprompts wurden inventarisiert (SKILLS-Zeilen), nicht alle zeilenweise gelesen; weitere Skill-Testsuiten nur über Fall-IDs inventarisiert; Main- und Upstream-Code nur gezielt für Domänenfunktionen gelesen, nicht alle 1187/1035 Dateien; kein Live-Provider-Lauf; kein CI-Lauf; kein vollständiger WCAG-/Screenreader-Audit.

**Detailbelege** (gitignored): `.freebuff/context/phase1-mapper-{A-runtime-db-recovery,B-skills-learning-rpg,C-router-parity}.md`, `.freebuff/context/phase1-ui-{d,e}-report.md`, `.freebuff/context/phase1-*-evidence.log`.
