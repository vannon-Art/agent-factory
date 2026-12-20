# Backlog — priorisiert, belegt, Phase 2 gesperrt

**Stand:** 18.12.2026 · `sammel` @ `5e6951a` · Discovery only, kein Produktcode geändert. **IST-Hinweis 19.12.2026:** Dieser Backlog bleibt ein datierter Schnappschuss. Inzwischen sind Graph/Bühne (`/api/graph`, `snapshot.graph`, StageGraph), die Evolution-Ansicht (Tab „Evolution“, Labels/Store für `evolution.*`) und das Gildenbrett (Tab „Hub“, `/api/hub`) gebaut; P1-09 ist teilweise geschlossen: GitHub-Anbindung als Lese-/Branch-Pipeline (`factory/api/github.mjs`, `/github`, `/branch-pipeline`, `GitHubPanel.jsx`) existiert, Release-Service, Approvals und echtes Push bleiben offen; P1-14 ist entschieden: blockierte Missionen ketten nur bis zum Generations-Cap (quick 1, balanced 3, thorough 5), belegt durch `tests/runtime/loops.test.mjs` (`runtime.loops.blocked_mission_terminates`) und `runtime.service.mission_blocks_after_cap`; aktuelle offene Punkte und Messwerte stehen in `README.md`, `docs/ARCHITEKTUR.md`, `docs/TESTGATE.md` und `docs/AUDIT_TESTLINIE.md`.
Priorität: **P0** = blockiert Alltagsbetrieb oder die geforderte Nachvollziehbarkeit (Chat/Graph/SSE) · **P1** = Kernfunktion teilweise/fehlt für Autonomie, Sicherheit, Lernen · **P2** = späterer Ausbau / Politur. Zielphasen beziehen sich auf den Phasenplan; Phase 2 ist gesperrt, bis diese Discovery abgenommen ist.

## UI-Abschluss dieser Discovery: nicht bestanden (Ziel ≥ 8,00 je Kategorie)

Die UI-Agenten D (Desktop 1440×900, Kernfluss) und E (Mobil 390×844, Tabs/Evolution/RPG/Belege) bewerteten jede Kategorie einzeln mit zwei Dezimalstellen. **Keine Kategorie erreicht 8,00.** Das ist kein stiller Durchschnitt und wird nicht schöngeredet: Discovery liefert keine Produktfixes; die Korrekturziele sind die ersten Bau-Slices nach Freigabe.

| # | Kategorie (Einzelnote) | D: Desktop | E: Mobil/Tabs | Ziel | Korrekturziel → Zielphase |
|---|---|---:|---:|---:|---|
| 1 | Verständlichkeit / Informationshierarchie | 7,20 | 6,40 | ≥ 8,00 | Stage-Untertitel-Kontrast, Thread nicht doppelt, mobile Navigation oben/unten; rohe Event-Typen erklären → Phase 8 |
| 2 | Visuelle Qualität / Kontrast | 7,10 | 6,80 | ≥ 8,00 | Scrim für Stage-Kopf, einheitliche Umlaute/Begriffe, KPI-Labels ohne Kollision → Phase 8 |
| 3 | Responsive 390×844 | 6,40 | 5,80 | ≥ 8,00 | KPI-Strip wrap/scroll ohne Clipping, Tabs im ersten Viewport, Thread-Klick scrollt Chat ins Bild, StageDetail als fokussiertes Overlay → Phase 8 |
| 4 | Tastatur / Fokus / A11y / Reduced Motion | 7,60 | 7,10 | ≥ 8,00 | `aria-modal` + Fokusfalle/Auto-Fokus im StageDetail, mobile Tab-Reihenfolge, Meta-Kontraste → Phase 8 |
| 5 | Lade-/Leer-/Fehlerzustände | 7,20 | 6,90 | ≥ 8,00 | Initial-Loading, Snapshot-Fehler als Alert mit Retry, Fehlergrund im Detail, Fehlerpfad-Abnahme → Phase 8/9 |
| 6 | Ehrliche Daten / Traceability | 6,80 | 6,50 | ≥ 8,00 | Job-/Thread-Korrelation im Strom, Fehlergrund sichtbar, Evolution-Daten sichtbar, Graph → Phase 2/5/8 |
| 7 | Chat-Nachvollziehbarkeit | 6,60 | 6,20 | ≥ 8,00 | Nachricht verlinkt Job/Event, Kette Nachricht → Job → Event → Ergebnis, Fortschritt sichtbar → Phase 3/4/8 |
| 8 | Graph / Delegationsdarstellung | 1,20 | 1,00 | ≥ 8,00 | Graph-Projektion + API + Tab + Delegationskanten → Phase 2/8 |
| 9 | SSE-Live-Aktualisierung | 6,40 | 6,30 | ≥ 8,00 | Replay-Refreshes koaleszieren, `evolution.*` im Store/Labels, Live-Zustellung mit isoliertem Workspace testen → Phase 2/5/8 |
| 10 | Runtime-Einbindung / API-Konsistenz | 6,90 | 6,80 | ≥ 8,00 | `/api/graph`, Evolution-UI, Event-Labels an Backend-Katalog koppeln, SSE-Überfetch beheben → Phase 2/5/8 |

