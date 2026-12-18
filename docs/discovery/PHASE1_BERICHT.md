# Phase 1 — Discovery- & Feature-Completeness-Baseline: Bericht

**Stand:** 18.12.2026 · Zielbranch `vannon-Art/agent-factory:sammel` @ `5e6951a` · Baseline `main` @ `332b5d9` (kein gemeinsamer Vorfahre) · Original `vannon091118/agent-factory` @ `2cdf4b7` (1035 M0-Pfade).
**Nur Discovery, kein Produktcode, Phase 2 gesperrt.** Der uncommittete WIP-Hauptbaum wurde nicht verwendet, nicht gestaged und nicht verändert; Baseline war der saubere Checkout von `5e6951a` unter `.freebuff/context/baseline-5e6951a/`.

## Ergebnis in fünf Sätzen

1. **Runtime-Kern vorhanden, Autonomie-Ebene fehlt:** HTTP-Aufnahme, Queue, 3 Worker, 3 Werkzeuge, Vertrag, Deliverable/Apply, 21 Events, SSE und Chat laufen. Delegation/Job-Baum, Kommando-Bus, Lease/Heartbeat, Checkpoint/Kompression, Cancel/Resume und Crash-Recovery fehlen vollständig.
2. **Datenbank ehrlich klein:** Schema v3 mit 11 Workspace-Tabellen + Registry; von 80 main- bzw. 67 Original-Tabellen sind viele zusammengeführt oder verloren; kein Importpfad; Job + Event nicht atomar; XP ohne Idempotenz und ohne Verhaltenswirkung.
3. **Lernen halb, RPG leer:** Eine Skill-Engine (25 Einträge), Prompt-Assembler, zweiphasige Routine und Modellwahl funktionieren; Skill-Auswahl nutzt aber Wortlogik auf `job.goal`; Gacha, Fusion, Gilden/Beziehungen/Battle fehlen.
4. **Routing/Integrationen teilweise bis fehlend:** Auth, Keys, Key-Pool, 14er-Katalog, Review-Trennung sind belegt; RPM/TPM/Health, wirksame Budgets, MCP, GitHub, Release und Grant-Persistenz fehlen; `publish` ist nur ein Prompt.
5. **UI-/Graph-Priorität nicht erfüllt:** Der Leitstand ist auf Desktop ehrlich datengetrieben und bedienbar; Graph fehlt komplett (`/api/graph` 404), Evolution-Events erscheinen roh, Chat→Job→Event ist nicht nachvollziehbar, Mobil 390×844 hat kaputte Navigation/KPIs/Overlays. **Alle 10 UI-Kategorien beider UI-Agenten liegen unter 8,00 → UI-Abschluss nicht bestanden.**

## Sechs Subagents (4 + 2 Wellen, disjunkte Scopes)

| # | Agent | Scope | Ergebnis / Beleg |
|---|---|---|---|
| 1 | Mapper A | Runtime / DB / Recovery | Flusskanten, 11 Tabellen, DB-Reduktionen, Live-HTTP/SSE, Windows-Testlauf, Widersprüche → `.freebuff/context/phase1-mapper-A-runtime-db-recovery.md` |
| 2 | Mapper B | Skills / Prompts / Lernen / XP / RPG / Gacha / Gilden / Beziehungen / Battle | Eine Engine, zwei Phasen, XP/Intents/Blöcke, Parität zu main/original, Nutzerreviews, Entscheidungen → `.freebuff/context/phase1-mapper-B-skills-learning-rpg.md`; Scope-Lauf `evolution + skills + api/evolution`: 11 Dateien/105 Fälle grün |
| 3 | Mapper C | Router / Provider / Keys / Budgets / MCP / GitHub / Release / Rechte / CI + Parität + M0 | Domänenstatus, Paritätsmatrix, 9 Slices, M0-Inventar, Live 404/200, Scope-Lauf 117 Fälle: 115 grün, 2 Windows-Pfadfehler → `.freebuff/context/phase1-mapper-C-router-parity.md`, `phase1-main-sammel-diff.txt`, `phase1-register-inventory.json` |
| 4 | UI D | Nur UI/UX: Desktop 1440×900, Chat/Graph/SSE/Events, Runtime-Einbindung, Vorher-/Nachher | 10 echte Screenshots (1440×900/390×844), Live-DOM/Netzwerk/API, 10 Einzelnoten, Findings D-01…D-08 → `.freebuff/context/phase1-ui-d-report.md` |
| 5 | UI E | Nur UI/UX: Mobil 390×844, Tabs Quests/Missionen/Figuren/Beute, Evolution-/RPG-/Belege-Projektion, Runtime | 16 echte Screenshots, Live-Messungen (Tabs y≈1400–1582, KPI `scrollW 432`/`clientW 374`), 10 Einzelnoten, Findings E-01…E-08 → `.freebuff/context/phase1-ui-e-report.md` |
| 6 | Reviewer F | Unabhängiger Reviewer (möglichst anderes Modell; Modellgleichheit nicht nachweisbar): 10 Kategorien, Belege, Quelle/Zielphase | Bericht `.freebuff/context/phase1-review.md`; Ergebnis unten im Abschnitt „Unabhängiger Reviewer“ |

