// Pflichtfaelle fuer den Lernpfad der einen Skill-Engine: XP und Level haengen
// an derselben Skill-ID wie Auswahl und Pruefung, nicht an einer Kopie.
import { test, eq, ok, notOk, throws } from '../helpers/harness.mjs'
import {
  SKILL_XP_BY_STATUS,
  SKILL_LEVEL_THRESHOLDS,
  levelForXp,
  roleLevelForXp,
  applySkillProgress,
  totalRoleXp,
} from '../../factory/skills/progression.mjs'

export const required = [
  'skills.progression.xp_complete',
  'skills.progression.xp_per_status',
  'skills.progression.unknown_status_rejected',
  'skills.progression.dedupe_skill_ids',
  'skills.progression.level_thresholds',
  'skills.progression.level_up_values',
  'skills.progression.role_level',
  'skills.progression.other_roles_kept',
  'skills.progression.existing_xp_accumulates',
  'skills.progression.skill_id_normalized',
  'skills.progression.invalid_input_rejected',
  'skills.progression.total_role_xp',
  'skills.progression.zero_xp_no_levelup',
  'skills.progression.input_not_mutated',
]

function captureError(fn) {
  try {
    fn()
  } catch (error) {
    return error
  }
  throw new Error('Testfall erwartete einen Fehler, keiner wurde geworfen')
}

test('skills.progression.xp_complete', () => {
  eq(SKILL_XP_BY_STATUS.complete, 10)
  const result = applySkillProgress({ role: 'editor', skillIds: ['output-contract'], status: 'complete' })
  eq(result.gains, [
    { role: 'editor', skillId: 'output-contract', xpGained: 10, xp: 10, levelBefore: 1, levelAfter: 1, leveledUp: false },
  ])
  eq(result.progress, [{ role: 'editor', skillId: 'output-contract', xp: 10, level: 1 }])
  eq(result.roleLevel, { before: 1, after: 1, leveledUp: false })
})

test('skills.progression.xp_per_status', () => {
  const expected = {
    complete: 10,
    complete_with_warnings: 6,
    partial: 2,
    blocked: 0,
    invalid_input: 0,
    invalid_output: 0,
    failed: 0,
  }
  eq({ ...SKILL_XP_BY_STATUS }, expected)
  for (const [status, xpGained] of Object.entries(expected)) {
    const result = applySkillProgress({ role: 'editor', skillIds: ['output-contract'], status })
    eq(result.gains[0].xpGained, xpGained, `Status ${status}`)
    eq(result.progress[0].xp, xpGained, `Status ${status} XP`)
  }
})

test('skills.progression.unknown_status_rejected', () => {
  for (const status of ['zauber', 'COMPLETE', '', undefined, null]) {
    const error = captureError(() => applySkillProgress({ role: 'editor', skillIds: ['output-contract'], status }))
    eq(error.name, 'SkillError')
    eq(error.code, 'status_unknown')
  }
})

test('skills.progression.dedupe_skill_ids', () => {
  const result = applySkillProgress({
    role: 'editor',
    skillIds: ['output-contract', 'output-contract', 'evidence-guard', 'output-contract'],
    status: 'complete',
  })
  eq(result.gains.map((gain) => [gain.skillId, gain.xpGained, gain.xp]), [
    ['output-contract', 10, 10],
    ['evidence-guard', 10, 10],
  ])
  eq(result.progress.length, 2)
  eq(totalRoleXp(result.progress, 'editor'), 20)
})

test('skills.progression.level_thresholds', () => {
  eq([...SKILL_LEVEL_THRESHOLDS], [0, 30, 80, 150, 250, 400])
  const cases = [[0, 1], [29, 1], [30, 2], [79, 2], [80, 3], [149, 3], [150, 4], [249, 4], [250, 5], [399, 5], [400, 6], [9000, 6]]
  for (const [xp, level] of cases) eq(levelForXp(xp), level, `xp=${xp}`)
  for (const bad of [-1, 1.5, '10', NaN, null]) {
    const error = captureError(() => levelForXp(bad))
    eq(error.code, 'xp_invalid')
  }
})

test('skills.progression.level_up_values', () => {
  const progress = [{ role: 'editor', skillId: 'output-contract', xp: 25, level: 1 }]
  const result = applySkillProgress({ role: 'editor', skillIds: ['output-contract'], status: 'complete', progress })
  eq(result.gains[0], {
    role: 'editor', skillId: 'output-contract', xpGained: 10, xp: 35, levelBefore: 1, levelAfter: 2, leveledUp: true,
  })
  eq(result.progress, [{ role: 'editor', skillId: 'output-contract', xp: 35, level: 2 }])
  eq(result.roleLevel, { before: 1, after: 1, leveledUp: false })
  const edge = applySkillProgress({
    role: 'editor', skillIds: ['output-contract'], status: 'complete',
    progress: [{ role: 'editor', skillId: 'output-contract', xp: 20, level: 1 }],
  })
  ok(edge.gains[0].leveledUp, 'xp 20 + 10 trifft die Schwelle 30 exakt')
  eq(edge.gains[0].levelAfter, 2)
})

test('skills.progression.role_level', () => {
  eq(roleLevelForXp(0), 1)
  eq(roleLevelForXp(99), 1)
  eq(roleLevelForXp(100), 2)
  eq(roleLevelForXp(199), 2)
  eq(roleLevelForXp(200), 3)
  for (const bad of [-5, 2.5, '100', NaN]) eq(captureError(() => roleLevelForXp(bad)).code, 'xp_invalid')
  const progress = [
    { role: 'editor', skillId: 'output-contract', xp: 45, level: 2 },
    { role: 'editor', skillId: 'paths-only', xp: 50, level: 2 },
    { role: 'crosscheck', skillId: 'output-contract', xp: 500, level: 6 },
  ]
  const result = applySkillProgress({ role: 'editor', skillIds: ['evidence-guard'], status: 'complete', progress })
  eq(result.roleLevel, { before: 1, after: 2, leveledUp: true })
  eq(totalRoleXp(result.progress, 'editor'), 105)
})

