# Review-Unabhängigkeit (D4) — M3-Slice

**Stand:** 20.12.2026
**Art:** Bau-Slice-Auswertung
**Bezug:** `sammel` @ `90166b8` (Vertragswahrheit inkl. Whitelist-Nachbesserung); Festlegung in [REVIEW-UNABHAENGIGKEIT.md](../REVIEW-UNABHAENGIGKEIT.md).
**Belege:** Pflichttests `tests/runtime/review-independence.test.mjs`, `tests/core/contract.test.mjs`, `tests/runtime/provider-pool.test.mjs`; Mutanten `tests/mutation/gaps.json` und `tests/mutation/runtime.json`; Codeanker `factory/core/review-independence.mjs`, `factory/runtime/routing.mjs`, `factory/runtime/turn.mjs`, `factory/core/contract.mjs`, `factory/contracts/output.json`, `factory/app/StageDetail.jsx`.
**Status:** erledigt — Code, Tests, Mutanten und Doku im selben Slice.

## 1. Umsetzung

1.1 (P1) **Eine Wahrheit für Rollen und Familien:** `factory/core/review-independence.mjs`
hält `REVIEW_ROLES`, `PROOF_FIELD`, `PROOF_FIELDS`, `INDEPENDENCE_NOTES`,
`modelFamily`, `isIndependentRoute`, `pickIndependentRoute`,
`independenceProofFor` und `reviewIndependenceProblem`; rein, ohne DB/Netz.
`factory/app/assetMap.mjs` importiert die Rollenliste statt einer zweiten Kopie.

1.2 (P1) **Routenwahl mit unabhängigem Failover:** `planRoutes(pool, { role, history })`
ersetzt `chooseRoute`/`routeOrder` und liefert `{ routes, independence }`.
Prüfrollen filtern die Basis-Rangfolge auf andere Anbieter UND andere
Modellfamilie als jeden früheren Nicht-Prüfrollen-Job der Mission; mit
mindestens einem unabhängigen Kandidaten besteht die gesamte Routenliste
inklusive Failover nur aus unabhängigen Routen. Ohne Kandidaten bleibt die
Basis-Rangfolge mit Vermerk `single_provider`, `no_independent_candidate` oder
`no_submission`; kein harter Block wegen fehlenden Zweitmodells.

1.3 (P1) **Pflichtnachweis von der Runtime:** `turn.mjs` schreibt
`contract.independence` nach dem erfolgreichen Turn aus tatsächlich genutzter
Route (`ctx.provider`) und Einreichung und überschreibt jede Modellangabe des
Modells. Dabei werden `reviewerProvider`, `reviewerModel`,
`submitterProvider`, `submitterModel`, `submittedProviders`,
`submittedModels`, `reviewerFamily`, `submittedFamilies`, `diverse`, `note`
und `decidedBy: 'runtime'` gesetzt.

1.4 (P1) **Validator und Drift:** `validateContract` prüft für Prüfrollen
`independence_missing`, `independence_incomplete` und
`independence_inconsistent` (inkl. `decidedBy`, Familienkonsistenz,
Widerspruch bei `diverse: true` und Abgleich mit der tatsächlichen Route im
Turn-Pfad). `output.json` spiegelt `PROOF_FIELDS`; der Drift-Test
`core.contract.review_roles_drift` prüft die Gleichheit. Die UI-Akte zeigt
„Fremdprüfung: unabhängig“ bzw. „ohne Fremdmodell: <Vermerk>“.

## 2. Messwerte vom 20.12.2026

- Gezielt: vier Dateien (`runtime/review-independence.test.mjs`,
  `runtime/provider-pool.test.mjs`, `core/contract.test.mjs`,
  `ui/inspector.test.mjs`), 48 Fälle, 48 bestanden.
- Breit: `runtime` und `core` zusammen 51 Dateien, 480 Fälle, 480 bestanden.
- Lokale Linie `npm run gate`: 127 Dateien, 1041 Fälle, 1041 bestanden;
  Migration, LOC, Katalog (147 Dateien, 1264 Fälle, 980 Mutanten),
  Fehlerindex und Doku-Zahlen grün.
- Mutation: sieben neue Mutanten in `gaps.json` (Familienregel exakt statt
  Familie, Failover zurück auf ganzen Pool, Vermerk `null`, Runtime-Überschreiben
  entfernt, Validator-Prüfung übersprungen, `decidedBy` ungeprüft, tatsächliche
  Route ungeprüft) und die zwei retargeten Mutanten in `runtime.json`
  (`runtime.pool.review_guard_disabled`, `runtime.pool.producer_models_ignored`),
  alle 9/9 getötet.
- `npm run build:ui` grün; der Import der Rollenliste aus dem Kernmodul baut in
  Vite ohne Warnung.

## 3. Grenzen

- Der Validator authentifiziert `decidedBy: 'runtime'` nicht kryptografisch;
  Echtheit stellt der Turn-Pfad durch Überschreiben und Routenabgleich sicher,
  außerhalb davon prüft er nur Form und Konsistenz.
- M5 liefert später nur die Basis-Rangfolge; R1–R5 gelten unverändert darüber.
- Contract-Snapshot-Dateien entstehen weiter nur für Orchestrator-Contracts,
  nicht für Prüf-Contracts.
