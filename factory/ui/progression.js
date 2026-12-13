// Reine Progressions-Ansichten fuer Schwarm, Buehne und Akte.
// Alle XP-, Level-, Skill-Pool-, Fusions- und Belegdaten stammen aus /api/progression
// oder echten terminalen DB-Ergebnissen — niemals aus Polls oder Renderzyklen.
export function buildProgressionIndex(progSnapshot = null) {
  const byAgent = new Map()
  const byRole = new Map()
  if (!progSnapshot || typeof progSnapshot !== 'object') {
    return { byAgent, byRole, swarm: null, calibration: null, recentImpulses: [] }
  }
  for (const [id, prof] of Object.entries(progSnapshot.agents || {})) {
    byAgent.set(id, prof)
  }
  for (const [role, prof] of Object.entries(progSnapshot.roles || {})) {
    byRole.set(role, prof)
  }
  return {
    byAgent,
    byRole,
    swarm: progSnapshot.swarm || null,
    calibration: progSnapshot.calibration || null,
    recentImpulses: Array.isArray(progSnapshot.recentImpulses) ? progSnapshot.recentImpulses : [],
    recentActivations: Array.isArray(progSnapshot.recentActivations) ? progSnapshot.recentActivations : [],
  }
}

export function normalizeAnimSpec(raw = null) {
  const presets = ['arc-pulse', 'ember-burst', 'crystal-orbit', 'prism-wave', 'rune-flash', 'void-ripple']
  const shapes = ['ring', 'hex', 'star', 'wave', 'spark', 'shield']
  const trails = ['dashed', 'dotted', 'solid', 'orbit']
  const src = raw && typeof raw === 'object' ? raw : {}
  const hexOk = (c) => /^#[0-9a-f]{6}$/i.test(String(c || ''))
  return {
    preset: presets.includes(src.preset) ? src.preset : 'crystal-orbit',
    auraShape: shapes.includes(src.auraShape) ? src.auraShape : 'ring',
    trailStyle: trails.includes(src.trailStyle) ? src.trailStyle : 'orbit',
    primaryColor: hexOk(src.primaryColor) ? String(src.primaryColor) : '#38bdf8',
    secondaryColor: hexOk(src.secondaryColor) ? String(src.secondaryColor) : '#a855f7',
    durationMs: Math.max(700, Math.min(4500, Number(src.durationMs) || 1700)),
    particleCount: Math.max(2, Math.min(8, Number(src.particleCount) || 4)),
    intensity: Math.max(1, Math.min(3, Number(src.intensity) || 2)),
    label: String(src.label || 'Skill-Aura').slice(0, 32),
  }
}

export function resolveActiveSkillActivations(agent, jobs = [], progIndex = null, recentEvents = [], now = Date.now()) {
  if (!agent) return []
  const TTL_MS = 6800
  const byKey = new Map()
  const addAct = (raw) => {
    if (!raw) return
    const key = String(raw.skillKey || raw.skillName || '').trim()
    if (!key) return
    const spec = normalizeAnimSpec(raw.animationSpec)
    if (!byKey.has(key)) {
      byKey.set(key, {
        skillId: raw.skillId || null,
        skillKey: raw.skillKey || key,
        skillName: raw.skillName || key,
        level: Number(raw.level || 1),
        isSecretPower: Boolean(raw.isSecretPower),
        matchReason: raw.matchReason || '',
        animationSpec: spec,
        createdAt: raw.createdAt || null,
      })
    }
  }

  for (const job of jobs || []) {
    if (String(job.jobKind || 'work') === 'skill_outjob') continue
    const matchesAgent = (job.agentId && job.agentId === agent.id) || (!job.agentId && job.role === agent.role)
    if (!matchesAgent) continue
    const isLive = job.state === 'running' || job.state === 'queued'
    const finishedTs = job.finishedAt ? new Date(job.finishedAt).getTime() : 0
    const isRecent = finishedTs > 0 && (now - finishedTs) < TTL_MS
    if (!isLive && !isRecent) continue
    for (const act of (job.activatedSkills || [])) addAct(act)
  }

  for (const ev of [...(recentEvents || [])].reverse()) {
    if (String(ev?.type || '') !== 'skill.activated') continue
    const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : ev
    const matchesAgent = (p.agentId && p.agentId === agent.id) || (!p.agentId && p.role === agent.role)
    if (!matchesAgent) continue
    const ts = ev.t ? new Date(ev.t).getTime() : now
    if (Number.isFinite(ts) && (now - ts) < TTL_MS) addAct(p)
  }

  for (const act of (progIndex?.recentActivations || [])) {
    const matchesAgent = (act.agentId && act.agentId === agent.id) || (!act.agentId && act.role === agent.role)
    if (!matchesAgent) continue
    const ts = act.createdAt ? new Date(act.createdAt).getTime() : 0
    if (ts > 0 && (now - ts) < TTL_MS) addAct(act)
  }

  return [...byKey.values()].slice(0, 3)
}

