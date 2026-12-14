// turn.mjs — aus relation.mjs gezogen (Basis 4776aa5).
// Bloecke sind zeilengleich verschoben; nur Importe und Exportliste sind neu.

import { get } from '../db.mjs'
import { ERROR_CLASSES, classifyFindingError, clean, memoryWorthy, parseJson } from './base.mjs'
import { recordRelationEvidence } from './evidence.mjs'
import { escalationForFocus, requestedChecksFor, updateAgentContextState } from './focus.mjs'
import { refreshRivalry } from './rivalry.mjs'

function lessonFromContract(contract, contractError = '') {
  if (contractError) return memoryWorthy(`Contract-Fehler: ${clean(contractError, 120)}`)
  const findings = Array.isArray(contract?.findings) ? contract.findings : []
  const first = findings[0]
  if (first) {
    const label = ERROR_CLASSES[classifyFindingError(first)].label
    const detail = first.problem || first.title || first.message || first.type || 'Befund'
    return memoryWorthy(`${label}: ${clean(detail, 110)}`)
  }
  const issues = Array.isArray(contract?.board?.knownIssues) ? contract.board.knownIssues : []
  if (issues.length) return memoryWorthy(`Offen: ${clean(issues[0], 110)}`)
  return ''
}

/**
 * Nach dem vollen Turn: Evidenz aus den Findings, Kontext fortschreiben,
 * Fokus/Marker aktualisieren und die Rivalitaet der Rolle neu messen. Der Aufruf
 * ist idempotent, weil Evidenz und Telemetrie ueber ihre Schluessel dedupliziert
 * werden. Fehler hier duerfen den Job nicht kippen; der Aufrufer faengt sie.
 */
export function finalizeTurn({ job = {}, agent = null, contract = null, contractError = '', status = '' } = {}) {
  const role = String(job.role || agent?.role || '')
  const actorId = job.guildIdentityId || job.guild_identity_id || job.agent_id || agent?.id || null
  if (!actorId) return null
  const current = get('SELECT * FROM agent_context_state WHERE actor_id = ?', actorId)
  const lastJobId = String(parseJson(current?.context_state, {}).lastJobId || '')
  // Ein wiederholter Finalize fuer dieselbe Job-ID darf Turns, Summary und
  // Evidenz nicht ein zweites Mal schreiben. Der Guard sitzt vor der Arbeit.
  if (job.id && lastJobId && lastJobId === String(job.id)) {
    const focus = Number(current?.focus) || 0
    return {
      actorId,
      role: role || current?.role || '',
      focus,
      escalation: escalationForFocus(focus),
      requestedChecks: requestedChecksFor(escalationForFocus(focus)),
      evidence: 0,
      rivalry: null,
      alreadyFinalized: true,
    }
  }
  const evidence = recordRelationEvidence({ job, agent, contract })
  const summary = memoryWorthy(contract?.summary || status || job.status || job.state || 'Turn abgeschlossen')
  updateAgentContextState(actorId, {
    role,
    summary,
    lesson: lessonFromContract(contract, contractError),
    context: {
      lastJobId: String(job.id || ''),
      lastStatus: String(status || job.state || ''),
      lastContractError: clean(contractError, 160),
    },
    bumpTurns: true,
  })
  const rivalry = role ? refreshRivalry(role) : null
  const state = get('SELECT * FROM agent_context_state WHERE actor_id = ?', actorId)
  const focus = Number(state?.focus) || 0
  return {
    actorId,
    role,
    focus,
    escalation: escalationForFocus(focus),
    requestedChecks: requestedChecksFor(escalationForFocus(focus)),
    evidence: evidence?.recorded?.length || 0,
    rivalry: rivalry ? { a: rivalry.a, b: rivalry.b, rounds: rivalry.rounds } : null,
  }
}