**Widerspruchs-Entscheidung (D/E, bestätigt vom Reviewer):** „Ziel ≥ 8,00 je Kategorie“ gegen „Nur Discovery, kein Produktcode“ → In Phase 1 wird ehrlich unter 8,00 bewertet, wo Lücken belegt sind; der UI-Abschluss bleibt offen und die Korrekturziele sind P0/P1-Backlog für Phase 2/8. Keine erfundenen Noten, keine Produktänderung in Phase 1.

## P0 — Nachvollziehbarkeit und Alltagsbetrieb

| ID | Befund | Beleg | Zielphase | Abnahme (Definition of Done) |
|---|---|---|---|---|
| P0-01 | **Graph fehlt komplett** | `SideRail.jsx:4–10` (5 Tabs), `/api/graph` 404, kein `graph` in Snapshot/UI | Phase 2 (Projektion/API) + Phase 8 (Tab) | `factory/core/graph.mjs`, `GET /api/graph`, `snapshot.graph`, Graph-Tab mit echten Jobs/Missionen/Rollen/Kanten; leerer + gefüllter Graph getestet |
| P0-02 | **Chat→Job→Event→Ergebnis nicht nachvollziehbar; Fehlergrund fehlt** | `ChatView.jsx:190–207` ohne Job-Bezug, `StageDetail.jsx` ohne `result.error`/`loopGuard` (Jenova: nur failed/Exit 95), `eventDetail` ohne jobId/threadId | Phase 3/4/8 | Jede Nachricht verlinkt ihren Job; StageDetail zeigt Fehlercode/-text/Loop-Guard; Event-Strom/Graph zeigt Korrelation und konsistente Labels; Browser-Nachweis |
| P0-03 | **Evolution-Routine nicht sichtbar, Events roh** | `/api/evolution` 200 (2 Runs, 2/2 Blöcke, 1 Intent, 1 Notiz), aber kein Tab; `EVENT_LABELS` 15 Typen ohne `evolution.*`; Store `skipped` | Phase 5/8 | Getrennter Routine-Tab (Modellwahl, Läufe, Prompt-/Skill-Blöcke, Intents, Notizen, ehrliche Fehler); `evolution.*`-Labels/Details/SSE im Store; kein roher Typ |
| P0-04 | **SSE-Replay überfetcht, Live-Zustellung ungetestet** | 6 `/api/snapshot`-Requests beim Laden (1 initial + 5 Replay-Refreshes); `evolution.*` → `skipped`; SSE nur read-only geprüft | Phase 2/8 | Refreshs beim Replay koaleszieren; Event-Katalog vollständig abgebildet; Live-SSE-Test mit isoliertem Workspace und neuem Event; Resync-Test |
| P0-05 | **Mobil 390×844: Navigation/KPI/Dialoge kaputt** | Tabs y≈1400–1582; `.kpi-strip` `scrollW 432`/`clientW 374`; Thread-Klick lässt Chat bei y≈−883; StageDetail y≈2141 außerhalb | Phase 8 | Tabs im ersten Viewport erreichbar; KPIs ohne Überlappung/Clipping; Thread-/Tab-Wechsel scrollt Ziel ins Bild; StageDetail Overlay mit `aria-modal`, Fokusfalle, Auto-Fokus; 390×844-Screenshots + Test |
| P0-06 | **Keine Lease/Heartbeat/Crash-Recovery; `running` bleibt hängen** | `service.mjs` startet nichts neu; `claimJob` setzt `running`; `heartbeatMs` ungenutzt; keine `lease_until`/Checkpoints | Phase 2/3 | Schema v4 mit `lease_until/heartbeat_at`; Requeue-Sweep beim Start/Tick; Kill-9-Test „genau einmal“; Cancel/Resume/Checkpoint |
| P0-07 | **Delegation/Job-Baum + Kommandos + Policy fehlen** | keine Kind-Jobs/`parent_id`, kein Kommando-Bus/Capability-Policy, keine `write_denials` | Phase 3/4 | Job-Baum mit Tiefe/Kinderlimit (13. Kind abgelehnt), Kommando-Bus, technische Policy, `write_denials`-Audit; Tests |
| P0-08 | **Schema v3 nicht transaktional, keine ALTER-Migration; Job+Event nicht atomar** | `applyStoreSchema` ohne BEGIN/COMMIT; `events.jsonl` getrennt; kein Outbox/Dedupe | Phase 2/3 | Transaktionale ALTER-Migration v3→v4 mit v0–v3-Tests; Job+Event-Outbox mit Retry/Dedupe/Correlation; Idempotenztest |

