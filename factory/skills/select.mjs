// EIN Matcher: waehlt aus der Registry deterministisch hoechstens drei Skills
// fuer einen Auftrag. Rollentreffer wiegen schwerer als Stufentreffer, jeder
// passende Stichworttreffer zaehlt einmal; Gleichstand entscheidet die ID.
import { SkillError, normalizeSkill } from './model.mjs'

export const MAX_SELECTED_SKILLS = 3

const ROLE_WEIGHT = 3
const STAGE_WEIGHT = 2
const KEYWORD_WEIGHT = 1

function compareId(a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}

export function selectSkills(registry, context = {}, options = {}) {
  if (!registry || typeof registry.list !== 'function') {
    throw new SkillError('Skill-Registry fehlt', 'registry_missing')
  }
  const ctx = context && typeof context === 'object' ? context : {}
  const role = String(ctx.role ?? '').trim().toLowerCase()
  const stage = String(ctx.stage ?? '').trim().toLowerCase()
  const text = String(ctx.text ?? '').toLowerCase()
  const requestedMax = options?.max ?? MAX_SELECTED_SKILLS
  const max = Number(requestedMax)
  if (!Number.isInteger(max) || max < 1) {
    throw new SkillError(`max muss eine ganze Zahl >= 1 sein: ${requestedMax}`, 'select_max_invalid')
  }
  const limit = Math.min(max, MAX_SELECTED_SKILLS)
  const learned = options?.learned ?? []
  if (!Array.isArray(learned)) throw new SkillError('learned muss ein Array sein', 'skill_list_invalid')
  const all = registry.list().slice()
  const known = new Set(all.map((skill) => skill.id))
  for (const entry of learned) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new SkillError('Gelernter Skill ist kein Objekt', 'skill_invalid')
    }
    const skill = normalizeSkill(entry)
    if (known.has(skill.id)) throw new SkillError(`Skill doppelt definiert: ${skill.id}`, 'skill_duplicate')
    known.add(skill.id)
    all.push(skill)
  }
  const picked = []
  for (const skill of all) {
    let score = 0
    const reasons = []
    if (role && skill.triggers.roles.includes(role)) {
      score += ROLE_WEIGHT
      reasons.push(`role:${role}`)
    }
    if (stage && skill.triggers.stages.includes(stage)) {
      score += STAGE_WEIGHT
      reasons.push(`stage:${stage}`)
    }
    if (text) {
      for (const keyword of skill.triggers.keywords) {
        if (text.includes(keyword)) {
          score += KEYWORD_WEIGHT
          reasons.push(`keyword:${keyword}`)
        }
      }
    }
    if (score > 0) picked.push({ ...skill, match: { score, reasons } })
  }
  picked.sort((a, b) => b.match.score - a.match.score || compareId(a.id, b.id))
  return picked.slice(0, limit)
}
