// Lernpfad der einen Skill-Engine: XP und Level haengen an derselben Skill-ID
// wie Auswahl und Pruefung. Rein und ohne IO, damit der Turn-Pfad nur
// speichert und Ereignisse ableitet.
import { SkillError, normalizeSkillId } from './model.mjs'

export const SKILL_XP_BY_STATUS = Object.freeze({
  complete: 10,
  complete_with_warnings: 6,
  partial: 2,
  blocked: 0,
  invalid_input: 0,
  invalid_output: 0,
  failed: 0,
})

export const SKILL_LEVEL_THRESHOLDS = Object.freeze([0, 30, 80, 150, 250, 400])
export const ROLE_LEVEL_STEP = 100

function requireXp(xp, label = 'xp') {
  if (typeof xp !== 'number' || !Number.isInteger(xp) || xp < 0) {
    throw new SkillError(`${label} muss eine ganze Zahl >= 0 sein: ${JSON.stringify(xp)}`, 'xp_invalid')
  }
  return xp
}

export function levelForXp(xp) {
  const value = requireXp(xp)
  let level = 1
  for (let index = 1; index < SKILL_LEVEL_THRESHOLDS.length; index += 1) {
    if (value >= SKILL_LEVEL_THRESHOLDS[index]) level = index + 1
  }
  return level
}

export function roleLevelForXp(totalXp) {
  const value = requireXp(totalXp, 'totalXp')
  return 1 + Math.floor(value / ROLE_LEVEL_STEP)
}

function progressEntry(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    throw new SkillError('progress-Eintrag muss ein Objekt sein', 'progress_invalid')
  }
  const role = typeof entry.role === 'string' ? entry.role.trim() : ''
  const rawId = typeof entry.skillId === 'string' ? entry.skillId.trim() : ''
  if (!role || !rawId) throw new SkillError('progress-Eintrag braucht role und skillId', 'progress_invalid')
  if (typeof entry.xp !== 'number' || !Number.isInteger(entry.xp) || entry.xp < 0) {
    throw new SkillError('progress-Eintrag braucht xp als ganze Zahl >= 0', 'progress_invalid')
  }
  let skillId
  try {
    skillId = normalizeSkillId(rawId)
  } catch (error) {
    throw new SkillError(`progress-Eintrag hat ungueltige Skill-ID: ${rawId}`, 'progress_invalid')
  }
  // Level folgt immer aus XP; ein alter, schiefer Wert wird korrigiert.
  return { role, skillId, xp: entry.xp, level: levelForXp(entry.xp) }
}

function normalizeProgress(progress) {
  if (progress === undefined || progress === null) return []
  if (!Array.isArray(progress)) throw new SkillError('progress muss ein Array sein', 'progress_invalid')
  return progress.map(progressEntry)
}

function normalizeSkillIds(skillIds) {
  if (skillIds === undefined || skillIds === null) return []
  if (!Array.isArray(skillIds)) throw new SkillError('skillIds muss ein Array sein', 'skill_ids_invalid')
  const seen = new Set()
  const out = []
  for (const raw of skillIds) {
    if (typeof raw !== 'string') {
      throw new SkillError(`Skill-Referenz muss Text sein: ${JSON.stringify(raw)}`, 'skill_id_invalid')
    }
    const id = normalizeSkillId(raw)
    if (seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

function sumForRole(entries, role) {
  return entries.filter((entry) => entry.role === role).reduce((sum, entry) => sum + entry.xp, 0)
}

export function totalRoleXp(progress, role) {
  const entries = normalizeProgress(progress)
  const wanted = typeof role === 'string' ? role.trim() : ''
  if (!wanted) throw new SkillError('role fehlt', 'role_invalid')
  return sumForRole(entries, wanted)
}

export function applySkillProgress({ role, skillIds, status, progress = [] } = {}) {
  const roleKey = typeof role === 'string' ? role.trim() : ''
  if (!roleKey) throw new SkillError('role fehlt', 'role_invalid')
  const statusKey = String(status ?? '')
  if (!Object.prototype.hasOwnProperty.call(SKILL_XP_BY_STATUS, statusKey)) {
    throw new SkillError(`unbekannter Status: ${JSON.stringify(status)}`, 'status_unknown')
  }
  const ids = normalizeSkillIds(skillIds)
  const entries = normalizeProgress(progress)
  const xpGained = SKILL_XP_BY_STATUS[statusKey]
  const totalBefore = sumForRole(entries, roleKey)
  const existing = new Map(entries.filter((entry) => entry.role === roleKey).map((entry) => [entry.skillId, entry.xp]))
  const gains = []
  for (const skillId of ids) {
    const before = existing.get(skillId) ?? 0
    const after = before + xpGained
    const levelBefore = levelForXp(before)
    const levelAfter = levelForXp(after)
    gains.push({ role: roleKey, skillId, xpGained, xp: after, levelBefore, levelAfter, leveledUp: levelAfter > levelBefore })
    existing.set(skillId, after)
  }
  const others = entries.filter((entry) => entry.role !== roleKey)
  const roleEntries = [...existing.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([skillId, xp]) => ({ role: roleKey, skillId, xp, level: levelForXp(xp) }))
  const roleBefore = roleLevelForXp(totalBefore)
  const roleAfter = roleLevelForXp(sumForRole(roleEntries, roleKey))
  return {
    progress: [...others, ...roleEntries],
    gains,
    roleLevel: { before: roleBefore, after: roleAfter, leveledUp: roleAfter > roleBefore },
  }
}