## P1 — Autonomie, Lernen, Routing, Sicherheit, Integrationen

| ID | Befund | Beleg | Zielphase | Abnahme |
|---|---|---|---|---|
| P1-01 | **Skill-Auswahl nutzt Wortlogik auf `job.goal`** | `skills/select.mjs:50–66` `text.includes(keyword)`; widerspricht „kein Regex-/Wort-Intent-System“ | Phase 5 | Strukturierte Signale (Rolle, Stufe, Evidenz, aktivierte Skills, gelernte Gewichte) ohne Regex auf Auftragstext; Regressionstest gegen Stichwort-Manipulation |
| P1-02 | **XP/Level ohne Verhaltenswirkung und ohne Idempotenz** | `skill_progress` ohne Ledger/`source_key`; `select.mjs`/`prompts.mjs` lesen XP nicht; XP pro Fortsetzung erneut | Phase 6 | Append-only `progression_ledger` (`source_key` unique, Job-/Evidenzbezug); Vorher-/Nachher-Test: Evidenz ändert Skill-Auswahl/Routing nachweisbar |
| P1-03 | **Intents wirken nur als Block-Bonus; ohne Block wirkungslos** | `prompts.mjs:150–168`; `plan.intentIds` führt sie trotzdem | Phase 5 | Intent mit eigener Wirkung oder Pflicht-Block-Bindung; `plan` meldet nur wirksame Intents; Test für wirkungslose Intents |
| P1-04 | **Lernblöcke ohne Versionierung/Rollback/Retire; `diff-guard` prüft Top-Level `patch`** | `evolution-store`/`routine` ohne Rollback; `skills/builtins.mjs:51` | Phase 5 | Versionierung + Rollback/Retire; `diff-guard` mit neuen Deliverable-Verträgen konsistent; Tests |
| P1-05 | **RPM/TPM/Inflight/Health fehlen; `budgets.turnTokens` ist toter Schalter** | nur Katalogmetadaten (u. a. `tpmLimit:8000` bei groq); kein Verbraucher; `requestTimeoutMs` wirkt | Phase 7 | Router mit RPM/TPM/Inflight/Cooldown/Model-Health + persistiertem Keystore; parallele Worker-Tests; `turnTokens` real oder ehrlich entfernen; `context_overflow` + Allowed-Hosts |
| P1-06 | **Rechte nur statisch; keine Grants/Shell-Policy/Denial-Audit** | `WRITE_ROLES=['editor']`, Pfadwächter; keine Tabellen | Phase 4 | Permissions-/Grant-Store, Shell-Allowlist, technische Durchsetzung, `write_denials`-Events; Tests |
| P1-07 | **Contract/Evidenz nicht gehärtet** | keine Versionierung/Receipts; `independence` nur deklariert; `verdict:block` stoppt Mission nicht | Phase 4 | Contract-Version + Receipts; Review-Independence im Validator erzwungen; `verdict:block` stoppt Mission mit Test |
| P1-08 | **MCP fehlt** | `/api/mcp` 404; keine Datei | Phase 7 | MCP-stdio-Server mit `FACTORY_TOKEN`, Tool-Allowlist/Grants, Schema-Validierung, Events für verweigerte Tools; kein Autostart-Zweitdaemon |
| P1-09 | **GitHub/Release/Git fehlen; `publish` ist nur Prompt** | `roles/publish.txt`; Missionsstufe `push`; keine Services | Phase 6/7 | GitHub-Connector + Release-Service als abgesicherte Services mit Confirm-/Ziel-/Force-Guards; `publish` klar von echtem Push getrennt; Approvals/Locks persistiert |
| P1-10 | **Windows-Testlauf rot, Mutation auf Windows ungültig** | 71 Dateien/781 Fälle: 778 grün, 3 rot (`core.config.path_override`, `core.keys.override_path`, `runtime.store_schema.future_version_rejected`), 0 Timeouts; Mutationsgate bricht an der roten Baseline der Scopes `core`/`runtime` ab (0 Mutanten) | Phase 9 | Plattformneutrale Pfadtests, Temp-Cleanup-Retry, konfigurierbares Timeout/CI-Matrix, voller Mutationslauf wiederholen; keine Assertion aufweichen |
| P1-11 | **CI/Gates zu schmal; kein Lauf beobachtet** | `.github/workflows/ci.yml`: Tests, Migration, LOC, Mutation, UI-Build; kein Message-/Docs-/Browser-/E2E-Gate | Phase 9 | Gate-Policy, Message-Gate, Scope-/E2E-/Browser-Gate, getrennte schnelle/tiefe Läufe; `ui-bundle.yml` verwerfen; CI-Beleg |
| P1-12 | **XP-Zähler/Figuren wirken wie Lernen, sind aber nur Anzeige** | Figuren/StageDetail zeigen echte Werte; keine Wirkung | Phase 6/8 | UI zeigt Ledger-Evidenz/Wirkung (z. B. Gewicht/Hinweis), sonst ehrlich als „Spuren“ kennzeichnen; Level-Popups aus echten Events |
| P1-13 | **Routine drain/retry/live unklar** | Queue nach jedem Turn; Drain nur in `tick()`, direkter `runNext()` lässt Runs queued; kein Retry/Backoff; kein Live-Provider-Lauf | Phase 5/9 | Drain bei allen Aufrufern; Retry/Backoff + sichtbare Fehler; Live-Provider-Metadatenlauf nach Freigabe |
| P1-14 | **`blocked` (Exit 96) ist continuable; Testlücke** | `service.mjs:27` `CONTINUABLE_EXITS={95,96}`; `missionFailed` prüft nur `failed`; Test fehlt | Phase 3/4 | Entscheidung+Test: blockierte Mission darf keine endlose Fortsetzungskette erzeugen |

