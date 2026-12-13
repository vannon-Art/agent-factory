// Antwort des Skill-Outjobs: Parser, Schluessel-Normalisierung und Anwendung
// auf den Skill-Pool (anlegen, verbessern, XP zuschreiben).
import { all, get, run, tx } from '../db.mjs'
import { nowIso, newId } from '../store.mjs'
import { DOMAIN_META } from './catalog.mjs'
import { cleanPlainText, safeParse } from './shared.mjs'
import { hydrateSkillRow, findFusionCandidates, addXpToSkillRow, performFusionTx } from './fusion.mjs'
import { classifyWorkDomain, selectSkillSpec, computeWorkDifficulty, resolvePoolCapacity, roleAffinity, skillNextXpForLevel, defaultTriggersForSkill } from './classify.mjs'
import { resolveAgentForWork } from './impulse.mjs'
import { extractTaskKeywords } from './outjob-context.mjs'
import { sanitizeSkillDirective, sanitizeSkillPromptLabel, sanitizeSkillIcon, sanitizeSkillTrigger, sanitizeAnimationSpec, defaultAnimationSpecForDomain } from './sanitize.mjs'
export function parseSkillOutjobResponse(rawContent = '') {
  const text = String(rawContent || '').trim()
  if (!text) return null
  const candidates = []
  const jsonFenced = text.match(/```json\s*([\s\S]*?)```/i)
  if (jsonFenced?.[1]) candidates.push(jsonFenced[1].trim())
  const anyFenced = text.match(/```\s*([\s\S]*?)```/)
  if (anyFenced?.[1]) candidates.push(anyFenced[1].trim())
  const firstBrace = text.indexOf('{')
  const lastBrace = text.lastIndexOf('}')
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(text.slice(firstBrace, lastBrace + 1))
  }
  for (const chunk of candidates) {
    try {
      const parsed = JSON.parse(chunk)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed
      }
    // Bestand: eine unlesbare Outjob-Zeile wird uebersprungen; der naechste Lauf beginnt sauber.
    } catch {}
  }
  return null
}

export function slugifySkillKey(value, fallback = 'skill-fokus') {
  const slug = String(value || '')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42)
  return slug || fallback
}

