// Die Lesesicht auf das Ledger: XP, Level, Meilensteine, Historie je Rolle und
// Agent. Zwei Zahlen, zwei Rechenwege: `swarm.totalXp` summiert alle Zeilen,
// `xp` je Agent summiert dessen Zeilen plus die rollenweiten Buchungen ohne
// agent_id. Die Agentensumme ist deshalb keine Partition der Gesamtsumme.
import { all, get } from '../db.mjs'
import { buildSkillPoolView, recentSkillActivations, recentSkillImpulses } from '../skills.mjs'
import { MILESTONE_DEFS, calibrateLevelThresholds, levelForXp, safeParse } from './rules.mjs'
import { syncProgression } from './ledger.mjs'

function summarizeEntries(entries, thresholds) {
  let xp = 0
  let cleanJobs = 0
  let warnJobs = 0
  let failedExperiences = 0
  let delegations = 0
  let receiptChains = 0
  let pingsAnswered = 0
  let missionStages = 0

  for (const e of entries) {
    xp += Number(e.xp_delta || 0)
    if (e.category === 'job_success') cleanJobs += 1
    else if (e.category === 'job_warn') warnJobs += 1
    else if (e.category === 'clean_delegation') delegations += 1
    else if (e.category === 'receipt_chain_complete') receiptChains += 1
    else if (e.category === 'ping_answered') pingsAnswered += 1
    else if (e.category === 'mission_stage_verified') missionStages += 1
    else if (e.outcome === 'experience_only') failedExperiences += 1
  }

  const lvl = levelForXp(xp, thresholds)
  const stats = { xp, cleanJobs, warnJobs, failedExperiences, delegations, receiptChains, pingsAnswered, missionStages }
  const milestones = MILESTONE_DEFS
    .filter((m) => m.test(stats))
    .map((m) => ({ id: m.id, label: m.label }))

  const history = entries.slice(-25).reverse().map((e) => ({
    id: Number(e.id),
    sourceKey: e.source_key,
    eventId: e.event_id !== null && e.event_id !== undefined ? Number(e.event_id) : null,
    agentId: e.agent_id || null,
    role: e.role,
    category: e.category,
    xpDelta: Number(e.xp_delta || 0),
    outcome: e.outcome,
    reason: e.reason,
    refId: e.ref_id || null,
    meta: safeParse(e.meta, {}),
    createdAt: e.created_at,
  }))

  return {
    xp,
    ...lvl,
    stats,
    milestones,
    receiptSummary: {
      fullChains: receiptChains,
      pingsAnswered,
    },
    latestReward: history.find((h) => h.xpDelta > 0) || history[0] || null,
    history,
  }
}

