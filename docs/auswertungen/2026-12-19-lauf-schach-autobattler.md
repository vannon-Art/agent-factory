# Lauf-Auswertung — Mission „Schach-Autobattler-Roguelike" (Workspace `Testrepo`)

**Stand:** 19.12.2026 · 02:14 UTC (Laufende Uhrzeit beim Ausschalten: 02:15)
**Art:** Lauf-Auswertung
**Bezug:** Workspace `Testrepo`, Mission `mission-mxtrchkl-7b9884`, Lauf 01:47:58 → 02:14:13 UTC
**Belege:** [`belege/2026-12-19-testrepo-events.jsonl`](belege/2026-12-19-testrepo-events.jsonl) (148 Events) · [`belege/2026-12-19-testrepo-dump.json`](belege/2026-12-19-testrepo-dump.json) (18 Jobs, Mission, XP, Routinen)
**Quelle:** `.factory/data/stores/Testrepo/runtime.db` + `events.jsonl` (vor dem Reset gesichert)
**Status:** überholt — Root Causes in Backlog und [ENTSCHIEDUNGEN](../ENTSCHIEDUNGEN.md) übernommen; Teilfixes in `0801afc`/`782ff0f` (Drain, Apply, Token, Labels), offene Punkte dort

**Ziel:** „Erstell mir ein schachspiel welches autobatller und rouglite verbindet und einen progression loop durch prozentualer generation ermöglicht"
**Mission:** `mission-mxtrchkl-7b9884` · created 01:47:58 UTC · state **active** · stage_index 2 (implement)

## Kennzahlen

