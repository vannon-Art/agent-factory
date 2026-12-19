# Architektur — Funktionslandkarte und Ist-Stand

Stand: 19.12.2026. Diese Datei beschreibt die logische Struktur, die realen Module und die Grenzen des aktuellen Stands. Aktuelle Test-, Mutations- und LOC-Zahlen stehen im [Testkatalog](TESTKATALOG.md), im Marker von AGENTS/TESTGATE/README und im [Testlinien-Audit](AUDIT_TESTLINIE.md). Die Dateien unter `docs/discovery/` sind datierte Schnappschüsse der Baseline `5e6951a`; M1–M8 bleiben offen.

## 1. Funktionslandkarte

```
                  ┌──────────────────── Fundament (factory/core) ────────────────────┐
                  │ status + contract + events (21 Typen) + paths + keys + config    │
                  │ factory-home (.factory/ Layout, FACTORY_HOME, Legacy-Kopie)     │
                  └───────┬───────────────────────┬──────────────────────┬───────────┘
                          │                       │                      │
    ┌─────────────────────▼──────────────┐  ┌─────▼──────────────┐  ┌───▼────────────────────┐
    │ Runtime (factory/runtime)          │  │ Eine Skill-Engine  │  │ Lieferung (factory/     │
    │ Queue/Turn/Tools/Vertrag/Missionen │◄─┤ factory/skills/    │  │ delivery): udiff/apply/ │
    │ Workspaces + Store-Router          │  │ loader/select/run  │  │ report/deliverable/     │
    │ Evolution-Routine + Key-Pool       │  │ progression/XP     │  │ fs-apply                │
    └───────┬──────────────────┬─────────┘  └────────────────────┘  └───────┬────────────────┘
            │                  │                                           │
  ┌─────────▼────────┐ ┌───────▼────────────────────────────┐   ┌──────────▼───────────────┐
  │ Event-Log je     │ │ Workspace-Registry (registry.db)   │   │ Patch + Bericht + Paket  │
  │ Workspace, seq   │ │ + Store-Router: stores/<id>/       │   │ {status, patch, report}  │
  │ 1..n, JSONL      │ │ runtime.db + events.jsonl          │   └──────────┬───────────────┘
  └─────────┬────────┘ └────────────────────────────────────┘              │
            │                                                              │
  ┌─────────▼───────────────────────────────────────────────────────┐      │
  │ API (factory/api): Auth-Wand, /api/workspaces, /api/snapshot,   │◄─────┘
  │ /api/jobs, /api/missions, /api/threads, /api/contracts,         │
  │ /api/deliverables + apply, /api/skills, /api/agents, /api/graph,│
  │ /api/evolution, /api/hub, /api/events, SSE /api/events/stream   │
  └─────────┬───────────────────────────────────────────────────────┘
            │
  ┌─────────▼───────────────────────────────────────────────────────┐
  │ UI (factory/app -> factory/ui-dist): Leitstand mit 7 Tabs       │
  │ Chat, Quests, Missionen, Hub, Figuren, Beute, Evolution;        │
  │ Spielbühne = Graph, EventStream, StageDetail, TopBar, SideRail, │
  │ WorkspaceSelect, Chat-Spalte; Client-Module in factory/app/client│
  └─────────────────────────────────────────────────────────────────┘
  CLI (factory/cli/mission.mjs): Registry + Store-Router + Migration,
  Default-Workspace, Tick, Deliverable optional in getrenntes Ziel

  Querschnitt, physisch getrennt:
  devtools/  gates (message, commit, loc-cap, mutation, aggregate, migration,
             error-index, failure-format), catalog (Testkatalog + Schema-Sync),
             tools (affected-tests, merge-test-cache), migration/register, flow (Altlast), CI
  tests/     Runner, Cache, Harness, Pflichtfaelle, Mutationen (tests/mutation/*.json)
```

## 2. Schichten und Module