export function progressionSnapshot() {
  syncProgression()

  const rows = all('SELECT * FROM progression_ledger ORDER BY created_at ASC, id ASC')
  const agents = all('SELECT id, role, owner, state, jobs, tokens, created_at FROM agents ORDER BY created_at ASC')
  const totalJobs = Number(get("SELECT COUNT(*) AS n FROM jobs WHERE COALESCE(job_kind, 'work') != 'skill_outjob' AND state IN ('complete', 'failed', 'cancelled', 'blocked')")?.n || 0)

  const xpByRoleRaw = new Map()
  for (const r of rows) {
    xpByRoleRaw.set(r.role, (xpByRoleRaw.get(r.role) || 0) + Number(r.xp_delta || 0))
  }
  const positiveRoleXps = [...xpByRoleRaw.values()].filter((v) => v > 0).sort((a, b) => a - b)
  const medianRoleXp = positiveRoleXps.length
    ? positiveRoleXps[Math.floor(positiveRoleXps.length / 2)]
    : 0
  const calibration = calibrateLevelThresholds({ sampleJobs: totalJobs, medianRoleXp })

  const byRoleEntries = new Map()
  const byAgentEntries = new Map()
  for (const r of rows) {
    if (!byRoleEntries.has(r.role)) byRoleEntries.set(r.role, [])
    byRoleEntries.get(r.role).push(r)
    if (r.agent_id) {
      if (!byAgentEntries.has(r.agent_id)) byAgentEntries.set(r.agent_id, [])
      byAgentEntries.get(r.agent_id).push(r)
    }
  }

  const roles = {}
  for (const [role, entries] of byRoleEntries.entries()) {
    const summary = summarizeEntries(entries, calibration.thresholds)
    const primaryAgent = agents.find((a) => a.role === role && a.state === 'active') || agents.find((a) => a.role === role)
    const skillPool = buildSkillPoolView(primaryAgent ? primaryAgent.id : `role-${role}`, role, summary.level)
    roles[role] = { ...summary, skillPool }
  }

  const byAgent = {}
  for (const a of agents) {
    const specific = byAgentEntries.get(a.id) || []
    // Belegketten- und Legacy-Rollenbuchungen (agent_id NULL) fliessen nachvollziehbar
    // in die aktive Rollen-Sicht ein, ohne Duplikate zu zaehlen.
    const sharedRoleOnly = (byRoleEntries.get(a.role) || []).filter((r) => !r.agent_id)
    const combined = [...specific, ...sharedRoleOnly].sort((x, y) => String(x.created_at).localeCompare(String(y.created_at)) || x.id - y.id)
    const summary = summarizeEntries(combined, calibration.thresholds)
    const skillPool = buildSkillPoolView(a.id, a.role, summary.level)
    byAgent[a.id] = {
      agentId: a.id,
      role: a.role,
      owner: a.owner,
      state: a.state,
      ...summary,
      skillPool,
    }
  }

  const totalXp = rows.reduce((s, r) => s + Number(r.xp_delta || 0), 0)
  const activeProfiles = Object.values(roles)
  const agentPools = Object.values(byAgent).map((p) => p.skillPool).filter(Boolean)
  const skillsCount = agentPools.reduce((sum, pool) => sum + Number(pool.used || 0), 0)
  const secretPowers = agentPools.reduce((sum, pool) => sum + (pool.skills || []).filter((skill) => skill.isSecretPower).length, 0)
  const fusionReadyAgents = agentPools.filter((pool) => pool.fusionReady).length
  const avgLevel = activeProfiles.length
    ? Number((activeProfiles.reduce((s, p) => s + p.level, 0) / activeProfiles.length).toFixed(2))
    : 1

  return {
    ok: true,
    calibration,
    swarm: {
      totalXp,
      avgLevel,
      ledgerEntries: rows.length,
      activeRoles: activeProfiles.length,
      cleanJobs: activeProfiles.reduce((s, p) => s + p.stats.cleanJobs, 0),
      receiptChains: activeProfiles.reduce((s, p) => s + p.stats.receiptChains, 0),
      missionStages: activeProfiles.reduce((s, p) => s + p.stats.missionStages, 0),
      failedExperiences: activeProfiles.reduce((s, p) => s + p.stats.failedExperiences, 0),
      skillsCount,
      secretPowers,
      fusionReadyAgents,
    },
    roles,
    agents: byAgent,
    recentImpulses: recentSkillImpulses(30),
    recentActivations: recentSkillActivations(30),
  }
}

export function agentProgression(agentId) {
  const snap = progressionSnapshot()
  const direct = snap.agents[agentId]
  if (direct) {
    return { ok: true, calibration: snap.calibration, profile: direct }
  }
  const agentRow = get('SELECT id, role, owner, state FROM agents WHERE id = ?', agentId)
  if (!agentRow) {
    throw Object.assign(new Error('Agent unbekannt'), { code: 'not_found' })
  }
  return {
    ok: true,
    calibration: snap.calibration,
    profile: {
      agentId: agentRow.id,
      role: agentRow.role,
      owner: agentRow.owner,
      state: agentRow.state,
      ...summarizeEntries([], snap.calibration.thresholds),
      skillPool: buildSkillPoolView(agentRow.id, agentRow.role),
    },
  }
}
