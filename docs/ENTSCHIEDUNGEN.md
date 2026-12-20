# Entscheidungen und bewusste Lücken

Eine Erzählwahrheit für alle abgeschlossenen Entscheidungen und offen stehenden, bewusst gesetzt en Lücken. Jede Zeile nennt Stand, Commit und Beleg; nichts ist still entschieden. Aktualisiert wird diese Datei im selben Commit wie die Änderung selbst.

**Stand:** 20.12.2026 · `sammel` @ `d9c5401`

## Getroffene Entscheidungen

| Thema | Entscheidung | Commit | Beleg |
|---|---|---|---|
| **P1-14 Blockierte Missionen** | Exit 96 bleibt fortsetzbar; die Kette endet hart am Generations-Cap des Aufwandsprofils (quick 1, balanced 3, thorough 5). Loop-Guard und Missions-Stop greifen zusätzlich. | `d9c5401` | `runtime.loops.blocked_mission_terminates`, `runtime.service.mission_blocks_after_cap` |
| **P1-09 GitHub-Anbindung (teilweise)** | Gebaut ist der Connector als Lese-/Branch-Pipeline (`factory/api/github.mjs`, `/github`, `/branch-pipeline`); er pusht Branches, nie `main`, und ersetzt keinen Release-Service. Offen: Release-Service, Approvals, persistierte Locks. | `dd87b86`, `7ecabbb` | `tests/api/github.test.mjs` |
| **Herzschlag gegen Stille** | Jede Runde der Werkzeugschleife sendet `job.tick` (Katalog-Typ 22, `seq` Pflicht, `tokens` fakultativ); SSE pulst, der Store setzt nur `lastSeq` fort, die Bühne zeigt Paket-Cues `Schritt·Tokens`. | `1c3571d` | `runtime.heartbeat.tick_per_step` |
| **Graph-Zustände als Infofläche** | `StageStateChips` zeigen echte Knoten-Zähler je Zustand; Klick hebt passende Knoten hervor und dimmt Rest und Kanten. | `1c3571d` | `ui.stage.states_chips_and_filter` |
| **Lage-Leiste** | `LageBar` beantwortet aus echten Daten: Was läuft, ist etwas kaputt, was ist der nächste Schritt; Fehlertexte ohne Code-Zitat via `humanStatusText`. | `1e72d10` | `ui.lage.work_broken_and_next_steps` |
| **CHECK_ROLES** | Nur `gate` und `test-agent` erhalten `run_check`; Evidenz kommt aus echten Protokollen, nicht aus Behauptungen. | `74636b0` | `tests/runtime/contract-compact.test.mjs` u. a. |
| **Berichte als Prosa** | Abschlussberichte sprechen wie ein Berichterstatter („Das hat nicht geklappt: …“), ohne Fehlercodes im Nutzertext. | `8865c9f` | `tests/runtime/reports.test.mjs` |
| **History-Pipeline im Routineloop** | Läuft vor der Evolution; Chat wird erst nach sauberem Lesen gelöscht, `failed` behält ihn. Quelle `history`, 30-Tage-Fenster. | `134d4d1` | `tests/evolution/history.test.mjs` |
| **Graph-LOD** | Über 6 Detailknoten und Zoom unter 1,25 klappt die Bühne in kompakte Karten; Details erst per Zoom oder Klick. | `4f05315` | `tests/ui/layout-density.test.mjs` |
| **Chats pro Projekt + Archiv** | Schema v4 (`threads.archived_at`), Archiv mit 409-Schutz, Wiederherstellen möglich. | `6cca9eb` | `tests/api/threads-archive.test.mjs` |
| **404 aus der Rotation** | `provider_unavailable` mit HTTP 404 rotiert nicht mehr; die Route bleibt draussen (`ROUTING.md` sagte das laengst, der Code folgt jetzt). | `Audit 20.12.2026` | `runtime.pool.not_found_fails_over_next_provider` |
| **Apply nur fuer fertige Lieferungen** | `applyDeliverable` verweigert nicht-fertige Jobs (409 `deliverable_not_ready`); halbe Laeufe bleiben im Werk. | `Audit 20.12.2026` | `tests/api/apply-target.test.mjs` |
| **Evolution erlaubt leere Bloecke** | Phase 2 darf leere `promptBlocks`/`skillBlocks`/`intents` liefern (Listen muessen da sein); der Schema-Echo vor der Antwort ueberstimmt nicht mehr, `extractJson` nimmt den letzten vollstaendigen Kandidaten. | `Audit 20.12.2026` | `evolution.versions.schema_echo_before_answer_skipped` |
| **`?token=` verlaesst die Adresszeile** | Die UI speichert den Token einmalig lokal und tilgt ihn per `history.replaceState`; der Server lehnt Query-Token im Header-Pfad weiter ab. | `Audit 20.12.2026` | `ui.trace_polish.token_cleaned_from_url` |
| **Check-2 UI-Patch** | Cluster-Chips fokussieren ihren Knotentyp als Ebene + Zoom 1; Buehne im Dock kompakt (`min(48vh, 400px)`, Canvas 220px); HUD/Fehlerkarte nur in der Chat-Buehne; KPI- und Lage-Zeile zusammengefuehrt; mobile Tabs 10.5px mit Rand-Fade. | `Check 2 20.12.2026` | `ui.check2.cluster_focus_dock_and_mobile_nav` |
| **Audit-Fixes 20.12.2026** | Archiv/Apply tragen den Workspace (404 im Projekt-Chat behoben), `job.tick`/`thread.deleted` haben Labels und Katalog-Kopplung, Evolution/Hub laden bei `evolution.*` live nach, `runNext` drainiert die Routine, History validiert Rollen und deduplizert danach, hängende Läufe werden nach einer Stunde ehrlich gescheitert, History-Fehlzähler werden als Notiz+Event sichtbar, Notizen und Lauf-Fehler sprechen Klartext. | `Audit 20.12.2026` | `tests/ui/api-workspace-args.test.mjs`, `ui.leitstand.labels_cover_catalog`, `ui.evolution.history_note_reads_plain` |
| **Altlasten radikal gelöscht** | `sharp` (referenzfrei) und `flow:*` samt `devtools/flow/` entfernt; Migrationsregister nicht betroffen. | `7ecabbb` | Auswertung `docs/auswertungen/2026-12-19-redundanz-scan.md` |
| **Hub-XP als feste Spielregel** | XP-Zahlen im Hub (20/12/5 je Status, 15 je Anwendung, Boni je Baustein/Lauf) sind Hub-Regeln, nicht persistente Wahrheit; Lern-Ledger mit Idempotenz bleibt P1-02. | Audit 20.12.2026 | `tests/runtime/hub.test.mjs` |
| **Budget: erster Block immer dabei** | Pflichtteile (Identität/Ausgabe) werden nie gedroppt; der erste Block bleibt auch bei Überschreiten von `budgetChars`, der Plan lernt die Obergrenze daraus. | Audit 20.12.2026 | `tests/evolution/prompts.test.mjs` |
| **Routine-Blockschreiben nicht transaktional** | Bisher offen: bricht das zweite Blockschreiben, bleibt der erste ohne Event/Notiz; Recovery der hängenden Läufe ist gebaut, die Transaktion bleibt Backlog. | Audit 20.12.2026 | `factory/evolution/routine.mjs` |
| **Schema v4 als Migrationsziel** | Legacy-DBs wandern direkt auf `user_version = 4`; der CLI-Migrationstest prüft das aktuelle Ziel. | `6cca9eb`, `d9c5401` | `tests/cli/mission.test.mjs`, `tests/runtime/store-schema.test.mjs` |

