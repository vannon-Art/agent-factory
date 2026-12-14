// Fehlerklassen des Modellaufrufs. Eine Stelle, die den Code und den Text
// festlegt; `llm.mjs` entscheidet nur noch, wann welche Klasse gilt. Vorher lagen
// die Factories mitten in der Werkzeugschleife, und die Klassifikation stand an
// sechs Ausstiegspunkten verteilt.
//
// Vier Codes, vier Ursachen — plus `bad_request` fuer einen falsch gebauten
// Aufruf, der sich durch Wiederholen nicht bessert:
//   no_key               nichts konfiguriert, dauerhaft
//   key_rejected         401/403, waehrend kein anderer Schluessel frei ist
//   bad_request          400/404/422 — Request falsch, kein Retry, kein Cooldown
//   keys_busy            RPM-Fenster oder Cooldown voll
//   provider_unavailable Netz, 5xx, Antwort ohne JSON
export const keyRejected = (status, body = '', context = '') => Object.assign(
  new Error(`Schluessel abgelehnt (HTTP ${status}${context ? `, ${context}` : ''})${body ? `: ${body}` : ''}`),
  { code: 'key_rejected', status, body, context },
)

export const badRequest = (status, body = '') => Object.assign(
  new Error(`Anfrage abgelehnt (HTTP ${status})${body ? `: ${body}` : ''}`),
  { code: 'bad_request', status, body },
)

export const providerDown = (reason, extra = {}) => Object.assign(
  new Error(`Provider nicht erreichbar (${reason})`),
  { code: 'provider_unavailable', reason, ...extra },
)

// Ein Limit ist kein Fehler des Modells: eigener Code, damit der Aufrufer
// Warten von "kaputt" unterscheiden kann.
export const keysBusy = (detail, waitMs = 0) => Object.assign(
  new Error(`alle Schluessel gesperrt (${detail})`),
  { code: 'keys_busy', waitMs },
)
