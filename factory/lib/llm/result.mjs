// Ergebnisform des Modellaufrufs. Reine Verschiebung aus `llm.mjs`: dieselben
// Felder in derselben Reihenfolge, `abgeschnitten` und `contextFits` nur wenn
// gesetzt.
import { promptBytesOf } from './prompt.mjs'

// Zaehler fuer die Kalibrierung: Tokens aus dem Usage-Block des Providers und
// die tatsaechlich gemessene Promptgroesse. Fehlt der Block, sind es echte
// Nullen, keine Behauptung.
export function usageCounters(usage, messages) {
  return {
    promptTokens: Number(usage?.prompt_tokens) || 0,
    completionTokens: Number(usage?.completion_tokens) || 0,
    promptBytes: promptBytesOf(messages),
  }
}

export function chatResult({ content, usage, route, steps, key, rotations, fallbacks, outcomes, abgeschnitten = false, contextFits }) {
  return {
    content,
    usage,
    model: route.model.id,
    provider: route.providerId,
    steps,
    key,
    ...(abgeschnitten ? { abgeschnitten: true } : {}),
    rotations,
    fallbacks,
    outcomes,
    ...(contextFits === undefined ? {} : { contextFits }),
  }
}
