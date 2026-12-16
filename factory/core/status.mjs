// Zustands- und Exit-Regeln der Arbeit, rein und ohne IO.
// Ein Exit-Code hat genau eine Bedeutung. `partial` ist offen (96), nicht
// gescheitert; nur `blocked` ist mit 96 ein Fehlschlag. Diese Unterscheidung
// lag frueher an vier Stellen verschieden — hier steht sie einmal.

export const EXIT = Object.freeze({
  ok: 0,
  noKeys: 3,
  noResult: 88,
  badRequest: 89,
  providerUnavailable: 90,
  keyRejected: 91,
  blockedBeforeStart: 92,
  contextOverflow: 93,
  routeExhausted: 94,
  contractInvalid: 95,
  open: 96,
  unknownRole: 97,
  cancelled: 98,
  runtimeError: 99,
})

export const ALLOWED_STATUS = Object.freeze([
  'complete',
  'complete_with_warnings',
  'partial',
  'blocked',
  'invalid_input',
  'invalid_output',
])

export const TERMINAL_STATES = new Set([
  'complete', 'failed', 'blocked', 'cancelled', 'complete_with_errors', 'retired',
])

// Nur der Vertragsstatus entscheidet, ob ein Lauf als Erfolg gilt.
const STATUS_EXIT = Object.freeze({
  complete: EXIT.ok,
  complete_with_warnings: EXIT.ok,
  partial: EXIT.open,
  blocked: EXIT.open,
  invalid_input: EXIT.open,
  invalid_output: EXIT.open,
})

// Fehlergruende aus der Turn-Pipeline auf den einen Exit-Code abbilden.
const REASON_EXIT = Object.freeze({
  no_key: EXIT.noKeys,
  keys_busy: EXIT.noKeys,
  no_result: EXIT.noResult,
  bad_request: EXIT.badRequest,
  untrusted_host: EXIT.badRequest,
  provider_unavailable: EXIT.providerUnavailable,
  key_rejected: EXIT.keyRejected,
  blocked_before_start: EXIT.blockedBeforeStart,
  context_overflow: EXIT.contextOverflow,
  no_pool_model: EXIT.routeExhausted,
  tools_unsupported: EXIT.routeExhausted,
  contract_invalid: EXIT.contractInvalid,
  open: EXIT.open,
  unknown_role: EXIT.unknownRole,
  cancelled: EXIT.cancelled,
  runtime_error: EXIT.runtimeError,
})

// Ein unbekannter Status ist ein Programmierfehler, kein stiller Erfolg.
export function exitCodeForStatus(status) {
  const key = String(status ?? '')
  if (!Object.prototype.hasOwnProperty.call(STATUS_EXIT, key)) {
    throw new Error(`unbekannter Status: ${JSON.stringify(status)}`)
  }
  return STATUS_EXIT[key]
}

// Unbekannte Gruende fallen ehrlich auf 99 zurueck statt auf Erfolg.
export function exitCodeForReason(reason) {
  const key = String(reason ?? '')
  return Object.prototype.hasOwnProperty.call(REASON_EXIT, key) ? REASON_EXIT[key] : EXIT.runtimeError
}

export function isTerminalState(state) {
  return TERMINAL_STATES.has(String(state ?? ''))
}

// Exit 96 hat zwei Gesichter: `partial` wartet auf einen Eingang und ist offen,
// `blocked` hat nicht geliefert und ist gescheitert. Nur das Warten ist offen.
export function isOpenJob(row = {}) {
  if (row.exit === null || row.exit === undefined || Number(row.exit) !== EXIT.open) return false
  return String(row.state ?? '') !== 'blocked'
}

const FAILED_STATES = new Set(['failed', 'blocked', 'retired', 'complete_with_errors', 'cancelled'])

export function isFailedJob(row = {}) {
  if (isOpenJob(row)) return false
  if (FAILED_STATES.has(String(row.state ?? ''))) return true
  return row.exit !== null && row.exit !== undefined && Number(row.exit) !== EXIT.ok
}