### Fundament — `factory/core/`
- `status.mjs`: Exit-Codes (`0` ok, `3` keine Keys, `90` Anbieter nicht verfügbar, `91` Key abgelehnt, `92` vor Start blockiert, `93` Kontextüberlauf, `94` Route erschöpft, `95` Vertrag ungültig, `96` offen, `97` Rolle unbekannt, `98` abgebrochen, `99` Laufzeitfehler) und Statusmenge (`complete`, `complete_with_warnings`, `partial`, `blocked`, `invalid_input`, `invalid_output`).
- `contract.mjs`: validiert den JSON-Ergebnisvertrag (`role`, `status`, `summary`, `evidence`, `board`), Rollenpflichten (§ siehe Rollen), optionale Delegationspläne (`DELEGATION_LIMIT = 8`, bekannte Rollen, keine Selbstdelegation an `orchestrator`).
- `events.mjs`: **21 Event-Typen** — `provider.resolved`, `job.assigned/started/waiting/blocked/completed/failed`, `skill.learned/upgraded/activated`, `progression.level_up`, `delivery.created/applied`, `thread.created`, `thread.message`, `evolution.routine.queued/completed/failed`, `evolution.block.generated`, `evolution.intent.updated`, `evolution.model.changed`. Jeder Typ hat Pflichtfelder und mindestens einen echten Erzeuger; tote Typen enden als `event_type_unknown`.
- `paths.mjs`: relative Pfade, kein `..`, keine Nullbytes; Schreibschutz für `.git`, `.githooks`, `.env*`, `keys.env`, `factory/secrets`.
- `keys.mjs`: eine Key-Logik. Lookup: `FACTORY_KEYS_FILE` → `<FACTORY_HOME>/keys.env` (ohne `FACTORY_HOME`: `.factory/keys.env`; gesetztes `FACTORY_HOME` schließt `<root>/.factory/keys.env` aus) → `factory/keys.env` → `factory/.env` → `.env` im Root → Default `factory/keys.env`. Prozess-Env schlägt die Datei, jede Abfrage liest frisch, nach außen nur Metadaten. Parser tolerant für Notizen und streng für `NAME=wert`-Zeilen (BOM, CRLF, `export`, Quotes, Komma-Listen, Zeilenfortsetzung, Inline-Kommentar nur nach Leerzeichen + `#`); `KEY: wert` ist streng ein Fehler und tolerant Freitext.
- `config.mjs`: `loadConfig()` liest `factory/config.json` (Override `FACTORY_CONFIG_FILE`), Defaults `port 7717`, `host 127.0.0.1`, `workers 3`, `maxSteps 6`, `heartbeatMs 30000`, `autonomy 2`, Budgets; kaputtes JSON wirft `ConfigError`.
- `factory-home.mjs`: `.factory/`-Layout (`data/registry.db`, `data/stores/<id>/{runtime.db,events.jsonl}`, `workspaces/<id>`, `targets/<id>`, optionale `keys.env`), `FACTORY_HOME`, `ensureFactoryHome`, einmalige Legacy-Kopie fehlender Dateien ohne Löschen (`migrateLegacyFactoryHome`).

