# Architektur — logische Funktionslandkarte und Ist-Stand

Stand: 16.12.2026, Branch `sammel`, nach Batch 1 (Fundament). Diese Datei beschreibt zuerst die logischen Funktionen und ihr Zusammenspiel, dann, welche Module davon neu und geprueft sind und welche Legacy sind.

## 1. Logische Funktionslandkarte

```
                    ┌─────────────────────────── Fundament ───────────────────────────┐
                    │ keys + config   status + contract + events   paths             │
                    └───────────────┬───────────────────┬──────────────────┬──────────┘
                                    │                   │                  │
          ┌─────────────────────────▼────┐   ┌──────────▼─────────┐  ┌─────▼──────────────┐
          │ Werkbank (Runtime, LEGACY)   │   │ Skill-Engine (NEU) │  │ Lieferung (NEU)    │
          │ Intake -> Queue -> Worker    │   │ model/loader/      │  │ udiff/apply/       │
          │ -> Turn -> Tools -> Ergebnis │◄──┤ select/run/index   │  │ report/deliverable │
          └───────┬─────────────────┬────┘   └────────────────────┘  └─────┬──────────────┘
                  │                 │                                     │
       ┌──────────▼───────┐  ┌──────▼───────────────┐            ┌────────▼─────────────┐
       │ API + Events     │  │ Progression/Gilde    │            │ Patch + Bericht      │
       │ HTTP, SSE (LEG.) │  │ XP, Skills, Fusion   │            │ {Status, Diff, Text} │
       └──────────┬───────┘  └──────┬───────────────┘            └────────┬─────────────┘
                  │                 │                                     │
                  └─────────────────┴──────────────┬──────────────────────┘
                                                   ▼
                                        ┌────────────────────┐
                                        │ UI: Live-RPG (ALT) │
                                        │ Chat, Quests,      │
                                        │ Missionen, Figuren,│
                                        │ Fusion, Forum      │
                                        └────────────────────┘

  Querschnitt, physisch getrennt:
  devtools/  gates (message, commit, loc-cap, mutation), flow, hooks, CI
  tests/     Runner, Harness, Pflichtfaelle, Mutationen
```

### Fundament
- **Zugang & Konfiguration:** Eine Keys-Datei (`factory/core/keys.mjs`) speist alle Anbieter, Hot-Reload je Zugriff, Prozess-Env schlaegt Datei, Metadaten ohne Werte. `factory/core/config.mjs` liest `factory/config.json` mit Defaults und Validierung; Autonomie ist standardmaessig an (Stufe 2).
- **Spielregeln der Arbeit:** `status.mjs` (Exit-Codes, offen/terminal/gescheitert), `contract.mjs` (Ergebnisvertrag), `events.mjs` (Ereigniskatalog mit echtem Erzeuger), `paths.mjs` (Schutzgrenzen fuer Workspace-Schreibzugriffe).
- **Aufgabe:** Jede hoehere Schicht benutzt diese Regeln, statt eigene Kopien zu pflegen.

### Werkbank (Runtime) — Legacy, wird in den naechsten Batches neu aufgesetzt
- Eingang (Chat | Quick | Mission) erzeugt einen Job; Heartbeat und Worker-Pool fuehren Turns aus (Kontext, Provider/Modell/Key, Werkzeugschleife, Vertragspruefung, Abschluss); Missionen laufen in sieben Stufen.
- Heutige Module: `factory/server.mjs`, `factory/lib/**`, `factory/server/**`, `factory/web/**`, `factory/shared/**`. Sie sind unveraendert und nicht Teil der Batch-1-Pruefung.
- Ziel: blockierende Schleusen entfernen, Autonomie als Standard, `core` und die neue Skill-Engine anschliessen, alte Skill-Pfade (`factory/lib/skills/**`, `factory/lib/skills.mjs`) loeschen.

### Lieferung (Kern-Hebel) — NEU
- `factory/delivery/udiff.mjs`: erzeugt einen Unified Diff aus Basis- und Ergebnisdateien (Myers, neu/geaendert/geloescht, Kontext, fehlendes Zeilenende; Binaerinhalt und unsichere Pfade abgelehnt).
- `factory/delivery/apply.mjs`: wendet einen Patch strikt an (Kontext, Hunk-Zaehler, relative Pfade, atomar bei mehreren Dateien).
- `factory/delivery/report.mjs`: normalisiert und validiert den Bericht (Summary-Satz, Begruendung je Datei, Teststatus, Belege, `complete` braucht bestandenen Test).
- `factory/delivery/deliverable.mjs`: `createDeliverable` / `validateDeliverable` — Paket `{id, createdAt, status, patch, report, files}`; Patch anwendbar und reproduziert das Ergebnis.
- Grenze: rein (in-memory). Dateisystem-Anwendung, HTTP-Endpunkt und UI-Beute folgen.