test('skills.progression.other_roles_kept', () => {
  const progress = [
    { role: 'crosscheck', skillId: 'output-contract', xp: 30, level: 2 },
    { role: 'editor', skillId: 'output-contract', xp: 10, level: 1 },
    { role: 'editor', skillId: 'paths-only', xp: 5, level: 1 },
  ]
  const result = applySkillProgress({ role: 'editor', skillIds: ['evidence-guard'], status: 'complete', progress })
  eq(result.progress, [
    { role: 'crosscheck', skillId: 'output-contract', xp: 30, level: 2 },
    { role: 'editor', skillId: 'evidence-guard', xp: 10, level: 1 },
    { role: 'editor', skillId: 'output-contract', xp: 10, level: 1 },
    { role: 'editor', skillId: 'paths-only', xp: 5, level: 1 },
  ])
  eq(result.gains.map((gain) => gain.skillId), ['evidence-guard'])
})

test('skills.progression.existing_xp_accumulates', () => {
  const progress = [{ role: 'editor', skillId: 'output-contract', xp: 12, level: 9 }]
  const result = applySkillProgress({ role: 'editor', skillIds: ['output-contract'], status: 'complete', progress })
  eq(result.gains[0].xp, 22)
  eq(result.gains[0].levelBefore, 1)
  eq(result.gains[0].levelAfter, 1)
  eq(result.gains[0].leveledUp, false)
  eq(result.progress, [{ role: 'editor', skillId: 'output-contract', xp: 22, level: 1 }])
})

test('skills.progression.skill_id_normalized', () => {
  const result = applySkillProgress({
    role: 'editor',
    skillIds: ['skill/output-contract.md', 'factory/skill/output-contract.md', 'evidence-guard'],
    status: 'complete',
  })
  eq(result.gains.map((gain) => gain.skillId), ['output-contract', 'evidence-guard'])
  for (const bad of ['', '../ausbruch', 'factory/skill/../../x.md', 42]) {
    const error = captureError(() => applySkillProgress({ role: 'editor', skillIds: [bad], status: 'complete' }))
    eq(error.name, 'SkillError')
    ok(String(error.code).startsWith('skill_id_'), `code=${error.code}`)
  }
})

test('skills.progression.invalid_input_rejected', () => {
  eq(captureError(() => applySkillProgress({ role: '', skillIds: [], status: 'complete' })).code, 'role_invalid')
  eq(captureError(() => applySkillProgress({ role: 'editor', skillIds: 'x', status: 'complete' })).code, 'skill_ids_invalid')
  eq(captureError(() => applySkillProgress({ role: 'editor', skillIds: ['x'], status: 'complete', progress: 'x' })).code, 'progress_invalid')
  for (const badEntry of [
    { role: 'editor', skillId: 'a', xp: -1 },
    { role: 'editor', skillId: 'a', xp: 1.5 },
    { role: 'editor', skillId: '', xp: 1 },
    { role: '', skillId: 'a', xp: 1 },
    null,
  ]) {
    const error = captureError(() => applySkillProgress({ role: 'editor', skillIds: ['a'], status: 'complete', progress: [badEntry] }))
    eq(error.code, 'progress_invalid')
  }
})

test('skills.progression.total_role_xp', () => {
  const progress = [
    { role: 'editor', skillId: 'a', xp: 10, level: 1 },
    { role: 'editor', skillId: 'b', xp: 20, level: 1 },
    { role: 'crosscheck', skillId: 'a', xp: 99, level: 2 },
  ]
  eq(totalRoleXp(progress, 'editor'), 30)
  eq(totalRoleXp(progress, 'crosscheck'), 99)
  eq(totalRoleXp(progress, 'gibt-es-nicht'), 0)
  eq(totalRoleXp([], 'editor'), 0)
  eq(totalRoleXp(undefined, 'editor'), 0)
  eq(captureError(() => totalRoleXp('x', 'editor')).code, 'progress_invalid')
})

test('skills.progression.zero_xp_no_levelup', () => {
  const progress = [{ role: 'editor', skillId: 'output-contract', xp: 30, level: 2 }]
  const result = applySkillProgress({ role: 'editor', skillIds: ['output-contract'], status: 'blocked', progress })
  eq(result.gains[0], {
    role: 'editor', skillId: 'output-contract', xpGained: 0, xp: 30, levelBefore: 2, levelAfter: 2, leveledUp: false,
  })
  eq(result.roleLevel, { before: 1, after: 1, leveledUp: false })
  eq(result.progress, progress)
  const noSkills = applySkillProgress({ role: 'editor', skillIds: [], status: 'complete', progress })
  eq(noSkills.gains, [])
  eq(noSkills.progress, [{ role: 'editor', skillId: 'output-contract', xp: 30, level: 2 }])
})

test('skills.progression.input_not_mutated', () => {
  const progress = [{ role: 'editor', skillId: 'output-contract', xp: 10, level: 1 }]
  const before = JSON.stringify(progress)
  const a = applySkillProgress({ role: 'editor', skillIds: ['output-contract'], status: 'complete', progress })
  eq(JSON.stringify(progress), before)
  notOk(a.progress === progress, 'Ergebnis teilt das Array nicht mit der Eingabe')
  const b = applySkillProgress({ role: 'editor', skillIds: ['output-contract'], status: 'complete', progress })
  eq(JSON.stringify(a), JSON.stringify(b))
})
