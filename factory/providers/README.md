# Provider-Templates

`index.json` ist die Default-Quelle für Provider-Auswahl, Base-URL, Default-Modell,
Kontextfenster, Key-Namen und Auth. Der Router liest sie über
`factory/lib/providers.mjs`; der Modell-Pool (`provider_models`) ergaenzt Live- und
manuelle Modelle als Overlay, die UI zeigt beide Quellen.

## Pflichtfelder pro Eintrag

| Feld | Bedeutung |
|---|---|
| `id` | stabiler Schlüssel für `FACTORY_PROVIDER` und API |
| `name` | Anzeigename in der UI |
| `baseUrl` | OpenAI-kompatible Base-URL inklusive Versionspfad; Trailing-Slashes werden zur Laufzeit entfernt |
| `defaultModel` | Modell, wenn keins gewählt ist; bei `lmstudio` leer, Aktivieren fragt `/models` |
| `models` | `[{ id, contextWindow }]` — Default-Modelle; der Pool ergaenzt sie, `modelIsValid()` akzeptiert Template plus Pool |
| `contextWindow` | Fallback-Kontext, wenn das Modell nicht in `models` steht |
| `keyEnv` | erlaubte Umgebungsnamen; Werte werden nie ausgegeben |
| `auth` | `bearer`, `x-api-key` oder `none` |
| `supportsTools` | `false` lässt `tools` aus dem Request weg |
| `maxTokens` | providerabhängiges `max_tokens` |
| `free` | Free-Tier-Hinweis; keine Garantie über Kontingente |
| `docs` | Doku-URL des Providers |
| `keyUrl` | direkte Key-Seite des Anbieters (optional); die UI zeigt sie als „Key holen“, fehlt sie, wird kein Link erfunden |
| `notes` | ehrlicher Hinweis zu Limits, Trial oder Retirement |

## Capability-Profil (`capabilities`)

Jeder Provider trägt ein versioniertes Capability-Profil. Die Laufzeit löst es
über `factory/lib/model-capabilities.mjs` je Modell auf; `model_capabilities`
ist der persistente Snapshot, nicht eine zweite Limitquelle.

| Feld | Bedeutung |
|---|---|
| `profileVersion`, `updatedAt`, `expiresAt` | Version und Ablauf des Profils; nach Ablauf greift der konservative Fallback |
| `source`, `trust` | Herkunft (`factory/providers/index.json`, `provider-metadata`, `local-policy`, …) und Vertrauensstatus (`declared`, `unknown`, `expired`) |
| `maxOutputTokens`, `outputReservation` | deklariertes Output-Limit und tatsächlich reservierte Completion-Tokens; die Reservierung wird bei kleinen Fenstern auf höchstens die Hälfte des Context Window begrenzt |
| `tokenizer`, `tokenCountMethod`, `bytesPerToken` | Tokenizer-Wahrheit; solange unbekannt, rechnet die Factory konservativ mit UTF-8-Bytes statt erfundenen Token-IDs |
| `supportsThinking`, `embeddingDimensions`, `supportsRerank`, `maxBatchSize` | optionale Fähigkeiten; `null` heißt unbekannt und wird nie als „kann alles“ interpretiert |
| `rpmLimit`, `tpmLimit`, `inflightLimit` | dokumentierte Kapazität; `null` heißt unbekannt, nicht unbegrenzt |
| `freeTier` | `{requestsPerDay, tokensPerDay, note}`; nur belegte Zahlen, sonst `null` |

Modell-Einträge dürfen ein eigenes `capabilities`-Objekt tragen; es überschreibt
nur die genannten Provider-Felder. So gilt `agnes-2.5-flash` mit belegten 65.536
Output-Tokens, während `agnes-2.0-flash`/`agnes-1.5-flash` den konservativen
8.192-Fallback mit `trust: unknown` behalten.

Das aufgelöste Objekt enthält zusätzlich `contextWindow`, `maxInputTokens`
(Context minus Output-Reservierung), `expired`, `stale` und `unknownFields`.
Fehlende Felder bleiben sichtbar; der sichere Default ist keine Provider-Wahrheit.
`model_scores` bleibt ausschließlich gelernte Qualität/Effizienz und wird nie in
ein Capability-Profil gemischt.

## Modell-Pool (Overlay)

`models` im Template ist der Default, nicht die einzige Wahrheit. Der Daemon haelt in
SQLite (`provider_models`) einen Pool je Provider:

