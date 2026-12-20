# Routing-Übersicht

Stand 20.12.2026. Quellen: `factory/providers/index.json`,
`factory/runtime/{providers,routing,key-pool,llm-client}.mjs`,
`factory/evolution/service.mjs`. Es werden keine Key-Werte gezeigt oder
geloggt — nur Slot-Namen. Kontextgrößen, RPM-Grenzen und `maxTokens` stehen
ausschließlich in `factory/providers/index.json`; diese Doku pflegt keine
eigenen Zahlen.

## 1. Anbieterkatalog

| ID | Name | Modelle (Default zuerst) | Key-Slots in Reihenfolge |
|----|------|--------------------------|--------------------------|
| `nvidia` | NVIDIA NIM | `nvidia/nemotron-3.5-super-vl-120b-a12b`, `nvidia/nemotron-3.5-lightning-30b-a3b` | `NVIDIA_API_KEY`, `NVIDIA_API_KEYS`, `NVIDIA_NIM_API_KEY`, `FACTORY_API_KEY`, `AGENT_KEYS`, `NVIDIA_API_KEY_2`, `CCR_NVIDIA_API_KEY` |
| `agnes` | Agnes AI | `agnes-3.0-flash`, `agnes-2.5-flash` | `AGNES_API_KEY`, `AGNES_API_KEY_2` |
| `openrouter` | OpenRouter (free) | `nvidia/nemotron-3.5-super-vl:free`, `nvidia/nemotron-3.5-lightning:free` | `OPENROUTER_API_KEY`, `OPENROUTER_API_KEY_2` |
| `groq` | Groq | `openai/gpt-oss-20b`, `llama-3.3-70b-versatile` | `GROQ_API_KEY` |
| `gemini` | Google Gemini (free) | `gemini-3.5-flash-lite`, `gemini-3.8-flash` | `GEMINI_API_KEY`, `GOOGLE_API_KEY` |
| `ollama` | Ollama (lokal) | `gpt-oss:20b` | (kein Key) |

- Jeder Key-Slot darf kommagetrennte Werte enthalten; alle nicht-leeren Werte
  werden in Slot-Reihenfolge zu Key-Kandidaten, Duplikate fliegen raus. Leere
  Slots zählen nicht.
- `retired: true` schließt einen Anbieter zentral aus (`no_pool_model` bei
  ausdrücklicher Anfrage, Default überspringt ihn).
- Anbieter mit leerer `keyEnv` sind lokal (keyless) und nur der letzte Ausweg,
  wenn kein Anbieter mit Key nutzbar ist.

## 2. Pool-Reihenfolge

1. `FACTORY_PROVIDER` (oder `requestedProvider`) erzwingt genau einen Anbieter.
2. `FACTORY_PROVIDER_POOL="a,b,c"` begrenzt und ordnet den Pool (unbekannte ID →
   `no_pool_model`, Anbieter ohne Key fällt raus, leerer Pool → `no_key`).
3. Ohne Overrides: Katalogreihenfolge der nutzbaren Anbieter mit Key, also
   `nvidia → agnes → openrouter → groq → gemini`; `ollama` nur als keyless
   Rückfall.
4. `FACTORY_MODEL` überschreibt den Modellnamen aller Routen.

Der Turn nutzt `resolveProviderPool`; die Evolution-Routine nutzt
`evolution.provider`/`evolution.model` aus `runtime_settings`, dann
`FACTORY_ROUTINE_PROVIDER`/`FACTORY_ROUTINE_MODEL`, sonst die erste Pool-Route.

## 3. Routenwahl je Job (Turn)

1. `routeHistory(store, job)` sammelt frühere Jobs derselben Mission mit
   `result.provider.model`.
2. `chooseRoute(pool, { role, history })`:
   - ohne Historie: Position 0;
   - sonst: nächste Position im Wechsel nach der letzten Route;
   - nicht-Prüfrollen überspringen das Modell der letzten Route;
   - Prüfrollen (`REVIEW_ROLES`: `crosscheck`, `evil-twin`, `test-agent`,
     `gate`, `red-team`) meiden jedes Modell, das in derselben Mission als
     Ersteller lief; bleibt keins übrig, nur der letzte Ersteller; bleibt
     wieder keins, ehrlich der Pool.
