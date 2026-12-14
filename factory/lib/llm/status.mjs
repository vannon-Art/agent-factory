// Eine Tabelle, ein Besitzer: Hier steht, was ein HTTP-Status bedeutet —
// Klassifikation, Retry-/Cooldown-Entscheidung, Fehlercode und Exit-Code.
// `llm.mjs` fragt danach, `job-exit.mjs` mappt daraus. Vorher lagen dieselben
// Regeln an sechs Ausstiegen in `llm.mjs` und nochmal in `job-exit.mjs`; sie
// drifteten bereits: ein 4xx lief als Limit, ein 503 nach 429 als
// Transportfehler, und `key_rejected` landete als Exit 99 neben dem Crash.
//
// Aktionen:
//   rotate  anderer Schluessel, dann neue Route (401/403)
//   limit   Fenster voll, warten/wechseln — niemals Transportfehler (429)
//   fail    Request falsch, sofort werfen: kein Retry, kein Cooldown (4xx)
//   retry   Netz/5xx, begrenzt wiederholen, Schluessel nicht parken
// Nur die Faelle, die sich unterscheiden. 4xx und 5xx sind Bereiche
// (`CLIENT_RULE`/`SERVER_RULE`) — sieben Zeilen, die nur `status` auseinander
// hielten, waren Abschriften, keine Regeln. Die Zahl am Code lebt einmal in
// `CODE_EXITS`; eine Zeile traegt nur den Code.
// `maxAttempts: null` heisst "ein Umlauf je Schluessel" — die Zahl haengt am
// Key-Pool, nicht am Status. `backoffMs` und `waitOnce` gehoeren hierher, weil
// sonst `llm.mjs` wieder eigene Zahlen und Zaehler fuehrt (genau das ist
// auseinandergelaufen: 3 Transportversuche, 250 ms, ein Wartefenster).
export const STATUS_TABLE = Object.freeze([
  Object.freeze({ kind: 'auth', status: 401, code: 'key_rejected', action: 'rotate', park: true, retry: false, maxAttempts: 1, backoffMs: 150, waitOnce: false }),
  Object.freeze({ kind: 'auth', status: 403, code: 'key_rejected', action: 'rotate', park: true, retry: false, maxAttempts: 1, backoffMs: 150, waitOnce: false }),
  Object.freeze({ kind: 'limit', status: 429, code: 'keys_busy', action: 'limit', park: true, retry: false, maxAttempts: null, backoffMs: 150, waitOnce: true }),
  // Kein Status = kein Response: Netzfehler, DNS, Timeout. `park: false` wie bei
  // 5xx — sonst legt der Key sich schlafen und der naechste Versuch findet keinen
  // Schluessel statt einen zweiten Request.
  Object.freeze({ kind: 'transport', status: 0, code: 'provider_unavailable', action: 'retry', park: false, retry: true, maxAttempts: 3, backoffMs: 250, waitOnce: true }),
])

// HTTP-Versuche fuer eine Zeile: feste Zahl oder ein Umlauf je Schluessel.
export function attemptBudget(rule, keyCount = 1) {
  return rule.maxAttempts === null ? Math.max(1, Number(keyCount) || 1) : rule.maxAttempts
}

// Ein unbekannter Status ist kein Grund zu raten: 99 heisst "unerwartet" und
// bleibt damit ehrlich. Alles andere waere eine Deutung ohne Beleg.
export const UNKNOWN_RULE = Object.freeze({
  kind: 'unknown', status: -1, code: 'unexpected', action: 'fail', park: true, retry: false, maxAttempts: 1, backoffMs: 0, waitOnce: false,
})

// Bereiche statt Einzelstatus: ein 418 oder 413 ist genauso ein falscher
// Request wie ein 400 — vorher fiel er in `UNKNOWN_RULE` (Exit 99), waehrend
// `llm.mjs` ihn als `bad_request` (Exit 89) warf. Zwei Antworten, ein Status.
export const CLIENT_RULE = Object.freeze({ kind: 'client', status: -1, code: 'bad_request', action: 'fail', park: false, retry: false, maxAttempts: 1, backoffMs: 0, waitOnce: false })
export const SERVER_RULE = Object.freeze({ kind: 'server', status: -1, code: 'provider_unavailable', action: 'retry', park: false, retry: true, maxAttempts: 3, backoffMs: 250, waitOnce: false })

export function classifyStatus(status) {
  const numeric = Number(status) || 0
  const rule = STATUS_TABLE.find((entry) => entry.status === numeric)
    || (numeric >= 400 && numeric < 500 ? CLIENT_RULE : null)
    || (numeric >= 500 && numeric < 600 ? SERVER_RULE : null)
    || UNKNOWN_RULE
  // Exit wird nachgeschlagen, nicht in jeder Zeile wiederholt: eine Zahl,
  // ein Besitzer (`CODE_EXITS`).
  return Object.freeze({ ...rule, exit: exitForCode(rule.code) })
}

// Codes ohne HTTP-Status, aber mit derselben Frage: welcher Exit?
export const CODE_EXITS = Object.freeze({
  no_key: 3,
  keys_busy: 3,
  key_rejected: 91,
  bad_request: 89,
  // Ein Zielhost ausserhalb der Freigabe ist eine Konfiguration, die nicht
  // wiederholbar besser wird: Client-Fehler, kein Provider-Ausfall.
  untrusted_host: 89,
  provider_unavailable: 90,
  context_overflow: 93,
  no_pool_model: 94,
  // Eine Route, die die angeforderten Werkzeuge nicht ausfuehren kann, ist
  // kein routbarer Kandidat. Kein neuer Exit, dieselbe Bedeutung.
  tools_unsupported: 94,
})

export function exitForCode(code) {
  return Object.prototype.hasOwnProperty.call(CODE_EXITS, code) ? CODE_EXITS[code] : 99
}
