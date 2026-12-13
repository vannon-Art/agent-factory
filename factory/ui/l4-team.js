// Neun feste Rollenplaetze aus cast.js. Aktivitaet und Wachstum stammen
// ausschliesslich aus realen Job- und Agentendaten, nie aus erfundenen Zahlen.
import { CAST, portraitSrc } from '/ui/cast.js'

export function growthTierFor(completedJobs, tokens) {
  if (completedJobs >= 12 || tokens >= 100000) return 4
  if (completedJobs >= 5 || tokens >= 25000) return 3
  if (completedJobs >= 1 || tokens > 0) return 2
  return 1
}

export function deriveTeamSlots(status = {}, board = { threads: [] }, progression = null) {
  const jobs = Array.isArray(status?.jobs) ? status.jobs : []
  const agents = Array.isArray(status?.agents) ? status.agents : []
  const threads = Array.isArray(board?.threads) ? board.threads : []
  const runningIds = new Set((status?.runningJobs || []).map((j) => j.role))
  const waitingRoles = new Set((status?.waitingJobs || []).map((j) => j.role))
  const roleProgressions = progression?.roles && typeof progression.roles === 'object' ? progression.roles : {}

  const pingByRole = new Map()
  for (const t of threads) {
    for (const p of t.pings || []) {
      const prev = pingByRole.get(p.role)
      if (p.state === 'open' || (!prev && p.state)) pingByRole.set(p.role, p.state)
    }
  }

  return CAST.map((member, slotIndex) => {
    const roleJobs = jobs.filter((j) => j.role === member.role)
    const roleAgents = agents.filter((a) => a.role === member.role && a.state === 'active')
    const activeCount = roleJobs.filter((j) => j.state === 'running').length
    const isRunning = activeCount > 0 || runningIds.has(member.role)
    const isWaiting = !isRunning && (waitingRoles.has(member.role) || roleJobs.some((j) => j.state === 'waiting'))
    const completed = roleJobs.filter((j) => j.state === 'complete' && Number(j.exit) === 0).length
    const failed = roleJobs.filter((j) => j.state === 'failed' || (j.state === 'complete' && Number(j.exit) > 0)).length
    const agentJobSum = roleAgents.reduce((sum, a) => sum + Number(a.jobs || 0), 0)
    const jobsTotal = Math.max(roleJobs.length, agentJobSum)
    const tokensTotal = Math.max(
      roleJobs.reduce((sum, j) => sum + Number(j.tokens || 0) + Number(j.completion || 0), 0),
      roleAgents.reduce((sum, a) => sum + Number(a.tokens || 0), 0),
    )
    const pingState = pingByRole.get(member.role) || null
    const activity = isRunning ? 'working' : isWaiting ? 'waiting' : pingState === 'open' ? 'pinged' : jobsTotal > 0 ? 'recent' : 'idle'
    const prog = roleProgressions[member.role] || null
    const fallbackTier = growthTierFor(Math.max(completed, agentJobSum), tokensTotal)
    const level = prog ? Number(prog.level || 1) : fallbackTier

    return {
      slot: slotIndex,
      role: member.role,
      name: member.name,
      accent: member.accent,
      portrait: portraitSrc(member.role),
      activeInstances: roleAgents.length,
      isRunning,
      isWaiting,
      activity,
      pingState,
      jobsTotal,
      completed,
      failed,
      tokensTotal,
      xp: prog ? Number(prog.xp || 0) : 0,
      level,
      milestones: Array.isArray(prog?.milestones) ? prog.milestones : [],
      growthTier: prog ? level : fallbackTier,
    }
  })
}
