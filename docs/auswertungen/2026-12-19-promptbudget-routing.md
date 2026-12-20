# Prompt-Budget, Routing-Failover und ROUTING-Übersicht (19.12.2026)

**Stand:** 19.12.2026
**Art:** Worklog-Auswertung
**Bezug:** `sammel`, Arbeitsstand 19.12.2026 (vor `782ff0f`); Router-Failover, dynamisches Prompt-Budget, ROUTING-Doku.
**Belege:** Commit `0801afc`/`782ff0f`; Tests `tests/evolution/prompts.test.mjs`, `tests/evolution/prompt-budget.test.mjs`, `tests/runtime/key-failover.test.mjs`, `tests/runtime/provider-pool.test.mjs`, `tests/runtime/hub.test.mjs`; Codeanker `factory/runtime/routing.mjs`, `factory/evolution/{prompts,prompt-budget,hub,service}.mjs`.
**Status:** erledigt — in `0801afc`/`782ff0f` fortgeführt; die Bestandszahlen stehen im erzeugten Marker, nicht hier.

## 1. Rot zuerst

Scoped-Lauf über die betroffenen Testdateien: 37 Fälle, 31 grün, 6 rot:

- `runtime.hub.unlock_config_raises_prompt_budget` (festes Budget statt offen)
- `runtime.keyfail.network_error_switches_slot` (failed statt complete)
- `runtime.pool.network_error_failover_next_provider` (failed statt complete)
- `evolution.prompts.schema_never_dropped`, `skills_cut_and_dropped_parts`, `plan_shape` (neue Erwartungen)

## 2. Änderungen

- `factory/runtime/routing.mjs`: `isRetryableProviderError` wiederholt auch `provider_unavailable` ohne ganzzahligen Status (Netz, Timeout, leere oder ungültige Antwort). In `782ff0f` kam die 404-Regel dazu: HTTP 404 (Modell/Route fehlt beim Anbieter) rotiert nicht mehr.
- `factory/evolution/prompts.mjs`: Identität und Ausgabe-Schema (`Ausgabe`/`CONTRACT`) sind Pflicht; optionale Direktiven wandern in `droppedParts`; Skills sind kürzbar (`truncatedParts`); `budgetChars` darf `null` sein; der Plan trägt `budgetLower`/`budgetUpper`.
- `factory/evolution/prompt-budget.mjs` (neu): `PROMPT_BUDGET_MIN_ROUNDS`, `promptBudgetSamples`, `promptBudgetBounds`, `promptBudgetForRole` (offen bis genug Messwerte, danach Unter-/Obergrenze aus `promptPlan.chars`, Budget = Obergrenze plus optionaler Bonus).
- `factory/evolution/hub.mjs`: festes Prompt-Budget (`6000`/`7200`) durch `hubBudgetBonus` (Prozentzuschlag) ersetzt; Weitblick setzt den Bonus und hebt die gelernte Obergrenze an.
- `factory/evolution/service.mjs`: `assemble` nutzt `promptBudgetForRole` plus `hubBudgetBonus` und reicht die Grenzen in den Plan.
- `docs/ROUTING.md` (neu) sowie README/AGENTS/ARCHITEKTUR/SKILL nachgezogen.
- Tests: `tests/evolution/prompts.test.mjs`, `tests/evolution/prompt-budget.test.mjs` (neu), `tests/runtime/{hub,key-failover,provider-pool}.test.mjs`.
- Mutation: `tests/mutation/evolution-prompts.json`, `tests/mutation/hub.json`, `tests/mutation/runtime.json`, `tests/mutation/prompt-budget.json` (neu) angepasst/ergänzt.

## 3. Beobachtete Läufe des Tages

- Scoped: fünf Dateien, 41 Fälle grün.
- `node tests/run.mjs --tier fast`: 86 Dateien, 842 Fälle grün (54 aus Cache, 32 ausgeführt).
- `node tests/run.mjs --tier hard`: 20 Dateien, 217 Fälle grün.
- Mutation gezielt: `evolution-prompts` 15/15, `hub.` 16/16, `prompt-budget` 3/3, `runtime.turn.retry` 1/1, `runtime.turn.network` 1/1 getötet.
- Gates: `gate:loc`, `gate:catalog` (damaliger Stand), `gate:errors`, `gate:migration`, `build:ui` grün.

## 4. Hinweis

Das volle Mutations-Gate lief lokal nicht (langer Lauf; nur geänderte/neue Mutanten gezielt). Der Scope `runtime` im Mutationsgate lief lokal in ein Dateizeitlimit; der geänderte Mutant `runtime.turn.retry_429_5xx_disabled` wurde daher auf `runtime/key-failover.test.mjs` verengt. Die Testlinie vor Ort prüft seit dem 20.12.2026 nur das isolierte Problem; volle Läufe und Mutations-Shards isoliert die CI.
