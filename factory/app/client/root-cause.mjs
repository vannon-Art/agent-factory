// Root-Cause-Karte: genau eine angepinnte Ursachenkarte fuer den neuesten
// echten Blocker (failed/blocked). Grund und Aktion stammen aus echten
// Ergebnisdaten; unbekannte Codes bleiben beim ehrlichen Rohtext.
import { roleName } from '../cast.mjs'
import { storyStateLabel } from './game-story.mjs'
import { missionStageLabel } from './missions.mjs'
import { errorTextOf, mobForJob } from './mob-pool.mjs'

const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const DEFAULT_ACTION = 'Ursache pruefen und den Auftrag erneut senden'

export const ROOT_CAUSE_ACTIONS = Object.freeze({
  contract_invalid: 'Ergebnisvertrag pruefen und den Auftrag erneut senden',
  delivery_failed: 'Geaenderte Dateien pruefen und die Lieferung neu erzeugen',
  loop_guard: 'Auftrag enger fassen und mit kleinerem Scope neu starten',
  no_key: 'Schluessel fuer den Anbieter pruefen',
  key_rejected: 'Schluessel fuer den Anbieter pruefen',
  provider_unavailable: 'Anderen Anbieter oder ein anderes Modell waehlen',
  unknown_role: 'Rolle pruefen oder eine bekannte Rolle waehlen',
  runtime_error: 'Fehlertext pruefen und den Lauf mit korrigiertem Auftrag erneut senden',
})

export function rootCauseAction(code) {
  const key = clean(code).toLowerCase()
  if (key === 'blocked') return 'Antwort oder Freigabe geben, damit der Lauf weitergeht'
  if (key && ROOT_CAUSE_ACTIONS[key]) return ROOT_CAUSE_ACTIONS[key]
  return DEFAULT_ACTION
}

function rankBlocker(job) {
  return clean(job?.state) === 'failed' ? 0 : 1
}

export function rootCauseFor({ jobs = [], missions = [] } = {}) {
  const list = Array.isArray(jobs) ? jobs.filter(isRecord) : []
  // Ein abgelöster Lauf (neuere Wiederholung existiert) ist keine aktuelle
  // Stoerung mehr: alte Fehler duerfen neue Laeufe nicht als blockiert zeigen.
  const replacedIds = new Set(list.map((j) => clean(j.replacesJobId)).filter(Boolean))
  const blockers = list.filter((job) => (clean(job.state) === 'failed' || clean(job.state) === 'blocked') && !replacedIds.has(clean(job.id)))
  if (blockers.length === 0) return null
  const sorted = blockers.slice().sort((a, b) => {
    const time = (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0)
    if (time) return time
    return rankBlocker(a) - rankBlocker(b) || (clean(a.id) < clean(b.id) ? -1 : clean(a.id) > clean(b.id) ? 1 : 0)
  })
  const job = sorted[0]
  const blockerAt = Number.isFinite(job.updatedAt) ? job.updatedAt : 0
  const latestSuccessAt = list
    .filter((entry) => (clean(entry.state) === 'complete' || clean(entry.state) === 'complete_with_warnings') && Number.isFinite(entry.updatedAt))
    .reduce((max, entry) => Math.max(max, entry.updatedAt), -Infinity)
  if (latestSuccessAt > blockerAt) return null
  const result = isRecord(job.result) ? job.result : {}
  const state = clean(job.state)
  const code = clean(result.code) || state
  const reason = errorTextOf(job) || state
  const steps = Number.isInteger(result.steps) && result.steps > 0 ? result.steps : null
  const missionId = clean(job.missionId)
  const mission = (Array.isArray(missions) ? missions : [])
    .find((entry) => isRecord(entry) && clean(entry.id) === missionId) || null
  const where = mission
    ? `${clean(mission.goal) || clean(mission.id)} · ${missionStageLabel(mission)}`
    : `Job ${clean(job.id)}`
  const mob = mobForJob(job)
  const role = clean(job.role)
  return {
    jobId: clean(job.id),
    role,
    roleLabel: role ? roleName(role) : 'Werkstatt',
    goal: clean(job.goal) || 'Ohne Auftrag',
    state,
    stateLabel: storyStateLabel(state),
    code,
    reason,
    steps,
    when: Number.isFinite(job.updatedAt) && job.updatedAt > 0 ? new Date(job.updatedAt).toISOString() : null,
    isRetry: Boolean(clean(job.replacesJobId)) || result.retry === true || (Number.isInteger(result.attempt) && result.attempt > 1),
    attempt: Number.isInteger(result.attempt) && result.attempt > 0 ? result.attempt : null,
    where,
    missionId: mission ? clean(mission.id) : null,
    action: rootCauseAction(code),
    glyph: mob?.glyph || null,
    mobName: mob?.name || null,
  }
}
