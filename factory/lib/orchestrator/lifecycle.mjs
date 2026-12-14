// Lebenszyklus der Fassade: Statusleser und Prozessteardown. Beide brauchen
// nur den geteilten Zustand, nicht den Turn- oder Pump-Pfad.
import { trace } from '../trace.mjs'
import { endRun, closeDb } from '../db.mjs'
import { flushRouting } from '../router.mjs'
import { statusFor } from './status.mjs'
import { state, work } from './state.mjs'

// Die Lese-Fassade liegt in orchestrator/status.mjs; hier bleibt nur der
// Einstiegspunkt, damit der Export-Name und die Aufrufstelle unveraendert sind.
export function status(sessionId = '') {
  return statusFor(state, sessionId)
}

export async function shutdown() {
  state.shuttingDown = true
  if (state.heartbeatTimer) clearInterval(state.heartbeatTimer)
  state.heartbeatTimer = null
  // Laufende Jobs duerfen die DB noch benutzen; erst danach schliessen.
  for (let i = 0; i < 600 && work.active > 0; i++) {
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  await trace('daemon.stop', { run: state.runId })
  endRun(state.runId, 'ok')
  // Gebuendelte Routing-Zustaende vor dem Close schreiben; danach ist die DB weg.
  flushRouting()
  closeDb()
}
