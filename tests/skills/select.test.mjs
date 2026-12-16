// Pflichtfaelle fuer den einen Matcher: deterministisch, max. 3 Skills,
// Rollen-/Stufen-/Stichworttreffer, keine Duplikate, leere Auswahl erlaubt.
import { test, eq, ok, throws, includes } from '../helpers/harness.mjs'
import { normalizeSkill } from '../../factory/skills/model.mjs'
import { selectSkills, MAX_SELECTED_SKILLS } from '../../factory/skills/select.mjs'

function skill(id, triggers = {}) {
  return normalizeSkill({ id, name: id, source: 'builtin', triggers })
}

const REGISTRY = {
  list: () => [
    skill('alpha', { roles: ['editor'], keywords: ['diff'], stages: ['implement'] }),
    skill('beta', { roles: ['editor'], keywords: ['patch'], stages: ['review'] }),
    skill('gamma', { roles: ['editor'], keywords: ['code'] }),
    skill('delta', { roles: ['runner'], keywords: ['test'] }),
    skill('epsilon', { keywords: ['immer'] }),
  ],
}

export const required = [
  'skills.select.max_constant', 'skills.select.role_ordering',
  'skills.select.keyword_hit', 'skills.select.stage_hit',
  'skills.select.cap_three', 'skills.select.no_duplicates',
  'skills.select.no_match_empty', 'skills.select.tie_break_id',
  'skills.select.invalid_max_rejected', 'skills.select.keyword_case_insensitive',
]

test('skills.select.max_constant', () => {
  eq(MAX_SELECTED_SKILLS, 3)
})

test('skills.select.role_ordering', () => {
  const picked = selectSkills(REGISTRY, { role: 'editor' })
  eq(picked.map((s) => s.id), ['alpha', 'beta', 'gamma'])
  eq(picked[0].match.score, 3)
  eq(picked[0].match.reasons, ['role:editor'])
})

test('skills.select.keyword_hit', () => {
  const picked = selectSkills(REGISTRY, { text: 'Bitte einen Diff und einen Patch liefern.' })
  eq(picked.map((s) => s.id), ['alpha', 'beta'])
  eq(picked[0].match.reasons, ['keyword:diff'])
})

test('skills.select.stage_hit', () => {
  const picked = selectSkills(REGISTRY, { stage: 'review' })
  eq(picked.map((s) => s.id), ['beta'])
  eq(picked[0].match.reasons, ['stage:review'])
})

test('skills.select.cap_three', () => {
  const wide = { list: () => ['a', 'b', 'c', 'd', 'e'].map((id) => skill(id, { roles: ['editor'] })) }
  const picked = selectSkills(REGISTRY, { role: 'editor', text: 'diff patch code', stage: 'implement' })
  eq(picked.length, 3)
  eq(picked.map((s) => s.id), ['alpha', 'beta', 'gamma'])
  eq(selectSkills(wide, { role: 'editor' }, { max: 10 }).length, 3)
  eq(selectSkills(wide, { role: 'editor' }, { max: 2 }).length, 2)
})

test('skills.select.no_duplicates', () => {
  const picked = selectSkills(REGISTRY, { role: 'editor', text: 'diff diff diff', stage: 'implement' })
  eq(picked.map((s) => s.id), ['alpha', 'beta', 'gamma'])
  eq(picked.filter((s) => s.id === 'alpha').length, 1)
  eq(picked[0].match.score, 3 + 1 + 2)
  includes(picked[0].match.reasons, 'role:editor')
  includes(picked[0].match.reasons, 'keyword:diff')
  includes(picked[0].match.reasons, 'stage:implement')
})

test('skills.select.no_match_empty', () => {
  eq(selectSkills(REGISTRY, { role: 'niemand', text: 'nichts', stage: 'nirgends' }), [])
  eq(selectSkills(REGISTRY, {}), [])
})

test('skills.select.tie_break_id', () => {
  const tie = {
    list: () => [
      skill('zeta', { keywords: ['gleich'] }),
      skill('alpha', { keywords: ['gleich'] }),
      skill('mitte', { keywords: ['gleich'] }),
    ],
  }
  eq(selectSkills(tie, { text: 'gleich' }).map((s) => s.id), ['alpha', 'mitte', 'zeta'])
})

test('skills.select.invalid_max_rejected', () => {
  throws(() => selectSkills(REGISTRY, { role: 'editor' }, { max: 0 }), /max/i)
  throws(() => selectSkills(REGISTRY, { role: 'editor' }, { max: 'viele' }), /max/i)
})

test('skills.select.keyword_case_insensitive', () => {
  const picked = selectSkills(REGISTRY, { text: 'Ein grosser DIFF bitte.' })
  eq(picked.map((s) => s.id), ['alpha'])
})
