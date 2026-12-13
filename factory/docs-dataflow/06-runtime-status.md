# 06 — Runtime-Status Phase 4A

Stand: 2026-12-13, Branch `main`, Basis `17eab92`. Nur Runtime geprüft
(`factory/lib/`, `factory/server/`, `factory/test/`). UI-Dateien wurden nicht
geändert.

## 1. Gate-Baseline (vor den Änderungen)

`node factory/test/verify.mjs` → **Exit 1**, 43 Suiten im Log. Kein grüner
Gesamtlauf; die Behauptung „763 PASS“ aus `INVENTAR.md` ist damit nicht
gedeckt.

Rote Punkte mit Ursache:

| Prüfung | Befund | Ursache |
| --- | --- | --- |
| `routing-exhausted` | Job blieb `running` | `NVIDIA_NIM_API_KEY`/`OPENROUTER_API_KEY` aus der Shell leckten in den Daemon; der Job lief ins Netz statt mit Exit 3 zu enden |
| `route-provenance` | `running`, 2 `contract_advance`, 0 `contract_retry` | (a) drei Pool-Modelle statt einer Route, (b) der letzte Versuch schrieb keinen Retry-Trace |
| `routing-fallback` | alle Prüfungen grün | nur EBUSY beim Löschen der SQLite-Datei auf Windows |
| `routing-keyless` | `keyless.in_scan` rot | lokales Modell ohne Kontextgröße fällt aus dem Scan (16-kB-Reserve) |
| `locLimit` | 2 Verletzungen | `ddl/core.mjs` 414 Zeilen; `web/SmartRouterGraph.jsx` 407 (UI) |
| `gateBudgetScope` | `rpmCalibration`, `handoffIntegrity` ohne Bereich | neue Suiten nicht in `test/scope.mjs` |
| `gate0.inventory_*` | Bytes/Zeilen einzelner Dateien | `INVENTAR.csv` ist veraltet (u. a. CRLF) |
| `mission.release_ready` | `awaiting_release` | Repo ohne Remote — Umgebung, kein Runtime-Fehler |
| Zeitlimits | `providerOutage`, `orchestratorModule`, `baselineGate`, `workspaceIsolation` | Budgets (2× Messung) zu knapp für diese Maschine |

## 2. In dieser Phase behoben (mit Beleg)

1. **`routing-exhausted` grün.** Der Test löscht jetzt alle Provider-Keys der
   Umgebung. Ergebnis: `failed/3`, Grund „keine Schlüssel konfiguriert“,
   `routing.retry_abort` mit `outcomes`.
2. **`route-provenance` grün.** Zwei Fehler, zwei Fixes:
   - Produkt: `advanceContractRoute` wird auch im letzten Versuch aufgerufen und
     schreibt dann `routing.contract_retry` (`wechsel:false`, `letzter:true`).
     Vorher war der Abbruch unsichtbar.
   - Fixture: der Fall „SINGLE-ROUTE“ deaktiviert die übrigen Agnes-Pool-Modelle
     über `/api/config/models`; sonst waren es echte Wechsel, und der Test hätte
     eine falsche Regel behauptet.
   Ergebnis: `complete_with_errors/invalid_contract/95`, 3 Retries, 0 Advances.
3. **Windows-Dateisperre.** `factory/test/cleanup.mjs` (`rmWithRetry`) ersetzt
   das einzelne `rm` in `route-provenance`, `routing-fallback`,
   `routing-keyless`. `routing-fallback` ist grün.
4. **Hermetik.** `factory/test/provider-env.mjs` (`stripProviderKeys`) entfernt
   alle `*_API_KEY`/`*_TOKEN`/`*_SECRET`/`AGENT_KEYS*` aus der Umgebung;
   `route-provenance` nutzt es. `FACTORY_*` bleibt Testkonfiguration.
5. **Zeilenlimit.** `ddl/core.mjs` (261) + neu `ddl/sessions.mjs` (158), in
   `db/schema.mjs` in derselben Transaktion, Reihenfolge unverändert.
   `schema-freeze` 8/8, `loc-limit` nur noch die UI-Datei.

## 3. Offen

| Punkt | Status | Nächster Schritt |
| --- | --- | --- |
| `web/SmartRouterGraph.jsx` 407 Zeilen | **blockiert (UI)** | Aufteilen ist UI-Eigentum; braucht Freigabe |
| `routing-keyless` | rot | Fixture braucht ein lokales Modell mit belegtem Kontext ≥ Reserve (Template-Modell prüfen) |
| `INVENTAR.csv` | veraltet | Neu erzeugen; Gate 0 vergleicht Bytes inkl. CRLF |
| `mission.release_ready` | Umgebung | Ohne Remote nicht erreichbar |
| Zeitbudgets im Gate | Umgebung | Budgets aus Messung dieser Maschine neu setzen |
| Identitätswahrheit in `factory/ui/cast.js` | Befund | `CAST_PERSONAS` kennt nur Shinon; Umbau nur mit Zustimmung |

## 4. Agentensystem

- `agent_key` ist stabil; Modell und Provider sind Bindung, nicht Identität
  (`agents.agent_key` gegen `jobs.target_agent_key`, Suiten `identities`,
  `legacyTeam`).
- Die fünf Namen (Shinon, Vannon, Lhytaria, Jenova, Lillith) stehen in der UI
  (`factory/ui/cast.js`); die Runtime liest sie von dort. Das ist eine
  Schichtverletzung, aber kein Laufzeitfehler: ohne die Datei startet der
  Daemon trotzdem (nur mit reduziertem Cast).
- Kein XP/Skill ohne Event: `progression` und `skillQuality` prüfen die
  Event-Kette; Regressionstest `identities` deckt den Modellwechsel ab.

## 5. Repro

```
node factory/test/routing-exhausted.mjs   # Exit 0
node factory/test/route-provenance.mjs    # Exit 0
node factory/test/routing-fallback.mjs    # Exit 0
node factory/test/schema-freeze.mjs       # Exit 0
node factory/test/loc-limit.mjs           # Exit 1 (nur UI-Datei)
node factory/test/routing-keyless.mjs     # Exit 1 (Kontext-Fixture)
```
