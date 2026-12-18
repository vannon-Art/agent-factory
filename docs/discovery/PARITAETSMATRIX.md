# Paritätsmatrix — sammel ↔ main ↔ Original

**Stand:** 18.12.2026 · `sammel` @ `5e6951a` · `origin/main` @ `332b5d9` · Original `vannon091118/agent-factory` @ `2cdf4b7`.
**Kein gemeinsamer Git-Vorfahre.** Deshalb kein Merge, kein Cherry-Pick, kein Reset: fehlende Funktionen werden als einzelne, getestete Slices portiert. `main` bleibt unberührt. Discovery, kein Produktcode.

## Lage in Zahlen

| Merkmal | sammel `5e6951a` | main `332b5d9` | Original `2cdf4b7` |
|---|---:|---:|---:|
| Dateien im Baum | 396 | 1187 | 1035 |
| davon `factory/` | 236 | 997 | — |
| davon `tests/` | 121 | andere Struktur (`factory/test`) | — |
| davon `devtools/` | 20 | — | — |
| davon `docs/` | 2 | 161 | — |
| Architektur | `factory/runtime` + `api` + `app` + `tests/` | `factory/lib` + `server.mjs` + `web` + `test/` | wie main (main ist Weiterentwicklung) |
| Datenbanktabellen | 11 Workspace-Tabellen + `workspaces` | 80 | 67 |
| Event-Typen | 21 | mehr | mehr |
| Provider | 14 im Katalog | reichhaltiger Katalog + Health/Keystore | wie main |

Gemeinsame Pfade sammel↔main: 77 (vor allem Rollen, Skills, Config, Provider, Contract). Exakte Pfadtreffer Register↔sammel: 51 von 1035; 165 gleiche Dateinamen an anderem Pfad sind **keine** Portierungsbelege. Dateilisten und Diff: `.freebuff/context/phase1-main-sammel-diff.txt` (gitignored).

## Bereichsvergleich und Portierbarkeit

| Bereich | sammel (Ist) | main (Vorsprung) | Urteil / Slice |
|---|---|---|---|
| Runtime-Kern / Queue | Queue + 3 Worker, Claim, Fortsetzung, Loop-Guard | Job-Baum, Leases, Heartbeat, Cancel/Resume, Recoveries, Job-Control-Plane | **Übernehmen als Slice** in Phase 3/4; Schema v4 + Recovery-Tests; nicht Code kopieren |
| DB-Schema/Migration | Schema v3, 11 Tabellen, additive Migration ohne Transaktion/ALTER | 80 Tabellen inkl. Ledger, Rechte, Sessions, Gacha, Guild, GitHub, Release | **Übernehmen was Evidenz braucht**; jede Tabelle mit Test/Idempotenz; kein Big-Bang |
| Contracts/Evidenz | Vertrag aus Modelltext, Deliverable/Apply, Rollback lokal | Contract-Version, Receipts, Review-Independence, Budget/`context_overflow` | **Gute Kandidaten**: Budget/`context_overflow`, Contract-Receipts, Independence-Validator |
| Skills/Prompts | Eine Engine, 22 MD + 3 Builtins, zweiphasige Routine, Prompt-Blöcke, Modellwahl | Fusion, Telemetrie, Gewichts-Historie, Skill-Pakete | Kern bleibt sammel; **Fusion/Telemetrie einzeln** in Phase 5/6 evaluieren |
| Lernen/XP | `skill_progress`, XP/Level, Events; XP ohne Wirkung/Idempotenz | `progression_ledger` (source_key), Skill-Aktivierungen, Work-Telemetrie | **Guter Kandidat**: Ledger + Idempotenz; Voraussetzung: Evidenzbezug |
| RPG/Gacha/Gilden/Beziehungen/Battle | fehlt; `cast.mjs` statisch | Gacha (`gacha.mjs`, `gacha_pulls`, deterministisch per `requestId`), Guild, Relation, Battle (~1020 Z.), Identitäten | **Später prüfen, einzeln**: Gacha zuerst (klein, idempotent), dann Telemetrie; Battle/Gilden nicht als Selbstzweck |
| Provider/Keys/Routing | 14 Anbieter, Key-Parser/Hot-Reload, Key-Pool-Leases, Review-Trennung | `routing/keystore`, `model-health`, RPM/TPM/Cooldown, Routing-Policy mit Gewichten | **Sehr gute Kandidaten** für Phase 7: Keystore, Model-Health, Fenster/Router, Budget |
| MCP | fehlt (`/api/mcp` 404) | `factory/mcp.mjs` 426 Z., 19 Tools, stdio JSON-RPC, `FACTORY_TOKEN`-Header | **Übernehmen als Slice** in Phase 7 mit Auth, Allowlist, Grants, Schema-Test |
| GitHub | fehlt (nur retired Provider-Eintrag) | Connector, OAuth/gh, Push-Guards (`confirm`, Zielschutz, Force nur bestätigt) | **Übernehmen als Slice** in Phase 6/7 hinter Grants |
| Release/Git | nur `publish`-Prompt („keine Git- oder Netzbefehle“) | Release-Service, Approvals/Locks, Git/gh, UI-Modal | **Übernehmen als Slice** in Phase 6/9; Remote-Aktion nur mit Bestätigung |
| Rechte/Shell | Auth + `WRITE_ROLES` + Pfadwächter | Grants-/Permissions-Store, Shell-Policy, `write_denials` | **Übernehmen als Slice** in Phase 4; technische Grenzen |
| CI/Gates | 1 Workflow: Tests, Migration, LOC, Mutation, UI-Build; kein Browser/E2E | CI-Plan/Scope-Matrix, Message-Gate, Gate-Policy, getrennte Blöcke, `ui-bundle.yml` | **Ideen übernehmen**: Gate-Policy, Message-Gate, Scope-Trennung; **verwerfen**: `ui-bundle.yml` (`contents: write`, Auto-Commit), unetikettierte `continue-on-error` |
| Graph/Chat/UI | 5 Tabs, Chat, Bühne, Event-Strom; kein Graph, keine Evolution-UI | Graph, Evolution-/Gacha-/GitHub-/Release-UI, mobile Navigation | **P0-Portierung** in Phase 2/8: Graph-Projektion + Chat↔Job↔Event + Evolution-Tab + Mobil; UI-Zielwerte erst danach ≥ 8,00 |

