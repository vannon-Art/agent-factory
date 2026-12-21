# Routing-Übersicht

Stand 21.12.2026. Quellen: `factory/providers/index.json`,
`factory/runtime/{providers,routing,llm-client}.mjs`,
`factory/routing/{router,window}.mjs`, `factory/evolution/service.mjs`.
Es werden keine Key-Werte gezeigt oder geloggt — nur Slot-Namen. Kontextgrößen,
RPM-Grenzen und `maxTokens` stehen ausschließlich in `factory/providers/index.json`;
diese Doku pflegt keine eigenen Zahlen.

## 1. Anbieterkatalog

| ID | Name | Modelle (Default zuerst) | Key-Slots in Reihenfolge |
|----|------|--------------------------|--------------------------|
| `nvidia` | NVIDIA NIM | `nvidia/nemotron-3.5-super-vl-120b-a12b`, `nvidia/nemotron-3.5-lightning-30b-a3b` | `NVIDIA_API_KEY`, `NVIDIA_API_KEYS`, `NVIDIA_NIM_API_KEY`, `FACTORY_API_KEY`, `AGENT_KEYS`, `NVIDIA_API_KEY_2`, `CCR_NVIDIA_API_KEY` |
| `agnes` | Agnes AI | `agnes-3.0-flash`, `agnes-2.5-flash` | `AGNES_API_KEY`, `AGNES_API_KEY_2` |
| `openrouter` | OpenRouter (free) | `nvidia/nemotron-3.5-super-vl:free`, `nvidia/nemotron-3.5-lightning:free` | `OPENROUTER_API_KEY`, `OPENROUTER_API_KEY_2` |
| `groq` | Groq | `openai/gpt-oss-20b`, `llama-3.3-70b-versatile` | `GROQ_API_KEY` |
| `gemini` | Google Gemini (free) | `gemini-3.5-flash-lite`, `gemini-3.8-flash` | `GEMINI_API_KEY`, `GOOGLE_API_KEY` |
| `packet` | Packet Token Factory | `deepseek-ai-deepseek-v4-1-flash-1214` | `PACKET_API_KEY`, `TOKEN_FACTORY_API_KEY`, `PACKET_TOKEN_FACTORY_KEY` |
| `zai` | Z.ai (Zhipu GLM) | `glm-4.7-flash`, `glm-4.5-flash`, `glm-4.6v-flash`, `glm-4.7` | `ZAI_API_KEY`, `ZAI_GLM_API_KEY`, `ZHIPU_API_KEY` |
| `inpherio` | Inpherio | `qwen3.5:2b`, `qwen3.5:0.8b`, `qwen3.6-colibri`, `granite3.3:2b`, `gemma4:e4b` | `INPHERIO_API_KEY` |
| `hanzo` | Hanzo AI | `enso-auto`, `enso-flash`, `enso-pro`, `enso-max`, `enso-ultra`, `zen6`, `zen6-coder` | `HANZO_API_KEY`, `HANZO_AI_API_KEY` |
| `uncensored` | UncensoredLabs | `qwen4-35b-a3b-abliterated`, `deepseek-v4.1-flash-1214-abliterated`, `glm-5.3-flash-abliterated` | `UNCENSERD_API_KEY`, `UNCENSOREDLABS_API_KEY`, `UNCENSORED_API_KEY` |
| `zerolimit` | ZeroLimitAI | `auto` | `ZEROLIMIT_API_KEY`, `ZEROLIMIT_API_KEY_2` |
| `ollama` | Ollama (lokal) | `gpt-oss:20b` | (kein Key) |

- Jeder Key-Slot darf kommagetrennte Werte enthalten; alle nicht-leeren Werte
  werden in Slot-Reihenfolge zu Key-Kandidaten, Duplikate fliegen raus. Leere
  Slots zählen nicht.
- **Jeder Key ist eine eigene Route.** Der Pool bündelt nicht mehr alle Keys
  eines Anbieters in eine Route, sondern macht aus jeder Kombination
  (Anbieter, Key) einen eigenen Eintrag mit je eigenem RPM-Fenster und
  eigenem Budget — jeder Key zählt einzeln als Budget-Einheit. Der Pool
  durchsucht provider- und key-übergreifend, bis eine Antwort kommt oder
  alles erschöpft ist.
