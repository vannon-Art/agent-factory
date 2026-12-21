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

// Zaehlt die Versuche desselben Auftrags (Rolle, Stufe, Mission und Ziel) in
// der Kette. Reparatur- und Nachpruef-Generationen duerfen das Retry-Budget
// einer Missionsstufe nicht aufbrauchen.
function attemptCount(job, jobs) {
  const list = Array.isArray(jobs) ? jobs : []
  const byId = new Map(list.filter((entry) => entry && entry.id).map((entry) => [entry.id, entry]))
  const goal = String(job?.goal ?? '')
  const same = (entry) => String(entry?.role ?? '') === String(job.role ?? '')
    && String(entry?.stage ?? '') === String(job.stage ?? '')
    && String(entry?.missionId ?? '') === String(job.missionId ?? '')
    && String(entry?.goal ?? '') === goal
  let count = 0
  let cursor = job
  const seen = new Set()
  while (cursor && !seen.has(cursor.id) && count < 100) {
    seen.add(cursor.id)
    if (same(cursor)) count += 1
    cursor = cursor.replacesJobId ? byId.get(cursor.replacesJobId) : null
  }
  return count
}

export function missionRetryDecision({ job, outcome, mission, result, jobs = [] } = {}) {
  if (!mission || mission.state !== 'active' || !job?.stage) return null
  if (MISSION_STAGES[mission.stageIndex] !== job.stage) return null
  if (outcome?.state !== 'failed') return null
  const reason = retryReason(outcome, result)
  if (!reason) return null
  const attempts = attemptCount(job, jobs)
  if (attempts >= MISSION_RETRY_LIMIT) return null
  return {
    retry: true,
    reason,
    attempt: attempts + 1,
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