### Runtime — `factory/runtime/`
- `providers.mjs`: Katalog `factory/providers/index.json` (nvidia, agnes, openrouter, groq, gemini, ollama), `resolveProvider`/`resolveProviderPool`, Key-Slots inkl. `_2`/`CCR`-Fallbacks, `FACTORY_PROVIDER`/`FACTORY_MODEL`/`FACTORY_PROVIDER_POOL`, `retired: true` zentral ausgeschlossen, keyless Anbieter nur als letzter Ausweg.
- `llm-client.mjs`: OpenAI-kompatibler Client mit injizierbarem `fetch`; 401/403 → `key_rejected` ohne Upstream-Body; 429/5xx/Netz/Timeout → `provider_unavailable` mit redigiertem, gekürztem Body (Key-Echo wird durch `[redigiert]` ersetzt); Timeout über `AbortController`.
- `tools.mjs`: `list_files`, `read_file`, `write_file`, `run_check`; `WRITE_ROLES = ['editor']`, `CHECK_ROLES = ['gate']`; andere Rollen sehen das jeweilige Werkzeug nicht und ein verbotener Aufruf endet als `tool_forbidden` ohne Dateiänderung bzw. ohne Lauf. `run_check` verlangt genau eines von `path` (Testdatei) oder `script` (freigegebenes package.json-Skript).
- `evidence.mjs`: Whitelist für Gate-Prüfläufe (`tests/cli-test.mjs`, `tests/mcp-smoke.mjs`, `tests/mcp-http-test.mjs`) und Skript-Allowlist (`DEFAULT_SCRIPT_ALLOWLIST = ['test']`, `checkScripts` erweitert sie), startet nur gelistete Pfade als `node <pfad>` oder freigegebene Skripte als `npm run --silent <skript>` (Exit-Code bleibt erhalten) ohne freie Shell, schützt Umgebungsvariablen vor Secrets, schreibt Protokolle (Exit-Code, stdout, stderr) unter `<evidenceDir>/<jobId>/`, liefert `result.testProtocols`/`result.escalations` und prüft Gate-Behauptungen gegen echte Protokolle (`test_without_protocol`, `protocol_contradicts_claim`). Ein nicht freigegebenes Skript endet ohne Lauf als `check_not_whitelisted`.
- `store.mjs` + `store-schema.mjs`: SQLite über `node:sqlite`; PRAGMAs WAL, `synchronous=FULL`, `foreign_keys=ON`, `busy_timeout=5000`, `wal_autocheckpoint=512`; Schema v3 (`jobs`, `missions`, `skill_progress`, `threads`, `thread_messages`, `prompt_blocks`, `skill_blocks`, `routine_runs`, `routine_notes`, `routine_intents`, `runtime_settings`); Migration v0/v1/v2 → v3 mit Datenerhalt; `store_schema_too_new` bei Zukunftsversion; `claimJob` (queued → running), persistiertes `markDeliverableApplied`.
- `evolution-store.mjs`: Prompt-/Skill-Blöcke, Routine-Läufe, Notizen, Intents, Settings mit Validierung, Sortierung, Limits; in `store.mjs` gespreadet. `evolution-delete.mjs` löscht Blöcke per ID für die Duplikatbereinigung.
- `thread-store.mjs` + `chat.mjs` + `chat-service.mjs`: Threads/Nachrichten mit stabiler Sortierung und ehrlichen Fehlern; Chat-Service validiert, persistiert Nutzer-/Assistentennachricht und Events, führt den echten Turn mit History (max. 20) aus, reiht Evolution ein und beendet Fehler als `failed`/Exit 99 ohne hängenden Job. Inline-Delegationen laufen als echte Kind-Jobs mit eigenen Nachrichten; `gate`-Kinder laufen in der Stufe `final-gate`. Ein Chat-Turn stößt per `scheduleTick` den Tick an, der eingereihte Routine-Läufe drainiert.
- `workspaces.mjs`: Registry (Default, Env `FACTORY_WORKSPACES` readOnly, DB-Einträge, max. 24, ID-Regex, realpath/Pfadschutz, Duplikat/Verschachtelung, öffentliche Sicht ohne Host-Pfade); verwaltete Workspaces unter `.factory/workspaces/<name>` (exklusiv, Symlink-/Bestandsschutz), automatische Erkennung abgelegter Ordner.
- `store-router.mjs`: pro Workspace `<dataDir>/stores/<id>/runtime.db` + `events.jsonl`, `hasStore` ohne Seiteneffekt, Busy-Guard beim Entfernen, Default-Migration ohne Überschreiben.
- `service-workspaces.mjs`: Gateway, readOnly/unavailable, getrennte Apply-Ziele (`<FACTORY_HOME>/targets/workspaces/<id>`), Scan öffnet keine unbenutzten Stores.
- `missions.mjs`: sieben Stufen `plan → plan-review → implement → adversarial-review → harden → final-gate → push` mit festen Rollen; `verdict: block` ist kein eigener Halt, der Status entscheidet.
- `turn.mjs`: `job.started` → Rolle/Prompt → Skill-Auswahl (max. 3, inkl. gelernter Skills) → ggf. Prompt-Assembler + `promptPlan` → Provider-Pool/Route → `provider.resolved` → Werkzeugschleife bis `maxSteps` → Vertrag validieren → Skill-Validatoren (inkl. Gate-Evidenzprüfung) → Deliverable bei Dateiänderung → `testProtocols`/`escalations` an das Ergebnis hängen → XP/Events → Job abschließen. History wird zwischen Systemprompt und aktueller Nachricht eingefügt; Key-/Anbieter-Rotation bei 401/403, 429, ≥ 500 und statuslosen Netz-/Timeout-/Leerantworten (dann nächster Key, danach nächste Pool-Route), `attempts` ohne Key-Werte; siehe [ROUTING.md](ROUTING.md).
- `routing.mjs`: `REVIEW_ROLES`, `routeHistory`, `chooseRoute`, `routeOrder`, `runWithRoutes`; Prüfrollen meiden das Modell früherer Ersteller derselben Mission, solange ein anderes Pool-Modell verfügbar ist; Key-Leases über `key-pool.mjs`. Failover-Matrix und Pool-Reihenfolge: [ROUTING.md](ROUTING.md).
- `key-pool.mjs`: `acquire({providerId, keys, exclude})` liefert eine Lease für genau einen freien Key-Slot, wartet bei Belegung, gibt im `finally` frei; `stats()` nur Zähler, nie Key-Werte.
- `apply-target.mjs`: `FACTORY_APPLY_DIR`, Default `<FACTORY_HOME>/targets/default` (ohne `FACTORY_HOME`: `.factory/targets/default`), `assertSeparateTarget` (lexikalisch + realpath; gleiche, verschachtelte oder über Symlinks verbundene Ziele → `apply_target_invalid`), `applyTargetStatus`.
- `service.mjs`: `createRuntime({applyDir, router, evolution, checkWhitelist, checkScripts, evidenceDir})`; ohne Router Einzel-Store, ohne `evolution` bleibt die Routine aus; `evolution: { routine: false }` aktiviert Prompt-Assembler und gelernte Skills ohne Hintergrund-Routine (CLI-Mission). Mit Router Default-Kontext + Workspace-Gateway; `submitJob`, Missionen, `runNext`, `tick`, `applyDeliverable`, `applyStatus` akzeptieren `workspace`; Ketten bleiben im selben Workspace; Kontext-Guard max. 50 Routinen; öffentliche Fassade `evolutionSnapshot`/`setEvolutionModel`/`dedupeEvolutionBlocks`; `unlockHubUpgrade` (Hub).
- `orchestrator.mjs`: `buildOrchestratorBrief` (inkl. Ausführungsrecht: nur `gate` führt Testdateien mit `run_check` aus), deterministisches `planDelegation` (Auto-`kontext` vor Editor in nicht-leerem Workspace, aber nur wenn die Rolle vorhanden ist, direkter Editor im leeren Space, Auto-`gate` in Stufe `final-gate` bei Testprotokoll-Aufträgen, Auto-`crosscheck` bei `team-lead`, Contract-Snapshot-Pfad für Prüfrollen), `delegationAllowed` (Kinder nur bei `complete`/`complete_with_warnings`; blockierte oder unvollständige Orchestrator-Verträge starten keine Kinder), `decorateDelegationGoal`, `jobDigest`.
- `contract-snapshots.mjs`: Contracts als `.factory/contracts/<id>.json`, Liste/Lesen/Anpassen mit `.rev<n>.json`-Archiv; `service-apply.mjs` lagert den Apply-Teil für den LOC-Cap aus.
- `loop-guard.mjs`: stoppt identische Fehlersignaturen in zwei Generationen über `result.loopGuard` ohne neues Event/Schema.
- `evolution/` (`service.mjs`, `routine.mjs`, `prompts.mjs`, `prompt-budget.mjs`, `blocks.mjs`, `evidence.mjs`, `hub.mjs`): zweiphasige Routine getrennt von der Projektarbeit — Phase 1 liest Dossier + Anomalien und erzeugt einen Auftrag; Phase 2 bekommt neuen Kontext nur mit Auftrag + Inventar und liefert getrennte Prompt-/Skill-Blöcke und Intents; Schreiben erst nach vollständiger Validierung, Fehler sichtbar `failed`. Prompt-Assembler nach strukturierten Signalen (Rolle, Stufe, Skill-ID, Part, Gewicht, Budget), nie per Regex auf Auftragstext: Identität und Ausgabe-Schema (`Ausgabe`/`CONTRACT`) sind Pflicht und werden nie gedroppt, Skills sind kürzbar, `droppedParts`/`truncatedParts`/`droppedBlocks` stehen im `promptPlan`. Das Budget ist offen (`null`, erster Lauf), bis `prompt-budget.mjs` aus echten `promptPlan.chars` je Rolle eine Unter-/Obergrenze ableitet (ab 3 Messwerten, danach gilt die Obergrenze); `weitblick` im Hub hebt die gelernte Obergrenze um 20 % an. `hub.mjs` projiziert echte Daten (Fortschritt, Upgrades mit Voraussetzungen, Figuren, Beute, Pfade) und schaltet Upgrades frei; ohne aktive Evolution `hub_disabled`. `duplicates.mjs` normalisiert Prompt-/Skill-Inhalte, bereinigt doppelte Blöcke in der DB (je Status bleibt der schwerste, bei Gleichstand der älteste) und wird beim Service-Start sowie vor jeder Routine ausgeführt; neue Routine-Entwürfe verwenden bestehende Blöcke wieder und verwerfen Dubletten im selben Lauf. Versionsreihen desselben Titels (`v2`-`v5`, `(v3)`, `Version 4`, `rev 5`) bilden eine Familie: es bleibt der schwerste, bei Gleichstand der neueste Block; Routine-Entwürfe ersetzen ältere Blöcke derselben Familie. Phase 1/2 lesen JSON auch aus Prosa oder Codeblöcken (balancierte Klammern statt Regex). Aufrufbar über `runtime.dedupeEvolutionBlocks()`; Snapshot und Routine-Ergebnis zeigen nur die verbliebenen Blöcke.