- `retired: true` schließt einen Anbieter zentral aus (`no_pool_model` bei
  ausdrücklicher Anfrage, Default überspringt ihn).
- Anbieter mit leerer `keyEnv` sind lokal (keyless) und nur der letzte Ausweg,
  wenn kein Anbieter mit Key nutzbar ist.

## 2. Pool-Reihenfolge

1. `FACTORY_PROVIDER` (oder `requestedProvider`) erzwingt genau einen Anbieter.
2. `FACTORY_PROVIDER_POOL="a,b,c"` begrenzt und ordnet den Pool (unbekannte ID →
   `no_pool_model`, Anbieter ohne Key fällt raus, leerer Pool → `no_key`).
3. Ohne Overrides: Katalogreihenfolge der nutzbaren Anbieter mit Key, also
   `nvidia → agnes → openrouter → groq → gemini → packet → zai → inpherio →
   hanzo → uncensored → zerolimit`; `ollama` nur als keyless
   Rückfall.
4. `FACTORY_MODEL` überschreibt den Modellnamen aller Routen.

### Einfache `.env` und Endpunkt-Overrides

`factory/keys.example` ist eine schlichte `.env`-Vorlage: `cp factory/keys.example .env`
genügt. Gelesen wird genau eine Datei, `.env` im Projektroot (gitignored);
`FACTORY_KEYS_FILE` zeigt für Tests und Sonderfälle auf eine andere, Umgebungsvariablen
sind nur der Rückfall für Namen, die dort fehlen. Die Vorlage enthält ein Key-Feld je Anbieter
(`NVIDIA_API_KEY`, `AGNES_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`,
`GEMINI_API_KEY`); mehrere Keys für die Rotation stehen kommagetrennt in
demselben Feld oder als wiederholte Zeile. Alias-Slots (`*_API_KEY_2`, `CCR_*`,
`GOOGLE_API_KEY`, `NVIDIA_API_KEYS`, `FACTORY_API_KEY`, `AGENT_KEYS`) werden
weiter gelesen, stehen aber nicht in der Vorlage.

Jeder Anbieter-Endpunkt ist per `<ID>_BASE_URL` überschreibbar (z. B.
`NVIDIA_BASE_URL=https://integrate.api.nvidia.com/v1`,
`OLLAMA_BASE_URL=http://127.0.0.1:11434/v1`), aus Prozess-Env oder
Keys-Datei. Ohne Override gilt `baseUrl` aus `factory/providers/index.json`;
ungültige Werte (kein http/https) enden als `provider_config_invalid`.
Die Vorlage enthält außerdem optionale Websuche-Felder (`TAVILY_API_KEY`,
`BRAVE_SEARCH_API_KEY`, `SERPER_API_KEY`, `EXA_API_KEY`) mit ihren Endpunkten
als Kommentar; die Runtime führt sie derzeit nur als Env-Metadaten, es gibt
noch kein eingebautes Websuche-Werkzeug.

Der Turn nutzt `resolveProviderPool`; die Evolution-Routine nutzt
`evolution.provider`/`evolution.model` aus `runtime_settings`, dann
`FACTORY_ROUTINE_PROVIDER`/`FACTORY_ROUTINE_MODEL`, sonst die erste Pool-Route.

## 3. Routenwahl je Job (Turn)

1. `routeHistory(store, job)` sammelt frühere Jobs derselben Mission mit
   `result.provider` (`role`, `providerId`, `model`).
