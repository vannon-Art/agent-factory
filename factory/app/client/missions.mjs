// Reine Missions-Logik der UI: Eingabe pruefen, Fehler ehrlich benennen,
// Start abwickeln und Anzeigehelfer. Kein DOM, kein React, keine erfundenen
// Daten; die Serverantwort bleibt die Wahrheit fuer Mission und Mission-ID.
import { workspaceErrorMessage } from './workspaces.mjs'
import { STAGE_NAMES } from './game-story.mjs'

export const MISSION_GOAL_MAX = 4000
export const MISSION_STAGES = Object.freeze([
  'plan', 'plan-review', 'implement', 'adversarial-review', 'harden', 'final-gate', 'push',
])

const STATE_LABELS = Object.freeze({
  active: 'aktiv',
  done: 'abgeschlossen',
  failed: 'gescheitert',
  blocked: 'blockiert',
})

const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')

// Grenze inklusive: 4000 Zeichen nach Trim sind gueltig, 4001 nicht.
export function validateMissionGoal(raw) {
  if (typeof raw !== 'string') {
    return { ok: false, code: 'goal_missing', error: 'Ziel fehlt: Bitte eine Aufgabe eingeben.' }
  }
  const goal = raw.trim()
  if (!goal) {
    return { ok: false, code: 'goal_missing', error: 'Ziel fehlt: Bitte eine Aufgabe eingeben.' }
  }
  if (goal.length > MISSION_GOAL_MAX) {
    return { ok: false, code: 'goal_too_long', error: `Ziel ist zu lang (max. ${MISSION_GOAL_MAX} Zeichen).` }
  }
  return { ok: true, goal }
}

function errorCode(error) {
  return error && typeof error === 'object' && typeof error.code === 'string' ? error.code.trim() : ''
}

function errorStatus(error) {
  return error && typeof error === 'object' && Number.isInteger(error.status) ? error.status : null
}

function errorText(error) {
  const raw = error && typeof error === 'object' ? error.message : typeof error === 'string' ? error : ''
  return cleanText(raw).slice(0, 300)
}

// Fehlermeldungen nennen Code und Status, behaupten nie einen Erfolg und
// geben niemals Header, Tokens oder Key-Werte wieder.
export function missionErrorMessage(error) {
  const code = errorCode(error)
  const status = errorStatus(error)
  const detail = errorText(error)
  if (code === 'unknown_workspace' || code.startsWith('workspace_') || code === 'workspaces_unavailable' || code === 'confirm_writable_required') {
    return workspaceErrorMessage(error)
  }
  if (code === 'invalid_response') {
    return 'Ungueltige Serverantwort (invalid_response): keine Mission-ID erhalten.'
  }
  if (code === 'unauthorized' || status === 401) {
    return 'Nicht autorisiert (401 unauthorized): Token fehlt oder ist ungueltig.'
  }
  if (code === 'bad_request' || status === 400) {
    return `Ungueltige Eingabe (400 bad_request): ${detail || 'Ziel pruefen.'}`
  }
  if (code === 'mission_exists' || (!code && status === 409)) {
    const rest = detail.replace(/^Mission existiert bereits\s*:?\s*/i, '').trim()
    return `Mission existiert bereits (409 mission_exists)${rest ? `: ${rest}` : '.'}`
  }
  if (code === 'payload_too_large' || status === 413) {
    return 'Eingabe zu gross (413 payload_too_large).'
  }
  if (status === 404) {
    return `Nicht gefunden (404 ${code || 'not_found'})${detail ? `: ${detail}` : '.'}`
  }
  if (status === 405) {
    return 'Methode nicht erlaubt (405 method_not_allowed).'
  }
  if (status >= 500 || code === 'internal_error' || code.startsWith('http_5')) {
    const shownStatus = status ?? 500
    const shownCode = code || 'internal_error'
    return `Serverfehler (${shownStatus} ${shownCode})${detail ? `: ${detail}` : '.'}`
  }
  if (!code && status === null) {
    return `Netzwerkfehler: ${detail || 'Server nicht erreichbar.'}`
  }
  const shownStatus = status === null ? 'unbekannt' : String(status)
  const shownCode = code || 'unbekannt'
  return `Fehler (${shownStatus} ${shownCode})${detail ? `: ${detail}` : '.'}`
}

