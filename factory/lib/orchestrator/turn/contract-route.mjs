// Retry-Pfad eines Turns: Route wechseln oder denselben Kandidaten mit
// korrigiertem Auftrag fragen. Eigene Datei, weil `exchange.mjs` die Schleife
// haelt und nicht die Regeln des Wechsels; ausserdem bleibt die Datei damit
// unter der Modulgrenze.
import { trace } from '../../trace.mjs'
import { maybeCompressOnModelSwitch } from '../../context-compression.mjs'
import { correctionFor } from './repair-prompt.mjs'

// Contract-Advance: die ausgefuehrte Route fliegt raus, der naechste Versuch
// geht auf den naechsten Kandidaten. Gibt es keinen, bleibt der Format-Retry
// auf derselben Route - ein kaputter JSON-Block ist dort reparierbar, ein
// strukturell unfaehiges Modell nicht.
export async function advanceContractRoute(turn, response, attempt, { switchAllowed = true } = {}) {
  const { job, providerId, model } = turn
  const failedProvider = response.provider || providerId
  const failedModel = response.model || model.id
  const before = turn.activeRoutes.length
  const remaining = turn.activeRoutes.filter((route) => !(route.providerId === failedProvider && route.model.id === failedModel))
  // Kein Wechsel mehr moeglich: entweder ist die Route die letzte, oder der
  // Versuchsvorrat ist aufgebraucht. Beides ist ein Retry auf derselben Route
  // und muss als solcher sichtbar sein — ein Wechsel auf eine Route, die nie
  // aufgerufen wird, waere ein falscher Beleg.
  if (!switchAllowed || !remaining.length || remaining.length >= before) {
    await trace('routing.contract_retry', {
      jobId: job.id,
      role: job.role,
      versuch: attempt + 1,
      route: `${failedProvider}/${failedModel}`,
      grund: String(turn.contractError || '').slice(0, 200),
      rest: turn.activeRoutes.length,
      wechsel: false,
      letzter: !switchAllowed,
    })
    return
  }
  turn.activeRoutes = remaining
  turn.routeReason = 'contract_advance'
  await compressOnSwitch(turn)
  await trace('routing.contract_advance', {
    jobId: job.id,
    role: job.role,
    versuch: attempt + 1,
    von: failedProvider,
    vonModell: failedModel,
    nach: turn.activeRoutes[0].providerId,
    nachModell: turn.activeRoutes[0].model.id,
    grund: String(turn.contractError || '').slice(0, 200),
    rest: turn.activeRoutes.length,
  })
}

async function compressOnSwitch(turn) {
  const { job, agent } = turn
  try {
    await maybeCompressOnModelSwitch({
      messages: turn.messages,
      sessionId: job.sessionId || null,
      jobId: job.id,
      agentId: agent?.id || null,
      role: job.role,
      model: turn.activeRoutes[0].model,
      reason: 'contract_advance',
    })
  } catch (compressionError) {
    await trace('compression.error', {
      jobId: job.id, role: job.role, sessionId: job.sessionId || null,
      wechsel: 'contract_advance', fehler: compressionError.message,
    })
  }
}

// Der Retry muss sagen, was fehlt. Vorher hoerte das Modell nur "Block
// korrigieren" und wiederholte denselben Befund — bei der Eingangsregel ohne
// missing_input, bei der Ergebnisregel ohne Beleg. Die Texte stehen in
// `repair-prompt.mjs`, damit ein benanntes Feld auch benannt wird.
export function pushRetryPrompt(turn, response) {
  turn.messages.push({ role: 'assistant', content: response.content || '' })
  turn.messages.push({ role: 'user', content: correctionFor(turn.contractError) })
}