## P2 — späterer Ausbau (einzeln, evidenzbasiert)

| ID | Befund | Beleg | Zielphase | Abnahme |
|---|---|---|---|---|
| P2-01 | **Gacha/Fusion/Gilden/Beziehungen/Battle fehlen** | keine Tabellen/Module/UI; main/original haben Gacha (130 Z., deterministisch per `requestId`), Fusion (400 Z.), Guild/Relation/Battle | Phase 6 | Zuerst Gacha mit Seed-Replay/Pity/Audit + Tests; Telemetrie; dann Fusion mit Test + unabhängigem Review; Gilden/Relation/Battle nur auf Evidenz; kein statischer Cast als Lernprofil |
| P2-02 | **Daemon `/` liefert ohne `build:ui` 404** | D-Beleg: vor `vite build` 404, danach 200 | Phase 9 | Startcheck/klare Meldung für `npm run build:ui`; Betriebsdoku |
| P2-03 | **Kein Live-Provider-Lauf; Allowed-Hosts nicht erzwungen** | Katalogmetadaten vorhanden, `ZAI_ALLOWED_HOSTS`/`INPHERIO_ALLOWED_HOSTS` ohne Prüfung | Phase 7/9 | Live-Metadatenlauf mit echten Keys (nur Metadaten); Allowed-Hosts härten |
| P2-04 | **Testabdeckung/ungelesene Doku** | 22 Skill-MDs (21 Top-Level + 1 verschachtelte) + 35 Rollen nur inventarisiert; Main/Original nur gezielt gelesen; kein WCAG-Audit | Phase 9 | Nachziehen bei Bedarf; WCAG-/Screenreader-Audit in UI-Abnahme |
| P2-05 | **M0-Register-Closure** | 1035 `open`, Anker/Hash/Gate grün; `dropped` braucht menschlichen Owner | M8 | 0 `open` mit dokumentierten `ported`/`merged-into`/`dropped` inkl. Owner/Grund; keine Agenten-Freigabe ohne Mensch |

## Reihenfolge für den ersten Bau-Turn nach Phase 2

1. **Graph + Chat/SSE/Evolution-UI + Mobil** (P0-01 bis P0-05, P0-04) – Nutzerpriorität; vorher UI-Noten ≥ 8,00 anstreben und neu screenshotten.
2. **Schema v4 + Recovery/Leases/Job-Baum + Outbox** (P0-06 bis P0-08).
3. **Rechte/Grants + Contract-Härtung + Skill-Auswahl/Intents/Ledger** (P1-01 bis P1-04, P1-06, P1-07).
4. **RPM/TPM/Health/Budget + MCP + GitHub/Release** (P1-05, P1-08, P1-09).
5. **Testplattform/CI + Live-Nachweise** (P1-10, P1-11, P1-13, P1-14); danach RPG-Domänen einzeln (P2-01).

**Regel für jeden Slice:** Rot → Grün → Mutation, Rechte + Persistenz + Fehlerpfad + Test im selben Slice, Doku im selben Commit, keine stillen grünen Tests, kein Merge/Cherry-Pick, keine erfundenen Status.