2. `planRoutes(pool, { role, history })` liefert `{ routes, independence }`
   für alle Rollen:
   - Basis-Rangfolge: ohne Historie Position 0, sonst nächste Position im
     Wechsel nach der letzten Route; nicht-Prüfrollen überspringen das Modell
     der letzten Route;
   - Prüfrollen (`REVIEW_ROLES`: `crosscheck`, `evil-twin`, `test-agent`,
     `gate`, `red-team`, eine Liste in `factory/core/review-independence.mjs`)
     filtern die Basis-Rangfolge auf unabhängige Kandidaten: anderer Anbieter
     UND andere Modellfamilie als jeder frühere Nicht-Prüfrollen-Job der
     Mission. Die Familie ist bewusst grob (`nvidia/nemotron-3.5…` und
     `nvidia/nemotron-3.5…:free` sind beide `nemotron`, `openai/gpt-oss-20b`
     und `gpt-oss:20b` beide `gpt`);
   - gibt es mindestens einen unabhängigen Kandidaten, besteht die gesamte
     Routenliste (erste Route plus Failover) nur aus unabhängigen Kandidaten;
     ein Providerfehler fällt nie still auf das Einreicher-Modell oder dessen
     Familie zurück;
   - gibt es keinen, läuft die Prüfung auf der ersten Route der
     Basis-Rangfolge (Ein-Modell-Fallback) mit Vermerk `diverse: false` und
     Grund `single_provider` (nur ein Anbieter im Pool),
     `no_independent_candidate` (mehrere Routen, aber alle teilen Anbieter oder
     Familie) oder `no_submission` (keine frühere Nicht-Prüfrollen-Einreichung).
     Kein harter Block wegen fehlenden Zweitmodells.
3. Die Runtime schreibt den Pflichtnachweis `contract.independence` nach dem
   erfolgreichen Turn aus der tatsächlich genutzten Route und der Einreichung:
   `decidedBy: 'runtime'`, `reviewerProvider`, `reviewerModel`,
   `submitterProvider`, `submitterModel`, `submittedProviders`,
   `submittedModels`, `reviewerFamily`, `submittedFamilies`, `diverse`, `note`.
   Modellangaben im Nachweis überschreibt die Runtime; `factory/core/contract.mjs`
   prüft für Prüfrollen Form und Konsistenz (Exit 95 `contract_invalid` bei
   fehlendem, unvollständigem oder widersprüchlichem Nachweis) und vergleicht im
   Turn-Pfad zusätzlich mit der tatsächlichen Route.
4. `runWithRoutes` versucht Route für Route; **jede Route trägt genau einen
   Key**. Jede versuchte Route erzeugt `provider.resolved` mit `providerId`,
   `model`, `keyName` (der Slot dieser Route) und `keyNames` (alle Slots des
   Anbieters im Pool). `result.provider` nennt den erfolgreichen Slot,
   `result.attempts` sammelt `{keyName, code, status}`.
   Key-Werte erscheinen nie in Events oder Ergebnissen.
   Mit aktivem Key-Router (`createKeyRouter`, im Turn als `keyPool` übergeben)
   bezieht `runWithRoutes` seine Lease über `acquireRoute({ routes, exclude })`:
   der Router nimmt die geordnete Routenliste und vergibt den ersten freien
   Slot — über Provider- und Key-Grenzen hinweg. Ein bereits abgelehnter Key
   fällt für den Rest des Laufs aus der Rotation.

Die Familienregel ist gebaut (M3-Slice, Festlegung und Belege in
[REVIEW-UNABHAENGIGKEIT.md](REVIEW-UNABHAENGIGKEIT.md)); die Sichtbarkeit steht
in `result.contract.independence` und in der UI-Akte („Fremdprüfung:
unabhängig“ bzw. „ohne Fremdmodell: <Vermerk>“).

Parallele Worker (`config.workers`, Default aus `CONFIG_DEFAULTS` in `factory/core/config.mjs`) teilen sich Keys über den
Router `factory/routing/router.mjs`: `acquire({ providerId, keys, exclude, rpmLimit })`
gibt genau eine Lease für einen freien Slot, wartet bei Belegung und gibt im
`finally` frei; `acquireRoute({ routes, exclude })` wählt aus der Routenliste
innerhalb jeder Anbieter-Gruppe per Round-Robin. `stats()` und `snapshot()`
zeigen nur Zähler und Slot-Nummern, nie Key-Werte.

## Fenster und Deckel je Key (`factory/routing/window.mjs`)

Jeder Key führt drei eigene Deckel aus `factory/providers/index.json`:

- `rpmLimit` — gleitendes Aufruf-Fenster: der Router zählt jeden Aufruf mit
  Zeitstempel in `state.rpm` und prüft über `keyFreeAt`/`pruneRpm`, ob der
  Slot frei ist. Ist ein Slot im Fenster voll, sucht der Router den nächsten
  freien Key; ist der ganze Pool voll, wartet er über `rpmPlan`/`waitFrom`
  bis zum nächsten Fensterplatz statt busy zu loopen.
