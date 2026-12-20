# Review-Unabhängigkeit (D4) — Festlegung

**Stand:** 20.12.2026
**Status:** entschieden und umgesetzt (20.12.2026) als M3-Slice mit Code, Tests, Mutanten und Doku; Pflichttests `runtime.review.*` und `core.contract.independence_*`, Mutanten in `tests/mutation/gaps.json`/`runtime.json`, Messwerte in [der Auswertung](auswertungen/2026-12-20-review-independence.md).
**Bezug:** [Inventur](auswertungen/2026-12-20-inventur.md) (D4) und [Entscheidungen](ENTSCHIEDUNGEN.md). Prüfgrundlage war der alte `main`-Stand; die Familienregel ist bewusst strenger als dort.

## 1. Befund

Auf `sammel` prüft `factory/runtime/routing.mjs` nur den exakten Modellnamen gegen frühere Ersteller derselben Mission. `routeOrder` hängt alle Pool-Routen als Failover an, also auch das Einreicher-Modell. `factory/contracts/output.json` deklariert `independence` nur; der Validator prüft nichts. Ein Test pinnt den stillen Rückfall aufs Einreicher-Modell.

Der alte `main`-Stand hatte einen Smart Router und eine Review-Unabhängigkeit, verglich aber exakte Modell-IDs. Dieselbe Modellfamilie auf anderem Anbieter (`nvidia/nemotron-3.5-super-vl-120b-a12b` gegen `nvidia/nemotron-3.5-super-vl:free`, oder `openai/gpt-oss-20b` gegen `gpt-oss:20b`) galt dort als unabhängig. Das reicht nicht: Ein Modellwechsel über den Anbieterwechsel hinweg ist keine unabhängige Gegenprobe.

## 2. Entscheidung (verbindlich)

### R1 — Definition unabhängig

- Prüfrollen sind `REVIEW_ROLES`: `crosscheck`, `evil-twin`, `test-agent`, `gate`, `red-team`. Eine Liste, keine Kopie.
- Einreichung sind alle früheren **Nicht-Prüfrollen**-Jobs derselben Mission mit erfolgreichem `result.provider` (Anbieter und Modell). Prüfrollen und der aktuelle Job zählen nie. Sobald M2 den Job-Baum (`parent_id`) bringt, kommen Parent und Nicht-Prüf-Geschwister unter demselben Parent hinzu. Ohne Mission (Thread/Freijob) gibt es keinen Einreicher → `no_submission`.
- Eine Route ist unabhängig, wenn **Anbieter UND Modellfamilie** von jeder Einreichung abweichen. Familie = erster Namensteil der Modell-ID ohne Vendor-Pfad, `:tag` und Version (`nvidia/nemotron-3.5-super…` → `nemotron`, `openai/gpt-oss-20b` und `gpt-oss:20b` → `gpt`, `llama-3.3-70b…` → `llama`, `agnes-3.0-flash` → `agnes`, `gemini-3.5…` → `gemini`). Bewusst grob: im Zweifel gilt „gleiche Familie = nicht unabhängig“.
- Die Basis-Rangfolge (heute Pool-Reihenfolge/Wechsel; später Smart-Router-Score aus M5) bleibt unverändert. Die Unabhängigkeit ist ein Filter davor, keine eigene Rangfolge.

### R2 — Routenwahl und Failover: kein stiller Rückfall

- Gibt es mindestens einen unabhängigen Kandidaten, gilt für Prüfrollen die **gesamte** Routenliste (erste Route plus Failover) nur aus unabhängigen Kandidaten. Ein Key- oder Anbieterfehler darf die Prüfung niemals still auf das Einreicher-Modell oder dessen Familie zurückschlagen lassen. Scheitern alle unabhängigen Routen, scheitert der Job sichtbar mit dem normalen Provider-Fehler.
- Gibt es keinen unabhängigen Kandidaten, läuft die Prüfung auf der ersten Route der Basis-Rangfolge (Ein-Modell-Fallback) und trägt den Vermerk `diverse: false` mit Grund.

### R3 — Nachweis: Pflicht, von der Runtime geschrieben

- `contract.independence` ist für jede Prüfrolle Pflicht. Inhalt:
  - `decidedBy: 'runtime'`
  - `reviewerProvider`, `reviewerModel` (tatsächlich erfolgreiche Route, `ctx.provider`)
  - `submitterProvider`, `submitterModel` (kommagetrennt, dedupliziert; leer nur bei `no_submission`)
  - `submittedProviders`, `submittedModels` (Arrays), dazu `reviewerFamily`, `submittedFamilies`
  - `diverse` (boolean), `note`: `null` | `no_submission` | `single_provider` | `no_independent_candidate`