Zusätzlich prüfte der `freebuff-auditor` (allein, nach Dateiänderungen) Landkarte, Matrix, DB-Analyse, Screenshots, Backlog, README/AGENTS; Ergebnis unten.

## Lesebelege (Pflichtlektüre)

Vollständig gelesen und mit Pfad/Zeile belegt in den Mapper-Berichten und in [FUNKTIONSKARTE.md](FUNKTIONSKARTE.md#pflichtlektüre--lesebeleg):

- `AGENTS.md`, `README.md` (Altstand), `package.json`, `.github/workflows/ci.yml`, `factory/api/main.mjs`, `tests/run.mjs`.
- Runtime-Store/Schema/Service/Turn/Routing/Tools/Events/API: Mapper A vollständig; zusätzlich alle `factory/evolution/*` und `factory/skills/*` (Mapper B), `core/{keys,config}.mjs`, Provider/Key-Pool/LLM-Client, Migration/Register/Gate (Mapper C), UI-Code und Client (D/E).
- **Ungelesen/offen markiert:** 21 Top-Level-Skill-MDs + `factory-daemon/SKILL.md` und 35 Rollenprompts nur inventarisiert; weitere Skill-Testsuiten nur Fall-IDs; Main/Original nicht jede Datei zeilenweise; kein Live-Provider-Lauf, kein CI-Lauf, kein WCAG-/Screenreader-Audit.

## Live-Belege (Baseline 5e6951a)

- Vite-Preview `http://127.0.0.1:3000/` → 200, Proxy `/api/snapshot` → 200. Daemon `http://127.0.0.1:7717`: `/api/health` 200, `/api/snapshot` mit Token 200 (3 Jobs, 1 Mission, 1 Thread, 19 Events, 1 Progression, 0 Deliverables, kein `graph`/`effort`), ohne Token 401; `/api/evolution` 200 (2 Runs, 2 Prompt-/2 Skill-Blöcke, 1 Intent, 1 Notiz, kein Key-Leak); `/api/threads`, `/api/missions`, `/api/skills` (25), `/api/agents` 200; `/api/graph` **404**.
- SSE `GET /api/events/stream?after=18` → 200 `text/event-stream`, Replay `id: 19`, `: verbunden`, Heartbeat; read-only geprüft.
- Browser (Chromium gegen dieselbe Preview-URL; Preview-Browser bestätigte DOM/Logs): 0 Konsolenfehler, 0 defekte Bilder, 0 fehlgeschlagene Requests; Reduced Motion `0s`; Fokusring 2px; Escape schließt StageDetail; Daemon `/` nach `npm run build:ui` 200 (vorher 404).
- Hinweis: Der Preview-Seed enthält in `job-crosscheck-fail.result.loopGuard.reason='too_many_steps'` ein WIP-Feld, das nicht zu 5e6951a gehört; D/E werteten es nicht als Baseline-Feature (Baseline-UI zeigt es nicht an).

## Gates und Tests — ehrlich

| Prüfung | Ergebnis | Beleg |
|---|---|---|
| `npm run gate:migration` | **grün** („Migrationsregister vollstaendig und regelkonform“), 1035/1035 `open`, Hash `a37bfb28…fb3` | Lauf im sauberen Checkout 5e6951a + `phase1-router-evidence.log` |
| `npm run gate:loc` | **grün** (85 Produktdateien, 110 Werkzeug-/Testdateien, 0 Legacy; Grenze 300/400) | Lauf im sauberen Checkout 5e6951a |
| `npm run build:ui` | **grün** (D/E: gebautes UI unter Daemon `/` 200, Assets 200) | `phase1-ui-d-build.log` |
| `node tests/run.mjs --json` (Windows, sauberer Checkout) | **nicht grün:** 71 Dateien, 781 gezählte Fälle, **778 grün, 3 rot, 0 Timeouts** | Sauberer Nachlauf auf `e24ff40` (gitignored): `core.config.path_override`, `core.keys.override_path` (POSIX- vs. Windows-Pfad), `runtime.store_schema.future_version_rejected` (`EPERM` Temp-Cleanup); ein früherer Lauf unter paralleler Last zeigte 3 Timeout-Dateien und 754 gezählte Fälle, dieser Befund wurde im sauberen Nachlauf nicht reproduziert |
| Linux-Doku-Stand E1 | historisch **71 Dateien/781 Fälle grün** | AGENTS.md/`docs/TESTGATE.md`; auf Windows **nicht als grün bestätigt** (dort 71 Dateien/781 Fälle: 778 grün, 3 rot, 0 Timeouts) |
| `npm run gate:mutation` (voll, Windows) | **ungültig/rot:** Baseline der Scopes `core` und `runtime` (`core/keys.test.mjs`, `core/config.test.mjs`, `runtime/store-schema.test.mjs`) auf Windows rot; 0 Mutanten ausgeführt | Sauberer Lauf auf `e24ff40`, `ok:false` (gitignored); E1-Doku nennt historisch 29 Manifeste/523 Mutanten grün — auf Windows nicht bestätigt |
| Scoped-Läufe | Mapper B: 11 Dateien/105 Fälle grün; Mapper C: 9 Scopes/117 Fälle, 115 grün, 2 Windows-Pfadformat-Fehler; Mapper A: Runtime-Fälle in Windows-Baseline enthalten | `phase1-skills-evidence.log`, `phase1-router-tests.json` |

**Entscheidung:** Keine Assertion wird aufgeweicht, kein roter Test wird als grün berichtet. Die Windows-Plattformlücke (POSIX-Pfadformat, Temp-Cleanup) ist P1-Backlog (Phase 9); die Discovery-Doku behauptet nicht „auf Windows grün“. Da nur Doku/README/AGENTS geändert werden, ist der Doku-Commit kein Produktcode-Commit; die Gates wurden vorher geprüft und die Abweichung hier offengelegt.

## UI-Noten (einzeln, 0,01–10,00; Ziel ≥ 8,00 je Kategorie — nicht erreicht)

| Kategorie | UI D (Desktop 1440×900) | UI E (Mobil/Tabs 390×844) |
|---|---:|---:|
| Verständlichkeit / Informationshierarchie | 7,20 | 6,40 |
| Visuelle Qualität / Kontrast | 7,10 | 6,80 |
| Responsive 390×844 | 6,40 | 5,80 |
| Tastatur / Fokus / A11y / Reduced Motion | 7,60 | 7,10 |
| Lade-/Leer-/Fehlerzustände | 7,20 | 6,90 |
| Ehrliche Daten / Traceability | 6,80 | 6,50 |
| Chat-Nachvollziehbarkeit | 6,60 | 6,20 |
| Graph-/Delegationsdarstellung | 1,20 | 1,00 |
| SSE-Live-Aktualisierung | 6,40 | 6,30 |
| Runtime-Einbindung / API-Konsistenz | 6,90 | 6,80 |

**UI-Abschluss nicht bestanden.** Die Noten sind Einzelnoten mit Evidenz in den D/E-Berichten, kein Durchschnitt. Findings und Korrekturziele (Quelle → Zielphase) stehen in [BACKLOG.md](BACKLOG.md#ui-abschluss-dieser-discovery-nicht-bestanden-ziel--800-je-kategorie).

## Screenshots (echt, unbearbeitet, exakte Viewports, Preview-URL)

Repo-Auswahl unter [`docs/screenshots/discovery/`](../screenshots/discovery/README.md):

| Bild | Größe | Inhalt |
|---|---|---|
| `01-leitstand-1440.png` | 1440×900 | Initialer Leitstand: TopBar-KPIs, 5 Tabs, Bühne mit 5 Figuren, Event-Strom mit 19 Events inkl. roher `evolution.*`-Typen |
| `02-chat-1440.png` | 1440×900 | Thread geöffnet, 2 echte Nachrichten, Lhytaria spricht |
| `03-figur-akte-1440.png` | 1440×900 | StageDetail Lhytaria mit Job, Provider, Key-Slot-Name, letzter Nachricht, Skill Lv 2/30 XP |
| `04-missionen-1440.png` | 1440×900 | Mission 3/7 `implement`, echte Job-Chips `job-editor-done`, `job-queued` |
| `05-figuren-1440.png` | 1440×900 | 5 Figuren-Karten, Lhytaria 30 XP, übrige ehrlich 0 XP |
| `06-mobil-390.png` | 390×844 | Mobiler Initialzustand: überlappende/abgeschnittene KPI-Labels, keine Tabs im ersten Viewport |
| `07-mobil-chat-390.png` | 390×844 | Mobiler Chat nach Scroll: 2 echte Nachrichten + Composer; KPI-Überlauf bleibt sichtbar |

Vollständige Screenshot-Sätze (26 Dateien, `.freebuff/context/phase1-ui-{d,e}-*.png`, gitignored): D mit `before/after-1440`, `after-detail/quests/missions/figures-1440`, `before/after/after-quests-390`, `daemon-1440`; E mit `before/after-1440`, `after-{stagedetail,missions,quests,figures,beute}-1440`, `before-390`, `after-{390,chat,missions,quests,figures,beute,stagedetail,stagedetail-visible}-390`. Entscheidung zu exakten Viewports: Chromium gegen dieselbe laufende Preview-URL, weil das Panel-Screenshot-Werkzeug 592×963 lieferte; Preview-Browser/DOM/HTTP bestätigen die Befunde.

## Nutzerreviews (extrahiert, mit Herkunft)

| Quelle | Anforderung | Verortung |
|---|---|---|
| Aktueller Auftrag | Keine Widersprüche; Subagents entscheiden zugunsten eines professionellen Alltags-Agent-Tools mit Autonomie; Doku simpel/schnell; README an Vannon-Original mit PNG-Stickern, besser formatiert, weniger Technik, mehr Charakter | diese Doku, README, Entscheidungen |
| Mission 1 | Autonomes persistentes Harness; Runtime besitzt Job-Baum, Kontextkompression, Leases, Recovery, Event-Historie, Skill-Auswahl, Lernzustand; SSE/Graph/Chat-Priorität: alles muss nachvollziehbar sein; UI-Screenshots/Noten ohne Mock-Daten; Doku im Phasen-Commit; Push nur `sammel` | [FUNKTIONSKARTE.md](FUNKTIONSKARTE.md), [BACKLOG.md](BACKLOG.md) |
| Phasenplan Phase 2/3 | Transaktionale, datenerhaltende Migration; Job-Baum, Leases, Heartbeat, Cancel/Resume, Checkpoints, 13. Kind abgelehnt, Kill-9 genau einmal | DB-Analyse, Backlog P0-06/07/08 |
| Phasenplan Phase 4 | Contracts versioniert, Rollenrechte technisch, `complete` ohne Test → `partial`, Review-Independence geprüft | Backlog P1-06/07 |
| Phasenplan Phase 5/6 | Eine Engine; strukturierte Signale/Evidenz/Gewichte statt Regex; Zwei-Phasen-Routine mit neuem Kontext; Validierung/Tests/Versionierung/Rollback; Append-only-Ledger, idempotente XP, Aktivierungen/Impulse/Telemetrie; Fusion nur mit Test + unabhängigem Review; Gacha deterministisch/replaybar; Gilden/Relation/Battle nur auf Telemetrie; keine statische Cast-Tabelle als Lernprofil | Mapper B, DB-Analyse, Backlog P1-01…P1-04, P1-12, P2-01 |
| Phasenplan Phase 7 | Providerunabhängiger Katalog mit Health, RPM/TPM, Inflight, Budgets, Cooldowns, Key-Leases, Fallback; MCP mit Allowlist/Auth/Schema/Grants/Provenienz; GitHub/Release nur über abgesicherte Services | Mapper C, Backlog P1-05/08/09 |
| Phasenplan Phase 9 | Crash-/Restart-/Security-/Secret-Redaction-/Observability-/Kosten-/RPM-/Live-Provider-/MCP-/Browser-E2E-Nachweise; CI trennt schnelle/tiefe/E2E-/Mutations-Gates | Backlog P1-10/11/13, P2-03/04 |
| Original-README | „Ein Auftrag rein. Belege raus.“; „Dieses README ist die Bühne, nicht das Handbuch“; Standardadresse 7717, SQLite, Web-Leitstand/HTTP API; letzter Schritt bleibt beim Menschen; Einzelplatz/Loopback | neue README |
| Original `0-REVIEW-VECTOR-MATRIX.md` | Analyse vor Score, Implementierung vor Selbstauskunft, keine erfundenen Befunde, `UNVERIFIED`, Risiko schlägt Durchschnitt | Reviewer/UI-Noten |
| Upstream `todo.md`, `docs/weights.md`, `artifacts/ui-*/README.md` | Skill-Injektion/Budget/Veto; „Ein Gewicht ist eine Entscheidung mit Beweis“; belegte UI-Bilder/echte Bedienfehler (Figur springt, Auswahl schließt beim Ziehen) | Backlog P1-01/02/04, UI-Regressionen, Screenshot-Regeln |
| Main `.github/agents/ui-ux-kritiker.agent.md` | Sequenziell auf 7717, keine erfundenen Daten, Vorher-/Nachher | D/E-Prüfstand |

Ein separates Dokument „NUTZERREVIEWS.md“ existiert nicht; die Quellen sind die obigen. Vollständige Extraktion und Planung: `.freebuff/context/context.md` (gitignored).

## Widersprüche — alle entschieden, keine offenen

| Widerspruch | Entscheidung (Subagent/Lead, Alltags-Agent-Maßstab) |
|---|---|
| M0 „keine offenen Einträge“ vs. 1035 `open` / M8-Closure | Phase 1 prüft Anker, 1035-Abdeckung, Gate, Inventar; 0 `open` bleibt M8 mit menschlichem Owner für `dropped`; keine Registeränderung. |
| Autonomie vs. Freigaben | Autonomie ist Default (`autonomy: 2`), normale Arbeit und lokales Apply laufen ohne Zwischenfreigabe; menschliche Bestätigung nur für echte Außenwirkungen (Push/Release/Agenten-Rechte), Sicherheitsgrenzen technisch. |
| „Kein Wort-Intent-System“ vs. `text.includes(keyword)` in `skills/select.mjs` | Anforderung gewinnt; Wortlogik ist Gap P1-01 (Phase 5). |
| „Ziel ≥ 8,00 je UI-Kategorie“ vs. „Nur Discovery, kein Produktcode“ | Ehrlich unter 8,00 bewerten; UI-Abschluss nicht bestanden; Korrekturziele P0/P1 für Phase 2/8; keine Produktänderung in Phase 1. |
| „Preview-Browser“ vs. exakte 1440×900/390×844-Screenshots | Preview-Browser liefert DOM/Logs/HTTP; exakte Viewports mit Chromium gegen dieselbe laufende Preview-URL, da Panel-Werkzeug 592×963 lieferte; keine Retusche. |
| „SSE live prüfen“ vs. Discovery ohne Datenmutation | Read-only-Replay + Codebeleg; kein mutierender Test im gemeinsamen Seed; Live-Zustellung in Phase 2 mit isoliertem Workspace. |
| Windows-Testlauf rot vs. Doku 781/781 grün | Keine Testaufweichung; Windows-Lücke (Pfadformat, Temp-EPERM) als P1-10 dokumentieren; Windows 781 Fälle/778 grün/3 rot/0 Timeouts, Linux-781/781 nur historisch. |
| Seed-`too_many_steps` vs. Baseline 5e6951a | Seed-Feld stammt aus WIP, ist kein Baseline-Feature, wird nicht bewertet; Baseline-UI zeigt es nicht an. |
| `<code>blocked</code>` (Exit 96) continuable vs. Missionsende | Als Risiko/Testlücke P1-14 dokumentiert, nicht in Discovery geändert. |
| `ui-bundle.yml` (Auto-Commit) vs. gute main-Ideen | Gate-Ideen übernehmen, `ui-bundle.yml` und unetikettierte `continue-on-error` verwerfen. |
| Parität vs. kein gemeinsamer Vorfahre | Parität = getestete Funktions-Slices, kein Merge/Cherry-Pick; `main` bleibt unberührt. |

## Was belegt ist — und was nicht

**Belegt:** Lesebelege der Pflichtdateien, Flusskanten, DB-Schema/Reduktionen, Domänenstatus mit Pfad/Aufrufer/Test/Verhalten, Live-HTTP/SSE/Preview, 26 echte Screenshots, UI-Einzelnoten, M0-Anker/Gate/Inventar, Paritätsvergleich main/sammel/Original, Parsing-/Auth-/Key-/Skill-Scope-Tests, LOC-/Migrationsgate, UI-Build.

**Nicht belegt / offen:** vollständiges Windows-Testgrün (3 rot, 0 Timeouts), gültiger Windows-Mutationslauf (Baseline `core`/`runtime` rot, 0 Mutanten), Linux-781/781 auf Windows, Live-Provider-Lauf, CI-Lauf, WCAG-/Screenreader-Audit, zeilenweise Lektüre aller 22 Skill-MDs/35 Rollen, aller main-/Original-Dateien, Live-SSE-Zustellung neuer Events, Fehlerpfade im Browser erzwingen, RPG-/Gacha-Verhalten in sammel (fehlt).

## Unabhängiger Reviewer (Subagent F, 6/6)

**Urteil:** Die Discovery ist inhaltlich stark, ehrlich und belegt (Flusskanten, DB-Reduktionen, UI-Noten ohne Kaschierung, Windows-Testlauf und ungültiger Windows-Mutationslauf offengelegt, M0 ohne gefälschte Status). Der Reviewer stufte den Entwurf als **ROT-GELB / nicht bestanden bis zu Muss-Fixes** ein; die Muss-Fixes M1–M5 wurden vor dem Commit umgesetzt, M6 (Platzhalter füllen) wird mit diesem Abschnitt und dem Auditor-Abschnitt geschlossen. Vollbericht: `.freebuff/context/phase1-review.md` (gitignored).

| Kategorie | Note | Stärkster Beleg | Größter Gap (Quelle → Zielphase) |
|---|---:|---|---|
| Synergien | 5,20 | Eine Engine, Prompt-/Skill-Blöcke, Events/SSE, Missionen greifen ineinander | Chat/Graph/Evolution nicht durchgängig verbunden (`ChatView`, `SideRail` → Phase 8) |
| Autonomie | 4,20 | `autonomy: 2`, Missionen ohne Zwischenfreigabe, bounded Loop-Guard | Keine Delegation/Policy/Leases; Freigaben nur statisch (`service.mjs`, `tools.mjs` → Phase 3/4) |
| Delegation | 1,80 | Feste 7-Stufen-Mission mit Job-Chips | Kein Job-Baum, kein Kommando-Bus, keine Kind-Limits (`missions.mjs`, `service.mjs` → Phase 3) |
| Kontext | 4,60 | Prompt-Assembler mit Budget 6000, Chat-History 20 | Keine Kompression/Checkpoints/`read_more`; Session-Tabellen verloren (`events/log.mjs`, Schema v3 → Phase 2/3) |
| Skill-/Prompt-Evolution | 6,10 | Zweiphasige Routine, Validierung, Modellwahl, 25 Skills | Skill-Auswahl per `includes(keyword)`, Intents ohne Wirkung, XP ohne Verhaltenswirkung (`skills/select.mjs`, `evolution/prompts.mjs` → Phase 5/6) |
| RPG/Gacha | 2,40 | Ehrliche Figuren-/XP-Anzeige aus `skill_progress`, keine Mock-Daten | Gacha/Fusion/Gilden/Beziehungen/Battle fehlen; XP-Zähler ohne Wirkung (`schema v3`, `cast.mjs` → Phase 6) |
| Routing/MCP | 4,80 | Auth, Keys, Key-Pool, 14er-Katalog, Review-Trennung | RPM/TPM/Health/Budget tot, kein MCP (`routing.mjs`, `config.mjs`, `/api/mcp` 404 → Phase 7) |
| UI/UX | 5,20 | Ehrliche Daten, Chat/Bühne, Fokusring, Reduced Motion | Graph fehlt, Mobil-Navigation/KPI/Overlay kaputt, Evolution-UI fehlt (`SideRail`, `App.jsx` → Phase 8); UI-Noten D/E alle < 8,00 |
| Code/Test | 5,00 | Scope-Läufe grün, LOC/Migrationsgate grün, saubere Module | Windows 781 Fälle: 778 grün, 3 rot, 0 Timeouts; Mutation ungültig; CI schmal (`tests/run.mjs`, `ci.yml` → Phase 9) |
| Production-Readiness | 3,20 | Auth-Wand, Workspace-Trennung, Loopback, ehrliche Fehler | Keine Lease/Recovery/Outbox, kein Release/GitHub, keine Live-Provider-Abnahme (`service.mjs`, Schema v3 → Phase 2/3/6/7/9) |

**Muss-Fixes des Reviewers und Status:** (1) README-Startbefehl `npm run dev:ui -- --port 3000` statt falscher Port-3000-Behauptung → erledigt, inkl. Hinweis auf Vite-Standard 5173. (2) `docs/TESTGATE.md` Basis/Schema auf `5e6951a`/v3 korrigiert → erledigt. (3) `docs/ARCHITEKTUR.md` „Evolution-UI folgt in Phase 2“ durch „offen, P0, Zielphase 5/8; Mission-Phase 2 gesperrt“ ersetzt → erledigt. (4) `docs/ARCHITEKTUR.md` §7 als E1-Historienstand (Linux-Doku) mit Windows-Caveat, Schema v2 als F2-Historie und Basis `5e6951a` gekennzeichnet → erledigt. (5) `docs/discovery/DB-ANALYSE.md` je Zeile genau eine der vier Pflichtklassen (**migriert/zusammengeführt/verloren/ungeklärt**), Details in der Folgen-Spalte → erledigt. (6) Platzhalter in Bericht/context.md nach Review/Auditor füllen → dieser Abschnitt + Auditor-Abschnitt. Kann-Fix: README nennt den Preview-Seed als Datenquelle der Screenshots → erledigt.

**Reviewer-Grenzen/UNVERIFIED:** Linux-781/523 nicht als Windows-Grün bestätigt (Windows 778/781, 3 rot, 0 Timeouts; Mutation ungültig); kein Live-Provider-, CI- oder WCAG-Lauf; 22 Skill-MDs/35 Rollen nur inventarisiert. Die 19 Bildreferenzen der README wurden geprüft (alle vorhanden, 7 Repo-Screenshots byte-identisch mit den Originalen, exakte Maße 1440×900/390×844, Sticker 384×384), UI-Noten exakt übertragen (alle 10 Kategorien je Agent < 8,00, zwei Dezimalstellen, kein Durchschnitt).

## Auditor (`freebuff-auditor`, einmal allein nach den Dateiänderungen)

**Urteil des Audits:** **NICHT BESTANDEN (knapp)** — zwei Muss-Korrekturen und ein Platzhalter vor Commit/Push; inhaltlich stark, ehrlich und breit belegt. Scores: SPEC 7,8 · DESIGN 7,2 · CORRECTNESS 7,6 · QUALITY 7,0.

**Vom Auditor bestätigt (eigene Läufe; Zahlen hier auf den kanonischen sauberen Lauf aktualisiert):** Migrationsgate grün (1035 Einträge, alle `open`, Hash/Anker intakt, kein `dropped`); LOC-Gate grün (85 Produkt-/110 Werkzeugdateien, 0 Legacy); Windows-Tests ehrlich als rot dokumentiert (sauberer Lauf: 71 Dateien/781 Fälle, 778 grün, 3 rot, 0 Timeouts); voller Windows-Mutationslauf ungültig (`ok:false`, 0 Mutanten, Baseline `core`/`runtime` rot); UI-Build grün (Build-Log); 7 Repo-PNGs exakt 1440×900/390×844 und byte-identisch mit den Originalen; alle Bild-Referenzen vorhanden, 0 gebrochene relative Markdown-Links; D/E-Noten exakt übertragen (alle 10 Kategorien je Agent zweistellig < 8,00, kein Durchschnitt); Reviewer-Noten stimmen mit `phase1-review.md` überein; keine Discovery-Änderung am Produktcode; Remote-Lage vor diesem Commit unverändert (`origin/sammel` `5e6951a`, `origin/main` `332b5d9`).

**Muss-Korrekturen und Status:** (1) AGENTS-Gate-Regel widersprach dem Windows-Realstand → Doku-only-Ausnahme ergänzt: Pflichtbefehle werden vorher ausgeführt, jede rote/ungültige Prüfung wird im selben Commit offengelegt; für Produktcode gilt weiter grünes Gate. (2) Fünfte Klasse `neu (keine Reduktion)` in der DB-Klassifikationsspalte → Zeile aus der Tabelle entfernt, neuer sammel-Bestand als Hinweis unter der Tabelle. (3) Auditor-Abschnitt war Platzhalter → hiermit gefüllt. (4) README-Untertitel „persistentes Gedächtnis“ → „dauerhafte Historie“ (belegter Stand; Kontextkompression fehlt). **Kann-Fixes** (Deduplizierung, weniger Technik im README, weniger Screenshots) wurden nicht umgesetzt, weil die Doku bereits vollständig belegt ist und der Nutzer eine schnelle, simple Doku verlangt; die Wiederholungen sind bewusst kurz und verweisen auf denselben Besitzer (Backlog).

**Restrisiken/UNVERIFIED:** Linux-781/781 und 523/523 Mutanten nur historische Doku, hier nicht re-verifiziert; kein Live-Provider-, CI- oder WCAG-/Screenreader-Lauf; 22 Skill-MDs/35 Rollen nur inventarisiert; ob Reviewer F ein anderes Modell war, ist nicht nachweisbar („möglichst anderes Modell“).

## Frische unabhängige Nachprüfung (Commit `e24ff40`)

Ein frischer, nur lesender Subagent prüfte ausschließlich den gepushten Commit `e24ff40` (Datei/Zeile oder echter Lauf, keine alten Worklogs). **Urteil am Stand `e24ff40`: NICHT BESTANDEN bis zu den Muss-Fixes M1–M6.** Die vier Muss-Fixes des ersten Audits wurden bestätigt umgesetzt:

1. `AGENTS.md` nennt die offengelegte Ausnahme für Doku-only-Commits bei rotem Windows-Test-/Mutationsgate (Kopf und Abschnitt „Tests und Gates“).
2. `docs/discovery/DB-ANALYSE.md` führt in der Klassifikationsspalte nur die vier Pflichtklassen (migriert/zusammengeführt/verloren/ungeklärt); „neu (keine Reduktion)“ ist Hinweis unter der Tabelle, keine fünfte Klasse.
3. Der Auditor-Abschnitt in diesem Bericht ist gefüllt, kein Platzhalter.
4. Die README behauptet weder „persistentes Gedächtnis“ noch ein belegtes „unabhängiges Reviewer-Modell“.

| Fund | Quelle des frischen Prüfers | Zielphase | Status in diesem Doku-Commit |
|---|---|---|---|
| M1 Rollenbereich „bis `git-integrator`“ | README-Rollenabschnitt vs. `factory/app/cast.mjs` (`ROLE_OPTIONS` endet mit `git-scout`) | Phase 1 (Doku) | behoben: „von `orchestrator` bis `git-scout`“ |
| M2 veraltete Test-/Timeout-/Mutationszahlen | README, AGENTS, ARCHITEKTUR, TESTGATE, PHASE1_BERICHT, BACKLOG | Phase 1/9 | behoben: kanonisch 71 Dateien/781 Fälle: 778 grün, 3 rot, 0 Timeouts; Mutation ungültig, Baseline `core`/`runtime` rot, 0 Mutanten; frühere Last-Timeouts nur als nicht reproduzierte Historie |
| M3 „anderes Modell als Ersteller“ | PHASE1_BERICHT, Subagent-Tabelle | Phase 1 | behoben: „möglichst anderes Modell; Modellgleichheit nicht nachweisbar“ |
| M4 Doku-only-Ausnahme fehlte an Gate-Stellen | ARCHITEKTUR (Abschnitt 7 und „Branch und Push“), TESTGATE (Abschnitt 7) | Phase 1 | behoben: Verweis auf die offengelegte Ausnahme gemäß `AGENTS.md` ergänzt |
| M5 „aktueller Stand/HEAD = `5e6951a`“ | AGENTS, ARCHITEKTUR, TESTGATE, PHASE1_BERICHT | Phase 1 | behoben: Code-Baseline `5e6951a`, Discovery-Doku-Commit auf `sammel`; Remote-Lage im Audit als „vor diesem Commit“ bezeichnet |
| M6 21 Skill-MDs | BACKLOG P2-04 | Phase 9 | behoben: 22 Skill-MDs (21 Top-Level + 1 verschachtelte) |
| K1 „keine Mock-Daten“ unscharf | README, Screenshot-README | Phase 1 | behoben: Werte aus lokalem Preview-Seed, nicht in der UI hartkodiert; Seed-Hinweis verlinkt |
| K2 Stil/Kürzung | README | Phase 1 | bewusst nicht umgesetzt: kein Abnahmeblocker, die Doku bleibt kurz und verlinkt auf den Besitzer |
| K3 Nachprüfung belegen | PHASE1_BERICHT | Phase 1 | behoben: dieser Abschnitt |

**Eigene Läufe zum Nachweis (Lead, sauberer Checkout `e24ff40`, 18.12.2026):** `node tests/run.mjs --json` ergab 71 Dateien/781 Fälle: 778 grün, 3 rot (`core.config.path_override`, `core.keys.override_path`, `runtime.store_schema.future_version_rejected`), 0 Timeouts; der Windows-Mutationslauf ist ungültig (`ok:false`, 0 Mutanten) mit roter Baseline der Scopes `core` und `runtime` (`core/keys.test.mjs`, `core/config.test.mjs`, `runtime/store-schema.test.mjs`).

## Abschluss-Audit (`freebuff-auditor`, einmal allein am finalen Doku-Stand)

**Urteil des Abschluss-Audits:** **NICHT BESTANDEN nur wegen eines formalen Nachtrags** — der Auditbeleg selbst fehlte noch in diesem Bericht. Inhaltlich bestätigte das Audit die vier Muss-Fixes des ersten Audits, die Behebung von M1–M6 und K1/K3 sowie **null verbleibende Widersprüche** zwischen README, AGENTS, ARCHITEKTUR, TESTGATE, PHASE1_BERICHT, BACKLOG, FUNKTIONSKARTE, PARITAETSMATRIX, DB-ANALYSE und Screenshot-README; Scores: SPEC 8,5 · DESIGN 7,7 · CORRECTNESS 8,6 · QUALITY 7,8.

**Einziger Muss-Nachtrag und Status:** Dieser Auditbeleg wird hiermit eingetragen; damit ist der Nachtrag erfüllt. Bestätigt wurden außerdem: 7 Doku-Dateien geändert, 33 vorbestehende WIP-Einträge unverändert und nicht gestaged, kein Produktcode, `origin/main` unberührt, Message-Gate für den Commit-Entwurf grün; der Commit wird nur auf `origin/sammel` gepusht, SHA und Remote-HEAD werden danach verifiziert.

## Abschluss

Doku, README und AGENTS-Anpassung liegen im selben Phasen-Commit; Commit und Push nur auf `origin/sammel` (kein Force-Push, kein Push nach `main`). SHA und Remote-HEAD werden nach dem Push verifiziert. Der WIP-Hauptbaum bleibt unangetastet; ein vollständig sauberer Arbeitsbaum ist wegen des vorbestehenden WIP nur für den Doku-Scope hergestellt.