export function customFxShapePath(shape, cx, cy, r = 46) {
  if (shape === 'hex') {
    return Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i - Math.PI / 6
      return `${i === 0 ? 'M' : 'L'} ${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`
    }).join(' ') + ' Z'
  }
  if (shape === 'star') {
    return Array.from({ length: 12 }, (_, i) => {
      const rad = i % 2 === 0 ? r + 4 : r - 7
      const a = (Math.PI / 6) * i - Math.PI / 2
      return `${i === 0 ? 'M' : 'L'} ${(cx + Math.cos(a) * rad).toFixed(1)} ${(cy + Math.sin(a) * rad).toFixed(1)}`
    }).join(' ') + ' Z'
  }
  if (shape === 'shield') {
    const w = r * 0.86
    const h = r * 0.96
    return `M ${cx} ${(cy - h).toFixed(1)} L ${(cx + w).toFixed(1)} ${(cy - h * 0.45).toFixed(1)} L ${(cx + w * 0.78).toFixed(1)} ${(cy + h * 0.55).toFixed(1)} L ${cx} ${(cy + h).toFixed(1)} L ${(cx - w * 0.78).toFixed(1)} ${(cy + h * 0.55).toFixed(1)} L ${(cx - w).toFixed(1)} ${(cy - h * 0.45).toFixed(1)} Z`
  }
  if (shape === 'spark') {
    return Array.from({ length: 8 }, (_, i) => {
      const rad = i % 2 === 0 ? r + 6 : r - 11
      const a = (Math.PI / 4) * i
      return `${i === 0 ? 'M' : 'L'} ${(cx + Math.cos(a) * rad).toFixed(1)} ${(cy + Math.sin(a) * rad).toFixed(1)}`
    }).join(' ') + ' Z'
  }
  return ''
}

export function deriveSwarmProgress(progSnapshot = null, teamSlots = []) {
  const swarm = progSnapshot?.swarm || {}
  const activeSlots = (teamSlots || []).filter((s) => s.jobsTotal > 0 || s.xp > 0)
  return {
    totalXp: Number(swarm.totalXp || 0),
    avgLevel: Number(swarm.avgLevel || 1),
    cleanJobs: Number(swarm.cleanJobs || 0),
    receiptChains: Number(swarm.receiptChains || 0),
    missionStages: Number(swarm.missionStages || 0),
    failedExperiences: Number(swarm.failedExperiences || 0),
    activeRoles: Number(swarm.activeRoles || activeSlots.length),
    skillsCount: Number(swarm.skillsCount || 0),
    secretPowers: Number(swarm.secretPowers || 0),
    fusionReadyAgents: Number(swarm.fusionReadyAgents || 0),
    calibrationBasis: progSnapshot?.calibration?.basis || 'default_baseline',
    thresholds: progSnapshot?.calibration?.thresholds || [0, 40, 140, 320],
  }
}