- Die Runtime setzt das Feld nach dem erfolgreichen Turn aus tatsächlich genutzter Route und Einreichung und **überschreibt** jede Modellangabe in `independence`. Der Rollen-Prompt bittet nicht darum und behauptet die Regel nicht.
- Der Validator (`validateContract`) prüft für Prüfrollen: Feld vorhanden, `decidedBy === 'runtime'`, Pflichtfelder nicht leer (Ausnahme `no_submission`: `submitterModel`/`submitterProvider` dürfen leer sein), und `diverse: true` ist konsistent (Prüfer-Anbieter nicht in den Einreicher-Anbietern, Prüfer-Modell nicht in den Einreicher-Modellen, Prüfer-Familie nicht in den Einreicher-Familien). Verstöße machen den Vertrag ungültig (Exit 95 `contract_invalid`): im Turn-Pfad wird keine Prüfung ohne gültigen Nachweis angenommen. `independence` bleibt aus `PATCH_FIELDS` der Contract-Snapshots heraus.
- **Vertrauensgrenze:** Der Validator kann `decidedBy: 'runtime'` nicht kryptografisch authentifizieren, sondern nur Form und Konsistenz prüfen. Die Echtheit stellt der Turn-Pfad sicher: `turn.mjs` überschreibt das Feld nach dem erfolgreichen Aufruf und reicht die tatsächlich genutzte Route als `options.actualProvider`/`actualModel` an `validateContract` weiter; der Validator prüft dann zusätzlich, dass `reviewerProvider`/`reviewerModel` der tatsächlichen Route entsprechen. Außerhalb des Turn-Pfads (direkte Validator-Aufrufe, Snapshot-Anpassung) ist nur die formale Prüfung möglich — das bleibt als Grenze dokumentiert.
- Sichtbar ist der Nachweis in `result.contract.independence` (Job-Ergebnis, API/Snapshot) und in der UI-Akte („Fremdprüfung: unabhängig“ bzw. „ohne Fremdmodell: single_provider“). Contract-Snapshot-Dateien (`.factory/contracts/`) entstehen heute nur für Orchestrator-Contracts; Prüf-Contracts werden dort nicht abgelegt — das ist nicht Teil dieses Slices.

### R4 — Harter Block: nur auf Nachweis-Ebene

- Harter Block (Exit 95) bei fehlendem, unvollständigem oder widersprüchlichem Nachweis.
- **Kein** harter Block allein wegen fehlenden Zweitmodells: Ein-Modell- oder Ein-Anbieter-Pools brechen die Prüfung nicht ab. Der Lauf endet normal, der Vermerk `diverse: false` plus Grund steht im Vertrag. `verdict: block` einer Prüfung blockiert die Mission weiter wie heute.
- `no_submission` (freie Prüfung ohne Ersteller) ist ebenfalls ein Vermerk, kein Fehler.

### R5 — Ein-Modell-Fallback: die drei Gründe

- `single_provider`: Alle nutzbaren Routen im Pool gehören zum Anbieter des Einreichers (nur ein Anbieter nutzbar, z. B. `FACTORY_PROVIDER` erzwungen oder nur für einen Anbieter liegt ein Key vor; mehrere Keys desselben Anbieters ändern nichts daran).
- `no_independent_candidate`: Der Pool hat mehrere Routen oder Anbieter, aber jede Kandidatenroute teilt Anbieter oder Familie mit mindestens einem Einreicher — z. B. NVIDIA → OpenRouter (beide `nemotron`), Groq → Ollama (beide `gpt`), oder `FACTORY_MODEL` pinnt alle Routen auf dieselbe Familie.
- `no_submission`: kein früherer Nicht-Prüf-Job in der Mission (erste Prüfung, Freijob).
- In all diesen Fällen: erste Route der Basis-Rangfolge, Nachweis `diverse: false` plus Grund, Job läuft mit normalem Exit-Verhalten. Kein stiller Durchlauf.

## 3. Umsetzungsorte (M3-Slice, gebaut)