| Feld | Bedeutung |
|---|---|
| `source` | `fetch` (aus `/models`) oder `manual` (UI/API); ein Template-Modell ohne Overlay-Zeile hat keine Zeile |
| `context_window`, `max_output_tokens` | nur gemeldete Werte; fehlende bleiben `null` und fallen auf das Capability-Profil zurueck |
| `price_in`, `price_out` | USD je 1M Tokens, umgerechnet aus der Provider-Angabe (OpenRouter: `pricing.prompt/completion` pro Token); `null` heisst unbekannt, nicht gratis |
| `free` | eigene Kategorie: `:free`-Suffix oder gemeldeter Nullpreis; bei neu gemeldeten Preisen wird zurueckgestuft |
| `pool` | Nutzerauswahl 0/1: nur `1` wird geroutet. Fetch setzt `0` (Kandidat), `+ Pool`/manuelles Modell setzt `1`; auch Template-Modelle ohne Katalogzeile starten als Kandidat (`0`); Bestands-DBs bekommen die frueher impliziten Templates einmalig als Startauswahl (`1`), abwaehlbar |
| `weight` | 0–10, Default 1; 0 pausiert ein Pool-Modell, nimmt es aber nicht aus dem Pool |
| `enabled` | abgeleitet: `pool && !stale && weight > 0`; keine zweite Wahrheit |
| `stale` | Provider meldet ein Pool-Modell nicht mehr; der Fetch setzt `stale: 1`/`enabled: 0`, Template-Modelle sind ausgenommen. Gewicht > 0 oder `pool: true` reaktiviert und adoptiert als `manual` |

`POST /api/config/models/fetch` ruft die echte `${baseUrl}/models`-API ab; der erste
Key wird gesendet, falls vorhanden, ein oeffentlicher Endpunkt braucht keinen (kein
leerer Bearer-Header). Normalisiert werden `data`/`models`/Listen; paginierte Antworten
werden nicht stale-markiert. Der Fetch fuellt ausschliesslich den Katalog: neue Modelle
starten als Kandidat mit `pool: 0`, Gewicht 1 und `enabled: 0`, er ueberschreibt weder
Pool-Auswahl noch Gewicht. `POST /api/config/models` legt manuelle Modelle an, waehlt
per `pool: true` aus oder aendert das Gewicht (Gewicht > 0 auf einem Kandidaten waehlt
ihn aus); `POST /api/config/models/remove` nimmt aus dem Pool, der Katalog-Eintrag mit
Preis/Kontext bleibt fuer ein Re-Add. Das gilt auch fuer Template-Modelle: sie werden
nicht mehr auf `pool = 1` gezwungen und lassen sich normal entfernen und wieder
auswaehlen. `modelIsValid()` akzeptiert Template plus Katalog (auch
Kandidaten), damit eine ID aktivierbar bleibt; geroutet wird nur `pool: 1` mit
Gewicht > 0 und ohne `stale`; auch ein explizites `job.model` pinnt nur ein
ausgewaehltes Pool-Modell. Ein
`/models`-Abruf braucht keinen Key, wenn der Endpunkt oeffentlich antwortet; erst ein
401/403 wird als Key-Problem gemeldet. Ein Kandidat, den der Provider nicht mehr
meldet, verschwindet; ein Pool-Modell wird `stale` und bleibt sichtbar. Der aktive
`FACTORY_MODEL` ist Praeferenz, kein Pin; `routeStrategy=pinned` pinnt es nur, wenn
es im Pool liegt.

Optionale Felder: `retired` (Provider ist abgeschaltet und nicht aktivierbar),
`allowAnyModel` (lokale/custom Provider dürfen Modelle außerhalb der Liste nutzen),
`headers` (zusätzliche Request-Header, z. B. OpenRouter `X-Title`).
`<ID>_BASE_URL` (z. B. `OLLAMA_BASE_URL`, `LMSTUDIO_BASE_URL`) überschreibt die
Template-URL für genau diesen Provider; `FACTORY_BASE_URL` bleibt der globale Override.

## Regeln

- Kein Secret, kein echter Key und kein Key-Wert in diese Datei.
- Neue Provider nur mit belegter Base-URL und dokumentiertem Modell aufnehmen.
- `retired` ist keine Verlegenheitslösung: GitHub Models ist seit 30.07.2026
  retired und bleibt entsprechend gesperrt.
- Änderungen an `models` sind Modellvalidierung: feste Provider weisen unbekannte
  IDs ab, solange sie weder im Template noch im Pool stehen; `allowAnyModel` umgeht das
  nur für lokale/custom Ziele. Live-Fetch und manuelle Eintraege gehoeren in den Pool,
  nicht in diese Datei.
- `lmstudio` hat kein universelles Default-Modell: Der Server holt beim Aktivieren
  `${baseUrl}/models` und nimmt das erste geladene Modell. `ollama` macht das nur, wenn
  `defaultModel` bewusst leer bleibt.
