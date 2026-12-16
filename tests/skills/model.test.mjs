// Pflichtfaelle fuer das eine Skill-Modell: ID-Normalisierung, Quellen,
// Trigger, Validatoren und Fortschritt. Jeder Fehlerfall ist ein eigener Fall.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, throws, includes } from '../helpers/harness.mjs'
import {
  SKILL_SOURCES, SkillError, normalizeSkillId, normalizeSkill,
} from '../../factory/skills/model.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

export const required = [
  'skills.model.id_from_path', 'skills.model.id_daemon_folder', 'skills.model.id_uppercase_slug',
  'skills.model.id_empty_rejected', 'skills.model.id_traversal_rejected', 'skills.model.id_garbage_rejected',
  'skills.model.defaults', 'skills.model.source_rejected', 'skills.model.name_required',
  'skills.model.triggers_normalized', 'skills.model.validators_checked', 'skills.model.progression_checked',
  'skills.model.duplicate_free', 'skills.model.error_is_skill_error',
]

test('skills.model.id_from_path', () => {
  eq(normalizeSkillId('skill/paths-only.md'), 'paths-only')
  eq(normalizeSkillId('factory/skill/paths-only.md'), 'paths-only')
  eq(normalizeSkillId('paths-only.md'), 'paths-only')
  eq(normalizeSkillId('paths-only'), 'paths-only')
})

test('skills.model.id_daemon_folder', () => {
  eq(normalizeSkillId('factory/skill/factory-daemon/SKILL.md'), 'factory-daemon')
  eq(normalizeSkillId('factory-daemon/SKILL.md'), 'factory-daemon')
})

test('skills.model.id_uppercase_slug', () => {
  eq(normalizeSkillId(' Paths-Only.MD '), 'paths-only')
})

test('skills.model.id_empty_rejected', () => {
  throws(() => normalizeSkillId(''), /leer/i)
  throws(() => normalizeSkillId(null), /leer/i)
})

test('skills.model.id_traversal_rejected', () => {
  throws(() => normalizeSkillId('../../etc/passwd'), /ungueltig/i)
  throws(() => normalizeSkillId('/abs/path.md'), /ungueltig/i)
})

test('skills.model.id_garbage_rejected', () => {
  throws(() => normalizeSkillId('skill/!!!.md'), /ungueltig/i)
  throws(() => normalizeSkillId('skill/.md'), /leer|ungueltig/i)
})

test('skills.model.error_is_skill_error', () => {
  const error = throws(() => normalizeSkillId(''), /leer/i)
  ok(error instanceof SkillError, 'Fehler muss SkillError sein')
  eq(error.code, 'skill_id_empty')
})

test('skills.model.defaults', () => {
  const skill = normalizeSkill({ id: 'skill/demo.md', name: 'Demo', source: 'markdown' })
  eq(skill.id, 'demo')
  eq(skill.description, '')
  eq(skill.guidance, '')
  eq(skill.triggers, { roles: [], keywords: [], stages: [] })
  eq(skill.validators, [])
  eq(skill.steps, [])
  eq(skill.progression, { xp: 0, level: 1 })
  eq(SKILL_SOURCES, ['builtin', 'markdown', 'package', 'learned'])
})

test('skills.model.source_rejected', () => {
  throws(() => normalizeSkill({ id: 'demo', name: 'Demo', source: 'zauberei' }), /quelle|source/i)
  throws(() => normalizeSkill({ id: 'demo', name: 'Demo' }), /quelle|source/i)
})

test('skills.model.name_required', () => {
  throws(() => normalizeSkill({ id: 'demo', source: 'builtin' }), /name/i)
  throws(() => normalizeSkill({ id: 'demo', name: '   ', source: 'builtin' }), /name/i)
  throws(() => normalizeSkill(null), /objekt/i)
})

test('skills.model.triggers_normalized', () => {
  const skill = normalizeSkill({
    id: 'demo', name: 'Demo', source: 'builtin',
    triggers: { roles: [' Editor ', 'editor', 'Runner'], keywords: ['Diff', 'PATCH', 'diff'], stages: ['Implement', 'implement'] },
  })
  eq(skill.triggers.roles, ['editor', 'runner'])
  eq(skill.triggers.keywords, ['diff', 'patch'])
  eq(skill.triggers.stages, ['implement'])
})

test('skills.model.validators_checked', () => {
  const skill = normalizeSkill({
    id: 'demo', name: 'Demo', source: 'builtin',
    validators: [{ type: 'requires_fields', fields: ['summary'] }, { type: 'one_of', field: 'status', values: ['complete'] }],
  })
  eq(skill.validators.length, 2)
  eq(skill.validators[0].type, 'requires_fields')
  throws(() => normalizeSkill({ id: 'demo', name: 'Demo', source: 'builtin', validators: 'kaputt' }), /validators/i)
  throws(() => normalizeSkill({ id: 'demo', name: 'Demo', source: 'builtin', validators: [{}] }), /type/i)
})

test('skills.model.progression_checked', () => {
  const skill = normalizeSkill({ id: 'demo', name: 'Demo', source: 'learned', progression: { xp: 40, level: 2 } })
  eq(skill.progression, { xp: 40, level: 2 })
  throws(() => normalizeSkill({ id: 'demo', name: 'Demo', source: 'learned', progression: { xp: -1, level: 1 } }), /xp/i)
  throws(() => normalizeSkill({ id: 'demo', name: 'Demo', source: 'learned', progression: { xp: 1, level: 0 } }), /level/i)
})

test('skills.model.duplicate_free', () => {
  const skill = normalizeSkill({
    id: 'demo', name: 'Demo', source: 'builtin',
    steps: ['erst', 'dann'], triggers: { keywords: ['a'] },
  })
  eq(skill.steps, ['erst', 'dann'])
  includes(skill.triggers.keywords, 'a')
  throws(() => normalizeSkill({ id: 'demo', name: 'Demo', source: 'builtin', steps: 'kein-array' }), /steps/i)
})
