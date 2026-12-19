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

const STAGE_INSTRUCTIONS = Object.freeze({
  plan: 'Stufe plan: Zerlege den Auftrag in pruefbare Schritte und lege Scope sowie Abnahme fest.',
  'plan-review': 'Stufe plan-review: Pruefe den vorherigen Plan (nicht die Umsetzung) auf Vollstaendigkeit, Widersprueche und pruefbare Abnahme. Die Umsetzung folgt erst danach.',
  implement: 'Stufe implement: Setze den Plan um. Aendere nur die noetigen Dateien und belege die Aenderung.',
  'adversarial-review': 'Stufe adversarial-review: Greife die Umsetzung und ihre Annahmen an. Pruefe die tatsaechlich geaenderten Dateien.',
  harden: 'Stufe harden: Pruefe Tests und Belege auf Deckung und Luecken; repariere nichts.',
  'final-gate': 'Stufe final-gate: Endabnahme anhand der vorhandenen Belege; keine Reparatur.',
  push: 'Stufe push: Stelle das Deliverable-Dossier aus den vorhandenen Belegen zusammen; kein Git-Push.',
})

// Vertragsfelder koennen aus Modellantworten auch Objekte sein; sie werden
// hier lesbar als Text ausgegeben statt als "[object Object]".
const textOf = (value) => {
  if (typeof value === 'string') return value.trim()
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') {
    try { return JSON.stringify(value) } catch { return '' }
  }
  return String(value)
}

function historyContext(history) {
  const lines = []
  for (const job of Array.isArray(history) ? history : []) {
    const contract = job?.result?.contract
    if (!contract) continue
    const parts = [`${job.stage || job.role} (${job.role}): ${textOf(contract.summary)}`]
    const scope = textOf(contract.scope)
    if (scope) parts.push(`Scope: ${scope}`)
    const acceptance = textOf(contract.acceptance)
    if (acceptance) parts.push(`Abnahme: ${acceptance}`)
    if (Array.isArray(contract.findings) && contract.findings.length > 0) {
      const findings = contract.findings.map((entry) => {
        const correction = textOf(entry?.required_correction)
        return [textOf(entry?.severity), textOf(entry?.problem), correction && `Korrektur: ${correction}`].filter(Boolean).join(' - ')
      })
      parts.push(`Findings: ${findings.filter(Boolean).join('; ')}`)
    }
    if (Array.isArray(contract.evidence) && contract.evidence.length > 0) {
      const evidence = contract.evidence.slice(0, 2).map((entry) => (typeof entry === 'string' ? entry : JSON.stringify(entry)))
      parts.push(`Belege: ${evidence.join('; ')}`)
    }
    lines.push(parts.join(' | ').slice(0, 500))
  }
  return lines.join('\n')
}

// Jede Stufe bekommt Auftrag, Stufenauftrag und die Ergebnisse der frueheren
// Stufen. So prueft plan-review den Plan und nicht eine noch fehlende Umsetzung.
export function stageGoal(mission, stage, history = []) {
  const base = String(mission?.goal || '').trim()
  const instruction = STAGE_INSTRUCTIONS[stage] || ''
  const context = historyContext(history)
  return [base, instruction, context ? `Bisherige Stufen:\n${context}` : ''].filter(Boolean).join('\n\n')
}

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
  if (state === 'failed') return { ...mission, state: 'failed' }
  if (outcome?.verdict === 'block') return { ...mission, state: 'blocked' }
  if (CONTINUE.has(state)) {
    const nextIndex = mission.stageIndex + 1
    if (nextIndex >= MISSION_STAGES.length) {
      return { ...mission, stageIndex: mission.stageIndex, stage: mission.stage, state: 'done' }
    }
    return { ...mission, stageIndex: nextIndex, stage: MISSION_STAGES[nextIndex], state: 'active' }
  }
  if (HALT.has(state)) return { ...mission, state: 'blocked' }
  return { ...mission }
}
