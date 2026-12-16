// Lernimpulse und Pool-Sicht: aus abgeschlossenen Jobs/Stufen werden XP-Impulse,
// die den rollenspezifischen Pool fuellen; dazu Auto-Fusion und Konsolidierung.
import { all, get, run, tx } from '../db.mjs'
import { nowIso, newId } from '../store.mjs'
import { computeAgentWorkMetrics, listAgentComboStats, recordAgentWorkTelemetry } from '../skill-telemetry.mjs'
import { DOMAIN_META } from './catalog.mjs'
import { cleanPlainText, safeParse } from './shared.mjs'
import { classifyWorkDomain, selectSkillSpec, computeWorkDifficulty, resolvePoolCapacity, roleAffinity, skillNextXpForLevel, defaultTriggersForSkill } from './classify.mjs'
import { detectWorkSpecialization } from './specializations.mjs'
import { hydrateSkillRow, hydrateImpulseRow, findFusionCandidates, performFusionTx, compactAgentSlots, recipeForPair, addXpToSkillRow } from './fusion.mjs'
import { sanitizeAnimationSpec, defaultAnimationSpecForDomain, sanitizeSkillDirective, sanitizeSkillPromptLabel } from './sanitize.mjs'
import { skillStepsView } from './steps.mjs'
import { listPackages } from './importer.mjs'
export function resolveAgentForWork(jobAgentId, role) {
  if (jobAgentId) {
    const exact = get('SELECT id, role FROM agents WHERE id = ?', jobAgentId)
    if (exact) return exact
  }
  const active = get(`SELECT id, role FROM agents WHERE role = ? AND state = 'active' ORDER BY created_at ASC LIMIT 1`, role)
  if (active) return active
  const any = get('SELECT id, role FROM agents WHERE role = ? ORDER BY created_at ASC LIMIT 1', role)
  if (any) return any
  return { id: `role-${role}`, role }
}