- `tpmLimit` — gleitendes Token-Fenster: `runWithRoutes` meldet die echten
  `usage`-Zahlen nach jedem Aufruf über `recordTokens({providerId, apiKey,
  tokens})`; der Router hält je Key `{ at, tokens }`-Einträge, prüft mit
  `pruneTokens`/`tokenTotal` und nennt über `tokenFreeAt`, wann wieder Budget
  frei ist.
- `inflightLimit` — gleichzeitige Leases je Key (z. B. ein Anbieter mit
  Limit 2 erlaubt zwei parallele Aufrufe auf demselben Key). Ohne Limit gilt
  genau eine Lease je Key, damit parallele Läufe sich keinen Slot teilen.

Die Fensterbreite ist `DEFAULT_WINDOW_MS` (60 s) bzw. `FACTORY_RPM_WINDOW_MS`
— im Production-Modus nur mit Testmodus (`FACTORY_TEST_MODE=1` oder
`NODE_ENV=test`) oder gar nicht; Boden 1000 ms. Ohne Limit gibt es kein
Fenster. Die Uhr kommt von außen (`createKeyRouter({ now })`), die Funktionen
in `window.mjs` sind rein und ohne `Date.now()`.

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
| Antwort ohne Ergebnisvertrag (Prosa, kein JSON-Vertrag) | `contract_invalid` | — | nächste Pool-Route bekommt dieselbe Anfrage (bei Prüfrollen nur die nächste unabhängige Route); `attempts` vermerkt `contract_invalid` |
| Vertrags-/Validierungsfehler (Vertrag vorhanden, aber ungültig) | `contract_invalid` | — | kein Anbieter-Failover, Job endet mit Exit 95 |

Ist der letzte Key der letzten Route erreicht, wird der letzte Fehler
zurückgegeben (`exit 90` für `provider_unavailable`, `exit 91` für
`key_rejected`). Bei 401/403 wird kein Upstream-Body wiedergegeben; bei
429/5xx redigiert `llm-client.mjs` den gesendeten Key vor dem Kürzen.

## 5. Events und Ergebnis

- `provider.resolved`: `{ providerId, model, keyName, keyNames }` je versuchter
  Route.
- `GET /api/pool`: Pool-Sicht für die UI — je Anbieter `totalKeys`, `rpmLimit`,
  `free`, `supportsTools` plus `live`-Zähler aus dem Router (`busy`, `waiting`,
  `windowMs`) und `usage` aus echten Job-Ergebnissen (je Anbieter/Modell
  `jobs`, `ok`, `failed`, `tokens`, `durationMs`, sortiert nach Tokens);
  keine Key-Werte. Die Werkstatt zeigt daraus die Karten „Pool und Verbrauch“
  (`factory/app/PoolPanel.jsx`, `factory/app/client/pool.mjs`).
- `result.contract.independence`: Pflichtnachweis der Prüfrollen (von der
  Runtime geschrieben, siehe Abschnitt 3).
- `result.provider`: `{ providerId, model, keyName }` des erfolgreichen Aufrufs.
- `result.attempts`: Liste der zuvor gescheiterten Key-Slots, je
  `{ keyName, code, status }` (status `null`, wenn kein HTTP-Status vorlag).
- `result.promptPlan`: Prompt-Budget und `droppedParts`/`truncatedParts` des
  Laufs (siehe `docs/ARCHITEKTUR.md`).

## 6. Grenzen

- RPM-, TPM- und Inflight-Deckel je Key sind gebaut (`factory/routing/window.mjs`
  + Router); es gibt noch kein Modell-Health und keinen Cooldown.
- Key-Leases und Fenster leben im Prozess und werden nicht persistiert.
- Der Validator kann `decidedBy: 'runtime'` nicht kryptografisch
  authentifizieren; die Echtheit stellt der Turn-Pfad durch Überschreiben und
  Abgleich mit der tatsächlichen Route sicher, außerhalb davon prüft er nur
  Form und Konsistenz.