## Domänen-Parität (Kurzstatus)

| Domäne | sammel | main | Original | Einordnung |
|---|---|---|---|---|
| Missionskette (7 Stufen) | vorhanden, feste Rollen | vorhanden, reicher | vorhanden | teilweise; `push` nur Prompt |
| Chat/Threads | vorhanden (Persistenz, SSE, Bühne) | vorhanden | vorhanden | teilweise; Traceability/Job-Bezug fehlt |
| Prompt-/Skill-Evolution | vorhanden (API, Routine, Events) | vorhanden + UI | vorhanden | teilweise; sammel ohne UI/Rollback |
| Skill-Auswahl | `includes(keyword)` auf Auftragstext | gewichtet/Telemetrie | gewichtet | Gap sammel (Phase 5) |
| XP/Progression | Tabelle + Events ohne Wirkung | Ledger + Telemetrie | Ledger + Telemetrie | teilweise; Idempotenz fehlt |
| Graph | fehlt | vorhanden | vorhanden | fehlt; P0 Backlog |
| MCP | fehlt | vorhanden | vorhanden | fehlt; Phase 7 |
| GitHub/Release | nur Prompt | vorhanden | vorhanden | fehlt; Phase 6/7 |
| Gacha/Fusion/Gilden/Beziehungen/Battle | fehlt | vorhanden | vorhanden | fehlt; später einzeln bewerten |
| RPM/TPM/Budget/Health | fehlt/teilweise | vorhanden | vorhanden | fehlt; Phase 7 |
| Leases/Recovery/Job-Baum | fehlt | vorhanden | vorhanden | fehlt; Phase 3 |

## M0-Register (Original 1035 Pfade)

| Prüfung | Ergebnis |
|---|---|
| Anker | `EXPECTED_PATH_COUNT = 1035`, `EXPECTED_PATHS_HASH = a37bfb28494bb04dca967506676e7db3e35b489e1b4fcdd03e2597e3cf011fb3` (`devtools/migration/register.mjs:16–17`) |
| Register | 1035 Einträge, Status `{open: 1035}`, `additions: []` |
| Gate | `npm run gate:migration` grün: „Migrationsregister vollstaendig und regelkonform“ |
| sammel-Inventar | 396 Dateien (factory 236, tests 121, devtools 20, docs 2); 51 exakte Register-Treffer |
| Widerspruchs-Entscheidung | Phase 1 prüft Anker, 1035-Pfad-Abdeckung, Gate und Inventar. Status-Closure (0 `open`) bleibt **M8** und braucht für `dropped` einen menschlichen Owner + Grund. Kein Agent setzt 1035 Altpfade selbst auf `ported`/`dropped`. Keine Registeränderung. |

