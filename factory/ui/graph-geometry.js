// Geometrie und reine Helfer der Graph-Ansicht. Kein DOM, kein Zustand:
// nur Zahlen, Positionen und Umrechnungen, die Szene und Komposition teilen.
export const W = 1060
export const H = 560
// Feste Anker: der Besitzer links, der Schwarm als Traube, Router rechts.
// Die Zwoelf-Uhr-Position bleibt frei fuer die Sprechblase.
export const DAEMON = { dx: 800, dy: 280 }
export const PROVIDER = { px: 975, py: 280 }
export const SLOTS = [
  { x: 300, y: 130 }, { x: 470, y: 120 }, { x: 640, y: 168 },
  { x: 330, y: 390 }, { x: 500, y: 420 }, { x: 660, y: 380 },
]

export function loadState(ratio, cooling) {
  if (cooling || ratio > 0.9) return 'bad'
  if (ratio > 0.6) return 'warm'
  return 'signal'
}

export function edgeWidth(tokens) {
  return 1.4 + Math.min(6, Math.max(0, Math.log10((tokens || 0) + 10) - 0.6))
}

export function shortTask(text, max = 26) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  return clean.length > max ? clean.slice(0, max - 1).trimEnd() + '…' : clean
}

const LEAD_ROLES = new Set(['orchestrator', 'department-manager', 'team-lead'])
const VERIFY_ROLES = new Set(['crosscheck', 'test-agent', 'static-analyst', 'reviewer', 'auditor'])

function stableHash(value) {
  let hash = 2166136261
  const text = String(value || '')
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function computeDynamicLayout({
  nodes = [],
  jobs = [],
  pairs = new Map(),
  runningRoles = new Set(),
  pingState = new Map(),
  roleOfJob = new Map(),
  nodeOfRole = new Map(),
} = {}) {
  const posOf = new Map()
  const nodeTiers = new Map()
  const nodeColumns = new Map()
  if (!nodes.length) return { posOf, nodeTiers, nodeColumns, hierarchyActive: false }

  const jobById = new Map(jobs.map((job) => [job.id, job]))
  const delegChildren = new Map()
  const delegParents = new Map()
  let hasDelegations = false

  for (const job of jobs) {
    if (!job?.parentId || !job.role) continue
    const parentRole = roleOfJob.get(job.parentId) || jobById.get(job.parentId)?.role
    if (!parentRole || parentRole === job.role) continue
    if (!nodeOfRole.has(parentRole) || !nodeOfRole.has(job.role)) continue
    hasDelegations = true
    if (!delegChildren.has(parentRole)) delegChildren.set(parentRole, new Set())
    delegChildren.get(parentRole).add(job.role)
    if (!delegParents.has(job.role)) delegParents.set(job.role, new Set())
    delegParents.get(job.role).add(parentRole)
  }

  const depthByRole = new Map()
  for (const node of nodes) {
    if (LEAD_ROLES.has(node.role) || (delegChildren.has(node.role) && !delegParents.has(node.role))) {
      depthByRole.set(node.role, 1)
    }
  }
  for (let pass = 0; pass < Math.min(6, nodes.length); pass += 1) {
    for (const [parentRole, children] of delegChildren) {
      const parentDepth = depthByRole.get(parentRole) || 1
      for (const childRole of children) {
        const nextDepth = Math.min(3, parentDepth + 1)
        if (nextDepth > (depthByRole.get(childRole) || 0)) depthByRole.set(childRole, nextDepth)
      }
    }
  }

  for (const node of nodes) {
    const tier = depthByRole.get(node.role) || (LEAD_ROLES.has(node.role) ? 1 : VERIFY_ROLES.has(node.role) ? 3 : 2)
    nodeTiers.set(node.id, tier)
  }

  const liveJobCount = jobs.filter((job) => ['queued', 'running', 'waiting'].includes(String(job.state || ''))).length
  const hasPairs = Boolean(pairs && pairs.size)
  // Die sechs festen Plaetze tragen hoechstens sechs Figuren. Bei mehr
  // Agenten muss das Lanes-Layout ran, sonst stapeln sich die Restlichen auf
  // denselben Slot.
  const useBaselineSlots = nodes.length <= SLOTS.length && !hasDelegations && liveJobCount <= 1 && !hasPairs && jobs.length <= 1
  if (useBaselineSlots) {
    nodes.forEach((node, index) => {
      const slot = SLOTS[index % SLOTS.length]
      posOf.set(node.id, { x: slot.x, y: slot.y })
      nodeColumns.set(node.id, (index % 3) + 1)
    })
    return { posOf, nodeTiers, nodeColumns, hierarchyActive: false }
  }

  const laneX = [266, 458, 644]
  const lanes = [[], [], []]
  const overflow = []
  for (const node of nodes) {
    const tier = nodeTiers.get(node.id) || 2
    const preferredLane = Math.max(0, Math.min(2, tier - 1))
    if (lanes[preferredLane].length < 3) lanes[preferredLane].push(node)
    else overflow.push({ node, preferredLane })
  }

  // At most six nodes are shown. Moving overflow to the nearest free lane is
  // safer than vertical stacking; portrait and nameplate bounds stay separate.
  for (const item of overflow) {
    const candidates = [0, 1, 2]
      .filter((lane) => lanes[lane].length < 3)
      .sort((a, b) => (
        Math.abs(a - item.preferredLane) - Math.abs(b - item.preferredLane) ||
        lanes[a].length - lanes[b].length ||
        a - b
      ))
    const lane = candidates[0]
    if (lane === undefined) continue
    lanes[lane].push(item.node)
  }

  for (let lane = 0; lane < lanes.length; lane += 1) {
    const group = lanes[lane]
    const ySlots = group.length === 1
      ? [280]
      : group.length === 2
        ? [180, 380]
        : [112, 280, 420]
    group.forEach((node, index) => {
      const hash = stableHash(node.id + ':' + node.role)
      const runningShift = runningRoles.has(node.role) ? 9 : pingState.get(node.role) === 'open' ? -7 : 0
      const xJitter = ((hash % 5) - 2) * 1.25
      const yJitter = ((Math.floor(hash / 5) % 7) - 3) * 1.5
      posOf.set(node.id, {
        x: Math.round(laneX[lane] + runningShift + xJitter),
        y: Math.round(ySlots[index] + yJitter),
      })
      nodeColumns.set(node.id, lane + 1)
    })
  }

  return {
    posOf,
    nodeTiers,
    nodeColumns,
    hierarchyActive: hasDelegations || new Set(nodeTiers.values()).size > 1,
  }
}
