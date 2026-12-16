// Missionen laufen in sieben festen Stufen. Die Stufe bestimmt die Rolle, das
// Ergebnis der laufenden Stufe entscheidet ueber Weitergehen, Blockieren oder
// Scheitern. Keine Freigabeschleuse, kein stiller Sprung ueber eine Stufe.
import { RuntimeError } from './errors.mjs'

export const MISSION_STAGES = Object.freeze([
  'plan', 'plan-review', 'implement', 'adversarial-review', 'harden', 'final-gate', 'push',
])

export const STAGE_ROLES = Object.freeze({
  plan: 'orchestrator',
  'plan-review': 'crosscheck',
  implement: 'editor',
  'adversarial-review': 'evil-twin',
  harden: 'test-agent',
  'final-gate': 'gate',
  push: 'publish',
})

const CONTINUE = new Set(['complete', 'complete_with_warnings'])
const HALT = new Set(['blocked', 'partial'])

export function isMissionStage(stage) {
  return MISSION_STAGES.includes(String(stage))
}

export function stageRole(stage) {
  const key = String(stage ?? '')
  if (!Object.prototype.hasOwnProperty.call(STAGE_ROLES, key)) {
    throw new RuntimeError('unknown_stage', `Unbekannte Mission-Stufe: ${String(stage)}`)
  }
  return STAGE_ROLES[key]
}

export function initialMission({ id, goal } = {}) {
  if (typeof id !== 'string' || !id.trim()) throw new RuntimeError('bad_request', 'Mission braucht eine id')
  if (typeof goal !== 'string' || !goal.trim()) throw new RuntimeError('bad_request', 'Mission braucht ein Ziel')
  return { id: id.trim(), goal: goal.trim(), stageIndex: 0, stage: MISSION_STAGES[0], state: 'active' }
}

export function advanceMission(mission, outcome = {}) {
  if (!mission || typeof mission !== 'object' || !isMissionStage(mission.stage)) {
    throw new RuntimeError('unknown_stage', `Unbekannte Mission-Stufe: ${String(mission?.stage)}`)
  }
  const state = String(outcome?.state ?? '')
  if (CONTINUE.has(state)) {
    const nextIndex = mission.stageIndex + 1
    if (nextIndex >= MISSION_STAGES.length) {
      return { ...mission, stageIndex: mission.stageIndex, stage: mission.stage, state: 'done' }
    }
    return { ...mission, stageIndex: nextIndex, stage: MISSION_STAGES[nextIndex], state: 'active' }
  }
  if (HALT.has(state)) return { ...mission, state: 'blocked' }
  if (state === 'failed') return { ...mission, state: 'failed' }
  return { ...mission }
}