export function applyLearningImpulseTx({
  sourceKey,
  eventId = null,
  jobId = null,
  missionId = null,
  agentId,
  role,
  domain,
  spec,
  difficulty,
  baseXp,
  createdAt,
}) {
  const already = get('SELECT id FROM skill_impulses WHERE source_key = ?', sourceKey)
  if (already || !get('SELECT id FROM agents WHERE id = ?', agentId)) return null // FK-Guard: ohne Agentenzeile kein Impuls (Audit skill.sync_error)

  const aff = roleAffinity(role)
  const isPreferred = aff.preferred.includes(domain)
  const mult = isPreferred ? aff.bonusMult : 1.0
  const xpGain = Math.max(4, Math.round(baseXp * mult))

  const prefRow = get('SELECT * FROM agent_skill_prefs WHERE agent_id = ?', agentId)
  const ledgerSum = get('SELECT COALESCE(SUM(xp_delta), 0) AS xp FROM progression_ledger WHERE agent_id = ? OR (agent_id IS NULL AND role = ?)', agentId, role)
  const approxLvl = Number(ledgerSum?.xp || 0) >= 320 ? 4 : Number(ledgerSum?.xp || 0) >= 140 ? 3 : Number(ledgerSum?.xp || 0) >= 40 ? 2 : 1
  const capacity = resolvePoolCapacity(approxLvl, prefRow)
  const autoFuse = Number(prefRow?.auto_fuse || 0) === 1

  const existingRow = get('SELECT * FROM agent_skills WHERE agent_id = ? AND skill_key = ?', agentId, spec.key)
  const workLabel = DOMAIN_META[domain]?.label || domain
  const originLabel = `${workLabel} · ${spec.origin}`

  if (existingRow) {
    const res = addXpToSkillRow(existingRow, xpGain, createdAt)
    const action = res.upgraded ? 'upgraded' : 'xp'
    const summary = res.upgraded
      ? `Arbeit an ${workLabel} abgeschlossen → Skill ‚${existingRow.name}‘ auf Lv.${res.newLevel} gesteigert`
      : `Arbeit an ${workLabel} abgeschlossen → Skill ‚${existingRow.name}‘ (+${xpGain} Skill-XP)`
    run(
      `INSERT OR IGNORE INTO skill_impulses
       (source_key, event_id, job_id, mission_id, agent_id, role, domain, difficulty, xp_gain, skill_key, skill_name, action, prev_level, new_level, is_secret_power, summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      sourceKey, eventId, jobId, missionId, agentId, role, domain, difficulty, xpGain,
      existingRow.skill_key, existingRow.name, action, res.prevLevel, res.newLevel, Number(existingRow.is_secret_power) || 0, summary, createdAt,
    )
    return {
      action,
      agentId,
      role,
      domain,
      skillKey: existingRow.skill_key,
      skillName: existingRow.name,
      prevLevel: res.prevLevel,
      newLevel: res.newLevel,
      xpGain,
      summary,
      autoFused: null,
    }
  }

  let currentSkills = all('SELECT * FROM agent_skills WHERE agent_id = ? ORDER BY slot_index ASC', agentId)
  let autoFused = null

  // Wenn der Pool voll ist und Auto-Fusion aktiv ist, erst kompatible Skills konsolidieren.
  if (currentSkills.length >= capacity && autoFuse) {
    const candidates = findFusionCandidates(currentSkills)
    if (candidates.length) {
      autoFused = performFusionTx(agentId, role, candidates[0], {
        sourceKey: `${sourceKey}:autofuse`,
        trigger: 'auto',
        createdAt,
      })
      currentSkills = all('SELECT * FROM agent_skills WHERE agent_id = ? ORDER BY slot_index ASC', agentId)
    }
  }

  if (currentSkills.length < capacity) {
    const skillId = newId('skill')
    const initNext = skillNextXpForLevel(1)
    let initLevel = 1
    let initXp = xpGain
    let nextXp = initNext
    while (initXp >= nextXp && initLevel < 9) {
      initXp -= nextXp
      initLevel += 1
      nextXp = skillNextXpForLevel(initLevel)
    }
    const powerValue = 8 + initLevel * 4 + Math.floor(initXp / 10)
    const initTriggers = defaultTriggersForSkill(domain, spec)
    const initDirective = cleanPlainText(`Wende ‚${spec.name}‘ (${originLabel}) gezielt auf passende Arbeitspakete an.`, 240)
    const initAnim = defaultAnimationSpecForDomain(domain, false)
    run(
      `INSERT INTO agent_skills
       (id, agent_id, role, skill_key, name, short_label, icon, domain, origin_work, level, xp, next_xp, is_secret_power, power_value, fused_from, slot_index, triggers, directive, animation_spec, crafted_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, '[]', ?, ?, ?, ?, 'system', ?, ?)`,
      skillId, agentId, role, spec.key, spec.name, spec.shortLabel, spec.icon, domain, originLabel,
      initLevel, initXp, nextXp, powerValue, currentSkills.length,
      JSON.stringify(initTriggers), initDirective, JSON.stringify(initAnim), createdAt, createdAt,
    )
    const summary = `Arbeit an ${workLabel} abgeschlossen → Neuer Skill ‚${spec.name}‘ (Lv.${initLevel}) erlernt`
    run(
      `INSERT OR IGNORE INTO skill_impulses
       (source_key, event_id, job_id, mission_id, agent_id, role, domain, difficulty, xp_gain, skill_key, skill_name, action, prev_level, new_level, is_secret_power, summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      sourceKey, eventId, jobId, missionId, agentId, role, domain, difficulty, xpGain,
      spec.key, spec.name, 'learned', 0, initLevel, 0, summary, createdAt,
    )
    return {
      action: 'learned',
      agentId,
      role,
      domain,
      skillKey: spec.key,
      skillName: spec.name,
      prevLevel: 0,
      newLevel: initLevel,
      xpGain,
      summary,
      autoFused,
    }
  }

  // Pool ist voll (Auto-Fusion aus): verwandten Skill im Pool staerken,
  // waehrend das Fusionssignal auf dem Node/Drawer aktiv bleibt.
  const recipient = currentSkills.find((s) => s.domain === domain) || currentSkills[0]
  const res = addXpToSkillRow(recipient, Math.max(4, Math.round(xpGain * 0.75)), createdAt)
  const action = res.upgraded ? 'upgraded' : 'xp'
  const summary = res.upgraded
    ? `Pool voll · Arbeit an ${workLabel} → ‚${recipient.name}‘ auf Lv.${res.newLevel} gesteigert (Fusion bereit)`
    : `Pool voll · Arbeit an ${workLabel} → ‚${recipient.name}‘ (+${Math.max(4, Math.round(xpGain * 0.75))} XP, Fusion bereit)`
  run(
    `INSERT OR IGNORE INTO skill_impulses
     (source_key, event_id, job_id, mission_id, agent_id, role, domain, difficulty, xp_gain, skill_key, skill_name, action, prev_level, new_level, is_secret_power, summary, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    sourceKey, eventId, jobId, missionId, agentId, role, domain, difficulty, Math.max(4, Math.round(xpGain * 0.75)),
    recipient.skill_key, recipient.name, action, res.prevLevel, res.newLevel, Number(recipient.is_secret_power) || 0, summary, createdAt,
  )
  return {
    action,
    agentId,
    role,
    domain,
    skillKey: recipient.skill_key,
    skillName: recipient.name,
    prevLevel: res.prevLevel,
    newLevel: res.newLevel,
    xpGain: Math.max(4, Math.round(xpGain * 0.75)),
    summary,
    autoFused: null,
    poolFull: true,
  }
}

export function syncSkillImpulses({ jobs: providedJobs = null, stages: providedStages = null, endEvents: providedEndEvents = null } = {}) {
  // progression.mjs gibt dieselben Snapshot-Daten weiter. Der Poll liest
  // Jobs, Missions-Stufen und Job-Events dadurch nicht ein zweites Mal.
  const jobs = Array.isArray(providedJobs) ? providedJobs : all('SELECT * FROM jobs ORDER BY created_at ASC')
  const jobById = new Map(jobs.map((j) => [j.id, j]))
  const stages = Array.isArray(providedStages) ? providedStages : all('SELECT * FROM mission_stages ORDER BY updated_at ASC')

  const endEvents = providedEndEvents instanceof Map ? providedEndEvents : new Map()
  if (!(providedEndEvents instanceof Map)) {
    const eventRows = all(`SELECT seq, type, data FROM events WHERE type = 'job.end' ORDER BY seq DESC LIMIT 1000`)
    for (const r of eventRows) {
      const d = safeParse(r.data, {})
      if (d.jobId && !endEvents.has(d.jobId)) endEvents.set(String(d.jobId), Number(r.seq))
    }
  }

  const emitted = []
  let telemetryInserted = 0
  tx(() => {
    // Bereits bewertete Jobs werden gesammelt uebersprungen. Der Heartbeat
    // darf nicht fuer jeden historischen Job einen Einzel-SELECT ausfuehren.
    const telemetryJobIds = new Set(
      all('SELECT job_id FROM agent_work_telemetry').map((row) => String(row.job_id)),
    )
    // Telemetrie wird fuer jeden terminalen Arbeitsjob erfasst, nicht nur fuer
    // erfolgreiche XP-Impulse. recordAgentWorkTelemetry verwirft Polls,
    // Abbrueche und Skill-Outjobs selbst und dedupliziert ueber job_id.
    for (const job of jobs) {
      const jobId = String(job.id || '')
      if (!jobId || String(job.job_kind || 'work') === 'skill_outjob' || telemetryJobIds.has(jobId)) continue
      const contract = safeParse(job.contract, null)
      const taskDomain = classifyWorkDomain({ task: job.task, context: job.context, contract, role: job.role })
      const specialization = detectWorkSpecialization({
        role: job.role, task: job.task, context: job.context, contract,
      })?.id || ''
      const telemetry = recordAgentWorkTelemetry(job, { taskDomain, specialization })
      if (telemetry?.inserted) {
        telemetryInserted += 1
        telemetryJobIds.add(jobId)
      }
    }

    for (const job of jobs) {
      if (String(job.job_kind || 'work') === 'skill_outjob') continue
      if (job.state !== 'complete' || Number(job.exit) !== 0 || job.contract_error) continue
      const sourceKey = `skill_job:${job.id}`
      if (get('SELECT id FROM skill_impulses WHERE source_key = ?', sourceKey)) continue
      const pendingOrDoneOutjob = get(
        `SELECT id, state FROM jobs WHERE source_job_id = ? AND job_kind = 'skill_outjob' ORDER BY created_at DESC LIMIT 1`,
        job.id,
      )
      if (pendingOrDoneOutjob && ['queued', 'running', 'complete'].includes(pendingOrDoneOutjob.state)) continue
      if (Number(job.skill_outjob || 0) === 1 && !pendingOrDoneOutjob) continue

      const targetAgent = resolveAgentForWork(job.agent_id, job.role)
      const contract = safeParse(job.contract, null)
      const domain = classifyWorkDomain({ task: job.task, context: job.context, contract, role: job.role })
      const spec = selectSkillSpec(domain, { task: job.task, context: job.context, contract, role: job.role })
      const { difficulty, baseXp } = computeWorkDifficulty(job, { isStage: false })
      const createdAt = job.finished_at || job.created_at || nowIso()

      const res = applyLearningImpulseTx({
        sourceKey,
        eventId: endEvents.get(job.id) ?? null,
        jobId: job.id,
        missionId: null,
        agentId: targetAgent.id,
        role: job.role,
        domain,
        spec,
        difficulty,
        baseXp,
        createdAt,
      })
      if (res) emitted.push(res)
    }

    for (const st of stages) {
      if (st.state !== 'complete' || !st.job_id) continue
      const job = jobById.get(st.job_id)
      if (!job || job.state !== 'complete' || Number(job.exit) !== 0 || job.contract_error) continue
      const sourceKey = `skill_stage:${st.mission_id}:${st.stage}:${st.job_id}`
      if (get('SELECT id FROM skill_impulses WHERE source_key = ?', sourceKey)) continue

      const targetAgent = resolveAgentForWork(job.agent_id, job.role)
      const contract = safeParse(job.contract, null)
      const domain = classifyWorkDomain({ task: job.task, context: job.context, contract, role: job.role, stage: st.stage })
      const spec = selectSkillSpec(domain, { task: job.task, context: job.context, contract, role: job.role })
      const { difficulty, baseXp } = computeWorkDifficulty(job, { isStage: true })
      const createdAt = st.updated_at || nowIso()

      const res = applyLearningImpulseTx({
        sourceKey,
        eventId: endEvents.get(job.id) ?? null,
        jobId: st.job_id,
        missionId: st.mission_id,
        agentId: targetAgent.id,
        role: job.role,
        domain,
        spec,
        difficulty,
        baseXp,
        createdAt,
      })
      if (res) emitted.push(res)
    }
  })

  return { inserted: emitted.length, impulses: emitted, telemetryInserted }
}

export function buildSkillPoolView(agentId, role, agentLevel = 1) {
  const prefRow = get('SELECT * FROM agent_skill_prefs WHERE agent_id = ?', agentId)
  const capacity = resolvePoolCapacity(agentLevel, prefRow)
  const autoFuse = Number(prefRow?.auto_fuse || 0) === 1
  const skillRows = all('SELECT * FROM agent_skills WHERE agent_id = ? ORDER BY slot_index ASC, created_at ASC', agentId)
  const skills = skillRows.map(hydrateSkillRow)
  const stepsBySkill = skillStepsView(agentId)
  for (const skill of skills) skill.steps = stepsBySkill.get(skill.id) || []
  const fusionCandidates = findFusionCandidates(skills)
  const isFull = skills.length >= capacity
  const hasRedundancy = fusionCandidates.some((c) => c.isRedundant)
  const fusionReady = (isFull && fusionCandidates.length > 0) || hasRedundancy
  const workMetrics = computeAgentWorkMetrics(agentId, role)
  const comboStats = listAgentComboStats(agentId, 6)

  const recentImpulses = all('SELECT * FROM skill_impulses WHERE agent_id = ? ORDER BY created_at DESC, id DESC LIMIT 12', agentId)
    .map(hydrateImpulseRow)
  const specialization = workMetrics.specialization || detectWorkSpecialization({ role })?.id || ''

  return {
    agentId,
    role,
    capacity,
    used: skills.length,
    isFull,
    autoFuse,
    fusionReady,
    workMetrics,
    specialization,
    skillFrequencyBoost: workMetrics.skillFrequencyBoost || 1,
    comboStats,
    preferredDirections: roleAffinity(role).preferred.map((d) => ({ id: d, label: DOMAIN_META[d]?.label || d, short: DOMAIN_META[d]?.short || d, icon: DOMAIN_META[d]?.icon || '◆' })),
    packages: listPackages({ status: 'active' }).map((p) => ({ id: p.id, name: p.name, version: p.version, kind: p.kind, source: p.source, trust: p.trust })),
    skills,
    fusionCandidates,
    recentImpulses,
    latestImpulse: recentImpulses[0] || null,
  }
}

export function fuseAgentSkills(agentId, { skillIds = null, trigger = 'manual' } = {}) {
  const agent = get('SELECT id, role FROM agents WHERE id = ?', agentId)
  const fallbackRole = agent?.role || get('SELECT role FROM agent_skills WHERE agent_id = ? LIMIT 1', agentId)?.role
  if (!agent && !fallbackRole) {
    throw Object.assign(new Error('Agent unbekannt'), { code: 'not_found' })
  }
  const role = agent?.role || fallbackRole

  const outcome = tx(() => {
    const rows = all('SELECT * FROM agent_skills WHERE agent_id = ? ORDER BY slot_index ASC', agentId)
    const skills = rows.map(hydrateSkillRow)
    if (skills.length < 2) {
      throw Object.assign(new Error('Mindestens zwei Skills fuer eine Fusion noetig'), { code: 'bad_request' })
    }

    let candidate = null
    const candidates = findFusionCandidates(skills)
    if (Array.isArray(skillIds) && skillIds.length >= 2) {
      const wanted = new Set(skillIds.map(String))
      candidate = candidates.find((c) => c.skillIds.every((id) => wanted.has(id)) && wanted.size === c.skillIds.length)
      if (!candidate) {
        const picked = skills.filter((s) => wanted.has(s.id))
        if (picked.length < 2) throw Object.assign(new Error('Ausgewaehlte Skills nicht gefunden'), { code: 'bad_request' })
        const [a, b] = picked
        const recipe = recipeForPair(a, b) || {
          key: `sp-custom-${a.domain}`,
          name: `${DOMAIN_META[a.domain]?.short || a.domain}-Synthese`,
          shortLabel: `${DOMAIN_META[a.domain]?.short || 'Syn'}⚡`,
          icon: '⚡',
          domain: a.domain,
          reason: 'Manuelle Konsolidierung',
          isRedundant: a.domain === b.domain,
        }
        candidate = {
          id: 'manual',
          skillIds: picked.map((s) => s.id),
          sourceNames: picked.map((s) => s.name),
          targetKey: recipe.key,
          targetName: recipe.name,
          targetShort: recipe.shortLabel,
          targetIcon: recipe.icon,
          targetDomain: recipe.domain,
          resultingLevel: Math.min(9, Math.max(...picked.map((s) => s.level)) + 1),
          resultingPower: Math.round(picked.reduce((sum, s) => sum + s.powerValue, 0) * 1.45) + 8,
          reason: recipe.reason,
          isRedundant: Boolean(recipe.isRedundant),
          freedSlots: picked.length - 1,
        }
      }
    } else {
      candidate = candidates[0] || null
    }

    if (!candidate) {
      throw Object.assign(new Error('Keine kompatiblen Skills zur Fusion verfuegbar'), { code: 'bad_request' })
    }
    return performFusionTx(agentId, role, candidate, { trigger })
  })

  if (!outcome) {
    throw Object.assign(new Error('Fusion konnte nicht durchgefuehrt werden'), { code: 'bad_request' })
  }
  return {
    ok: true,
    ...outcome,
    skillPool: buildSkillPoolView(agentId, role),
  }
}

export function setAgentAutoFuse(agentId, enabled) {
  const agent = get('SELECT id, role FROM agents WHERE id = ?', agentId)
  if (!agent) {
    throw Object.assign(new Error('Agent unbekannt'), { code: 'not_found' })
  }
  const flag = enabled ? 1 : 0
  const now = nowIso()
  run(
    `INSERT INTO agent_skill_prefs (agent_id, auto_fuse, max_slots, updated_at)
     VALUES (?, ?, 4, ?)
     ON CONFLICT(agent_id) DO UPDATE SET auto_fuse = excluded.auto_fuse, updated_at = excluded.updated_at`,
    agentId, flag, now,
  )
  return {
    ok: true,
    agentId,
    autoFuse: flag === 1,
    skillPool: buildSkillPoolView(agentId, agent.role),
  }
}