| Kennzahl | Wert |
|---|---|
| Jobs | 18 (6 failed, 6 complete, 2 blocked, 1 complete_with_warnings, 1 running, 2 queued) |
| Events | 148 (Stand 02:14:19) |
| Wall-Clock | 26,2 min (01:47:58 → 02:14:13) |
| Provider-Aufrufe | nvidia 12 · agnes 2 · openrouter 1 |
| Fehlercodes | `plan_invalid` 2 · `blocked_reason_required` 2 · `status_invalid` 1 · `contract_invalid` 1 |
| Deliverables | 1 (`dlv-b23a17a078bc`, 15 Dateien, Patch 24 487 Zeichen) — **nicht angewendet** (appliedDeliveries 0) |
| Workspace | 15 Dateien, 748 Zeilen (davon 17× „Platzhalter"), kein `node_modules`, keine `tsconfig.json` |
| XP / Hub | 123 XP, Level 2 · unlocked: Handoff-Schmiede, Beleg-Wächter · Weitblick locked |
| Routine-Läufe | **12, alle `queued`** — `evolutionRuns: 0` (nie drained) |

## Ablauf (UTC)

| Zeit | Job | Rolle | Ergebnis | Dauer |
|---|---|---|---|---|
| 01:47:58 | `job-mxtrchli-1-cb467d` | orchestrator/plan #1 | failed 95 `plan_invalid` (plan als Array) | 65 s |
| 01:49:04 | `job-mxtrdw4b-2-a0995f` | orchestrator/plan #2 | failed 95 `plan_invalid` | 17 s |
| 01:49:20 | `job-mxtre95r-3-a4aecb` | orchestrator/plan #3 | complete, **ohne `plan`-Feld** → delegiert 7 Rollen + plan-review | 54 s |
| 01:50:14 | `job-mxtrfepo-4-537a0d` | editor | complete — 15 Dateien, Deliverable, „3 Tests passed" (Selbstauskunft) | 6:53 |
| 01:57:07 | `job-mxtrfeqp-5-656021` | thinker | complete — Findings (GDD ohne Formeln, combat ignoriert Prozente, Math.round, kein Fallback) | 8:17 |
| 01:58:32 | `job-mxtrferu-6-a5897a` | team-lead | **blocked 96** — verweist auf `dispatch_job`-Tools, die es im Runtime nicht gibt | 13:00 |
| 02:03:15 | `job-mxtrfet8-7-de2781` | crosscheck | failed 95 `blocked_reason_required` — 4 Findings, verdict block | 13:53 |
| 02:04:08 | `job-mxtrfeue-8-959d98` | evil-twin | complete — verdict `pass_with_notes`, 3 Findings (`EVIL-001` …) | 16:05 |
| 02:06:19 | `job-mxtrfevk-9-f80837` | test-agent | complete_with_warnings — **alle 3 Testsuiten sind Platzhalter, nicht ausgeführt** | 17:35 |
| 02:07:50 | `job-mxtrfewp-a-04682e` | gate | **blocked 96** — Gate nicht bestanden (Platzhalter, keine Belege) | 19:02 |
| 02:09:17 | `job-mxtrfeza-b-c6f1f1` | crosscheck plan-review | complete — verdict `pass_with_notes`, 6 Findings | 20:49 |
| 02:11:04 | `job-mxtrw51h-c-9d614e` | team-lead (Kontinuität) | failed 95 `status_invalid` — Modell schrieb `status: "working"` | 8:44 |
| 02:11:59 | `job-mxtrx9l5-d-d81a56` | crosscheck (Kontinuität) | complete — `pass_with_notes`, 5 Findings | 9:01 |
| 02:14:07 | `job-mxts3w6x-e-d484af` | gate (Kontinuität) | failed 95 `blocked_reason_required` | 4:04 |
| 02:14:07 | `job-mxts66mv-f-cc2e88` | editor implement (Mission-Stufe 2) | failed 95 `contract_invalid` — „Antwort enthaelt keinen gueltigen Ergebnisvertrag", 3 Schritte, agnes | ~7 min |
| 02:14:07 | `job-mxtsa4gi-h-4cc147`, `job-mxtsa8jp-i-32fd3e`, `job-mxts7daw-g-7ea9f6` | gate / editor implement / team-lead | queued/running — **Lauf hängt weiter im Regelkreis** | — |

## Root Causes / Befunde

1. **Prompt-Budget 6000 schneidet Ausgabe-Schema ab (orchestrator).** `directive-4` (Ausgabe inkl. `plan: {steps:[…]}`) fällt raus → `plan` als Array → `plan_invalid` 2×. (RCA [2026-12-19-rca-contract-invalid.md](2026-12-19-rca-contract-invalid.md))
2. **Prompt-Budget 6000 verwirft die Skills komplett** für crosscheck / evil-twin / test-agent / gate: kombinierter Skill-Text 7274 Zeichen > 6000 → `assemblePrompt` nimmt das Skills-Paket nur als Ganzes (`used + 2 + skillText.length <= budget`), sonst gar nicht. `promptPlan.baseParts` dieser Jobs: kein `"skills"` (chars 1616 / 2166 / 2005 / 1776). Folge: kein `output-contract`-Wissen im Prompt → crosscheck liefert `status: blocked` ohne `blockedReason` → `contract_invalid` (95) → Gate-Kette bekommt falsche Formate (`blocked_reason_required` 2×).
3. **team-lead-Rolle ist gegen den Runtime-Toolkasten tot:** Rollenprompt verlangt `dispatch_job`, `dispatch_jobs`, `report_progress`, `release_job`, `repair_job`, `run_test` — im Runtime existieren nur `list_files`, `read_file`, `write_file`. Ergebnis: team-lead blockiert, verlangt selbst „dispatch_job-Tools".
4. **Modellfehler `status: "working"`** (team-lead-Kontinuität) → `status_invalid`. Board-Zustand wörtlich in `status` geschrieben.
5. **editor implement (Mission-Stufe 2)**: nach 3 Schritten kein verwertbarer Vertrag (`contract_invalid`, agnes) — Modellantwort ohne JSON-Contract.
6. **Qualität des Deliverables ehrlich:** alle `src/*.ts` sind Platzhalter („Platzhalter für die Implementierung durch team-lead"), `combat.ts` fester Schaden 10, `main.ts` hartkodiert Config, Tests nicht ausführbar (kein `node_modules`, Platzhalter-Tests). Gate blockiert korrekt; test-agent bestätigt `not_run`.
7. **Kontinuitäts-Schleife:** exit 95/96 sind `CONTINUABLE_EXITS` → für fast jeden Fehler entsteht ein neuer Job (generation+1). Der Lauf produziert weiter Jobs (gate ← → team-lead → editor implement), ohne Fortschritt — nach 26 min noch 3 Jobs in der Queue.
8. **Evolution-Routinen stauen sich:** 12 `routine_runs` alle `queued`, `evolutionRuns: 0`. `drain()` wird nur am Ende eines `tick()` aufgerufen; solange die Worker-Schleife Jobs nachbekommt, kommt es nicht zum Drain.
9. **Hub-Upgrades wirken nur teils:** Handoff-Schmiede (Prompt-Block `hub-prompt-handoff`) und Beleg-Wächter (Skill-Block `hub-skill-proof` → `hub-belegwaechter`) sind unlocked und aktiviert; der Skill-Eintrag landete aber bei crosscheck/evil-twin nur in `skillIds`, nicht im Prompt (siehe 2 — Skills wurden komplett verworfen).

## Dateien (Workspace `Testrepo`, 15)

`GDD.md` 147 Z · `README.md` 43 · `package.json` 16 · `config/generation.json` 22 · `docs/architecture.md` 24 · `src/board.ts` 45 · `src/combat.ts` 60 · `src/generation.ts` 71 · `src/main.ts` 30 · `src/progression.ts` 70 · `src/run.ts` 60 · `src/units.ts` 107 · `tests/combat.test.ts` 15 · `tests/generation.test.ts` 25 · `tests/progression.test.ts` 13 · `.factory/contracts/contract-job-mxtre95r-3-a4aecb.json` (Contract-Snapshot).
package.json verspricht `ts-node`, `vitest`, `eslint` — nichts installiert, `npm test` scheitert.
