// Warten auf einen freien Schluessel: endlich, aber mehr als ein Versuch.
//
// A2/O9: Warten ist endlich, aber ein Versuch reicht fuer eine Welle nicht.
// Bei 100 Aufrufen je Minute treffen die ueberzaehligen Anfragen alle am
// Fensterrand auf, und wer dort den Slot verliert, braucht einen zweiten
// Versuch — kein neues Fenster. Deshalb ein Gesamtbudget (`keyWaitCapMs`)
// statt eines einzelnen Versuchs; Versuchsanzahl und Budget halten den Aufruf
// zusammen endlich.
import { trace } from '../trace.mjs'
import { keyWaitCapMs } from './keys.mjs'

const KEY_WAIT_ATTEMPTS = 8

// Ein 429 sagt: diese Route ist gedrosselt. Das ist ein Grund zur naechsten
// Route zu gehen — solange es eine gibt. Ist sie die letzte, ist Warten die
// einzige Option; nach einem Versuch aufzugeben war der Fehler, der eine
// Mission mit einem einzigen Schluessel mit Exit 3 beendet hat.
export function keyWaitAttempts({ limitSeen = false, lastRoute = false } = {}) {
  return lastRoute || !limitSeen ? KEY_WAIT_ATTEMPTS : 1
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export function createKeyWaiter({ config, jobId, role }) {
  let keyWaits = 0
  let keyWaitSpentMs = 0
  const capMs = keyWaitCapMs(config)
  // Ein 429 ist eine Aussage des Providers: die Route ist gedrosselt und wird
  // nicht dadurch frei, dass man sie wiederholt anfragt. Dort bleibt es bei
  // einem Warteversuch und danach bei der naechsten Route. Mehrere Versuche
  // gelten fuer das volle Fenster vor dem Request (viele Wartende, ein Slot).
  return async function waitForSlot({ error, route, limitSeen, lastRoute = false }) {
    if (keyWaits >= keyWaitAttempts({ limitSeen, lastRoute })) return false
    const retryAfterMs = Math.max(50, Number(error.waitMs) || 1000)
    // Das erste Fenster wird voll gewartet, nie unter `retryAfterMs`
    // gekuerzt (Audit Schluesselfenster): ein frischer Slot entsteht erst am
    // Fensterrand — wer dort nach 60-s-Budget-Differenz aufgibt, beendet die
    // Stufe mit Exit 3, obwohl das Fenster erreicht war. Das Gesamtbudget
    // begrenzt die Folgeversuche; der erste volle Fensterlauf zaehlt als
    // verbrauchtes Budget, nicht als Ueberschreitung.
    const firstWindow = keyWaits === 0
    // Der Deckel ist ein Deckel. Die fruehere Ausnahme ("das erste Fenster wird
    // voll gewartet") ignorierte `capMs` genau dann, wenn das Restfenster
    // groesser war als das Budget: mit 250 ms Budget und einem 300-s-Fenster
    // schlief der Job 297 s und lief in den Testabbruch. Ein Budget, das nicht
    // bindet, ist kein Budget. Gewartet wird hoechstens so lange, wie das
    // Budget reicht; danach gibt der naechste Durchlauf mit `keys_busy` auf,
    // wie es `rpm-cap` verlangt.
    const waitMs = Math.min(retryAfterMs, Math.max(0, capMs - keyWaitSpentMs))
    if (waitMs < 50) return false
    keyWaits += 1
    keyWaitSpentMs += waitMs
    await trace('routing.key_wait', {
      jobId,
      role,
      provider: route.providerId,
      waitMs,
      retryAfterMs,
      erstesFenster: firstWindow,
      capMs,
      verbrauchtMs: keyWaitSpentMs,
      versuch: keyWaits,
      maxVersuche: KEY_WAIT_ATTEMPTS,
      grund: error.message,
    })
    await sleep(waitMs)
    // Kein Ruecksprung auf Route 0: der Wechsel war eine Entscheidung,
    // kein Zwischenstand. Ein Reset verwarf den Fortschritt und liess
    // denselben Aufruf nach dem Warten wieder auf der gedrosselten
    // ersten Route landen (belegt: 56,6 s Wartezeit auf ein 60-s-Fenster,
    // das der Provider laengst mit 429 beantwortet hatte).
    return true
  }
}
