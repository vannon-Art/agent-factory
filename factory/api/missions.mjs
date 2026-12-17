// Missions-Endpunkt-Helfer: Eingabe pruefen, ehrliche Mission-View bauen und
// Runtime-Fehler auf HTTP-Codes abbilden. Keine erfundenen Felder, keine
// stillen Defaults und keine Eingabewerte in Fehlermeldungen.
import { HttpError } from './http.mjs'
import { MISSION_STAGES } from '../runtime/missions.mjs'

export const MISSION_GOAL_MAX = 4000

// goal ist Pflicht; workspace ist optional (nicht-leerer Text). Unbekannte
// Felder werden nicht still ignoriert.
export function parseMissionInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'JSON-Objekt erwartet', 'bad_request')
  }
  for (const key of Object.keys(body)) {
    if (key !== 'goal' && key !== 'workspace') {
      throw new HttpError(400, `unbekanntes Feld: ${key}`, 'bad_request')
    }
  }
  const raw = body.goal
  if (raw === undefined || raw === null) throw new HttpError(400, 'goal fehlt', 'bad_request')
  if (typeof raw !== 'string') {
    throw new HttpError(400, 'goal muss ein nicht-leerer Text sein', 'bad_request')
  }
  const goal = raw.trim()
  if (!goal) throw new HttpError(400, 'goal fehlt', 'bad_request')
  if (goal.length > MISSION_GOAL_MAX) {
    throw new HttpError(400, `goal ist zu lang (max ${MISSION_GOAL_MAX} Zeichen)`, 'bad_request')
  }
  const input = { goal }
  if (body.workspace !== undefined) {
    if (typeof body.workspace !== 'string' || !body.workspace.trim()) {
      throw new HttpError(400, 'workspace muss ein nicht-leerer Text sein', 'bad_request')
    }
    input.workspace = body.workspace.trim()
  }
  return input
}

// View ergaenzt Stufe und Job-Verknuepfung aus echten Store-Daten; die
// gespeicherte Mission selbst bleibt unveraendert.
export function missionView(mission, jobs = []) {
  if (!mission || typeof mission !== 'object') return null
  const list = Array.isArray(jobs) ? jobs : []
  const jobIds = list
    .filter((job) => job && job.missionId === mission.id)
    .map((job) => job.id)
  return {
    id: mission.id,
    goal: mission.goal,
    stageIndex: mission.stageIndex,
    stage: MISSION_STAGES[mission.stageIndex] ?? null,
    state: mission.state,
    jobIds,
    createdAt: mission.createdAt,
    updatedAt: mission.updatedAt,
  }
}

export function missionsView(missions, jobs = []) {
  const list = Array.isArray(missions) ? missions : []
  return list.map((mission) => missionView(mission, jobs)).filter(Boolean)
}

// mission_exists ist die einzige Mission-Kollision; alles andere bleibt beim
// bestehenden Runtime-Fehler-Mapping.
export function missionErrorToHttp(error) {
  if (error?.code === 'mission_exists') {
    return new HttpError(409, String(error?.message || 'Mission existiert bereits'), 'mission_exists')
  }
  return null
}
