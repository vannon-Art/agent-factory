// Kompression an den zwei Stellen, an denen `chat` sie anfasst: vor einer
// Orchestrationsrunde (turn) und vor einem Modellwechsel (agent). Beide rufen
// dieselbe Buchhaltung in `context-compression.mjs`.
//
// Eine fehlgeschlagene Verdichtung darf den Lauf nicht verhindern: sie schreibt
// `compression.error` in den Trace und der Aufruf geht weiter. Vorher stand
// dieses Paar als try/catch direkt in der Schleife und machte sie unlesbar.
import { compressTurnMessages, maybeCompressOnModelSwitch } from '../context-compression.mjs'
import { trace } from '../trace.mjs'

export async function compressTurn({
  messages, sessionId = null, jobId = null, agentId = null, role = '', model = null,
}) {
  try {
    await compressTurnMessages({
      messages, sessionId, jobId, agentId, role,
      model, reason: 'turn_round',
    })
  } catch (error) {
    await trace('compression.error', {
      jobId, role, sessionId: sessionId || null,
      ebene: 'turn', fehler: error.message,
    })
  }
}

// Vor jedem Wechsel auf eine andere Route wird der Kompressionsstatus der
// Session gelesen: 0 = nicht anfassen, 1 = Agentenkontext verdichten. Das
// passiert nur, wenn tatsaechlich ein naechstes Modell existiert.
export async function compressBeforeSwitch({
  messages, sessionId = null, jobId = null, agentId = null, role = '',
  nextModel = null, reason = 'model_switch',
}) {
  try {
    await maybeCompressOnModelSwitch({
      messages, sessionId, jobId, agentId, role,
      model: nextModel, reason: String(reason || 'model_switch'),
    })
  } catch (error) {
    // Eine fehlgeschlagene Verdichtung darf den Wechsel nicht verhindern.
    await trace('compression.error', {
      jobId, role, sessionId: sessionId || null,
      wechsel: reason || null, fehler: error.message,
    })
  }
}
