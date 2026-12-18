// Pflichtfaelle fuer die sieben Missionsstufen: feste Reihenfolge, Rollen je
// Stufe, Weitergehen nur bei gueltigem Ergebnis, Stoppen bei Blockade/Fehler.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, throws } from '../helpers/harness.mjs'
import {
  MISSION_STAGES, STAGE_ROLES, advanceMission, initialMission, isMissionStage, stageGoal, stageRole,
} from '../../factory/runtime/missions.mjs'

export const required = [
  'runtime.missions.stages_fixed',
  'runtime.missions.stage_roles_exist',
  'runtime.missions.unknown_stage',
  'runtime.missions.initial',
  'runtime.missions.initial_invalid',
  'runtime.missions.advance_full_chain',
  'runtime.missions.last_stage_done',
  'runtime.missions.warnings_advance',
  'runtime.missions.blocked_and_partial_halt',
  'runtime.missions.failed_halts',
  'runtime.missions.unknown_outcome_noop',
  'runtime.missions.verdict_block_halts',
  'runtime.missions.stage_goal_context',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

test('runtime.missions.stages_fixed', () => {
  eq(MISSION_STAGES, ['plan', 'plan-review', 'implement', 'adversarial-review', 'harden', 'final-gate', 'push'])
  ok(Object.isFrozen(MISSION_STAGES))
  ok(isMissionStage('implement'))
  notOk(isMissionStage('irgendwas'))
})

test('runtime.missions.stage_roles_exist', () => {
  for (const stage of MISSION_STAGES) {
    const role = stageRole(stage)
    eq(STAGE_ROLES[stage], role)
    ok(fs.existsSync(path.join(ROOT, 'factory/roles', `${role}.txt`)), `Rollendatei fuer ${role} fehlt`)
  }
})

test('runtime.missions.unknown_stage', () => {
  eq(throws(() => stageRole('quatsch'), /Unbekannte Mission-Stufe/).code, 'unknown_stage')
  eq(throws(() => advanceMission({ stage: 'quatsch', stageIndex: 0 }, { state: 'complete' }), /Unbekannte/).code, 'unknown_stage')
  eq(throws(() => advanceMission(null, { state: 'complete' }), /Unbekannte/).code, 'unknown_stage')
})

test('runtime.missions.initial', () => {
  const mission = initialMission({ id: 'm1', goal: '  Projekt bauen  ' })
  eq(mission, { id: 'm1', goal: 'Projekt bauen', stageIndex: 0, stage: 'plan', state: 'active' })
})

test('runtime.missions.initial_invalid', () => {
  eq(throws(() => initialMission({ id: '', goal: 'x' }), /id/).code, 'bad_request')
  eq(throws(() => initialMission({ id: 'm1', goal: '   ' }), /Ziel/).code, 'bad_request')
})

test('runtime.missions.advance_full_chain', () => {
  let mission = initialMission({ id: 'm1', goal: 'bauen' })
  const seen = [mission.stage]
  for (let step = 1; step < MISSION_STAGES.length; step += 1) {
    mission = advanceMission(mission, { state: 'complete' })
    eq(mission.stageIndex, step)
    eq(mission.stage, MISSION_STAGES[step])
    eq(mission.state, 'active')
    seen.push(mission.stage)
  }
  eq(seen, [...MISSION_STAGES])
})

test('runtime.missions.last_stage_done', () => {
  const last = { id: 'm1', goal: 'bauen', stageIndex: 6, stage: 'push', state: 'active' }
  const done = advanceMission(last, { state: 'complete' })
  eq(done, { id: 'm1', goal: 'bauen', stageIndex: 6, stage: 'push', state: 'done' })
})

test('runtime.missions.warnings_advance', () => {
  const mission = initialMission({ id: 'm1', goal: 'bauen' })
  const next = advanceMission(mission, { state: 'complete_with_warnings' })
  eq(next.stage, 'plan-review')
  eq(next.stageIndex, 1)
  eq(next.state, 'active')
})

test('runtime.missions.blocked_and_partial_halt', () => {
  const mission = { id: 'm1', goal: 'bauen', stageIndex: 2, stage: 'implement', state: 'active' }
  eq(advanceMission(mission, { state: 'blocked' }), { ...mission, state: 'blocked' })
  eq(advanceMission(mission, { state: 'partial' }), { ...mission, state: 'blocked' })
})

test('runtime.missions.failed_halts', () => {
  const mission = { id: 'm1', goal: 'bauen', stageIndex: 2, stage: 'implement', state: 'active' }
  eq(advanceMission(mission, { state: 'failed' }), { ...mission, state: 'failed' })
})

test('runtime.missions.unknown_outcome_noop', () => {
  const mission = { id: 'm1', goal: 'bauen', stageIndex: 1, stage: 'plan-review', state: 'active' }
  eq(advanceMission(mission, { state: 'running' }), mission)
  eq(advanceMission(mission, {}), mission)
})

test('runtime.missions.verdict_block_halts', () => {
  const mission = { id: 'm1', goal: 'bauen', stageIndex: 1, stage: 'plan-review', state: 'active' }
  eq(advanceMission(mission, { state: 'complete', verdict: 'block' }), { ...mission, state: 'blocked' })
  eq(advanceMission(mission, { state: 'complete', verdict: 'pass' }).stage, 'implement')
})

test('runtime.missions.stage_goal_context', () => {
  const mission = { id: 'm1', goal: 'Feature bauen.' }
  const history = [{
    stage: 'plan', role: 'orchestrator',
    result: { contract: {
      summary: 'Plan steht.', scope: 'Nur src/a.mjs.', acceptance: 'Tests gruen.',
      evidence: ['src/a.mjs:1', { file: 'tests/a.test.mjs', line: 2 }],
      findings: [{ severity: 'wichtig', problem: 'Fehlerklasse fehlt.', required_correction: 'Error festlegen.' }],
    } },
  }]
  const review = stageGoal(mission, 'plan-review', history)
  ok(review.includes('Stufe plan-review'))
  ok(review.includes('Scope: Nur src/a.mjs.'))
  ok(review.includes('Abnahme: Tests gruen.'))
  ok(review.includes('Belege: src/a.mjs:1; {"file":"tests/a.test.mjs","line":2}'))
  ok(review.includes('Korrektur: Error festlegen.'))
  ok(stageGoal(mission, 'implement', history).includes('Stufe implement'))
  eq(stageGoal(mission, 'plan'), 'Feature bauen.\n\nStufe plan: Zerlege den Auftrag in pruefbare Schritte und lege Scope sowie Abnahme fest.')
})
