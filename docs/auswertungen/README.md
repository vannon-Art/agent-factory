# Auswertungen

Hier liegen die **datierten Arbeitsauswertungen** der Factory: Inventur, Bau-Slice-Auswertung, Worklog-Auswertung, UI-/Live-Analyse und Root-Cause-Analysen (RCA) — jeweils mit Bezug, Belegen und Status. Sie sind keine Geschichtsschreibung, sondern prüfbare Befunde aus echten Läufen und dem Baum. Rohlogs und Scratch bleiben lokal außerhalb von Git; dauerhafte Befunde, Entscheidungen und Worklog-Ergebnisse werden nach `docs/` übernommen.

## Konvention

- **Dateiname:** `JJJJ-MM-TT-thema.md` — Datum und Thema, sprechend (`2026-12-20-inventur.md`).
- **Kopf jeder Auswertung:**
  - `**Stand:**` Datum (und Uhrzeit, wenn relevant)
  - `**Art:**` Inventur · Bau-Slice · Worklog-Auswertung · Lauf-Auswertung · RCA · UI-Audit · Testlinien-Audit
  - `**Bezug:**` Branch @ Commit, Workspace, Mission/Job-IDs, Seed-Home
  - `**Belege:**` Commits, Pflichttests, Mutanten, Codeanker, Repo-Dateien
  - `**Status:**` `offen` · `erledigt` (mit Verweis auf den Fix) · `überholt`
- **Befunde nummeriert** (`1.1`, `1.2`, …) mit Schwere (`P0`/`P1`/`P2`), gemessenem Wert und Belegstelle (Datei:Zeile, Selektor, Job-ID).
- **Datierte Messwerte ja, gepflegte Bestandszahlen nein:** Eine datierte Auswertung hält fest, was an ihrem Tag beobachtet wurde. Aktuelle Bestandszahlen (Tests, Mutanten, LOC, Bestand) stehen ausschließlich im erzeugten Marker und im [Testkatalog](../TESTKATALOG.md), nie von Hand in Auswertungen. `devtools/gates/doku-zahlen.mjs` erzwingt das für aktive Doku; datierte Auswertungen sind von der Zahlensuche ausgenommen.
- **Keine lokalen Pfade als Pflichtbeleg:** Committete Doku verweist auf Commits, Tests, Mutanten und Repo-Dateien, nicht auf gitignorierte Logs oder Screenshots. Dauerhafte Erkenntnisse werden übertragen, bevor lokale Rohdaten verschwinden.
- **Screenshots** liegen nur bei Bedarf unter `docs/screenshots/auswertung-<datum>-<thema>/`; Herkunft und Aufnahmeregel stehen in der Auswertung selbst.

## Index