- **Neu `factory/core/review-independence.mjs`** (rein, ohne DB/Netz): `REVIEW_ROLES`, `PROOF_FIELD`, `PROOF_FIELDS`, `modelFamily`, `isIndependentRoute`, `pickIndependentRoute`, `independenceProofFor`, `reviewIndependenceProblem`. `PROOF_FIELDS` ist die eine Feldquelle; `factory/contracts/output.json` (`reviewIndependence.requiredFields`) spiegelt sie, ein Drift-Test prüft die Gleichheit. Gebaut.
- `factory/runtime/routing.mjs`: importiert und re-exportiert `REVIEW_ROLES`/`isReviewRole` (eine Liste; die Kopie in `app/assetMap.mjs` wird durch Import ersetzt). **Ein Einstieg** für alle Rollen: `planRoutes(pool, { role, history })` → `{ routes, independence }`; bei Prüfrollen nur unabhängige Kandidaten (auch als Failover), sonst Basis-Rangfolge mit Vermerk. Die bisherigen Exporte `chooseRoute`/`routeOrder` werden dadurch ersetzt (Aufrufer und Tests umstellen, keine Parallel-API).
- `factory/runtime/turn.mjs`: Einreichung aus `routeHistory(store, job)` ableiten (Nicht-Prüfrollen, Anbieter, Modell, Familie); `planRoutes` statt `routeOrder(pool, chooseRoute(...))`; nach `extractContract`/`normalizeContract` und vor `validateContract` für Prüfrollen `contract.independence = independenceProofFor(...)` setzen und die tatsächliche Route (`ctx.provider`) an den Validator durchreichen.
- `factory/core/contract.mjs`: Prüfung im Validator verdrahten (z. B. neue Contract-Fehlercodes `independence_missing`, `independence_incomplete`, `independence_inconsistent`; Error-Index über `npm run docs:write` prüfen).
- `factory/contracts/output.json`: `reviewIndependence.note` aktualisieren (Pflichtnachweis, Runtime schreibt, Familienregel, Fallback-Vermerke) und `requiredFields` um `decidedBy` ergänzen; `roles` bleibt leer. Die Notizen müssen die Pflicht-Strings `factory/core/contract.mjs` und `factory/runtime/routing.mjs` weiter enthalten (`core.contract.output_catalog_runtime_refs_exist`).
- Doku im selben Commit: [ROUTING.md](ROUTING.md), [ARCHITEKTUR.md](ARCHITEKTUR.md), [AGENTS.md](../AGENTS.md), [ENTSCHIEDUNGEN.md](ENTSCHIEDUNGEN.md), ggf. `factory/skill/factory-daemon/SKILL.md`.
- **Bestehende Tests umschreiben:** `tests/runtime/provider-pool.test.mjs` (`review_not_producer_model`, `review_single_model_fallback`, `mission_rotates_and_separates_reviews` — gleiche Familie auf anderem Anbieter gilt künftig als nicht unabhängig) und direkte `validateContract`-Fälle für Prüfrollen (z. B. `tests/core/contract.test.mjs` `core.contract.review_findings` braucht einen gültigen Nachweis).
- **Neue Pflichtfälle:**
  - `runtime.review.independent_route_avoids_family`
  - `runtime.review.failover_stays_independent`
  - `runtime.review.single_provider_fallback_note`
  - `runtime.review.same_family_fallback_note`
  - `runtime.review.no_submission_note`
  - `runtime.review.proof_written_by_runtime`
  - `runtime.review.forged_proof_rejected`
  - `core.contract.independence_missing_rejected`, `core.contract.independence_inconsistent_rejected`
- **Bestehende Mutanten retargeten:** `tests/mutation/runtime.json` `runtime.pool.review_guard_disabled` und `runtime.pool.producer_models_ignored` hängen jetzt an `planRoutes`; die neuen Mutanten in `tests/mutation/gaps.json` decken Familienregel, Failover, Vermerk, Runtime-Überschreiben und Validator-Prüfung ab.
- **Mutanten** (Scope `runtime`, ggf. `core`): Unabhängigkeitsfilter entfernen; Failover wieder auf ganzen Pool; Familie nur nach exakter Modell-ID prüfen; Vermerk auf `null` lassen; Runtime-Überschreiben des Nachweises entfernen; Validator-Prüfung überspringen; `decidedBy` nicht prüfen; tatsächliche Route nicht abgleichen.

## 4. Grenzen und offene Umsetzungsdetails

- Gebaut am 20.12.2026: `factory/core/review-independence.mjs`, `factory/runtime/routing.mjs` (`planRoutes`), `factory/runtime/turn.mjs` (Nachweis überschreiben und Route durchreichen), `factory/core/contract.mjs` (Validator), `factory/contracts/output.json`, `factory/app/assetMap.mjs` (Rollenliste importiert), `factory/app/StageDetail.jsx` (Akte zeigt „Fremdprüfung“).
- M5 (Smart Router mit RPM/TPM/Health und gelernten Scores) liefert später nur die Basis-Rangfolge. R1–R5 gelten unverändert darüber.
- Umgesetzte Details: Contract-Fehlercodes `independence_missing`, `independence_incomplete`, `independence_inconsistent`; `reviewIndependenceProblem` liegt im Core-Modul; die Akte zeigt den Vermerk im Job-Detail-Akkordeon als Zeile „Fremdprüfung“ („unabhängig“ bzw. „ohne Fremdmodell: <Vermerk>“).
