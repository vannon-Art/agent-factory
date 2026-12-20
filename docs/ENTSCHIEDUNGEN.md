# Entscheidungen und bewusste Lücken

Eine Erzählwahrheit für alle abgeschlossenen Entscheidungen und offen stehenden, bewusst gesetzten Lücken. Jede Zeile nennt Stand, Commit und Beleg; nichts ist still entschieden. Aktualisiert wird diese Datei im selben Commit wie die Änderung selbst.

**Stand:** 20.12.2026 · `sammel` (Bug-Slice `e4e171c`)

## Getroffene Entscheidungen

| Thema | Entscheidung | Commit | Beleg |
|---|---|---|---|
| **Testvorgabe und Doku-Zahlen (20.12.2026)** | Die lokale Testlinie behandelt immer nur das isolierte Problem: `npm run gate` fährt `test:changed` plus Migration, LOC, Katalog, Fehlerindex und `gate:docs`; kein lokaler Volllauf und kein volles Mutations-Gate (gezielte Mutanten der eigenen Änderung bleiben Werkzeug). Rote Gates isoliert die CI: Die Schritte im `quick`-Job laufen mit `if: ${{ !cancelled() }}` auch bei rotem Nachbar-Schritt, die Mutation hängt nicht an `quick`/`hard`, das Aggregat läuft immer, der Cache-Job erst nach grünem Gesamtlauf. Bestandszahlen (Tests, Mutanten, LOC, Events, Tabs, Rollen, Skills, Anbieter, Assets, Grenzen) stehen nur im erzeugten Marker aus `docs:write`; `devtools/gates/doku-zahlen.mjs` macht handgepflegte Zahlen und überholte Testbefehle in aktiver Doku rot (`E_DOKU_ZAHL`, `E_DOKU_REGEL`), datierte Auswertungen sind ausgenommen. Der frühere lokale Volllauf-Befehl ist restlos entfernt. | Beschluss und Umsetzung 20.12.2026 | `devtools.testregel.local_line_isolated`, `devtools.testregel.documented`, `devtools.ci.red_gates_isolated`, `devtools.doku.gate_current_green` |
| **Kontext-Hygiene (20.12.2026)** | `.freebuff/context` ist nur Rohlog und Scratch des aktuellen Slices; Wissen, das man zur Arbeit braucht, steht in `docs/`. Nach jedem Push wird der Kontext bereinigt, sodass dort nie Wissen liegen bleibt. Der alte Kontextbestand (Rohlogs, Screenshots, Scratch sowie alte `_sandbox`- und `main-watch`-Kopien als Altstand) ist gelöscht; die eigenen Erkenntnisse und Worklogs waren zuvor nach `docs/` migriert. | Beschluss und Umsetzung 20.12.2026 | AGENTS.md, docs/TESTGATE.md |
| **P1-14 Blockierte Missionen** | Exit 96 bleibt fortsetzbar; die Kette endet hart am Generations-Cap des Aufwandsprofils (`factory/runtime/effort.mjs`). Loop-Guard und Missions-Stop greifen zusätzlich. | `d9c5401` | `runtime.loops.blocked_mission_terminates`, `runtime.service.mission_blocks_after_cap` |
| **P1-09 GitHub-Anbindung (teilweise)** | Gebaut ist der Connector als Lese-/Branch-Pipeline (`factory/api/github.mjs`, `/github`, `/branch-pipeline`); er committet und pusht den Branch (ein `main`-Schutz fehlt bis D7) und ersetzt keinen Release-Service. Offen: Release-Service, Approvals, persistierte Locks. | `dd87b86`, `7ecabbb` | `tests/api/github.test.mjs` |
| **Herzschlag gegen Stille** | Jede Runde der Werkzeugschleife sendet `job.tick` (Katalog-Typ aus `factory/core/events.mjs`, `seq` Pflicht, `tokens` fakultativ); SSE pulst, der Store setzt nur `lastSeq` fort, die Bühne zeigt Paket-Cues `Schritt·Tokens`. | `1c3571d` | `runtime.heartbeat.tick_per_step` |
| **Graph-Zustände als Infofläche** | `StageStateChips` zeigen echte Knoten-Zähler je Zustand; Klick hebt passende Knoten hervor und dimmt Rest und Kanten. | `1c3571d` | `ui.stage.states_chips_and_filter` |
| **Lage-Leiste** | `LageBar` beantwortet aus echten Daten: Was läuft, ist etwas kaputt, was ist der nächste Schritt; Fehlertexte ohne Code-Zitat via `humanStatusText`. | `1e72d10` | `ui.lage.work_broken_and_next_steps` |
| **CHECK_ROLES** | Nur `gate` und `test-agent` erhalten `run_check`; Evidenz kommt aus echten Protokollen, nicht aus Behauptungen. | `74636b0` | `tests/runtime/contract-compact.test.mjs` u. a. |
| **Berichte als Prosa** | Abschlussberichte sprechen wie ein Berichterstatter („Das hat nicht geklappt: …“), ohne Fehlercodes im Nutzertext. | `8865c9f` | `tests/runtime/reports.test.mjs` |
| **History-Pipeline im Routineloop** | Läuft vor der Evolution; Chat wird erst nach sauberem Lesen gelöscht, `failed` behält ihn. Quelle `history`, Aufbewahrungsfrist über `HISTORY_RETENTION_DAYS`. | `134d4d1` | `tests/evolution/history.test.mjs` |
| **Graph-LOD** | Über der Detailknoten-Schwelle und unter der Zoom-Schwelle klappt die Bühne in kompakte Karten; Details erst per Zoom oder Klick. | `4f05315` | `tests/ui/layout-density.test.mjs` |
| **Chats pro Projekt + Archiv** | Schema v4 (`threads.archived_at`), Archiv mit 409-Schutz, Wiederherstellen möglich; Aufbewahrungsfrist über `ARCHIVE_RETENTION_DAYS`. | `6cca9eb` | `tests/api/threads-archive.test.mjs` |
| **404 aus der Rotation** | `provider_unavailable` mit HTTP 404 rotiert nicht mehr; die Route bleibt draußen (`ROUTING.md` sagte das laengst, der Code folgt jetzt). | `782ff0f` | `runtime.pool.not_found_fails_over_next_provider` |
| **Apply nur fuer fertige Lieferungen** | `applyDeliverable` verweigert nicht-fertige Jobs (409 `deliverable_not_ready`); halbe Laeufe bleiben im Werk. | `782ff0f` | `tests/api/apply-target.test.mjs` |
| **Evolution erlaubt leere Bloecke** | Phase 2 darf leere `promptBlocks`/`skillBlocks`/`intents` liefern (Listen muessen da sein); der Schema-Echo vor der Antwort ueberstimmt nicht mehr, `extractJson` nimmt den letzten vollstaendigen Kandidaten. | `782ff0f` | `evolution.versions.schema_echo_before_answer_skipped` |
| **`?token=` verlaesst die Adresszeile** | Die UI speichert den Token einmalig lokal und tilgt ihn per `history.replaceState`; der Server lehnt Query-Token im Header-Pfad weiter ab. | `782ff0f` | `ui.trace_polish.token_cleaned_from_url` |
| **Check-2 UI-Patch** | Cluster-Chips fokussieren ihren Knotentyp als Ebene + Zoom 1; Buehne im Dock kompakt (`min(48vh, 400px)`, Canvas 220px); HUD/Fehlerkarte nur in der Chat-Buehne; KPI- und Lage-Zeile zusammengefuehrt; mobile Tabs 10.5px mit Rand-Fade. | `782ff0f` | `ui.check2.cluster_focus_dock_and_mobile_nav` |
| **Bug-Slice 20.12.2026** | `read_file` blockt Geheimnisse case-insensitiv (`.env`, `keys.env`, `factory/secrets`, `.git`/`.githooks`), Workspace-Read/Write prueft Realpaths gegen Symlink-/Junction-Ausbruch, Chat-Delegation liest `prior` aus den echten Store-Nachrichten, GitHub-Status/Pipeline waschen Zugangsdaten auch aus SCP-Adressen, Query/Fragment und Fehlertexten, strenge Body-Guards fuer Hub/Effort/Evolution, message-gate ohne `flow:close`-Rest und Merge-Laengenausnahme, Pflichttests fuer alle Leitstand-Tabs und den Archiv-Router; `diff-guard` ist reine Anleitung ohne Feldpflicht, `changeReasons` validiert der Vertrag und die Lieferung erzwingt sie mit typisiertem Fehler `change_reasons_missing` (kein erfundener Standardtext mehr, Exit 95), klarer `plan`-Fehlertext (plan bleibt optional und steht so in Prompt/Skill-Doku), CLI legt Default-Home/-Ziel an und zeigt Budgetgrenzen, Gate-Prompt nennt die echte Whitelist. Details in der [Bug-Slice-Auswertung](auswertungen/2026-12-20-bug-slice.md). | `e4e171c` | `runtime.workspace.protected_read`, `runtime.workspace.symlink_escape_blocked`, `api.github.remote_credentials_never_exposed`, `devtools.message.merge_prefix_and_length`, `ui.side_rail.eight_tabs_with_labels`, `core.contract.change_reasons_valid`, `cli.mission.fresh_home_apply_creates_target` |
| **Audit-Fixes 20.12.2026** | Archiv/Apply tragen den Workspace (404 im Projekt-Chat behoben), `job.tick`/`thread.deleted` haben Labels und Katalog-Kopplung, Evolution/Hub laden bei `evolution.*` live nach, `runNext` drainiert die Routine, History validiert Rollen und deduplizert danach, hängende Läufe werden nach einer Stunde ehrlich gescheitert, History-Fehlzähler werden als Notiz+Event sichtbar, Notizen und Lauf-Fehler sprechen Klartext. | `0801afc` | `tests/ui/api-workspace-args.test.mjs`, `ui.leitstand.labels_cover_catalog`, `ui.evolution.history_note_reads_plain` |
| **D4 Review-Unabhaengigkeit (20.12.2026)** | Pflichtnachweis `contract.independence`, von der Runtime geschrieben; unabhaengig = anderer Anbieter UND andere Modellfamilie als jeder Einreicher; Failover nur unter unabhaengigen Routen; ohne Kandidat laeuft die Pruefung mit Vermerk `diverse:false` (`single_provider`/`no_independent_candidate`/`no_submission`) weiter; Exit 95 nur bei fehlendem oder gefaelschtem Nachweis. | Beschluss 20.12.2026 | [REVIEW-UNABHAENGIGKEIT.md](REVIEW-UNABHAENGIGKEIT.md) (Umsetzung M3 offen) |
| **D7 GitHub-Pipeline (20.12.2026)** | Push nur auf `factory/<jobId>`, Default/`main`/`master` gesperrt, kein `git add -A` (nur Lieferpfade), Pipeline endet am offenen PR; Merge nur über an Repo, PR und Head-SHA gebundene Freigaben mit Personen-Quorum (Registry-Tokens, Operator nur bei Quorum eins), persistente Lease-Locks prozessübergreifend, Merge-Warteschlange je Repo/Basis und D10-Guards in einer gemeinsamen GitHub-DB (einziger DDL-Owner `store-schema.mjs`); nach bestätigtem Merge optional automatischer Release-Service (Tag, GitHub Release, signierter Webhook); UI im Projekte-Tab ohne freie Branch-Eingabe mit getrennten Bestätigungen und Token-Eingabe nur für die Freigabe. | Beschluss 20.12.2026 | [GITHUB-PIPELINE.md](GITHUB-PIPELINE.md) (S0 umgesetzt 20.12.2026; S1–S6 offen) |
| **Erster Bau-Slice (D20)** | Klare Bugs ohne Entscheidung und mechanischer Doku-Drift zuerst; danach Rollen/M2, Vertragswahrheit, Start-Recovery, M5. | `e4e171c` | [Inventur](auswertungen/2026-12-20-inventur.md), Abschnitt 5 |
| **Altlasten radikal gelöscht** | `sharp` (referenzfrei) und `flow:*` samt `devtools/flow/` entfernt; veraltete Discovery- und Auswertungs-Doku samt alten Screenshots entfernt; Migrationsregister nicht betroffen. | `7ecabbb`, Doku-Erneuerung 20.12.2026 | [Inventur](auswertungen/2026-12-20-inventur.md), `tests/devtools/gates.test.mjs` |
| **Hub-XP als feste Spielregel** | XP-Boni im Hub sind feste Hub-Spielregel, nicht persistierte Wahrheit; Lern-Ledger mit Idempotenz bleibt P1-02. | Audit 20.12.2026 | `tests/runtime/hub.test.mjs` |
| **Budget: erster Block immer dabei** | Pflichtteile (Identität/Ausgabe) werden nie gedroppt; der erste Block bleibt auch bei Überschreiten von `budgetChars`, der Plan lernt die Obergrenze daraus. | Audit 20.12.2026 | `tests/evolution/prompts.test.mjs` |
| **Routine-Blockschreiben nicht transaktional** | Bisher offen: bricht das zweite Blockschreiben, bleibt der erste ohne Event/Notiz; Recovery der hängenden Läufe ist gebaut, die Transaktion bleibt Backlog. | Audit 20.12.2026 | `factory/evolution/routine.mjs` |
| **Schema v4 als Migrationsziel** | Legacy-DBs wandern direkt auf das aktuelle Schema; der CLI-Migrationstest prüft das aktuelle Ziel. | `6cca9eb`, `d9c5401` | `tests/cli/mission.test.mjs`, `tests/runtime/store-schema.test.mjs` |