### Skills — `factory/skills/` und `factory/skill/`
- `loader.mjs` liest `factory/skill/**/*.md` (22 Dateien) und Rollen-Trigger aus `factory/roles/*.txt` (35 Rollen), nimmt Builtins auf; doppelte IDs, unbekannte Rollen und kaputte Dateien sind benannte Fehler.
- `select.mjs`: deterministisch (Rollentreffer 3, Stufe 2, Stichwort 1, Gleichstand nach ID, max. 3 Skills), inklusive gelernter Bausteine; `blocks.mjs` gruppiert aktive Skill-Blöcke mit Duplikatfehler `skill_duplicate`.
- `run.mjs`: Validator-Runner; `progression.mjs`: XP an derselben Skill-ID (`complete` 10, `complete_with_warnings` 6, `partial` 2, sonst 0), Skill-Schwellen `[0, 30, 80, 150, 250, 400]`, Rollen-Level `1 + floor(Gesamt-XP / 100)`.
- `factory/skill/factory-daemon/SKILL.md` und `factory/skill/factory-ui.md` beschreiben Daemon-Routen, `.factory/`-Layout, Keys, 21 Events, sieben Tabs und das Apply-Ziel auf dem aktuellen Stand; `tests/skills/contract-consistency.test.mjs` bewacht den JSON-Ergebnisvertrag.