| Datum | Auswertung | Art | Status |
|---|---|---|---|
| 21.12.2026 | [E2E-Mission „Kaffeeroesterei“ live beobachtet](2026-12-21-e2e-mission-live.md) — UI-Start bis Stufe 4/7 `harden` in 13:43; 66 % der Wandzeit stand die Queue wegen der Evolution-Routine still, 402 auf inpherio beendete die Mission ohne Rotation, Waisen-Reparatur nach Missionsende | Lauf-Auswertung | beobachtet — Mission `failed` in 4/7, Befunde 4.1–4.7 offen |
| 21.12.2026 | [Live-Findings aus dem Leitstand](2026-12-21-live-findings.md) — persistente alte Fehler, Retry wie Block, Graph über Tabs inkonsistent, Chat als Trace statt Arbeitsfläche, keine Einstellungen/Keys/Kosten/Prozesse in der App | Live-Befunde | offen — Triage, kein Fix-Slice beschlossen |
| 21.12.2026 | [E2E-Lauf „Schach-Roguelite"](2026-12-21-e2e-lauf.md) — Planungskette hielt, Editor endet mit `contract_invalid` und hinterlässt unprotokollierte Dateien, Wandzeit zur Hälfte in fehlgeschlagenen Routine-Läufen | Lauf-Auswertung | offen — blockierende Befunde in der Auswertung benannt, Fixes noch nicht beschlossen |
| 20.12.2026 | [Laufzeit-Lücken geschlossen](2026-12-20-runtime-luecken.md) — typisierte Delegation, Phase-2-Wächter, Wirkungsbeleg, eine Zählquelle, Startbeweis | Bau-Slice | erledigt für die Mechanik; Live-Start `UNVERIFIED` |
| 20.12.2026 | [Leitstand-UI: visuelle Prüfung und Layout-Fixes](2026-12-20-leitstand-ui-pruefung.md) — eingeklappte Kommando-Leiste, mobiler Überlauf, KPI-Abschnitt über 1180 px, Pausenlager im Dock | UI-Audit | erledigt — Fix in `chat-rail.css`, `mobile.css`, `theme.css`, `stage-deck.css`, `GameStage.jsx`; Tests/Mutanten |
| 20.12.2026 | [Inventur und Entscheidungsvorlage](2026-12-20-inventur.md) — Bestand, Widersprüche D1–D20, Bugliste, Entscheidungsprotokoll | Inventur | Entscheidungen protokolliert; offene Punkte in [ENTSCHIEDUNGEN](../ENTSCHIEDUNGEN.md) |
| 20.12.2026 | [Einfache `.env`, Endpunkte und Skill-Ordner](2026-12-20-keys-env.md) — Vorlage bereinigt, `<ID>_BASE_URL`, Websuche-Felder, `.factory/.env`, Skill/Skills geklärt | Bau-Slice | erledigt — `factory/keys.example`, `providers.mjs`, Tests/Mutanten |
| 20.12.2026 | [Migrationsregister vollständig abgearbeitet (D18)](2026-12-20-migration-register.md) — Klassifikation aller Originalpfade, Generator erhält Status, Gate ohne offene Einträge | Bau-Slice | erledigt — Register vollständig klassifiziert |
| 20.12.2026 | [Review-Unabhängigkeit (D4) — M3-Slice](2026-12-20-review-independence.md) — Familienregel, unabhängiger Failover, Runtime-Nachweis, Validator | Bau-Slice | erledigt — D4 umgesetzt; Grenzen in [REVIEW-UNABHAENGIGKEIT](../REVIEW-UNABHAENGIGKEIT.md) |
| 20.12.2026 | [Vertragswahrheit (D2/D3) — Review-Loop und Nachbesserung](2026-12-20-contract-truth.md) — Whitelist-Drift, Leernamen-Fall, Mutanten | Bau-Slice | erledigt — Nachbesserung zu `3b7b58f` |
| 20.12.2026 | [Bug-Slice 20.12.2026](2026-12-20-bug-slice.md) — Runtime-Sicherheit, API/Gate, Vertrag/CLI, Lead- und Auditor-Fixes | Bau-Slice | erledigt — Commit `e4e171c`; offene Punkte in [ENTSCHIEDUNGEN](../ENTSCHIEDUNGEN.md) |
| 19.12.2026 | [Prompt-Budget, Routing-Failover und ROUTING-Übersicht](2026-12-19-promptbudget-routing.md) — dynamisches Budget, 404-Rotation, Failover | Worklog-Auswertung | erledigt — in `0801afc`/`782ff0f` fortgeführt |
| 19.12.2026 | [UI- und Live-Befunde](2026-12-19-ui-live-befunde.md) — Graph-Überlauf, Schriftgrößen, HUD/KPI, Tab-Ansichten | UI-/Live-Analyse | überholt — Kernbefunde in `782ff0f` behoben; bewusst Offenes bleibt |

## Offene Anschlüsse

Die Befunde und Beschlüsse sind in den beschlossenen Backlog-Zeilen der [ENTSCHIEDUNGEN](../ENTSCHIEDUNGEN.md) und in der [Inventur](2026-12-20-inventur.md) verortet. Sobald ein Befund umgesetzt ist, bekommt sein Eintrag `Status: erledigt` oder `überholt` mit Verweis auf den Commit (Doku im selben Commit wie der Fix).
