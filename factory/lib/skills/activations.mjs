// Aktivierungs-Log und Impuls-Verlauf: was zuletzt im Prompt auftauchte.
import { all } from '../db.mjs'
import { DOMAIN_META } from './catalog.mjs'
import { hydrateImpulseRow } from './fusion.mjs'
import { sanitizeAnimationSpec, defaultAnimationSpecForDomain } from './sanitize.mjs'

export function hydrateActivationRow(row) {
  const isSecretPower = Number(row.is_secret_power) === 1
  return {
    id: row.id,
    jobId: row.job_id,
    agentId: row.agent_id,
    role: row.role,
    skillId: row.skill_id,
    skillKey: row.skill_key,
    skillName: row.skill_name,
    level: Number(row.level || 1),
    isSecretPower,
    animationSpec: sanitizeAnimationSpec(row.animation_spec, 'planning', isSecretPower),
    matchReason: row.match_reason || '',
    createdAt: row.created_at,
  }
}

export function recentSkillActivations(limit = 30, { jobId = null, agentId = null } = {}) {
  const cap = Math.max(1, Math.min(100, Number(limit) || 30))
  if (jobId) {
    return all('SELECT * FROM skill_activations WHERE job_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?', String(jobId), cap)
      .map(hydrateActivationRow)
  }
  if (agentId) {
    return all('SELECT * FROM skill_activations WHERE agent_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?', String(agentId), cap)
      .map(hydrateActivationRow)
  }
  return all('SELECT * FROM skill_activations ORDER BY created_at DESC, rowid DESC LIMIT ?', cap)
    .map(hydrateActivationRow)
}