### Lieferung — `factory/delivery/`
- `udiff.mjs` (reiner Unified Diff, lehnt Binärinhalt/unsichere Pfade ab), `apply.mjs` (strikte In-Memory-Anwendung), `report.mjs` (Bericht aus Vertrag + Dateien), `deliverable.mjs` (`{id, createdAt, status, patch, report, files}`, `complete` nur mit Patch und bestandenem Test), `fs-apply.mjs` (Pfadschutz, Vorabberechnung, Rollback bei Schreibfehler). Ziel immer das getrennte Apply-Ziel.

### API, Auth und Ereignisse — `factory/api/`, `factory/events/`
- `events/log.mjs`: JSONL-Event-Log je Workspace, monotone Sequenz, Validierung gegen `core/events.mjs` (21 Typen), Abo für SSE; kaputte/doppelte/nicht-monotone Zeilen werfen beim Laden.
- `auth.mjs`: Loopback ohne Token frei; mit `FACTORY_AUTH_TOKEN` oder exponiertem Host gilt die Wand für alle `/api`-Routen außer `GET /api/health`; Bearer oder `x-factory-token`, `timingSafeEqual`, Query-Token abgelehnt; exponierter Host ohne Token startet nicht.
- `routes.mjs` u. a.: Health, Workspaces, Snapshot, Jobs, Missionen, Threads, Deliverables/Apply, Skills, Agents, Events/SSE, Graph, Contracts, Evolution, Hub, statische UI aus `factory/ui-dist`. Fehlerform `{error, code}`, Body-Limit 1 MiB.
- `api/evolution.mjs`: `GET /api/evolution`, `PUT /api/evolution/model`; 409 `evolution_disabled` wenn aus, Validierung, 405/404, nur Metadaten.
- `api/hub.mjs`: `GET /api/hub`, `POST /api/hub/unlock`; 409 `hub_disabled`/`hub_upgrade_locked`, 404 `hub_upgrade_unknown`, 405, Workspace-Scoping, Auth-Wand.
- `api/threads.mjs`: `/api/threads` GET/POST, `/api/threads/:id` GET, `/api/threads/:id/messages` GET/POST; strenge Bodies (`title` 1–120 optional, `role` Pflicht, `text` 1–4000), 422 `thread_invalid`/`message_invalid`, 404 `thread_missing`, 409 `thread_exists`/`message_exists`.
- `api/contracts.mjs`: `GET/PUT /api/contracts*` für Contract-Snapshots; `api/missions.mjs`: `GET/POST /api/missions`, `GET /api/missions/:id` (201, nicht blockierend, `{goal}` 1–4000, keine `mission.*`-Events); `api/workspaces.mjs`: `GET/POST/DELETE /api/workspaces`, Workspace-Scoping per `?workspace=`/Body, Fehlercode-Mapping.
- `main.mjs`: `startDaemon` lädt Konfiguration, bootstrapet `.factory/`, migriert Legacy, öffnet Registry/Store-Router, baut Skill-Engine, Runtime mit Router und `evolution: true`, Auth-Wand und Server; `npm start` loggt nur die Adresse.