### Skill-Engine (genau eine) — NEU
- `factory/skills/model.mjs`: ein Skill-Modell (id, name, description, source, guidance, triggers, validators, steps, progression), ID-Normalisierung, Validierung.
- `factory/skills/loader.mjs`: eine Quelle — Bibliothek `factory/skill/**/*.md` (22 Skills: 21 Einzeldateien + `factory-daemon/SKILL.md`), Rollen-Trigger aus `SKILLS:` in `factory/roles/*.txt` (40 Rollen), programmatische Builtins.
- `factory/skills/builtins.mjs`: `output-guard`, `evidence-guard`, `diff-guard`.
- `factory/skills/select.mjs`: deterministische Auswahl, max. 3 Skills, Rolle 3 / Stufe 2 / Stichwort 1, Dedupe, Gleichstand nach ID.
- `factory/skills/run.mjs`: Validator-Runner (`requires_fields`, `non_empty_array`, `one_of`, `custom`), Befunde `{skill, validator, code, detail}`.
- `factory/skills/index.mjs`: Fassade `createSkillEngine` (`list/resolve/select/run/reload`).
- Grenze: noch nicht an die Runtime angeschlossen; die alten Skill-Systeme in `factory/lib/skills/**` existieren weiter und werden im Runtime-Batch geloescht.

### Gamification & UI (Ziel und Altstand)
- Zielbild: Quest = Job, Figur = Rolle, XP/Level aus verifizierter Arbeit, Gilde = Team, Beute = Patch + Bericht, Fusion = Skill-Pools, Forum/Chronik = Verlauf. Nur echte Runtime-Daten.
- Altstand: `factory/web/**` und `factory/ui/**` mit Registry `chat/quests/missions/figures/fusion/forum`; bekannte Befunde (SSE nur als Tuerklingel, Snapshot-Raten, tote Module `events-client.js`, `avatar-manifest.js`, `signal-batch.mjs`, `theme-l4.css`, 55 MB PNG, Base64 im CSS, `progressionLocked`) stehen in `.freebuff/context/07-review-hinweise.md`. Der UI-Batch ersetzt das.

### Developer Tools — physisch getrennt
- `devtools/gates/message-gate.mjs`: Nachrichten-Gate (Satz-Kopf, 100-Woerter-Rumpf, Bildsprache, kein Trailer, Merge-Tagebuch).
- `devtools/gates/commit-gate.mjs`: Eskalations-Gate (normalisiert Metadaten). Haengt noch am Legacy-Import `factory/lib/domain/escalation.mjs`.
- `devtools/gates/loc-cap.mjs` + `devtools/legacy-loc.json`: Produkt 300 Zeilen, devtools/tests 400, 65 Legacy-Dateien eingefroren (nur schrumpfen, `--write` verweigert Zuwachs).
- `devtools/gates/mutation-gate.mjs`: Temp-Baum, Mutant muss `find` genau einmal treffen, zustaendige Suite muss rot werden; ueberlebender/ungueltiger Mutant = rot; `--self-test`.
- `devtools/flow/git-flow.mjs`: Sammelzweig-Fluss. `.githooks/*`: Hooks. `.github/workflows/ci.yml`: Node 24, `npm ci`, Tests, LOC-Cap, Mutation.
- `tests/run.mjs`, `tests/helpers/harness.mjs`, `tests/helpers/run-file.mjs`: Runner mit Pflichtfaellen je Testdatei; Details in `docs/TESTGATE.md`.

## 2. Ist-Stand der Dateien

| Bereich | Status | Pfade | Zeilen (Stand Lauf) |
|---|---|---|---|
| Fundament | NEU, getestet | `factory/core/{status,contract,events,paths,keys,config}.mjs` | 67–170 |
| Skill-Engine | NEU, getestet | `factory/skills/{model,loader,builtins,select,run,index}.mjs` | 35–177 |
| Lieferung | NEU, getestet | `factory/delivery/{udiff,apply,report,deliverable}.mjs` | 101–210 |
| Tests | NEU | `tests/{core,skills,delivery,meta}/**/*.test.mjs`, `tests/mutation/*.json` | 16 Dateien, 180 Faelle, 55 Mutanten |
| Werkzeuge | NEU verschoben/gebaut | `devtools/gates/*.mjs`, `devtools/flow/git-flow.mjs`, `devtools/install-hooks.mjs` | bis 400 |
| Produkt Legacy | unveraendert, ungetestet | `factory/lib/**`, `factory/server/**`, `factory/web/**`, `factory/ui/**`, `factory/shared/**`, `factory/hooks/**`, `factory/server.mjs`, `factory/mcp.mjs`, `factory/patch.mjs` | 65 Dateien >300 in `devtools/legacy-loc.json` |
| Inhalte | Bestand | `factory/skill/**/*.md` (22 Skills), `factory/roles/*.txt` (40), `factory/contracts/output.json`, `factory/providers/index.json`, `factory/config.json` | — |
| Bau-Ausgabe | nicht im Index | `factory/ui-dist/` (entsteht durch `npm run build:ui`) | — |

## 3. Verbindliche Grenzen
- `factory/` importiert niemals `devtools/` oder `tests/`.
- `devtools/` und `tests/` duerfen Produktmodule importieren (Tests und Gates pruefen das Produkt).
- Delivery ist rein und haengt nicht von Runtime, DB oder UI ab.
- Die Skill-Engine liest `factory/skill/*.md` als einzige Bibliothek; Rollen-Trigger kommen aus `factory/roles/*.txt`.
- Jede neue Regel braucht Pflichtfall + Mutant; ein Wachstum ueber den LOC-Cap ist rot.
