// Gelernte Skill-Bausteine: getrennt gespeicherte Bausteine werden hier zu
// normalisierten Skills der EINEN Engine kombiniert. Kein zweiter Ladepfad.
import { SkillError, normalizeSkill } from './model.mjs'
import { ROLE_WHITELIST, roleWhitelistProblem } from '../core/roles.mjs'

const GUARD_SKILL_IDS = new Set(['learned-output-guard', 'hub-repair-delegation', 'learned-output-contract'])
const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/

function cleanList(value, field, index) {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) {
    throw new SkillError(`Skill-Baustein ${index}: ${field} muss ein Array sein`, 'skill_block_invalid')
  }
  const seen = new Set()
  const out = []
  for (const entry of value) {
    if (typeof entry !== 'string') {
      throw new SkillError(`Skill-Baustein ${index}: ${field} enthaelt keinen Text`, 'skill_block_invalid')
    }
    const text = entry.trim().toLowerCase()
    if (!text || seen.has(text)) continue
    seen.add(text)
    out.push(text)
  }
  return out
}

function normalizeBlock(raw, index) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new SkillError(`Skill-Baustein ${index} ist kein Objekt`, 'skill_block_invalid')
  }
  const status = raw.status ?? 'active'
  if (status !== 'active' && status !== 'retired') {
    throw new SkillError(`Skill-Baustein ${index}: Status ungueltig`, 'skill_block_invalid')
  }
  if (status === 'retired') return null
  const skillId = String(raw.skillId ?? '').trim().toLowerCase()
  if (!ID_PATTERN.test(skillId)) {
    throw new SkillError(`Skill-Baustein ${index}: ungueltige Skill-ID ${JSON.stringify(raw.skillId)}`, 'skill_block_invalid')
  }
  const title = String(raw.title ?? '').trim()
  if (!title) throw new SkillError(`Skill-Baustein ${index}: Titel fehlt`, 'skill_block_invalid')
  const body = String(raw.body ?? '').trim()
  if (!body) throw new SkillError(`Skill-Baustein ${index}: Inhalt fehlt`, 'skill_block_invalid')
  const weight = raw.weight ?? 1
  if (!Number.isInteger(weight) || weight < 1) {
    throw new SkillError(`Skill-Baustein ${index}: Gewicht muss eine ganze Zahl >= 1 sein`, 'skill_block_invalid')
  }
  const id = String(raw.id ?? `${skillId}-${index}`).trim() || `${skillId}-${index}`
  const roles = cleanList(raw.roles, 'roles', index)
  for (const role of roles) {
    const problem = roleWhitelistProblem(role)
    if (problem) throw new SkillError(`Skill-Baustein ${index}: ${problem.message}`, 'role_invalid')
  }
  const validators = GUARD_SKILL_IDS.has(skillId)
    ? [{ type: 'one_of', field: 'role', values: [...ROLE_WHITELIST] }]
    : []
  return {
    id, skillId, title, body, weight, roles, validators,
    stages: cleanList(raw.stages, 'stages', index),
  }
}

const compareId = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

export function composeLearnedSkills(skillBlocks = []) {
  if (!Array.isArray(skillBlocks)) {
    throw new SkillError('skillBlocks muss ein Array sein', 'skill_block_invalid')
  }
  const groups = new Map()
  skillBlocks.forEach((raw, index) => {
    const block = normalizeBlock(raw, index)
    if (!block) return
    if (!groups.has(block.skillId)) groups.set(block.skillId, [])
    groups.get(block.skillId).push(block)
  })
  const skills = []
  for (const skillId of [...groups.keys()].sort(compareId)) {
    const ordered = groups.get(skillId).slice().sort((a, b) => b.weight - a.weight || compareId(a.id, b.id))
    const titles = ordered.map((block) => block.title)
    const roles = [...new Set(ordered.flatMap((block) => block.roles))].sort(compareId)
    const stages = [...new Set(ordered.flatMap((block) => block.stages))].sort(compareId)
    skills.push(normalizeSkill({
      id: skillId,
      name: titles[0],
      description: `Gelernte Bausteine: ${titles.join(', ')}`,
      source: 'learned',
      guidance: ordered.map((block) => `### ${block.title}\n${block.body}`).join('\n\n'),
      triggers: { roles, keywords: [], stages },
      validators: ordered.flatMap((block) => block.validators || []),
      steps: [],
    }))
  }
  return skills
}