### UI — `factory/app/` und `factory/ui-dist/`
- **Sieben Tabs:** Chat, Quests, Missionen, Hub, Figuren, Beute, Evolution (`SideRail.jsx` als volle Kopfleiste mit Figuren-Schnellwahl und Credits). Der Chat steht als erste Spalte links, die Spielbühne rechts und standardmäßig breiter (`.workbench` 0.78fr/1.22fr); `Buehne gross` schaltet auf volle Arbeitsbreite, unter 900 px wird gestapelt. `StageColumn.jsx` bündelt Bühne, Tab-Ansicht, `StageSubpanels.jsx` (Kontext, Ereignisse, Verlauf aus `client/stage-context.mjs`) und `StageDetail`; `StageGraph.jsx` trägt ein Ebenen-Untermenü, `StageTooltip.jsx` den Knoten-Tooltip, `stage-deck.css` die Gestaltung. Die Spielschicht (`ChronicleFeed.jsx` als Standard-Chronik, `GameHud.jsx` als Hauptquest-HUD, `client/game-story.mjs` für Chronik-Beats, Quest-Fokus und Figuren unterwegs) arbeitet ausschließlich mit echten Events, Jobs, Missionen und Threads; der Schalter `Arbeit zeigen` in `TopBar.jsx` (Standard aus, `data-work` am App-Root, `story.css`) blendet technische Details erst auf Wunsch ein. Neue Threads starten fest bei Shinon/`orchestrator`; die Figurenauswahl im Thread-Formular ist entfernt.
- `App.jsx`: Leitstand, SSE-Lebenszyklus, Workspace-Auswahl, Latest-Guard, Tabs; `view`-Komponenten `ChatView.jsx`, `MissionsView.jsx`, `MissionHistory.jsx`, `views.jsx` (`QuestsView`, `FiguresView`, `LootView`, `HubView`), `EvolutionView.jsx`, `GameStage.jsx`, `StageGraph.jsx`, `StageDetail.jsx`, `StageDetailSpuren.jsx`, `StageNodes.jsx`, `StageIdleStory.jsx`, `TopBar.jsx`, `SideRail.jsx`, `EventStream.jsx`, `ChatEffort.jsx`, `ChatFollowUps.jsx`, `NoticeBar.jsx`, `WorkspaceSelect.jsx`, `WorkspaceManager.jsx`. Bildflächen und Kartenstile liegen in `deck.css`; `views.jsx` und `MissionsView.jsx` nutzen ausschließlich `assetMap.mjs` (Porträt, Zustandsbild, Raum, Requisite) und zeigen bei fehlenden Assets Initialen. Der `StageGraph` unter 760 px scrollt seitlich (`stage-graph-pan`), Rollenkarten skalieren per `cqw`.
- `HubView.jsx` + `client/hub.mjs`: normalisiert Hub-Daten, zeigt Stufe/XP, Verbesserungen mit Voraussetzungen und Freischalten, Figurenfortschritt und Beute; Fehler ehrlich (`hub_disabled`, `hub_upgrade_locked`, `hub_upgrade_unknown`, `invalid_response`).
- `EvolutionView.jsx` + `client/evolution.mjs`: getrennte Routine-Ansicht mit Modellwahl (`PUT`), Läufen, Prompt-/Skill-Blöcken, Intents und Notizen; Werte nur aus `GET /api/evolution`; Fehler ehrlich (`evolution_disabled`, 401, 404, 5xx, `invalid_response`).
- `client/store.mjs`: reiner Reducer (`applySnapshot`, `applyEvent`, `setConnected`, `needsSnapshotRefresh`, `listJobs`, `listLoot`, `listMissions`, `listThreads`, `listThreadMessages`); Duplikate `seq <= lastSeq` ignoriert, Lücken setzen `needsResync`, unbekannte Events werden gezählt (`skipped`), `evolution.*` wird als Routine-Ereignis geführt; Job-Zustände aus `payload.state`; `needsSnapshotRefresh` für `delivery.created/applied`, `job.completed/waiting/blocked/failed`, `job.assigned` (`MISSION_REFRESH_EVENTS`).
- `client/sse.mjs`: SSE-Parser; `client/api.mjs`: HTTP-Client (Token als `Authorization: Bearer`, Query-Token nie) mit Snapshot, Jobs, Deliverables/Apply, Events, Missionen, Threads, Workspaces, Graph, Contracts, Evolution, Hub; `client/workspaces.mjs`, `client/missions.mjs`, `client/threads.mjs`, `client/chat.mjs`, `client/chat-followups.mjs`, `client/leitstand.mjs`, `client/trace.mjs`, `client/evolution.mjs`, `client/hub.mjs`, `client/stage-*.mjs`, `client/idle-story.mjs`, `cast.mjs` (fünf Kernfiguren, 35 Rollen), `assetMap.mjs` (einzige Pfadwahrheit; 81 PNG + 3 WOFF2 unter `factory/app/public/assets` mit Lizenzen).
- Keine erfundenen Agenten, Jobs, XP, Drops, Prozente oder Keys. Leere Listen bleiben leer; fehlende Werte heißen „unbekannt“. Kein Polling; einziger regulärer Netzverkehr sind Snapshot, SSE und Nutzeraktionen. Browser-/E2E-Tests laufen manuell im Preview-Browser (Vorher-/Nachher-Screenshots gitignored), `build:ui` allein ist kein DOM-Beleg.

