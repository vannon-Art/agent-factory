// Die eine Wahrheit ueber Job-Exit-Codes. Vorher fiel alles, was nicht
// Kapazitaet war, auf 99 zusammen: Route-Erschoepfung, Kontextbudget, jeder
// unbehandelte Fehler. Eine Zahl mit vier Bedeutungen kann keine Stelle
// gezielt behandeln — also gibt jeder Grund seinen eigenen Code.
//
// Belegung (Aenderungen brauchen einen neuen Code, keine Umdeutung):
//   3   Kapazitaet: kein Schluessel (`no_key`) oder alle gesperrt (`keys_busy`)
//   91  Authentisierung: `key_rejected` — der Schluessel wird abgewiesen
//   90  Provider nicht erreichbar: `provider_unavailable` (Netz, 5xx, kein JSON)
//   89  Anfrage falsch: `bad_request` (400/404/422) — kein Retry, kein Cooldown
//   93  Kontextbudget: `context_overflow` — der Prompt passt nicht mehr
//   94  Route erschoepft: `no_pool_model` — kein routbarer Kandidat im Pool
//   95  Contract ungueltig — BESTEHEND, nicht recyceln: die Regel steht in
//       `job-ledger.isContractRejected` und liest diesen Wert; geschrieben wird
//       er in `orchestrator/turn/finish.mjs` (`contractError`). Die frueheren
//       Zahlstellen in `job-ledger.mjs`, `metrics.mjs`, `skill-quality.mjs`,
//       `skill-telemetry.mjs` und `turn/finish.mjs` lesen jetzt diesen Eintrag.
//       Eine Umdeutung auf das Budget wuerde die Reject-Rate verfaelschen.
//   92  nicht gestartet: Guard/Queue (stale Revision, terminaler Parent,
//       Rollen-Whitelist). 98 bleibt aussschliesslich der Nutzerabbruch —
//       eine Zahl mit zwei Bedeutungen kann die UI nicht klassifizieren.
//   88  kein Ergebnis: ein `complete` ohne Diff und ohne gemessene Zahl, oder
//       ein `partial` ohne benannten Eingang. Diese Zahl heisst, was sie sagt,
//       und wird nicht mit 95 (kaputter Contract) oder 96 (Arbeit offen)
//       verrechnet.
//   96  Delegationslimit/Rundenlimit (blocked)
//   97  Fehler im Job-Koerper (runJob-Fehlerpfad)
//   98  vom Nutzer abgebrochen
//   99  unbehandelter Fehler — und derselbe Code bei der Crash-Recovery beim
//       Daemon-Start (`orchestrator.mjs`), damit "abgebrochen" und "unerwartet"
//       nicht wie Erfolg aussehen.
import { CODE_EXITS, exitForCode } from './llm/status.mjs'

// Die HTTP-Codes kommen aus `llm/status.mjs` — keine zweite Zahlenwahrheit.
// Nur die Codes ohne HTTP-Status (Guard, Contract, Abbruch) stehen hier.
export const JOB_EXIT = Object.freeze({
  capacity: CODE_EXITS.no_key,
  badRequest: CODE_EXITS.bad_request,
  providerUnavailable: CODE_EXITS.provider_unavailable,
  authRejected: CODE_EXITS.key_rejected,
  contextOverflow: CODE_EXITS.context_overflow,
  routeExhausted: CODE_EXITS.no_pool_model,
  noResult: 88,
  contractInvalid: 95,
  blockedBeforeStart: 92,
  delegationLimit: 96,
  jobError: 97,
  cancelled: 98,
  unexpected: 99,
})

// Klassifikation an genau einer Stelle. Der Aufrufer soll nicht raten, welche
// error.code zu welchem Exit gehoert.
export function exitForError(error) {
  // Kein zweites Mapping: die Tabelle in `llm/status.mjs` ist der Besitzer,
  // hier wird nur gelesen. Vorher stand dieselbe Klassifikation zweimal im Baum
  // (HTTP → Code, Code → Exit) und lief auseinander.
  return exitForCode(error?.code)
}
