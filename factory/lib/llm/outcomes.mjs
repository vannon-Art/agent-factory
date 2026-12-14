// Ergebnisbuch eines LLM-Aufrufs: Fehlversuche je Route und die Liste, die als
// `outcomes` in der Antwort steht. Reine Buchhaltung ohne Entscheidung.
import { classifyStatus } from './status.mjs'

export function createOutcomeLog() {
  const failures = []
  const rotations = new Map()
  const routeKey = (route) => `${route.providerId}/${route.model.id}`
  const failedAttempt = (route, status, started) => {
    // Auch hier keine eigene Statusliste: Rotation ist eine Tabellenaktion.
    const action = classifyStatus(status).action
    const rotated = action === 'rotate' || action === 'limit'
    failures.push({
      provider: route.providerId,
      model: route.model.id,
      ok: false,
      status,
      ms: Date.now() - started,
      rotations: rotated ? 1 : 0,
      tokens: 0,
    })
    if (rotated) rotations.set(routeKey(route), (rotations.get(routeKey(route)) || 0) + 1)
  }
  const outcomesFor = (route, ok, lastSuccess) => [
    ...failures,
    ...(ok && lastSuccess
      ? [{
          provider: route.providerId,
          model: route.model.id,
          ok: true,
          status: 200,
          ms: lastSuccess.ms,
          tokens: lastSuccess.tokens,
          rotations: rotations.get(routeKey(route)) || 0,
        }]
      : []),
  ]
  return { failedAttempt, outcomesFor }
}