## 3. Datenfluss und Regeln
- **Eine Erzählwahrheit:** Runtime-Ereignisse mit monotoner Sequenz speisen HTTP, SSE und UI; die UI baut ihren Zustand aus Events und Snapshots. Detailbedürftige Events lösen einen Snapshot-Abgleich aus; Routine-Ereignisse bleiben von Projektarbeit getrennt.
- **Physische Trennung:** `factory/` importiert nie aus `devtools/` oder `tests/`; `devtools/` und `tests/` dürfen Produktmodule importieren. Delivery bleibt rein, nur `fs-apply.mjs` berührt das Dateisystem.
- **Lokale Daten:** `.factory/` und Altpfade (`factory/data/`, `factory/state/`, `factory/workspaces/`, `factory/targets/`), `factory/ui-dist/`, `.env*`, `keys.env` und das Test-Cache-Overlay sind gitignored und nicht im Index.
- **Regeln brauchen Belege:** Jede neue Regel braucht Pflichtfall und Mutant; LOC-Cap und Test-Schema werden von Gates erzwungen; Doku ist immer Teil desselben Commits.

## 4. Testlinie und Werkzeuge
- **Runner:** `tests/run.mjs` mit Fast-/Hard-Tiers aus `tests/test-schema.json`, Pflichtfällen je Datei, strikten Scopes, Timeout pro Datei, JSON-Ausgabe und Fehlerzeilen `datei:zeile E_CODE meldung`. Details im [Testgate](TESTGATE.md).
- **Cache:** Basis `tests/.cache/test-cache.json` versioniert in jedem Klon; lokal liest der Runner Basis + gitignoriertes Overlay `tests/.cache/test-cache.local.json` und schreibt nur das Overlay; CI setzt `FACTORY_TEST_CACHE_FILE=tests/.cache/test-cache.json`. Schlüssel: Plattform, Architektur, Node-Major, Runner-/Harness-Stand, Inhalt, Importkette, berührte Daten; rote Dateien nie gecacht.
- **Testauswahl:** `devtools/tools/affected-tests.mjs` nutzt Git-Diff, Importgraph und Mutationsmanifest-Scopes; Doku/Cache skippt, Infrastruktur/Unabbildbares geht auf `fast-all`; lokale Linie ist `npm run gate` (`test:changed` + Gates), vor dem Push `npm run gate:full`.
- **Katalog/Audit:** `devtools/catalog/catalog-gate.mjs` erzeugt Katalog, Marker und synchronisiert `--write` das Test-Schema (neue Tests → `fast`, `hard` bleibt explizit, veraltete Einträge raus); `--check` prüft Bytegleichheit, Tier-Abdeckung, Manifest-Scopes und Produkt-Erreichbarkeit/Ausnahmen. `devtools/gates/error-index.mjs` pflegt `docs/FEHLERINDEX.md` mit deduplizierten Fundstellen. `docs/AUDIT_TESTLINIE.md` hält Messwerte und Noten fest.
- **Mutation:** `devtools/gates/mutation-gate.mjs` prüft Baseline und Kill-Kriterium, läuft mit `--no-cache`; CI fährt 8 Shards + Aggregat erst nach grüner schneller Linie. Manifeste in `tests/mutation/*.json`.
- **CI/Release:** `.github/workflows/ci.yml` fährt `quick` auf Ubuntu und Windows, `mutation` nach `quick`, `aggregate`, danach `cache` nur auf `sammel` nach komplett grünem Lauf mit Nachrichten-Gate und Rebase-Retry. `main` bekommt nur freigegebene grüne Stände aus `sammel` per Merge und fährt denselben Workflow; `.github/workflows/watch.yml` führt rote Push-Läufe als Issue.

