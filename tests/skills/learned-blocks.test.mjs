// Pflichtfaelle fuer gelernte Skill-Bausteine: getrennte Bausteine werden zu
// normalisierten Skills der EINEN Engine kombiniert, Duplikate sind Fehler,
// Auswahl und Reload nutzen die gelernten Skills.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, throws, includes } from '../helpers/harness.mjs'
import { composeLearnedSkills } from '../../factory/skills/blocks.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { loadLibrary } from '../../factory/skills/loader.mjs'
import { normalizeSkill } from '../../factory/skills/model.mjs'
import {
  normalizePromptBlockDraft,
  normalizeSkillBlockDraft,
  normalizeIntentDraft,
} from '../../factory/evolution/blocks.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const LIBRARY = path.join(ROOT, 'factory/skill')
const ROLES = path.join(ROOT, 'factory/roles')

export const required = [
  'skills.learned.compose_groups_and_orders',
  'skills.learned.compose_filters_inactive',
  'skills.learned.compose_invalid_throws',
  'skills.learned.loader_merges_and_rejects_duplicate',
  'skills.learned.engine_select_learned_by_role_stage',
  'skills.learned.engine_learned_duplicate_rejected',
  'skills.learned.engine_reload_uses_provider',
  'skills.learned.draft_normalizers',
  'skills.learned.draft_role_repaired',
]

const rawBlock = (over = {}) => ({
  id: 'b-1', skillId: 'learned-fokus', title: 'Fokus', body: 'Erst lesen.', roles: ['Editor'], stages: ['implement'], weight: 1, status: 'active', ...over,
})

test('skills.learned.compose_groups_and_orders', () => {
  const skills = composeLearnedSkills([
    rawBlock({ id: 'b-1', title: 'Fokus', body: 'Erst lesen.', weight: 1 }),
    rawBlock({ id: 'b-2', title: 'Pruefen', body: 'Dann pruefen.', stages: ['review'], weight: 3 }),
    rawBlock({ id: 'b-3', title: 'Alt', body: 'weg', weight: 9, status: 'retired' }),
    rawBlock({ id: 'b-4', skillId: 'learned-zwei', title: 'Zwei', body: 'Zweiter Skill.', roles: [], stages: [], weight: 1 }),
  ])
  eq(skills.map((entry) => entry.id), ['learned-fokus', 'learned-zwei'])
  const first = skills[0]
  eq(first.source, 'learned')
  eq(first.name, 'Pruefen')
  includes(first.description, 'Gelernte Bausteine: Pruefen, Fokus')
  eq(first.guidance, '### Pruefen\nDann pruefen.\n\n### Fokus\nErst lesen.')
  eq(first.triggers.roles, ['editor'])
  eq(first.triggers.stages, ['implement', 'review'])
  eq(first.triggers.keywords, [])
  eq(first.validators, [])
  eq(first.steps, [])
  eq(skills[1].guidance, '### Zwei\nZweiter Skill.')
})

test('skills.learned.compose_filters_inactive', () => {
  eq(composeLearnedSkills([]), [])
  eq(composeLearnedSkills([rawBlock({ status: 'retired' })]), [])
  const active = composeLearnedSkills([rawBlock({ status: undefined })])
  eq(active.length, 1)
})

test('skills.learned.compose_invalid_throws', () => {
  throws(() => composeLearnedSkills('kein-array'), /Array/i)
  throws(() => composeLearnedSkills([null]), /Objekt/i)
  throws(() => composeLearnedSkills([rawBlock({ skillId: 'Ungueltig!' })]), /Skill-ID/i)
  throws(() => composeLearnedSkills([rawBlock({ title: '' })]), /Titel/i)
  throws(() => composeLearnedSkills([rawBlock({ body: '   ' })]), /Inhalt|body/i)
  throws(() => composeLearnedSkills([rawBlock({ weight: 0 })]), /Gewicht|weight/i)
  throws(() => composeLearnedSkills([rawBlock({ roles: 'editor' })]), /roles/i)
})

