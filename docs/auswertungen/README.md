# Auswertungen

Hier liegen die **datierten Arbeitsauswertungen** der Factory: Lauf-Auswertungen, Root-Cause-Analysen (RCA) und UI-Audits — jeweils mit Beleg und Status. Sie sind keine Geschichtsschreibung, sondern prüfbare Befunde aus echten Läufen; die Rohdaten liegen unter [`belege/`](belege/) und [`docs/screenshots/`](../screenshots/).

## Konvention

- **Dateiname:** `JJJJ-MM-TT-thema.md` — Datum und Thema, sprechend (`2026-12-19-rca-contract-invalid.md`).
- **Kopf jeder Auswertung:**
  - `**Stand:**` Datum (und Uhrzeit, wenn relevant)
  - `**Art:**` Lauf-Auswertung · RCA · UI-Audit · Testlinien-Audit
  - `**Bezug:**` Branch @ Commit, Workspace, Mission/Job-IDs, Seed-Home
  - `**Belege:**` relative Pfade zu Belegdateien und Screenshots
  - `**Status:**` `offen` · `erledigt` (mit Verweis auf den Fix) · `überholt`
- **Befunde nummeriert** (`1.1`, `1.2`, …) mit Schwere (`P0`/`P1`/`P2`), gemessenem Wert und Belegstelle (Datei:Zeile, Selektor, Job-ID).
- **Zahlen sind beobachtet oder gemessen**, nie erfunden; Schätzungen stehen als solche da. Belegkopien liegen als `belege/JJJJ-MM-TT-<quelle>.json|jsonl` im Repo.
- **Screenshots** liegen unter `docs/screenshots/auswertung-<JJJJ-MM-TT>-<thema>/` mit eigenem `README.md` (Herkunft, Aufnahmeregel).
- **Lokal bleiben:** `.freebuff/context/` (Worklogs, Logs, Cache, Sandboxen — gitignored) und `.freepi/` (Tool-Screenshots). Aus einer lokalen Auswertung wird nur dann eine Repo-Doku, wenn Belege nach `belege/` bzw. `docs/screenshots/` wandern.

## Index

| Datum | Auswertung | Art | Status |
|---|---|---|---|
| 19.12.2026 | [UI-Audit Leitstand](2026-12-19-ui-leitstand.md) — 10 Abschnitte, DOM-Messungen, 14 Shots, Vision-Fehlalarme | UI-Audit | überholt — Baseline `c56bac1`; Kernbefunde inzwischen behoben (u. a. `782ff0f`), Restpunkte im Backlog |
| 19.12.2026 | [Lauf-Auswertung Schach-Autobattler](2026-12-19-lauf-schach-autobattler.md) — Mission `mission-mxtrchkl-7b9884`, 18 Jobs, 148 Events | Lauf-Auswertung | überholt — Befunde in Backlog/Entscheidungen übernommen; Teilfixes in `0801afc`/`782ff0f` |
| 19.12.2026 | [RCA contract_invalid](2026-12-19-rca-contract-invalid.md) — Prompt-Budget 6000 schnitt das `plan`-Schema ab | RCA | überholt — Budget-Ursache beseitigt; Restpunkte in der RCA |
| 19.12.2026 | [Redundanz-Scan](2026-12-19-redundanz-scan.md) — `sharp` und `flow:*` entfernt, Ausnahmen und Helfer geprüft | Redundanz-Scan | erledigt |

## Belege

| Datei | Inhalt |
|---|---|
| [`belege/2026-12-19-testrepo-events.jsonl`](belege/2026-12-19-testrepo-events.jsonl) | 148 Events des Mission-Laufs `Testrepo` (seq 1–148) |
| [`belege/2026-12-19-testrepo-dump.json`](belege/2026-12-19-testrepo-dump.json) | 18 Jobs, Mission, `skill_progress`, `routine_runs` |
| [`docs/screenshots/auswertung-2026-12-19-leitstand/`](../screenshots/auswertung-2026-12-19-leitstand/README.md) | 14 Screenshots des UI-Audits (1440×900, 1280×800, 768×1024, 390×844) |

## Offene Anschlüsse

Die Befunde sind im [`docs/discovery/BACKLOG.md`](../discovery/BACKLOG.md) und in den beschlossenen Backlog-Zeilen der [ENTSCHIEDUNGEN](../ENTSCHIEDUNGEN.md) verortet. Sobald ein Befund umgesetzt ist, bekommt sein Eintrag `Status: erledigt` oder `überholt` mit Verweis auf den Commit (Doku im selben Commit wie der Fix).
