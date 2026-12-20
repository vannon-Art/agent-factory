// Begrenzte Wiederholung fuer Missionsstufen ohne verwertbaren Vertrag:
// Eine einzelne leere oder unparsebare Provider-Antwort darf eine laufende
// Mission nicht beenden. Die Stufe wird mit demselben Auftrag und Kontext
// wiederholt; erst nach Ausschoepfung der Versuche scheitert die Mission.
import { MISSION_STAGES } from './missions.mjs'

export const MISSION_RETRY_LIMIT = 3

function retryReason(outcome, result) {
  // Exit 95 (Vertrag/JSON/Rolle) ist terminal: kein blinder Folge-Call.
  if (outcome?.exit !== 90) return null
  if (result?.code !== 'provider_unavailable') return null
  if (result?.responseKind === 'empty') return 'empty_response'
  if (result?.responseKind === 'invalid_json') return 'invalid_response'
  return null
}

export function missionRetryDecision({ job, outcome, mission, result } = {}) {
  if (!mission || mission.state !== 'active' || !job?.stage) return null
  if (MISSION_STAGES[mission.stageIndex] !== job.stage) return null
  if (outcome?.state !== 'failed') return null
  const reason = retryReason(outcome, result)
  if (!reason) return null
  const generation = Number.isInteger(job.generation) && job.generation > 0 ? job.generation : 1
  if (generation >= MISSION_RETRY_LIMIT) return null
  return {
    retry: true,
    reason,
    attempt: generation + 1,
    maxAttempts: MISSION_RETRY_LIMIT,
  }
}

export function retryEventPayload(job, decision) {
  if (!decision?.retry) return { state: 'queued' }
  return {
    state: 'queued',
    retry: true,
    attempt: decision.attempt,
    maxAttempts: decision.maxAttempts,
    replacesJobId: job.id,
    reason: decision.reason,
  }
}
