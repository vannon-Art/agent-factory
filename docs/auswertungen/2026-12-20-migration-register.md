# Migrationsregister vollständig abgearbeitet (D18)

**Stand:** 20.12.2026
**Art:** Bau-Slice-Auswertung
**Bezug:** `sammel` @ `45d4f41`; Quell-Repo `https://github.com/vannon091118/agent-factory` @ `2cdf4b7da472019b6804302ae0b18883143a3b12` (frischer Klon geprüft, Pfadzahl und Hash deckten die gepinnten Anker).
**Belege:** `devtools/migration/register.json`, `devtools/migration/register.mjs`, `devtools/migration/build-register.mjs`, `devtools/gates/migration-register-gate.mjs`; Pflichttests `tests/devtools/migration-register.test.mjs`; Mutanten `tests/mutation/migration-register.json`.
**Status:** erledigt — alle Pfade klassifiziert, Gate grün.

## 1. Vorgehen

Das Register wurde vollständig abgearbeitet statt pauschal umgeschrieben: Jeder
Originalpfad hat jetzt einen Status, `dropped` zusätzlich Owner (`vannon-Art`)
und einen fachlichen Grund, `ported`/`merged-into` ein im Baum existierendes
Ziel. Die Zuordnung erfolgte blockweise je Domäne:

- Exakte Pfade im Neubau sind `ported` (Wurzeldateien, Rollenprompts, `AGENTS.md`, `README.md`, `LICENSE`, `THIRD-PARTY.md`, `vite.config.js`, `package.json`, `package-lock.json`, `.gitattributes`, `.gitignore`, `.npmrc`, `.githooks/pre-commit`, `.githooks/pre-push`, `factory/config.json`, `factory/providers/index.json`, `factory/contracts/output.json`, `docs/ARCHITEKTUR.md`, `docs/story/agent-factory-city.webp`, sechs Banner).
- Umgezogene oder in neue Module aufgegangene Inhalte sind `merged-into`: `skill/*` nach `factory/skill/*`; `factory/jobs/*.json` in die gleichnamigen Rollenprompts; `factory/contracts/stage-*.contract.md` in `factory/contracts/output.json`; `factory/lib/*` in die neuen Kern-/Runtime-/Delivery-/Evolution-/Skills-Module (u. a. `review-independence.mjs` → `factory/core/review-independence.mjs`); alte UI-Assets in `factory/app/public/assets/*`; `docs/agent-assets/states/*` in die `state-*-cut.png`-Assets; ausgewählte alte Web-Komponenten in ihre Nachfolger unter `factory/app`.
- Nicht übernommene Altimplementierungen sind `dropped` mit Grund: alte Testlinie (`factory/test`), datierte Artefakte/Screenshots/Audits/Metriken, alte Vanilla-UI und alte Gilden-/Forum-/Analytics-/Intake-Module, sowie bewusst offene Meilensteine (M4 Ledger, M5 Smart Router/Health, M6 Release-Service, M7 Gewichte) und Altfiguren-Prompts.
- `factory/lib/` wurde nicht pauschal abgeurteilt: 192 Dateien gingen in konkrete neue Ziele auf, 71 sind mit Grund `dropped` (Analytics, Atomizer, Intake, Relation, Release, Routing/Smart Router, Analytics-Scoring, Teile des Orchestrators).

## 2. Aufteilung

| Domäne | ported | merged-into | dropped | Summe |
|---|---|---|---|---|
| Wurzel & Meta | 12 | 4 | 3 | 19 |
| artifacts | 0 | 0 | 71 | 71 |
| docs | 8 | 38 | 56 | 102 |
| factory/jobs | 0 | 35 | 0 | 35 |
| factory/lib | 0 | 192 | 71 | 263 |
| factory/roles | 35 | 0 | 5 | 40 |
| factory/test | 0 | 0 | 193 | 193 |
| factory/ui | 0 | 85 | 90 | 175 |
| factory/web | 0 | 25 | 15 | 40 |
| factory/übrige | 3 | 27 | 47 | 77 |
| skill | 0 | 19 | 1 | 20 |
| **Summe** | **58** | **425** | **552** | **1035** |

Offen bleibt kein Eintrag (`open`: 0). Der Generator
`build-register.mjs` erhält bestehende Klassifikationen beim Neuschreiben;
`--repo <klon> --check` meldet das Register als aktuell.

## 3. Gate und Belege

- `validateRegister` meldet offene Einträge als `open_entries`; das Gate gibt
  die Statuszahlen beim grünen Lauf aus.
- Neuer Pflichtfall `devtools.migration.register_open_entry_red` pinnt die
  Regel; `devtools.migration.generator_pinned_commit_and_idempotent` prüft
  zusätzlich, dass eine bestehende Klassifikation das Neuschreiben übersteht.
- Zwei neue Mutanten (`devtools.migration.open_entry_ignored`,
  `devtools.migration.generator_drops_classification`) werden von der Suite
  getötet; die bestehenden Register- und Gate-Mutanten bleiben grün.
- `npm run gate:migration` grün; `npm run gate` grün (Katalog, LOC,
  Fehlerindex, Doku-Zahlen, Migration).

## 4. Grenzen

- Die Klassifikation ist eine fachliche Zuordnung, keine automatische
  Inhaltsprüfung: `merged-into` belegt, dass das Ziel im Baum existiert, nicht
  Zeile für Zeile gleichen Inhalt. Offene Meilensteine (M4/M5/M6/M7) sind als
  `dropped` mit Grund geführt, nicht als stiller Verlust.
- Der Quell-Klon lag nur lokal zur Prüfung vor; das Register bleibt die
  eigenständige Inventarliste mit gepinnten Ankern.