// Startet nur mit gueltigem, getrimmtem Ziel; ungueltige Eingaben erreichen
// die API nicht. Eine Antwort ohne echte Mission-ID ist kein Erfolg.
export async function startMission(api, rawGoal, { workspace } = {}) {
  const check = validateMissionGoal(rawGoal)
  if (!check.ok) return { ok: false, code: check.code, error: check.error }
  const ws = typeof workspace === 'string' ? workspace.trim() : ''
  let out
  try {
    out = await api.createMission(ws ? { goal: check.goal, workspace: ws } : check.goal)
  } catch (error) {
    const code = errorCode(error) || 'unknown_error'
    const result = { ok: false, code, error: missionErrorMessage(error) }
    const status = errorStatus(error)
    if (status !== null) result.status = status
    return result
  }
  const mission = out && typeof out === 'object' ? out.mission : null
  const id = mission && typeof mission.id === 'string' ? mission.id.trim() : ''
  if (!id) {
    return {
      ok: false,
      code: 'invalid_response',
      error: missionErrorMessage({ code: 'invalid_response', status: 201 }),
    }
  }
  return { ok: true, mission, message: `Mission ${id} gestartet.` }
}

export function missionStateLabel(state) {
  const key = cleanText(state)
  return Object.prototype.hasOwnProperty.call(STATE_LABELS, key) ? STATE_LABELS[key] : 'unbekannt'
}

export function missionStageLabel(mission) {
  if (!mission || typeof mission !== 'object') return 'Etappe unbekannt'
  const index = mission.stageIndex
  if (!Number.isInteger(index) || index < 0 || index >= MISSION_STAGES.length) return 'Etappe unbekannt'
  const key = cleanText(mission.stage).toLowerCase()
  const stageName = STAGE_NAMES[key] || key || 'unbekannt'
  return `Etappe ${index + 1}/7 · ${stageName}`
}

// Loest jobIds gegen echte Jobs auf; unbekannte Jobs bleiben ehrlich leer.
export function missionJobRefs(mission, jobs = []) {
  const ids = mission && Array.isArray(mission.jobIds) ? mission.jobIds : []
  const byId = new Map()
  if (Array.isArray(jobs)) {
    for (const job of jobs) {
      if (!job || typeof job !== 'object') continue
      const id = cleanText(job.id)
      if (id) byId.set(id, job)
    }
  } else if (jobs && typeof jobs === 'object') {
    for (const [key, job] of Object.entries(jobs)) {
      if (!job || typeof job !== 'object') continue
      const id = cleanText(job.id) || cleanText(key)
      if (id) byId.set(id, job)
    }
  }
  const refs = []
  for (const raw of ids) {
    const id = cleanText(raw)
    if (!id) continue
    const job = byId.get(id)
    refs.push({
      id,
      role: job ? cleanText(job.role) || null : null,
      state: job ? cleanText(job.state) || null : null,
    })
  }
  return refs
}

export function missionCardModel(mission, jobs = []) {
  const source = mission && typeof mission === 'object' ? mission : {}
  return {
    id: cleanText(source.id),
    goal: cleanText(source.goal),
    state: cleanText(source.state) || 'unbekannt',
    stateLabel: missionStateLabel(source.state),
    stageIndex: Number.isInteger(source.stageIndex) ? source.stageIndex : null,
    stage: cleanText(source.stage) || null,
    stageLabel: missionStageLabel(source),
    jobRefs: missionJobRefs(source, jobs),
  }
}