- **Agnes ist Flash-only.** Nur Modell-IDs im Muster
  `agnes-<version>-flash` sind Katalog-, Pool- und Battle-Pin-faehig. Der
  Katalog-Schreibpfad weist alles andere mit `bad_request` ab, der
  `/models`-Fetch verwirft es vor dem Merge, der Provider-Load blendet Altzeilen aus,
  `poolView()`/Routing ueberspringen sie, und `planBattlePins`/`validatePins`
  erzeugen daraus nie einen Pin. `factory/lib/model-policy.mjs` ist die eine
  Regel; `npm test` fuehrt die Gate-Suite `agnesFlash` mit 14 Checks.
  `agnes-2.5-flash` hat 512K Kontext. Bis zu zehn Keys pro Provider laufen als
  kommagetrennte Liste; fuenf passen in `AGNES_API_KEY`, `AGNES_API_KEY_2` ist
  ein zweiter Slot fuer denselben Pool. Free/default-RPM ist dynamisch und liegt
  laut oeffentlicher Referenz bei 30 public / ~20 effektiv; das Template
  behauptet kein festes Unlimited-Limit.
- **Agnes-Key offen:** Der vorhandene Key antwortet fuer `agnes-2.5-flash` und
  `agnes-3.0-flash` live mit HTTP 401; `/models` antwortet auch auf ein
  ungueltiges Token mit 200 und beweist keinen Key. Ein gueltiger Flash-Key als
  Projekt-Secret `Agnes` fehlt. Das ist eine Secret-/Nutzer-Lücke, keine
  Code-Aufgabe.
- `openrouter` hat zwei Free-Template-Modelle: `nvidia/nemotron-3.5-lightning:free`
  und `nvidia/nemotron-3.5-super-vl:free`. Beide sind Kandidaten, keine stille
  Auswahl; geroutet wird nur ein Modell mit `pool: 1` und Gewicht > 0.
- **Familie ist eine View.** `modelFamily()` leitet sie aus dem ersten Namensteil
  der Modell-ID ab (z. B. `agnes-2.5-flash` und `agnes-2.0-flash` → `agnes`).
  Sie steht in `providerStatus()` und `poolView()`, wird aber nie gespeichert,
  gewichtet oder geroutet.
- **Latenz ist eine bekannte Grenze.** `pickKey()` nutzt die gemessene
  Key-Latenz als Tiebreaker nach dem RPM-Fenster. `rankCandidates()` hat keinen
  Modell-Latenzterm; die Rangfolge kennt nur Qualitaet, Last, Tokens, Fehler und
  Gewicht. Ein Latenzterm waere eine zweite, ungemessene Zahl.
- `availability` ist `keyless`, `key`, `missing` oder `retired`; bei `keyless` sagt das
  Template nur, dass kein Key nötig ist, nicht dass der lokale Endpunkt gerade läuft.
- `custom` ist der einzige Eintrag ohne sinnvolle Base-URL im Template: die URL kommt
  aus `CUSTOM_BASE_URL`/`FACTORY_BASE_URL` bzw. dem Formular und wird beim Aktivieren
  persistiert. Ein erfundener Default wäre schlimmer als das explizite Leerfeld.
- Key-Zählung und Pool teilen sich `providerKeys()`; NVIDIA-`AGENT_KEYS_FILE` zählt
  deshalb in `keyCount` genauso wie in `effective`.
- Eine statische `fallbackProviders`-Liste gibt es nicht mehr: der Router nimmt bei
  leerem Pool/RPM-Klemmung den naechsten **gerankten** Kandidaten aus dem Pool aller
  verfuegbaren Provider. Ein Provider-Template darf kein fremdes Modell erben, und der
  Executor waehlt nicht nach.
- `routableProvider(provider)` ist die eine Kandidatenregel für Scan und Ausführung:
  nicht retired und (`auth: 'none'` oder mindestens ein Key). `availability: keyless`
  heißt damit auch routbar; der synthetische Slot (`providerKeys()` → `['']`) trägt
  Kapazität und Ranking, nicht ein fehlender Key. `availability: missing` bleibt
  draußen.
- Capability-Profile werden beim Daemon-Start nach `model_capabilities`
  synchronisiert (`syncCapabilityRegistry()`); `GET /api/capabilities` zeigt
  Quelle, Trust, Ablauf und Unknown-Felder. Abgelaufene Profile werden nicht
  stillschweigend weiterverwendet.
- Ein offizieller `/models`-Payload wird serverseitig über
  `updateCapabilityFromMetadata(provider, model, metadata)` eingespielt. Nur
  gemeldete Felder werden ersetzt, Quelle/Trust wechseln auf
  `provider-metadata`, die Ablaufzeit wird erneuert; alles andere bleibt Profil.
  Ohne Key/Netz bleibt das versionierte Profil die Wahrheit. Der Server bietet
dafür `POST /api/capabilities/refresh` mit `{provider}` an; der Abruf ist auf
die Provider-Base beschränkt und gibt keine Keys aus.