## Bewusste Lücken (offen, nicht vergessen)

| Lücke | Warum offen | Beleg/Ort |
|---|---|---|
| **M1–M8 Pflichtbereiche** | Runtime-Kern, Delegation/Recovery, Evidenz-Durchsetzung, Lern-Ledger, RPM/TPM/MCP, Release, UI-Ausbau, Production-Readiness sind Meilensteine, keine Redundanzen. | AGENTS.md „Offene Pflichtbereiche“ |
| **Duplizierte `clean`-Helfer** | Bewusst nicht in einem Nebenlauf angefasst: Vollkonsolidierung berührt viele Dateien und riskiert `find`-Treffer in Mutationsmanifesten; eigener Slice nötig. | [Inventur](auswertungen/2026-12-20-inventur.md), `devtools/legacy-loc.json` |
| **Kein Live-Provider-Lauf belegt** | Echte Keys/Abnahme stehen aus; die UI zeigt nur, was die API liefert. | README „Was FACTORY nicht kann“ |
| **Browser-/E2E-Tests manuell** | Keine vordefinierten Skripte, kein CI-Job; Scope richtet sich nach der aktuellen Arbeit. | AGENTS.md CI-Abschnitt |
| **Keine Owner-/Mandantentrennung; D7-Pipeline unvollständig** | Einzelplatz-Loopback; `?token=` wird von der UI aus der URL getilgt und von der API als Query-Token abgelehnt; D10-Guards (Origin/Host/Content-Type) und Aufruferrollen sind gebaut, Registry, Quorum, Warteschlange, Releases, Locks und UI der D7-Pipeline sowie die Härtung mit M8 stehen aus. | AGENTS.md, README, [GITHUB-PIPELINE.md](GITHUB-PIPELINE.md) |
| **`push` ist kein Push** | Die letzte Missionsstufe nutzt die Rolle `publish` mit Prompt; Git-/Netzbefehle sind dort verboten. | README, [ARCHITEKTUR.md](ARCHITEKTUR.md) |
| **Migrationsregister vollständig auf `open`** | Der Abschluss (alle Pfade klassifiziert) wird erst mit M8 erzwungen; Discovery-Snapshots ändern das Register nicht. | AGENTS.md M0-Abschnitt, `devtools/migration/register.mjs` |