test('skills.learned.loader_merges_and_rejects_duplicate', () => {
  const learned = composeLearnedSkills([rawBlock({ skillId: 'learned-fokus', roles: ['editor'], stages: ['implement'] })])
  const registry = loadLibrary({ libraryDir: LIBRARY, rolesDir: ROLES, builtins: [], learned })
  includes(registry.list().map((entry) => entry.id), 'learned-fokus')
  eq(registry.resolve('learned-fokus').source, 'learned')
  const duplicate = normalizeSkill({ id: 'output-contract', name: 'Doppelt', source: 'learned' })
  const error = throws(() => loadLibrary({ libraryDir: LIBRARY, rolesDir: ROLES, builtins: [], learned: [duplicate] }))
  eq(error.code, 'skill_duplicate')
  const error2 = throws(() => loadLibrary({ libraryDir: LIBRARY, rolesDir: ROLES, builtins: [], learned: [learned[0], learned[0]] }))
  eq(error2.code, 'skill_duplicate')
})

test('skills.learned.engine_select_learned_by_role_stage', () => {
  const learned = composeLearnedSkills([rawBlock({ skillId: 'learned-fokus', roles: ['editor'], stages: ['implement'] })])
  const engine = createSkillEngine({ libraryDir: LIBRARY, rolesDir: ROLES, builtins: [], learnedSkills: learned })
  const picked = engine.select({ role: 'editor', stage: 'implement' })
  includes(picked.map((entry) => entry.id), 'learned-fokus')
  const entry = picked.find((item) => item.id === 'learned-fokus')
  eq(entry.match.score, 5)
  includes(entry.match.reasons, 'role:editor')
  includes(entry.match.reasons, 'stage:implement')
  const none = engine.select({ role: 'runner', stage: 'plan' })
  ok(!none.some((item) => item.id === 'learned-fokus'))
  const plain = createSkillEngine({ libraryDir: LIBRARY, rolesDir: ROLES, builtins: [] })
  const viaOption = plain.select({ role: 'editor', stage: 'implement' }, { learned })
  includes(viaOption.map((item) => item.id), 'learned-fokus')
})

test('skills.learned.engine_learned_duplicate_rejected', () => {
  const duplicate = normalizeSkill({ id: 'output-contract', name: 'Doppelt', source: 'learned' })
  const error = throws(() => createSkillEngine({ libraryDir: LIBRARY, rolesDir: ROLES, builtins: [], learnedSkills: [duplicate] }))
  eq(error.code, 'skill_duplicate')
  const engine = createSkillEngine({ libraryDir: LIBRARY, rolesDir: ROLES, builtins: [] })
  const error2 = throws(() => engine.select({ role: 'editor' }, { learned: [duplicate] }))
  eq(error2.code, 'skill_duplicate')
})

test('skills.learned.engine_reload_uses_provider', () => {
  let current = []
  const engine = createSkillEngine({ libraryDir: LIBRARY, rolesDir: ROLES, builtins: [], learnedSkills: () => current })
  ok(!engine.list().some((entry) => entry.id === 'learned-fokus'))
  current = composeLearnedSkills([rawBlock({ skillId: 'learned-fokus', roles: ['editor'], stages: ['implement'] })])
  engine.reload()
  includes(engine.list().map((entry) => entry.id), 'learned-fokus')
  includes(engine.select({ role: 'editor', stage: 'implement' }).map((entry) => entry.id), 'learned-fokus')
})

