# RCA — contract_invalid in Mission `mission-mxtrchkl-7b9884` (Stufe `plan`)

**Stand:** 19.12.2026
**Art:** RCA (Root-Cause-Analyse)
**Bezug:** Workspace `Testrepo`, Mission `mission-mxtrchkl-7b9884`, Jobs `job-mxtrchli-1-cb467d` · `job-mxtrdw4b-2-a0995f` · `job-mxtre95r-3-a4aecb`
**Belege:** [`belege/2026-12-19-testrepo-events.jsonl`](belege/2026-12-19-testrepo-events.jsonl) · [`belege/2026-12-19-testrepo-dump.json`](belege/2026-12-19-testrepo-dump.json) · Code-Anker unten
**Quelle:** `.factory/data/stores/Testrepo/runtime.db` (vor dem Reset gesichert)
**Status:** überholt — Kernursache (festes Budget 6000 und abgeschnittene Ausgabe-Direktive) ist beseitigt; Restpunkte unten

## Kette

| # | Job | Provider/Modell | Ergebnis |
|---|---|---|---|
| 1 | `job-mxtrchli-1-cb467d` | nvidia / nemotron-3.5-super-vl-120b-a12b | exit 95, `plan_invalid` — `plan` ist ein **Array** (4 Schritte, Felder `schritt/name/beschreibung/abnahme`) |
| 2 | `job-mxtrdw4b-2-a0995f` | agnes / agnes-3.0-flash | exit 95, `plan_invalid` — `plan` ist ein **Array** (5 Schritte, Felder `step/goal/depends_on`) |
| 3 | `job-mxtre95r-3-a4aecb` | openrouter / nvidia/nemotron-3.5-super-vl:free | complete — `plan` **komplett weggelassen**, Validator prüft `plan` nur, wenn vorhanden |

Mission-Retry (`factory/runtime/mission-retry.mjs:10`): `exit 95 → contract_invalid`, Generation 1→2→3, Limit 3.

## Wurzelursache

**Der Prompt-Assembler schneidet die einzige Stelle ab, die das geforderte `plan`-Schema nennt.**

`factory/evolution/prompts.mjs:130-135` nimmt Direktiven in Reihenfolge, solange sie ins Budget passen (`PROMPT_BUDGET_CHARS = 6000`, Zeile 5). Für `orchestrator` + Skills `output-contract`/`output-guard`:

```
identity      413
skills       3189   (output-contract ~2976 + output-guard)
directive-1    20   (Auftrag)
directive-2  1406   (Vorgehen)   -> 5034
directive-3   581   (Regeln)     -> 5617   (= promptPlan.chars)
directive-4   513   (Ausgabe: role/status/…/ plan: { steps: [{id,title,purpose,expected_result,acceptance,depends_on}] })
                -> 6132 > 6000  =>  fällt raus
```

`promptPlan.baseParts` in allen drei Läufen: `["skills","identity","directive-1","directive-2","directive-3"]` — **`directive-4` fehlt**, `droppedBlocks: []` (Blöcke werden getrackt, Direktiven nicht).

Ohne `directive-4` sehen die Modelle nur `directive-2` Ziffer 5 („plan (Schritte mit depends_on)") — also ein loser Hinweis ohne Schemazwang. Ergebnis: `plan` wird als flaches Array gebaut. `checkPlan` (`factory/core/contract.mjs:124-126`) verlangt aber `isObject(plan) && Array.isArray(plan.steps)` → `plan_invalid`, Feld `plan.steps`.

Zweiter Faktor: `contract.mjs:196` prüft `plan` nur bei `contract.plan !== undefined`. Der dritte Lauf hat `plan` einfach nicht geliefert und kam durch („complete" ohne Plan), obwohl der Rollenprompt einen Plan verlangt.

Dritter Faktor: `factory/skill/output-contract.md` (der ausgewählte Hauptskill) erwähnt das Feld `plan` überhaupt nicht — kein Backup für das Schema.

## Belegstellen

- `factory/evolution/prompts.mjs:5` (Budget 6000), `:126-135` (Directive-Fit ohne Protokoll)
- `factory/evolution/service.mjs:134` (`budgetChars: hubPromptBudget(store)`)
- `factory/evolution/hub.mjs:7-9` (Default 6000, Upgrade „weitblick" 7200 — unrealisiert hier: `runtime_settings` leer)
- `factory/core/contract.mjs:124-126` (checkPlan), `:196` (plan optional)
- `factory/roles/orchestrator.txt:47,51` (Ausgabe-Schema, wird abgeschnitten)
- `factory/runtime/mission-retry.mjs:10` (exit 95 → contract_invalid)
- Result-Feld `result.errors[0] = { code: "plan_invalid", field: "plan.steps", message: "plan.steps muss ein Array sein" }`

## Mitwirkend

- Fehlermeldung ist irreführend: „plan.steps muss ein Array sein", obwohl `plan` selbst ein Array ist.
- Scheitern wiederholt sich deterministisch: gleicher Prompt (5617 Zeichen), nur Modellwechsel → gleicher Fehler.
- Hätte das Hub-Upgrade `weitblick` (7200) gewirkt: 6132 ≤ 7200 → `directive-4` wäre drin.

## Fix-Richtungen (Stand 19.12.2026; inzwischen umgesetzt oder übernommen)

1. Budget/Reihenfolge: `directive-4` (Ausgabe-Schema) über `directive-2/3` priorisieren oder nie droppen; oder Budget auf >6132.
2. `promptPlan` um `droppedParts` erweitern, damit der abgeschnittene Ausgabe-Block sichtbar ist.
3. Validator: `plan` für `orchestrator` verlangen oder Array→`{steps}` normalisieren (die Feldnamen der Modelle weichen aber ab → Mapping nötig).
4. Fehlertext korrigieren: „plan muss Objekt mit steps[] sein".
5. Skill `output-contract.md` um das plan-Schema ergänzen.

## Restpunkte (Stand 20.12.2026)

- **Budget:** `PROMPT_BUDGET_CHARS = 6000` gibt es nicht mehr. `budgetChars` ist offen (`null`), bis `factory/evolution/prompt-budget.mjs` aus mindestens drei echten Messwerten je Rolle Unter- und Obergrenze ableitet; der `promptPlan` nennt `budgetLower` und `budgetUpper`, und ein Schema-Echo vor der Antwort gewinnt nicht mehr (`extractJson` nimmt den letzten vollständigen Kandidaten).
- **Skill-Schema:** `factory/skill/output-contract.md` nennt das `plan`-Schema jetzt ausdrücklich (`{ steps: [...] }`, kein flaches Array) und kennzeichnet `plan` für `orchestrator` als optional.
- **Validator:** Der Fehlertext in `checkPlan` ist präzisiert (`plan muss ein Objekt mit steps[] sein`, wenn `plan` kein Objekt ist); `plan` bleibt für `orchestrator` optional, solange es der Vertrag nicht verlangt — `factory/roles/orchestrator.txt` und `output-contract.md` sagen das jetzt ehrlich. Eine Pflicht wäre ein eigener Slice mit Fixture-Migration.
- **Offen:** Ein Live-Lauf mit echtem Modell nach diesen Änderungen steht aus; die RCA bleibt ein datierter Befund zur Baseline `sammel` @ `d070766`.