3. `routeOrder(pool, primary)` hängt alle übrigen Pool-Routen hinten an
   (Anbieter-Failover).
4. `runWithRoutes` versucht Route für Route; je Route alle Key-Slots. Jede
   versuchte Route erzeugt `provider.resolved` mit `providerId`, `model`,
   `keyName` (erster Slot) und `keyNames` (alle Slots). `result.provider` nennt
   den erfolgreichen Slot, `result.attempts` sammelt `{keyName, code, status}`.
   Key-Werte erscheinen nie in Events oder Ergebnissen.

Die beschlossene Familienregel (anderer Anbieter und andere Modellfamilie,
Pflichtnachweis `contract.independence`, Failover nur unter unabhängigen
Kandidaten, Vermerk-Fallback ohne unabhängigen Kandidaten) steht in
[REVIEW-UNABHAENGIGKEIT.md](REVIEW-UNABHAENGIGKEIT.md). Ihre Umsetzung als
M3-Slice steht aus; bis dahin gilt die exakte Modellvermeidung oben.

Parallele Worker (`config.workers`, Default aus `CONFIG_DEFAULTS` in `factory/core/config.mjs`) teilen sich Keys über
`factory/runtime/key-pool.mjs`: `acquire({ providerId, keys, exclude })` gibt
genau eine Lease für einen freien Slot, wartet bei Belegung und gibt im
`finally` frei; `stats()` zeigt nur Zähler.

## 4. Failover-Matrix

| Fehler | `code` | `status` | Verhalten |
|--------|--------|----------|-----------|
| 401/403 | `key_rejected` | 401/403 | nächster Key-Slot, danach nächste Route |
| 429 | `provider_unavailable` | 429 | nächster Key-Slot, danach nächste Route |
| 5xx | `provider_unavailable` | ≥ 500 | nächster Key-Slot, danach nächste Route |
| Netzwerkfehler (`fetch failed`) | `provider_unavailable` | keiner (`null`) | nächster Key-Slot, danach nächste Route |
| Zeitlimit (`AbortError`) | `provider_unavailable` | keiner (`null`) | nächster Key-Slot, danach nächste Route |
| leere oder ungültige Antwort | `provider_unavailable` | keiner (`responseKind: empty/invalid_json`) | nächster Key-Slot, danach nächste Route |
| andere 4xx | `provider_unavailable` | z. B. 400/404 | kein Failover, Fehler geht an den Job |
| Antwort ohne Ergebnisvertrag (Prosa, kein JSON-Vertrag) | `contract_invalid` | — | nächste Pool-Route bekommt dieselbe Anfrage; `attempts` vermerkt `contract_invalid` |
| Vertrags-/Validierungsfehler (Vertrag vorhanden, aber ungültig) | `contract_invalid` | — | kein Anbieter-Failover, Job endet mit Exit 95 |

Ist der letzte Key der letzten Route erreicht, wird der letzte Fehler
zurückgegeben (`exit 90` für `provider_unavailable`, `exit 91` für
`key_rejected`). Bei 401/403 wird kein Upstream-Body wiedergegeben; bei
429/5xx redigiert `llm-client.mjs` den gesendeten Key vor dem Kürzen.

## 5. Events und Ergebnis

- `provider.resolved`: `{ providerId, model, keyName, keyNames }` je versuchter
  Route.
- `result.provider`: `{ providerId, model, keyName }` des erfolgreichen Aufrufs.
- `result.attempts`: Liste der zuvor gescheiterten Key-Slots, je
  `{ keyName, code, status }` (status `null`, wenn kein HTTP-Status vorlag).
- `result.promptPlan`: Prompt-Budget und `droppedParts`/`truncatedParts` des
  Laufs (siehe `docs/ARCHITEKTUR.md`).

## 6. Grenzen

- `rpmLimit`, `tpmLimit` und `inflightLimit` stehen nur im Katalog; es gibt
  noch keine RPM/TPM-Fenster, kein Modell-Health und keinen Cooldown
  (Backlog P1-05).
- Key-Leases leben im Prozess und werden nicht persistiert.