test('skills.learned.draft_normalizers', () => {
  const prompt = normalizePromptBlockDraft({ role: 'Editor', part: 'guidance', title: '  Titel  ', body: '  Text  ' })
  eq(prompt, { role: 'editor', part: 'guidance', title: 'Titel', body: 'Text', weight: 1 })
  const wildcard = normalizePromptBlockDraft({ role: '*', part: 'rules', title: 'T', body: 'B', weight: 10 })
  eq(wildcard.role, '*')
  const clamped = normalizePromptBlockDraft({ role: 'editor', part: 'guidance', title: 'T'.repeat(150), body: 'x'.repeat(2500) })
  eq(clamped.title.length, 120, 'zu langer Titel wird gekuerzt statt zu werfen')
  eq(clamped.body.length, 2000, 'zu langer Body wird gekuerzt statt zu werfen')
  for (const bad of [
    null,
    { role: 'Editor!', part: 'guidance', title: 'T', body: 'B' },
    { role: 'editor', part: 'Bad Part', title: 'T', body: 'B' },
    { role: 'editor', part: 'guidance', title: '', body: 'B' },
    { role: 'editor', part: 'guidance', title: 'T', body: '' },
    { role: 'editor', part: 'guidance', title: 'T', body: 'B', weight: 11 },
  ]) {
    eq(throws(() => normalizePromptBlockDraft(bad)).code, 'prompt_block_invalid')
  }
  const skillDraft = normalizeSkillBlockDraft({ skillId: 'Learned-Fokus', title: 'T', body: 'B', roles: ['Editor', 'editor', 'Runner'], stages: ['Implement'], weight: 3 })
  eq(skillDraft, { skillId: 'learned-fokus', title: 'T', body: 'B', roles: ['editor', 'runner'], stages: ['implement'], weight: 3 })
  for (const bad of [
    { skillId: 'Bad Id', title: 'T', body: 'B' },
    { skillId: 'learned-x', title: 'T', body: 'B', roles: 'editor' },
    { skillId: 'learned-x', title: 'T', body: 'B', stages: [1] },
    { skillId: 'learned-x', title: 'T', body: 'B', weight: 0 },
  ]) {
    eq(throws(() => normalizeSkillBlockDraft(bad)).code, 'skill_block_invalid')
  }
  const intentDraft = normalizeIntentDraft({ id: 'Fokus-Editor', title: 'Fokus', role: 'Editor', stage: 'Implement', skillId: 'Alpha', part: 'Guidance', weight: 2, rationale: 'Weil.' })
  eq(intentDraft, { id: 'fokus-editor', title: 'Fokus', role: 'editor', stage: 'implement', skillId: 'alpha', part: 'guidance', weight: 2, rationale: 'Weil.' })
  eq(normalizeIntentDraft({ id: 'fokus', title: 'Fokus' }), { id: 'fokus', title: 'Fokus', role: '', stage: '', skillId: '', part: '', weight: 1, rationale: '' })
  eq(normalizeIntentDraft({ id: 'fokus', title: 'Fokus', rationale: 'x'.repeat(501) }).rationale.length, 500, 'lange Begruendung wird gekuerzt')
  for (const bad of [
    { title: 'Fokus' },
    { id: 'Bad Id', title: 'Fokus' },
    { id: 'fokus', title: '' },
    { id: 'fokus', title: 'Fokus', weight: 99 },
    { id: 'fokus', title: 'Fokus', rationale: 7 },
  ]) {
    eq(throws(() => normalizeIntentDraft(bad)).code, 'intent_invalid')
  }
})

test('skills.learned.draft_role_repaired', () => {
  const repaired = normalizePromptBlockDraft({ role: 'editor|*|...', part: 'guidance', title: 'T', body: 'B' })
  eq(repaired.role, 'editor', 'Auswahlliste wird auf die erste gueltige Rolle repariert')
  const listed = normalizePromptBlockDraft({ role: 'Editor, red-team', part: 'guidance', title: 'T', body: 'B' })
  eq(listed.role, 'editor')
  const missing = normalizePromptBlockDraft({ part: 'guidance', title: 'T', body: 'B' })
  eq(missing.role, '*', 'fehlende Rolle gilt fuer alle')
  const skill = normalizeSkillBlockDraft({ skillId: 'learned-x', title: 'T', body: 'B', roles: ['Editor', 'editor|*|...', 'Bad Role!'] })
  eq(skill.roles, ['editor'], 'ungueltige Rollen in Skill-Bloecken werden verworfen')
})
