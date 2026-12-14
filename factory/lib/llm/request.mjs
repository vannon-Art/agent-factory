// HTTP-Aufbau und Antwort-Auswertung des Modellaufrufs. Reine Verschiebung aus
// `llm.mjs`: gleiche URL, gleiche Header, gleicher Body, gleiches Zeitlimit.
import { authHeaders } from '../providers.mjs'
import { keyValueFor } from '../router.mjs'
import { assertCredentialTarget } from '../provider-trust.mjs'

export function buildRequest({ route, keyIndex, messages, toolDefs, finalOnly, config, reasoningEffort = '' }) {
  // Vor dem Header: ein Key geht nur an einen freigegebenen Host. Sonst bricht
  // der Aufruf mit `untrusted_host` ab, statt das Secret an eine fremde
  // Base-URL zu schicken. Der Aufrufer ruft diese Funktion ausserhalb seines
  // Netz-`try`: ein gesperrter Host ist ein Client-Fehler (Exit 89) und wird
  // nicht als Transportfehler wiederholt.
  if (route.model.auth !== 'none') assertCredentialTarget(route.providerId, route.model.baseUrl)
  return {
    url: `${route.model.baseUrl}/chat/completions`,
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(route.model.auth, keyValueFor(route.providerId, keyIndex), route.model.headers),
      },
      body: JSON.stringify({
        model: route.model.id,
        messages,
        // Ein Turn mit Werkzeugbedarf erreicht diesen Zweig nicht mehr mit einem
        // Modell ohne Werkzeuge: `llm/tool-guard.mjs` lehnt die Route vorher
        // benannt ab (`tools_unsupported`, Exit 94) oder filtert sie mit Trace
        // (`routing.tools_filtered`). Die Auslassung gilt nur noch fuer
        // `finalOnly` und fuer Aufrufe ohne Werkzeugbedarf.
        ...(finalOnly || route.model.supportsTools === false ? {} : { tools: toolDefs, tool_choice: 'auto' }),
        // Die Registry reserviert Output innerhalb des Kontextfensters;
        // maxOutputTokens allein kann bei kleinen lokalen Fenstern zu gross
        // sein. max_tokens ist die tatsaechliche Reservierung.
        max_tokens: Number(route.model.capability?.outputReservation) > 0
          ? Math.trunc(Number(route.model.capability.outputReservation))
          : route.model.maxTokens || 8192,
        // Die Auswahl entscheidet, ob eine Stufe gesetzt wird (`reasoning.mjs`,
        // abhaengig von `capability.supportsThinking`). Hier wird nur gesendet,
        // was gesetzt ist: eine Regel, ein Besitzer. Ein zweiter Check an dieser
        // Stelle hiesse, dass beide Stellen auseinanderlaufen koennen.
        ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
      }),
      signal: AbortSignal.timeout(Number(config.optimization?.measurement?.requestTimeoutMs || config.requestTimeoutMs || 120000)),
    },
  }
}


export function usageTokens(usage) {
  return (usage?.prompt_tokens || 0) + (usage?.completion_tokens || 0)
}