## Bewusste Lücken (offen, nicht vergessen)

| Lücke | Warum offen | Beleg/Ort |
|---|---|---|
| **M1–M8 Pflichtbereiche** | Runtime-Kern, Delegation/Recovery, Evidenz-Durchsetzung, Lern-Ledger, RPM/TPM/MCP, Release, UI-Ausbau, Production-Readiness sind Meilensteine, keine Redundanzen. | AGENTS.md „Offene Pflichtbereiche“ |
| **53× duplizierter `clean`-Helfer** | Bewusst nicht in einem Nebenlauf angefasst: Vollkonsolidierung berührt Dutzende Dateien und riskiert `find`-Treffer in Mutationsmanifesten; eigener Slice nötig. | Auswertung `2026-12-19-redundanz-scan.md` |
| **Kein Live-Provider-Lauf belegt** | Echte Keys/Abnahme stehen aus; die UI zeigt nur, was die API liefert. | README „Was FACTORY nicht kann“ |
| **Browser-/E2E-Tests manuell** | Keine vordefinierten Skripte, kein CI-Job; Scope richtet sich nach der aktuellen Arbeit. | AGENTS.md CI-Abschnitt |
| **Keine Owner-/Mandantentrennung; `?token=` bleibt in der URL** | Einzelplatz-Loopback; Härtung erst mit M8. | AGENTS.md, README |
| **`push` ist kein Push** | Die siebte Missionsstufe nutzt die Rolle `publish` mit Prompt; Git-/Netzbefehle sind dort verboten. | README, `docs/discovery/BACKLOG.md` |
| **Register 1035/1035 auf `open`** | `0 open` wird erst mit M8 erzwungen; Discovery-Snapshots ändern das Register nicht. | AGENTS.md M0-Abschnitt |

## Regeln beim Nachziehen

- Eine Entscheidung ändert sich nur im selben Commit wie ihr Code und ihr Test.
- Neue Entscheidungen kommen als Tabellenzeile hierher, nicht als Text in drei Dokumenten.
- Bewusste Lücken bleiben hier sichtbar, bis ihr Meilenstein sie schließt; der Verweis in BACKLOG/README reicht dann als Verweis, nicht als Kopie.

## Beschlossener Backlog (Kurzfassung 20.12.2026, noch offen)

| Beschluss | Stand |
|---|---|
| M2: fehlende Werkzeuge bauen, Rollen-Prompts nicht kuerzen | offen |
| test-agent-Prompt + Evidenzpruefung an den Code anpassen | offen |
| complete ohne Test technisch durchsetzen (Job, Exit, XP, Mission) | offen |
| XP: Append-only Ledger (Schema v5), Hub-XP nur aus persistierten Quellen | offen |
| GitHub: Push nur eigener Factory-Branch, PR-Stand, Merge per Freigabe; Credential-Leak + `git add -A` fixen | offen |
| Start-Tick + Requeue-Sweep, Lease mit M1 | offen |
| Doku/Audit mechanisch nachziehen; Node-Pin heben, Hard-Tests + Mutation zusaetzlich auf Windows | teilweise (dieser Commit: Doku-Teil) |
| M5 komplett bauen; Workspace-Loeschen mit Namenseingabe; M8 blockweise; Live-Abnahme lokal | offen |
