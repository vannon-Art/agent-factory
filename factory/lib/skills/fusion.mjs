// Fusions-Kandidaten und Fusions-Transaktion: Hydration der Skill-Zeilen,
// Rezeptwahl, Slot-Kompaktierung, XP-Uebertrag und Ziel-Skill-Aufwertung.
import { all, get, run, tx } from '../db.mjs'
import { nowIso, newId } from '../store.mjs'
import { CROSS_FUSION_RECIPES, SAME_DOMAIN_FUSION, DOMAIN_META, DOMAIN_KEYWORDS } from './catalog.mjs'
import { cleanPlainText, safeParse } from './shared.mjs'
import { sanitizeSkillTrigger, sanitizeSkillDirective, sanitizeSkillIcon, sanitizeSkillPromptLabel, sanitizeAnimationSpec, defaultAnimationSpecForDomain } from './sanitize.mjs'
import { skillNextXpForLevel } from './classify.mjs'
export function hydrateSkillRow(row) {
  const isSecretPower = Number(row.is_secret_power) === 1
  const triggersRaw = safeParse(row.triggers, [])
  const triggers = Array.isArray(triggersRaw)
    ? triggersRaw.map(sanitizeSkillTrigger).filter(Boolean).slice(0, 12)
    : []
  return {
    id: row.id,
    agentId: row.agent_id,
    role: row.role,
    skillKey: row.skill_key,
    name: sanitizeSkillPromptLabel(row.name, DOMAIN_META[row.domain]?.label || 'Agentenfähigkeit'),
    shortLabel: sanitizeSkillPromptLabel(row.short_label, 'Skill').slice(0, 12),
    icon: sanitizeSkillIcon(row.icon, DOMAIN_META[row.domain]?.icon || '◆'),
    domain: row.domain,
    domainLabel: DOMAIN_META[row.domain]?.label || row.domain,
    originWork: row.origin_work,
    level: Number(row.level || 1),
    xp: Number(row.xp || 0),
    nextXp: Number(row.next_xp || 30),
    progressPct: Math.max(0, Math.min(100, Math.round((Number(row.xp || 0) / Math.max(1, Number(row.next_xp || 30))) * 100))),
    isSecretPower,
    powerValue: Number(row.power_value || 10),
    fusedFrom: safeParse(row.fused_from, []),
    slotIndex: Number(row.slot_index || 0),
    triggers,
    directive: sanitizeSkillDirective(row.directive || '', { domain: row.domain }),
    animationSpec: sanitizeAnimationSpec(row.animation_spec, row.domain, isSecretPower),
    craftedBy: row.crafted_by || 'system',
    sourceOutjobId: row.source_outjob_id || null,
    lastActivatedAt: row.last_activated_at || null,
    activationCount: Number(row.activation_count || 0),
    impactWeight: Number(row.impact_weight ?? 1),
    utilityScore: Number(row.utility_score ?? 0.5),
    avgQuality: Number(row.avg_quality ?? 0.5),
    avgEfficiency: Number(row.avg_efficiency ?? 0.5),
    evalSamples: Number(row.eval_samples || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function hydrateImpulseRow(row) {
  return {
    id: Number(row.id),
    sourceKey: row.source_key,
    eventId: row.event_id !== null && row.event_id !== undefined ? Number(row.event_id) : null,
    jobId: row.job_id || null,
    missionId: row.mission_id || null,
    agentId: row.agent_id || null,
    role: row.role,
    domain: row.domain,
    domainLabel: DOMAIN_META[row.domain]?.label || row.domain,
    difficulty: Number(row.difficulty || 1),
    xpGain: Number(row.xp_gain || 0),
    skillKey: row.skill_key,
    skillName: row.skill_name,
    action: row.action,
    prevLevel: Number(row.prev_level || 1),
    newLevel: Number(row.new_level || 1),
    isSecretPower: Number(row.is_secret_power) === 1,
    summary: row.summary,
    createdAt: row.created_at,
  }
}

export function recipeForPair(a, b) {
  if (!a || !b || a.id === b.id) return null
  if (a.domain === b.domain) {
    const base = SAME_DOMAIN_FUSION[a.domain] || SAME_DOMAIN_FUSION.planning
    return {
      key: `${base.key}-${a.domain}`,
      name: base.name,
      shortLabel: base.shortLabel,
      icon: base.icon,
      domain: a.domain,
      reason: `Redundanz-Abbau (${DOMAIN_META[a.domain]?.label || a.domain})`,
      isRedundant: true,
    }
  }
  const pairSet = new Set([a.domain, b.domain])
  for (const r of CROSS_FUSION_RECIPES) {
    if (pairSet.has(r.domains[0]) && pairSet.has(r.domains[1])) {
      return {
        key: r.key,
        name: r.name,
        shortLabel: r.shortLabel,
        icon: r.icon,
        domain: r.domain,
        reason: `Synergie ${DOMAIN_META[a.domain]?.short || a.domain} + ${DOMAIN_META[b.domain]?.short || b.domain}`,
        isRedundant: false,
      }
    }
  }
  return null
}

// Verhaltensdelta (Audit: Zahlen-Delta ja, Verhaltens-Delta nein):
// Ausloeser-Ueberlappung der Quellen. 0 = verschiedene Ereignisse;
// manuelle Fusion darf es (sichtbar), Auto-Fusion nicht.
function triggerSetFor(row) {
  const raw = Array.isArray(row?.triggers) ? row.triggers : safeParse(row?.triggers, [])
  return new Set((Array.isArray(raw) ? raw : []).map((t) => String(t).trim().toLowerCase()).filter(Boolean))
}

export function behaviorDeltaFor(rows = []) {
  const sets = rows.map(triggerSetFor)
  if (sets.length < 2) return 0
  let min = 1
  for (let i = 0; i < sets.length; i += 1) {
    for (let k = i + 1; k < sets.length; k += 1) {
      const a = sets[i]
      const b = sets[k]
      const union = new Set([...a, ...b]).size
      const overlap = [...a].filter((t) => b.has(t)).length
      const score = union ? overlap / union : 0
      if (score < min) min = score
    }
  }
  return Number(min.toFixed(4))
}

export function findFusionCandidates(skills = []) {
  const list = skills.map((s) => (s.skillKey ? s : hydrateSkillRow(s)))
  const candidates = []
  const seenPairs = new Set()

  // 1. Gleiche Domaene -> Redundanzen zuerst erkennen (kann 2 oder 3 Skills buendeln)
  const byDomain = new Map()
  for (const s of list) {
    if (!byDomain.has(s.domain)) byDomain.set(s.domain, [])
    byDomain.get(s.domain).push(s)
  }
  for (const [domain, group] of byDomain.entries()) {
    if (group.length < 2) continue
    const bundle = group.slice(0, 3)
    const spec = SAME_DOMAIN_FUSION[domain] || SAME_DOMAIN_FUSION.planning
    const ids = bundle.map((x) => x.id)
    const sig = [...ids].sort().join('|')
    seenPairs.add(sig)
    const maxLvl = Math.max(...bundle.map((x) => x.level))
    const sumPower = bundle.reduce((acc, x) => acc + x.powerValue, 0)
    candidates.push({
      id: `fuse-${sig}`,
      skillIds: ids,
      sourceNames: bundle.map((x) => x.name),
      targetKey: `${spec.key}`,
      targetName: spec.name,
      targetShort: spec.shortLabel,
      targetIcon: spec.icon,
      targetDomain: domain,
      resultingLevel: Math.min(9, maxLvl + 1),
      resultingPower: Math.round(sumPower * 1.45) + 6,
      reason: `Redundanz-Abbau (${DOMAIN_META[domain]?.label || domain})`,
      isRedundant: true,
      behaviorDelta: behaviorDeltaFor(bundle),
      freedSlots: bundle.length - 1,
    })
  }

  // 2. Kuratierte Synergie-Paare ueber komplementaere Domaenen
  for (let i = 0; i < list.length; i += 1) {
    for (let k = i + 1; k < list.length; k += 1) {
      const a = list[i]
      const b = list[k]
      if (a.isSecretPower && b.isSecretPower) continue
      const recipe = recipeForPair(a, b)
      if (!recipe || recipe.isRedundant) continue
      const ids = [a.id, b.id]
      const sig = [...ids].sort().join('|')
      if (seenPairs.has(sig)) continue
      seenPairs.add(sig)
      candidates.push({
        id: `fuse-${sig}`,
        skillIds: ids,
        sourceNames: [a.name, b.name],
        targetKey: recipe.key,
        targetName: recipe.name,
        targetShort: recipe.shortLabel,
        targetIcon: recipe.icon,
        targetDomain: recipe.domain,
        resultingLevel: Math.min(9, Math.max(a.level, b.level) + 1),
        resultingPower: Math.round((a.powerValue + b.powerValue) * 1.5) + 8,
        reason: recipe.reason,
        isRedundant: false,
        behaviorDelta: behaviorDeltaFor([a, b]),
        freedSlots: 1,
      })
    }
  }

  // Fallback bei vollem Pool ohne kuratiertes Paar: zwei reguläre Skills konsolidieren
  if (!candidates.length && list.length >= 2) {
    const normals = list.filter((s) => !s.isSecretPower)
    const pair = normals.length >= 2 ? normals.slice(0, 2) : list.slice(0, 2)
    const [a, b] = pair
    const primaryDomain = a.domain
    const base = SAME_DOMAIN_FUSION[primaryDomain] || SAME_DOMAIN_FUSION.planning
    const ids = [a.id, b.id]
    candidates.push({
      id: `fuse-${ids.slice().sort().join('|')}`,
      skillIds: ids,
      sourceNames: [a.name, b.name],
      targetKey: `sp-combo-${primaryDomain}`,
      targetName: `${DOMAIN_META[primaryDomain]?.short || primaryDomain}-Synthese`,
      targetShort: `${DOMAIN_META[primaryDomain]?.short || 'Syn'}⚡`,
      targetIcon: '⚡',
      targetDomain: primaryDomain,
      resultingLevel: Math.min(9, Math.max(a.level, b.level) + 1),
      resultingPower: Math.round((a.powerValue + b.powerValue) * 1.4) + 6,
      reason: `Pool-Konsolidierung (${a.shortLabel} + ${b.shortLabel})`,
      isRedundant: false,
      behaviorDelta: behaviorDeltaFor([a, b]),
      freedSlots: 1,
    })
  }

  return candidates.sort((a, b) => Number(b.isRedundant) - Number(a.isRedundant) || b.resultingPower - a.resultingPower)
}

export function compactAgentSlots(agentId) {
  const rows = all('SELECT id FROM agent_skills WHERE agent_id = ? ORDER BY is_secret_power DESC, slot_index ASC, created_at ASC', agentId)
  rows.forEach((r, idx) => {
    run('UPDATE agent_skills SET slot_index = ? WHERE id = ?', idx, r.id)
  })
}

export function addXpToSkillRow(row, xpGain, now) {
  let level = Number(row.level || 1)
  let xp = Number(row.xp || 0) + Math.max(0, Number(xpGain) || 0)
  let nextXp = Number(row.next_xp || skillNextXpForLevel(level))
  const prevLevel = level

  while (xp >= nextXp && level < 9) {
    xp -= nextXp
    level += 1
    nextXp = skillNextXpForLevel(level)
  }

  const isSecret = Number(row.is_secret_power) === 1
  const powerValue = (isSecret ? 20 : 8) + level * (isSecret ? 9 : 4) + Math.floor(xp / 10)
  run(
    'UPDATE agent_skills SET level = ?, xp = ?, next_xp = ?, power_value = ?, updated_at = ? WHERE id = ?',
    level, xp, nextXp, powerValue, now, row.id,
  )
  return { prevLevel, newLevel: level, upgraded: level > prevLevel }
}

export function performFusionTx(agentId, role, candidate, { sourceKey = null, trigger = 'manual', createdAt = nowIso() } = {}) {
  const rows = all('SELECT * FROM agent_skills WHERE agent_id = ?', agentId)
  const byId = new Map(rows.map((r) => [r.id, r]))
  const selected = candidate.skillIds.map((id) => byId.get(id)).filter(Boolean)
  if (selected.length < 2) return null
  const behaviorDelta = behaviorDeltaFor(selected)
  // Auto-Fusion braucht Verhaltensnachweis (Audit): fremde Domaenen ohne
  // einen gemeinsamen Ausloeser werden nicht automatisch gebuendelt.
  if (trigger === 'auto' && behaviorDelta === 0 && new Set(selected.map((s) => s.domain)).size > 1) return null

  const existingTarget = rows.find((r) => r.skill_key === candidate.targetKey && !candidate.skillIds.includes(r.id))
  const combinedFusedFrom = [
    ...(existingTarget ? safeParse(existingTarget.fused_from, []) : []),
    ...selected.flatMap((s) => {
      const inner = safeParse(s.fused_from, [])
      return inner.length ? inner : [s.name]
    }),
  ]
  const uniqueSources = [...new Set(combinedFusedFrom)].slice(0, 8)
  const metricSources = [...(existingTarget ? [existingTarget] : []), ...selected]
  const evalSamples = metricSources.reduce((sum, row) => sum + Math.max(0, Number(row.eval_samples || 0)), 0)
  const averageMetric = (field, fallback) => evalSamples
    ? metricSources.reduce((sum, row) => sum + Number(row[field] ?? fallback) * Math.max(0, Number(row.eval_samples || 0)), 0) / evalSamples
    : fallback
  const impactWeight = Number(averageMetric('impact_weight', 1).toFixed(3))
  const utilityScore = Number(averageMetric('utility_score', 0.5).toFixed(4))
  const avgQuality = Number(averageMetric('avg_quality', 0.5).toFixed(4))
  const avgEfficiency = Number(averageMetric('avg_efficiency', 0.5).toFixed(4))
  const carryXp = selected.reduce((sum, s) => sum + Number(s.xp || 0), 0)
  const prevMaxLevel = Math.max(...selected.map((s) => Number(s.level || 1)), Number(existingTarget?.level || 0))
  const newLevel = Math.min(9, prevMaxLevel + 1)
  const nextXp = skillNextXpForLevel(newLevel)
  const xpRemainder = Math.min(nextXp - 1, Math.round(carryXp * 0.5))
  const powerValue = Math.max(
    candidate.resultingPower,
    selected.reduce((sum, s) => sum + Number(s.power_value || 10), 0) + 10,
  )
  const originWork = `Fusion (${uniqueSources.join(' + ')})`.slice(0, 120)

  const mergedTriggers = [...new Set([
    ...(existingTarget && Array.isArray(safeParse(existingTarget.triggers, [])) ? safeParse(existingTarget.triggers, []) : []),
    ...selected.flatMap((s) => {
      const parsed = safeParse(s.triggers, [])
      return Array.isArray(parsed) ? parsed : []
    }),
    ...(DOMAIN_KEYWORDS[candidate.targetDomain] || []).slice(0, 4),
  ])].map(sanitizeSkillTrigger).filter(Boolean).slice(0, 12)
  const fusionDirective = sanitizeSkillDirective(
    candidate.directive || selected.map((s) => s.directive).filter(Boolean).join(' · ') || `Nutze die gebündelte Secret Power ‚${candidate.targetName}‘ (${originWork}).`,
    { domain: candidate.targetDomain },
  )
  const fusionAnim = sanitizeAnimationSpec(candidate.animationSpec || null, candidate.targetDomain, true)
  const fusionCraftedBy = candidate.craftedBy || 'fusion'
  const sourceOutjobId = candidate.sourceOutjobId || null

  for (const s of selected) {
    run('DELETE FROM agent_skills WHERE id = ?', s.id)
  }

  let targetId
  if (existingTarget) {
    targetId = existingTarget.id
    run(
      `UPDATE agent_skills
       SET level = ?, xp = ?, next_xp = ?, power_value = ?, origin_work = ?, fused_from = ?, is_secret_power = 1,
           triggers = ?, directive = ?, animation_spec = ?, crafted_by = ?, impact_weight = ?, utility_score = ?, avg_quality = ?, avg_efficiency = ?, eval_samples = ?, source_outjob_id = COALESCE(?, source_outjob_id), updated_at = ?
       WHERE id = ?`,
      newLevel, xpRemainder, nextXp, powerValue, originWork, JSON.stringify(uniqueSources),
      JSON.stringify(mergedTriggers), fusionDirective, JSON.stringify(fusionAnim), fusionCraftedBy,
      impactWeight, utilityScore, avgQuality, avgEfficiency, evalSamples, sourceOutjobId,
      createdAt, targetId,
    )
  } else {
    targetId = newId('skill')
    const firstSlot = Math.min(...selected.map((s) => Number(s.slot_index || 0)))
    run(
      `INSERT INTO agent_skills
       (id, agent_id, role, skill_key, name, short_label, icon, domain, origin_work, level, xp, next_xp, is_secret_power, power_value, fused_from, slot_index, triggers, directive, animation_spec, crafted_by, impact_weight, utility_score, avg_quality, avg_efficiency, eval_samples, source_outjob_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      targetId,
      agentId,
      role,
      candidate.targetKey,
      candidate.targetName,
      candidate.targetShort,
      candidate.targetIcon || '⚡',
      candidate.targetDomain,
      originWork,
      newLevel,
      xpRemainder,
      nextXp,
      powerValue,
      JSON.stringify(uniqueSources),
      firstSlot,
      JSON.stringify(mergedTriggers),
      fusionDirective,
      JSON.stringify(fusionAnim),
      fusionCraftedBy,
      impactWeight,
      utilityScore,
      avgQuality,
      avgEfficiency,
      evalSamples,
      sourceOutjobId,
      createdAt,
      createdAt,
    )
  }

  compactAgentSlots(agentId)

  const impKey = sourceKey || `skill_fuse:${agentId}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`
  const summary = `⚡ Secret Power ‚${candidate.targetName}‘ (Lv.${newLevel}) aus ${selected.map((s) => s.name).join(' + ')} fusioniert (${trigger === 'auto' ? 'Auto-Fusion' : trigger === 'self_improvement' ? 'Self-Improvement' : 'Manuell'})`
  run(
    `INSERT OR IGNORE INTO skill_impulses
     (source_key, event_id, job_id, mission_id, agent_id, role, domain, difficulty, xp_gain, skill_key, skill_name, action, prev_level, new_level, is_secret_power, summary, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    impKey,
    null,
    null,
    null,
    agentId,
    role,
    candidate.targetDomain,
    3,
    0,
    candidate.targetKey,
    candidate.targetName,
    'fused',
    prevMaxLevel,
    newLevel,
    1,
    summary,
    createdAt,
  )

  return {
    skill: hydrateSkillRow(get('SELECT * FROM agent_skills WHERE id = ?', targetId)),
    fusedNames: selected.map((s) => s.name),
    freedSlots: selected.length - (existingTarget ? 0 : 1),
    behaviorDelta,
    summary,
  }
}
