// Ein Eskalationsfall ist nur dann ein Fall, wenn jemand ihn traegt.
// Diese Regel ist rein: keine DB, kein Event, kein Board. Der Schreiber
// (`lib/escalations.mjs`) und der Block-Marker rufen dieselbe Pruefung.
//
// Ohne Owner waere die Eskalation ein Tagebucheintrag; ohne naechste Aktion
// wuesste der Owner nicht, was zu tun ist. Beides ist Pflicht, nicht Deko.

const SEVERITIES = new Set(['low', 'normal', 'high', 'critical'])

export function escalationProblem({ cause, evidence, owner, nextAction, severity } = {}) {
  if (!String(cause || '').trim()) return 'cause'
  // Evidenz ist Pflicht: "jemand sollte mal" ist keine Eskalation, sondern ein
  // Wunsch. Ohne Beleg kann der Owner nicht entscheiden.
  if (!String(evidence || '').trim()) return 'evidence'
  if (!String(owner || '').trim()) return 'owner'
  if (!String(nextAction || '').trim()) return 'next_action'
  if (severity !== undefined && severity !== null && severity !== '' && !SEVERITIES.has(String(severity))) {
    return 'severity'
  }
  return null
}

export function escalationSeverity(value) {
  const severity = String(value || 'normal')
  return SEVERITIES.has(severity) ? severity : 'normal'
}

// Der Standard-Owner eines Missionsblocks ist der Orchestrator: er hat den
// Baum gebaut und kann ihn neu planen. Der Nutzer wird nur bei echten
// Richtungsentscheidungen gefragt, nicht fuer jeden fehlgeschlagenen Job.
export const DEFAULT_OWNER = 'orchestrator'
