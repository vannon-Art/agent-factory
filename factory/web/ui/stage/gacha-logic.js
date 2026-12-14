// Ziehung ohne Zufall.
//
// Die Karte steht vor dem Druck fest. Sie kommt aus echten Zaehlern:
// Die Gilde liefert die Sitze (Name, Rolle, Skills), die Agentenliste die Jobs
// je Rolle, die Progression das Rollen-Level. Ein Zug deckt nur auf, was schon
// da ist. Kein Wurf, kein Netzzugriff, kein neuer Agent.

const lower = (value) => String(value || '').toLowerCase()

function skillXp(seat) {
  const skills = Array.isArray(seat?.skills) ? seat.skills : []
  return skills.reduce((sum, skill) => sum + (Number(skill?.xp) || 0), 0)
}

function jobsOf(agent) {
  return Number(agent?.jobs) || 0
}

// Ein aktiver Agent je Rolle. Ein stillgelegter Agent besetzt keinen Sitz.
function agentsByRole(agents) {
  const map = new Map()
  for (const agent of Array.isArray(agents) ? agents : []) {
    if (!agent || !agent.role) continue
    if (agent.state && agent.state !== 'active') continue
    const role = lower(agent.role)
    if (!map.has(role)) map.set(role, agent)
  }
  return map
}

// Reihenfolge: belegte Sitze zuerst, dann Job-Zaehler absteigend, dann
// Skill-XP, dann Rolle und Sitz-ID. Rolle und ID sind stabil, damit derselbe
// Zustand immer dieselbe Karte gibt.
function orderedSeats(guild, agents) {
  const seats = Array.isArray(guild?.identities) && guild.identities.length
    ? guild.identities
    : (Array.isArray(guild?.team) ? guild.team : [])
  const byRole = agentsByRole(agents)
  return seats
    .map((seat) => ({ seat, agent: byRole.get(lower(seat?.role)) || null }))
    .sort((left, right) => {
      const byOccupied = (right.agent ? 1 : 0) - (left.agent ? 1 : 0)
      if (byOccupied) return byOccupied
      const byJobs = jobsOf(right.agent) - jobsOf(left.agent)
      if (byJobs) return byJobs
      const byXp = skillXp(right.seat) - skillXp(left.seat)
      if (byXp) return byXp
      const byRole = String(left.seat?.role || '').localeCompare(String(right.seat?.role || ''))
      if (byRole) return byRole
      return String(left.seat?.id || '').localeCompare(String(right.seat?.id || ''))
    })
}

export function pickPullCard({ guild = null, agents = [], progression = null } = {}) {
  const ordered = orderedSeats(guild, agents)
  if (!ordered.length) return { kind: 'empty', card: null }

  const { seat, agent } = ordered[0]
  const role = String(seat?.role || '')
  const roleLabel = seat?.roleLabel || role
  const level = Math.max(1, Number(progression?.roles?.[role]?.level) || 1)
  const locked = !agent
  const agentsInRole = locked ? 0 : 1

  return {
    kind: 'card',
    card: {
      locked,
      role,
      roleLabel,
      name: seat?.name || agent?.name || role,
      level,
      jobs: jobsOf(agent),
      agentsInRole,
      required: 1,
      // Ein gesperrter Sitz nennt den Zaehler, der fehlt. Er wird nicht
      // heimlich gefuellt.
      hint: locked ? `Kein laufender Agent der Rolle ${roleLabel}` : '',
      note: locked
        ? `Agenten ${agentsInRole}/${1}`
        : `im Team · ${agent.id} · ${jobsOf(agent)} Jobs`,
    },
  }
}