## Regeln beim Nachziehen

- Eine Entscheidung ändert sich nur im selben Commit wie ihr Code und ihr Test.
- Neue Entscheidungen kommen als Tabellenzeile hierher, nicht als Text in mehreren Dokumenten.
- Bewusste Lücken bleiben hier sichtbar, bis ihr Meilenstein sie schließt; der Verweis in README/Architektur reicht dann als Verweis, nicht als Kopie.
- Dauerhafte Befunde aus lokalen Worklogs wandern nach `docs/auswertungen/` oder hierher, bevor lokale Rohdaten verschwinden.

## Beschlossener Backlog (Stand 20.12.2026)

| Beschluss | Stand |
|---|---|
| Testvorgabe: lokale Linie nur isoliertes Problem, CI isoliert rote Gates, Doku-Zahlen nur aus dem erzeugten Marker | erledigt (20.12.2026) |
| Kontext-Hygiene: `.freebuff/context` nach Push bereinigen, nie Wissen zur Arbeit im Kontext | erledigt (20.12.2026) |
| D6 404 aus der Rotation, D9 nur fertige Lieferungen anwenden, D15 leere Bloecke erlauben, `?token=` aus der URL tilgen | erledigt in `782ff0f` und Bug-Slice `e4e171c` |
| D4 Review-Unabhaengigkeit: Nachweis, Familienregel, Vermeidungs-Failover, Vermerk-Fallback | Festlegung 20.12.2026 in [REVIEW-UNABHAENGIGKEIT.md](REVIEW-UNABHAENGIGKEIT.md); Umsetzung M3 offen |
| D1/M2: fehlende Werkzeuge bauen, Rollen-Prompts nicht kuerzen | offen |
| D2 test-agent-Prompt + Evidenzpruefung an den Code anpassen; Gate-Whitelist-Prompts bereinigen | teilweise (Gate-Prompt im Bug-Slice bereinigt); Rest offen |
| D3 complete ohne Test technisch durchsetzen (Job, Exit, XP, Mission) | offen |
| D5 XP: Append-only Ledger (Schema v5), Hub-XP nur aus persistierten Quellen | offen |
| D7 GitHub: Push nur eigener Factory-Branch, PR-Stand, Merge per Freigabe, Quorum, Warteschlange, Locks, Release-Service; `git add -A` fixen | Festlegung 20.12.2026 in [GITHUB-PIPELINE.md](GITHUB-PIPELINE.md); S0 (D10-Guards, Aufruferrollen) umgesetzt 20.12.2026, S1–S6 offen; Credential-Leak im Bug-Slice erledigt |
| D8 Start-Tick + Requeue-Sweep, Lease mit M1 | offen |
| D10 Request-Guards (Origin/Host/Content-Type) | erledigt (20.12.2026: `?token=`-Bereinigung, D10-Guards in `request-guard.mjs`, Aufruferrollen in `auth.mjs`) |
| D11 Doku/Audit mechanisch nachziehen | erledigt (`782ff0f`, Bug-Slice `e4e171c`, Doku-Zahlen-Gate 20.12.2026); Node-Pin/CI-Matrix bleibt D12 |
| D12 Node-Pin >= 24.16, Hard-Tests + Mutation zusaetzlich auf Windows | offen |
| D13 Gezielte UI-Pflichttests, Browser-E2E manuell | teilweise (Labels, Tab-Test, Archiv-Router- und Apply-Tests vorhanden; Render-Smoke offen) |
| D14 M5 komplett bauen; Routine-/History-Failover, `provider.resolved`, keys.example | offen |
| D16 Workspace-Loeschen mit Namenseingabe | offen |
| D17 `read_file`-Schutz und Symlink-Ausbruch in workspace read/write | erledigt im Bug-Slice 20.12.2026 (`path_protected_read`, Realpath-Guards; Tests `runtime.workspace.protected_read`, `runtime.workspace.symlink_escape_blocked`) |
| D18 M8 blockweise je Domaene | offen |
| D19 Live-Abnahme lokal mit eigenen Keys, Daten nur lokal ausserhalb von Git | offen |