## 5. Abhängigkeiten

| Paket | Bereich | Verwendung |
|---|---|---|
| `react`, `react-dom` | dependencies | UI in `factory/app/` |
| `vite`, `@vitejs/plugin-react` | devDependencies | `npm run build:ui`, `npm run dev:ui` |
| `sharp` | devDependencies | deklariert, ungenutzt — Altlast |

Alles Weitere nutzt Node-eingebaute Module (`node:sqlite`, `node:http`, `node:crypto`, `fetch`). Keine neuen Abhängigkeiten ohne Not.

## 6. Ehrliche Grenzen (IST-Stand)
- **Gebaut und belegt:** M0 Register/Gate, F1 Workspaces, F2 Chat/Threads + Leitstand-Spielbühne, F3 Bühne = Graph, E1 Evolution-Grundlage + Evolution-Ansicht, Hub/Gildenbrett mit `/api/hub`, lokales `.factory/`-Zuhause, Testlinie mit Cache-Overlay, Schema-Sync, Fehlerindex und Mutations-Shards.
- **Offen:** M1 Runtime-Kern, M2 Delegation/Recovery, M3 Durchsetzung von `independence` im Contract-Validator, M4 Lern-Ledger/idempotentes XP, M5 RPM/TPM/Health/Budget/MCP/Vision, M6 Release/Git-Service, M7 Gewichts-Historie/Rollback, M8 Production-Readiness mit `0 open` im Register; F4 Git-Werkzeuge, F5 Issue-Pipeline, F6 Branch-Management; echte Provider-Abnahme mit der Keys-Datei. Die Routine ist mit Fake-LLM getestet; ein Live-Lauf wird nicht behauptet.
- **Betriebsgrenzen:** keine Owner-/Mandantentrennung (Workspaces trennen Daten, nicht Benutzer); `?token=` bleibt in der URL; `DELETE /api/workspaces/:id` löscht nach Job-Guard endgültig (kein Papierkorb); Env-Workspaces sind readOnly; `tick` bedient Kontexte sequenziell bzw. mit `config.workers` parallel über den Key-Pool, ohne RPM-/Budgetsteuerung.
- **Browser/E2E:** manuell in eigenen Umgebungsmöglichkeiten ohne vordefinierte Skripte und nicht in CI; `build:ui` ist ein Build-Beleg, kein DOM-Beleg. Der im Diskurs erwähnte ältere Windows-Discovery-Befund (3 rote Altfälle auf `5e6951a`) ist ein datierter Schnappschuss; die CI-Matrix prüft Ubuntu und Windows mit denselben Schritten, ein bestätigter Windows-Lauf nach diesem Stand wird erst nach Beobachtung behauptet.
- **Assets:** 81 PNG + 3 WOFF2 aus `vannon091118/agent-factory` (`main` `2cdf4b7`) und `vannon-Art/factory-assets` (`main` `497a76c`) unter `factory/app/public/assets` (CC BY 4.0, SIL OFL 1.1); Attribution in `THIRD-PARTY.md` und `factory/app/public/assets/README.md`. Keine erfundenen Bilder oder Fonts.
- **Extern:** `vannon091118/agent-factory` bleibt unberührt; seine Entfernung ist ein offener Post-Rebuild-Schritt, sobald das Rebuild feature-complete ist.