export function applyOutjobSkillResult({ outjob = null, sourceJob = null, agentId = null, rawContent = '', allowFusion = true } = {}) {
  const sourceRow = sourceJob?.id
    ? (get('SELECT * FROM jobs WHERE id = ?', sourceJob.id) || sourceJob)
    : null
  if (!sourceRow) return null

  const targetAgent = agentId
    ? { id: agentId, role: sourceRow.role }
    : resolveAgentForWork(sourceRow.agent_id, sourceRow.role)
  const sourceKey = `skill_job:${sourceRow.id}`
  const contract = typeof sourceRow.contract === 'string' ? safeParse(sourceRow.contract, null) : sourceRow.contract
  const fallbackDomain = classifyWorkDomain({
    task: sourceRow.task,
    context: sourceRow.context,
    contract,
    role: sourceRow.role,
  })
  const fallbackSpec = selectSkillSpec(fallbackDomain, {
    task: sourceRow.task,
    context: sourceRow.context,
    contract,
    role: sourceRow.role,
  })
  const { difficulty, baseXp } = computeWorkDifficulty(sourceRow, { isStage: false })
  const parsed = parseSkillOutjobResponse(rawContent)
  const rawSkill = parsed?.skill && typeof parsed.skill === 'object' ? parsed.skill : {}
  const hasModelSpec = Boolean(parsed && (rawSkill.name || rawSkill.key || parsed.animationSpec))
  const craftedBy = hasModelSpec ? 'outjob_model' : 'outjob_fallback'

  const domain = DOMAIN_META[String(rawSkill.domain || '').toLowerCase()]
    ? String(rawSkill.domain).toLowerCase()
    : fallbackDomain
  const requestedAction = String(parsed?.action || '').toLowerCase()
  const skillKey = slugifySkillKey(rawSkill.key || rawSkill.name, fallbackSpec.key)
  const skillName = sanitizeSkillPromptLabel(rawSkill.name || fallbackSpec.name, fallbackSpec.name)
  const shortLabel = sanitizeSkillPromptLabel(rawSkill.shortLabel || skillName.split(/[\s-]+/)[0] || fallbackSpec.shortLabel, fallbackSpec.shortLabel).slice(0, 12) || fallbackSpec.shortLabel
  const icon = sanitizeSkillIcon(rawSkill.icon, fallbackSpec.icon || '◆')
  const workLabel = DOMAIN_META[domain]?.label || domain
  const originWork = cleanPlainText(rawSkill.originWork || `${workLabel} · ${fallbackSpec.origin}`, 100) || `${workLabel} · Outjob`

  const modelTriggers = Array.isArray(rawSkill.triggers) ? rawSkill.triggers : []
  const taskKeywords = extractTaskKeywords(`${sourceRow.task || ''} ${sourceRow.context || ''} ${contract?.summary || ''}`)
  const triggers = defaultTriggersForSkill(domain, fallbackSpec, [...modelTriggers, ...taskKeywords, skillKey.replace(/-/g, ' ')])

  const directive = sanitizeSkillDirective(
    rawSkill.directive || (contract?.summary ? `Wende ‚${skillName}‘ an: ${contract.summary}` : `Setze ‚${skillName}‘ bei ${workLabel}-Aufgaben gezielt ein.`),
    { domain },
  )
  const createdAt = outjob?.finishedAt || nowIso()
  const outjobId = outjob?.id || null

  return tx(() => {
    const existingImpulse = get('SELECT * FROM skill_impulses WHERE source_key = ?', sourceKey)
    const aff = roleAffinity(sourceRow.role)
    const mult = aff.preferred.includes(domain) ? aff.bonusMult : 1.0
    const xpGain = Math.max(6, Math.round(baseXp * mult))

    const prefRow = get('SELECT * FROM agent_skill_prefs WHERE agent_id = ?', targetAgent.id)
    const ledgerSum = get(
      'SELECT COALESCE(SUM(xp_delta), 0) AS xp FROM progression_ledger WHERE agent_id = ? OR (agent_id IS NULL AND role = ?)',
      targetAgent.id, sourceRow.role,
    )
    const approxLvl = Number(ledgerSum?.xp || 0) >= 320 ? 4 : Number(ledgerSum?.xp || 0) >= 140 ? 3 : Number(ledgerSum?.xp || 0) >= 40 ? 2 : 1
    const capacity = resolvePoolCapacity(approxLvl, prefRow)
    const autoFuse = Number(prefRow?.auto_fuse || 0) === 1

    let currentRows = all('SELECT * FROM agent_skills WHERE agent_id = ? ORDER BY slot_index ASC', targetAgent.id)

    // 1. Model-triggered Fusion ("Secret Power"). Nur Stufe 3 erlaubt sie;
    // der Aufrufer setzt die Grenze, der Modelltext kann sie nicht heben.
    if (requestedAction === 'fuse' && allowFusion && currentRows.length >= 2) {
      const candidates = findFusionCandidates(currentRows)
      const requestedIds = Array.isArray(parsed?.fuseIds) ? [...new Set(parsed.fuseIds.map(String))] : []
      const requestedSignature = requestedIds.slice().sort().join('|')
      // Explizite Modell-IDs muessen exakt einem kuratierten Kandidaten entsprechen.
      // Bei einer ungueltigen Auswahl lieber keine Fusion als still ein anderes
      // Paket zu loeschen. Ohne explizite Auswahl darf der beste Kandidat greifen.
      let candidate = requestedSignature
        ? candidates.find((option) => [...new Set(option.skillIds.map(String))].sort().join('|') === requestedSignature) || null
        : candidates[0] || null
      if (candidate && rawSkill.name) {
        candidate = {
          ...candidate,
          targetName: skillName,
          targetKey: slugifySkillKey(skillKey, candidate.targetKey),
          targetShort: shortLabel.endsWith('⚡') ? shortLabel : `${shortLabel.slice(0, 9)}⚡`,
          targetIcon: icon === '◆' ? candidate.targetIcon || '⚡' : icon,
        }
      }
      if (candidate) {
        const fusionAnim = sanitizeAnimationSpec(parsed?.animationSpec, candidate.targetDomain, true)
        const fused = performFusionTx(targetAgent.id, sourceRow.role, {
          ...candidate,
          directive,
          animationSpec: fusionAnim,
          craftedBy,
          sourceOutjobId: outjobId,
        }, {
          sourceKey,
          trigger: 'outjob',
          createdAt,
        })
        if (fused) {
          return {
            action: 'fused',
            craftedBy,
            agentId: targetAgent.id,
            role: sourceRow.role,
            domain: candidate.targetDomain,
            skill: fused.skill,
            skillKey: fused.skill.skillKey,
            skillName: fused.skill.name,
            prevLevel: Math.max(1, fused.skill.level - 1),
            newLevel: fused.skill.level,
            xpGain,
            animationSpec: fused.skill.animationSpec,
            summary: `Outjob-Schmiede → ${fused.summary}`,
            fusedNames: fused.fusedNames,
          }
        }
      }
    }

    // 2. Match existing skill by exact key or upgrade hint
    const existing = currentRows.find((r) => r.skill_key === skillKey)
      || (requestedAction === 'upgrade' ? currentRows.find((r) => r.domain === domain) : null)

    if (existing) {
      const animSpec = sanitizeAnimationSpec(parsed?.animationSpec, existing.domain, Number(existing.is_secret_power) === 1)
      const prevTriggers = Array.isArray(safeParse(existing.triggers, [])) ? safeParse(existing.triggers, []) : []
      const mergedTriggers = [...new Set([...prevTriggers, ...triggers])].map(sanitizeSkillTrigger).filter(Boolean).slice(0, 12)
      const res = existingImpulse
        ? { prevLevel: Number(existing.level), newLevel: Number(existing.level), upgraded: false }
        : addXpToSkillRow(existing, xpGain, createdAt)
      run(
        `UPDATE agent_skills
         SET triggers = ?, directive = ?, animation_spec = ?, crafted_by = ?, source_outjob_id = COALESCE(?, source_outjob_id), updated_at = ?
         WHERE id = ?`,
        JSON.stringify(mergedTriggers),
        directive || existing.directive || '',
        JSON.stringify(animSpec),
        craftedBy,
        outjobId,
        createdAt,
        existing.id,
      )
      const action = res.upgraded ? 'upgraded' : 'xp'
      const summary = res.upgraded
        ? `Outjob (${workLabel}) → Skill ‚${existing.name}‘ auf Lv.${res.newLevel} gesteigert + eigene Animation aktualisiert`
        : `Outjob (${workLabel}) → Skill ‚${existing.name}‘ (+${xpGain} XP) mit eigener Animation verfeinert`
      if (!existingImpulse) {
        run(
          `INSERT OR IGNORE INTO skill_impulses
           (source_key, event_id, job_id, mission_id, agent_id, role, domain, difficulty, xp_gain, skill_key, skill_name, action, prev_level, new_level, is_secret_power, summary, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          sourceKey, null, sourceRow.id, null, targetAgent.id, sourceRow.role, domain, difficulty, xpGain,
          existing.skill_key, existing.name, action, res.prevLevel, res.newLevel, Number(existing.is_secret_power) || 0, summary, createdAt,
        )
      }
      const hydrated = hydrateSkillRow(get('SELECT * FROM agent_skills WHERE id = ?', existing.id))
      return {
        action,
        craftedBy,
        agentId: targetAgent.id,
        role: sourceRow.role,
        domain,
        skill: hydrated,
        skillKey: hydrated.skillKey,
        skillName: hydrated.name,
        prevLevel: res.prevLevel,
        newLevel: res.newLevel,
        xpGain,
        animationSpec: hydrated.animationSpec,
        summary,
        autoFused: null,
      }
    }

    // 3. Auto-fuse if full & enabled before inserting new skill
    let autoFused = null
    if (currentRows.length >= capacity && autoFuse && allowFusion) {
      const candidates = findFusionCandidates(currentRows)
      if (candidates.length) {
        autoFused = performFusionTx(targetAgent.id, sourceRow.role, candidates[0], {
          sourceKey: `${sourceKey}:autofuse`,
          trigger: 'auto',
          createdAt,
        })
        currentRows = all('SELECT * FROM agent_skills WHERE agent_id = ? ORDER BY slot_index ASC', targetAgent.id)
      }
    }

    // 4. Free slot -> create model-crafted skill + its own animationSpec
    if (currentRows.length < capacity) {
      const skillId = newId('skill')
      let initLevel = 1
      let initXp = xpGain
      let nextXp = skillNextXpForLevel(1)
      while (initXp >= nextXp && initLevel < 9) {
        initXp -= nextXp
        initLevel += 1
        nextXp = skillNextXpForLevel(initLevel)
      }
      const powerValue = 8 + initLevel * 4 + Math.floor(initXp / 10)
      const animSpec = sanitizeAnimationSpec(parsed?.animationSpec, domain, false)
      run(
        `INSERT INTO agent_skills
         (id, agent_id, role, skill_key, name, short_label, icon, domain, origin_work, level, xp, next_xp, is_secret_power, power_value, fused_from, slot_index, triggers, directive, animation_spec, crafted_by, source_outjob_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, '[]', ?, ?, ?, ?, ?, ?, ?, ?)`,
        skillId, targetAgent.id, sourceRow.role, skillKey, skillName, shortLabel, icon, domain, originWork,
        initLevel, initXp, nextXp, powerValue, currentRows.length,
        JSON.stringify(triggers), directive, JSON.stringify(animSpec), craftedBy, outjobId, createdAt, createdAt,
      )
      const summary = `Outjob (${workLabel}) → Neuer Skill ‚${skillName}‘ (Lv.${initLevel}) samt eigener Animation erstellt`
      if (!existingImpulse) {
        run(
          `INSERT OR IGNORE INTO skill_impulses
           (source_key, event_id, job_id, mission_id, agent_id, role, domain, difficulty, xp_gain, skill_key, skill_name, action, prev_level, new_level, is_secret_power, summary, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          sourceKey, null, sourceRow.id, null, targetAgent.id, sourceRow.role, domain, difficulty, xpGain,
          skillKey, skillName, 'learned', 0, initLevel, 0, summary, createdAt,
        )
      }
      const hydrated = hydrateSkillRow(get('SELECT * FROM agent_skills WHERE id = ?', skillId))
      return {
        action: 'learned',
        craftedBy,
        agentId: targetAgent.id,
        role: sourceRow.role,
        domain,
        skill: hydrated,
        skillKey: hydrated.skillKey,
        skillName: hydrated.name,
        prevLevel: 0,
        newLevel: initLevel,
        xpGain,
        animationSpec: hydrated.animationSpec,
        summary,
        autoFused,
      }
    }

    // 5. Pool full (no auto-fuse) -> reinforce matching slot and attach crafted animation
    const recipient = currentRows.find((s) => s.domain === domain) || currentRows[0]
    const reducedXp = Math.max(4, Math.round(xpGain * 0.75))
    const res = existingImpulse
      ? { prevLevel: Number(recipient.level), newLevel: Number(recipient.level), upgraded: false }
      : addXpToSkillRow(recipient, reducedXp, createdAt)
    const animSpec = sanitizeAnimationSpec(parsed?.animationSpec, recipient.domain, Number(recipient.is_secret_power) === 1)
    const prevTriggers = Array.isArray(safeParse(recipient.triggers, [])) ? safeParse(recipient.triggers, []) : []
    const mergedTriggers = [...new Set([...prevTriggers, ...triggers])].map(sanitizeSkillTrigger).filter(Boolean).slice(0, 12)
    run(
      `UPDATE agent_skills
       SET triggers = ?, directive = ?, animation_spec = ?, crafted_by = ?, source_outjob_id = COALESCE(?, source_outjob_id), updated_at = ?
       WHERE id = ?`,
      JSON.stringify(mergedTriggers),
      directive || recipient.directive || '',
      JSON.stringify(animSpec),
      craftedBy,
      outjobId,
      createdAt,
      recipient.id,
    )
    const action = res.upgraded ? 'upgraded' : 'xp'
    const summary = `Outjob · Pool voll (${workLabel}) → ‚${recipient.name}‘ gestärkt (Fusion bereit)`
    if (!existingImpulse) {
      run(
        `INSERT OR IGNORE INTO skill_impulses
         (source_key, event_id, job_id, mission_id, agent_id, role, domain, difficulty, xp_gain, skill_key, skill_name, action, prev_level, new_level, is_secret_power, summary, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        sourceKey, null, sourceRow.id, null, targetAgent.id, sourceRow.role, domain, difficulty, reducedXp,
        recipient.skill_key, recipient.name, action, res.prevLevel, res.newLevel, Number(recipient.is_secret_power) || 0, summary, createdAt,
      )
    }
    const hydrated = hydrateSkillRow(get('SELECT * FROM agent_skills WHERE id = ?', recipient.id))
    return {
      action,
      craftedBy,
      agentId: targetAgent.id,
      role: sourceRow.role,
      domain,
      skill: hydrated,
      skillKey: hydrated.skillKey,
      skillName: hydrated.name,
      prevLevel: res.prevLevel,
      newLevel: res.newLevel,
      xpGain: reducedXp,
      animationSpec: hydrated.animationSpec,
      summary,
      autoFused: null,
      poolFull: true,
    }
  })
}