## Gute main-Änderungen — einzelne Übergabe-Slices

Reihenfolge nach Nutzen für ein professionelles Alltags-Agent-Tool mit Autonomie:

1. **Graph + Chat-Traceability + Evolution-UI + Mobil (P0, Phase 2/8):** `core/graph.mjs`, `GET /api/graph`, `snapshot.graph`, Graph-Tab; Job-/Thread-Korrelation in Chat und Event-Strom; Evolution-Tab; mobile Tab-Navigation/KPI/Overlay; SSE-Refresh koaleszieren.
2. **Recovery/Leases/Job-Baum + Schema v4 (P1, Phase 2/3):** `parent_id`, `lease_until`, `heartbeat_at`, Requeue beim Start, Cancel/Resume, Checkpoints; transaktionale ALTER-Migration.
3. **Atomare Job+Event-Persistenz + Idempotenz (P1, Phase 2/3):** Dedupe-Key, Event-Outbox/Retry/Correlation, XP-Ledger mit `source_key`.
4. **Rechte/Grants + Contract-Härtung (P1, Phase 4):** Permissions-/Grant-Store, `write_denials`, Contract-Version/Receipt, Review-Independence durchsetzen.
5. **Skill-Auswahl strukturieren + Intents wirksam machen + Blöcke versionieren (P1, Phase 5):** Wortlogik ersetzen; `diff-guard`/Rollback/Retire.
6. **RPM/TPM/Health/Keystore/Budget (P1, Phase 7):** Fenster unter Parallelität, `turnTokens` real oder ehrlich entfernen, `context_overflow`, Allowed-Hosts.
7. **MCP + GitHub + Release (P1, Phase 6/7):** MCP stdio mit Token/Allowlist/Grants; GitHub- und Release-Service mit Confirm-/Ziel-/Force-Guards; `publish` nicht als Release lesen.
8. **Test-/CI-Härtung (P1, Phase 9):** Windows-Pfadformat + Timeout + Temp-Cleanup, plattformneutrale Tests, CI-Matrix, Message-/Docs-/Browser-Gate; `ui-bundle.yml` verwerfen.
9. **RPG-Domänen (P2, Phase 6):** Gacha → Telemetrie → Fusion/Gilden/Beziehungen/Battle nur mit Evidenz, Tests, Idempotenz; kein statischer Cast als Lernprofil.

## Widersprüche — entschieden (keine offenen)

| Widerspruch | Entscheidung (Subagent, Alltags-Agent-Maßstab) |
|---|---|
| „Phase 1: keine offenen M0-Einträge“ vs. 1035 `open` / M8-Closure | Phase 1 = Anker + 1035-Abdeckung + Gate + Inventar; Closure 0 `open` bleibt M8 mit menschlichem Owner. Keine gefälschten Status. |
| „Parität“ vs. kein gemeinsamer Vorfahre / hohe Dateizahl main | Parität heißt Funktionsnachweis, nicht Dateigleichheit oder Merge. Nur getestete Slices; kein Cherry-Pick. |
| „Gute main-Änderungen übernehmen“ vs. Sicherheitsrisiko `ui-bundle.yml` | Gute Ideen einzeln übernehmen; `ui-bundle.yml` (Auto-Commit, `contents: write`) und unetikettierte `continue-on-error` verwerfen. |
| „Alle Funktionen aus main“ vs. Autonomie/Tests | Kein Feature ohne eigene Tests, Rechte, Idempotenz; Gacha/Guild/Battle dürfen ehrlich „fehlt“ bleiben, bis Evidenz sie trägt. |
| 1035 Zeilen M0 vs. sammel-Dateizahl | sammel wird separat inventarisiert; 51 exakte Treffer sind Bestand, keine Closure. |

**Quellen:** `phase1-mapper-C-router-parity.md`, `phase1-mapper-A-runtime-db-recovery.md`, `phase1-mapper-B-skills-learning-rpg.md`, `phase1-register-inventory.json`, `phase1-main-sammel-diff.txt` (alle gitignored unter `.freebuff/context/`); Repo-Anker in [FUNKTIONSKARTE.md](FUNKTIONSKARTE.md) und [DB-ANALYSE.md](DB-ANALYSE.md).
