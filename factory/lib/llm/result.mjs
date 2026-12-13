// Ergebnisform des Modellaufrufs. Reine Verschiebung aus `llm.mjs`: dieselben
// Felder in derselben Reihenfolge, `abgeschnitten` und `contextFits` nur wenn
// gesetzt.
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
