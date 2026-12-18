// Reine, deterministische Projektion des Workspace-Zustands in einen Graphen:
// nur echte Jobs, Missionen, Rollen, Threads und Deliverables. Es werden keine
// Knoten oder Kanten erfunden; IDs, Sortierung und Feldnamen bleiben stabil,
// damit API, UI und Tests denselben Zustand sehen.

const MAX_LABEL = 80

const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const asList = (value) => (Array.isArray(value) ? value : [])

function clip(text, max = MAX_LABEL) {
  const value = clean(text)
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

function makeNode({
  id, type, label, state = null, role = null, missionId = null, jobId = null, threadId = null,
}) {
  return {
    id,
    type,
    label: clip(label) || id,
    state: clean(state) || null,
    role: clean(role) || null,
    missionId: clean(missionId) || null,
    jobId: clean(jobId) || null,
    threadId: clean(threadId) || null,
  }
}

function byId(a, b) {
  if (a.id < b.id) return -1
  if (a.id > b.id) return 1
  return 0
}

export function buildGraph({ jobs = [], missions = [], threads = [], deliverables = [] } = {}) {
  const nodes = new Map()
  const edges = new Map()

  const addNode = (entry) => {
    if (!entry || !entry.id || !entry.type) return
    if (!nodes.has(entry.id)) nodes.set(entry.id, entry)
  }
  const addEdge = (from, to, type, label) => {
    if (!from || !to || !type) return
    const id = `${type}:${from}->${to}`
    if (edges.has(id)) return
    edges.set(id, { id, from, to, type, label: clean(label) || type })
  }

  const jobList = asList(jobs).filter((job) => job && clean(job.id))
  const missionList = asList(missions).filter((mission) => mission && clean(mission.id))
  const threadList = asList(threads).filter((thread) => thread && clean(thread.id))

  const missionIds = new Set()
  for (const mission of missionList) {
    const rawId = clean(mission.id)
    missionIds.add(rawId)
    addNode(makeNode({
      id: `mission:${rawId}`,
      type: 'mission',
      label: clean(mission.goal) || `Mission ${rawId}`,
      state: mission.state,
      missionId: rawId,
    }))
  }

  const jobIds = new Set()
  for (const job of jobList) {
    const rawId = clean(job.id)
    jobIds.add(rawId)
    const attempt = Number.isInteger(job.generation) && job.generation > 1 ? `Versuch ${job.generation} · ` : ''
    addNode(makeNode({
      id: `job:${rawId}`,
      type: 'job',
      label: `${attempt}${clean(job.goal) || `Job ${rawId}`}`,
      state: job.state,
      role: job.role,
      missionId: job.missionId,
      jobId: rawId,
    }))

    const role = clean(job.role)
    if (role) {
      const roleId = `role:${role}`
      addNode(makeNode({ id: roleId, type: 'role', label: role, role }))
      addEdge(`job:${rawId}`, roleId, 'job_role', 'Rolle')
    }

    const missionId = clean(job.missionId)
    if (missionId && missionIds.has(missionId)) {
      addEdge(`mission:${missionId}`, `job:${rawId}`, 'mission_job', 'Stufe')
    }
  }

  for (const thread of threadList) {
    const rawId = clean(thread.id)
    const threadNodeId = `thread:${rawId}`
    addNode(makeNode({
      id: threadNodeId,
      type: 'thread',
      label: clean(thread.title) || `Thread ${rawId}`,
      role: thread.role,
      threadId: rawId,
    }))
    for (const message of asList(thread.messages)) {
      const jobId = clean(message?.jobId)
      if (jobId && jobIds.has(jobId)) {
        addEdge(threadNodeId, `job:${jobId}`, 'thread_job', 'Nachricht')
      }
    }
  }

  const derived = []
  for (const job of jobList) {
    const deliverable = job.deliverable && typeof job.deliverable === 'object' ? job.deliverable : null
    if (deliverable && clean(deliverable.id)) {
      derived.push({ ...deliverable, jobId: clean(deliverable.jobId) || clean(job.id) })
    }
  }
  const explicit = asList(deliverables)
  const deliverableList = explicit.length > 0 ? explicit : derived
  for (const deliverable of deliverableList) {
    if (!deliverable || typeof deliverable !== 'object') continue
    const rawId = clean(deliverable.id)
    if (!rawId) continue
    const jobId = clean(deliverable.jobId)
    const deliverableNodeId = `deliverable:${rawId}`
    addNode(makeNode({
      id: deliverableNodeId,
      type: 'deliverable',
      label: clean(deliverable.summary) || `Lieferung ${rawId}`,
      jobId,
    }))
    if (jobId && jobIds.has(jobId)) {
      addEdge(`job:${jobId}`, deliverableNodeId, 'job_deliverable', 'Lieferung')
    }
  }

  const sortedNodes = [...nodes.values()].sort(byId)
  const sortedEdges = [...edges.values()].sort(byId)
  return {
    nodes: sortedNodes,
    edges: sortedEdges,
    counts: { nodes: sortedNodes.length, edges: sortedEdges.length },
  }
}

export const GRAPH_NODE_TYPES = Object.freeze(['mission', 'job', 'role', 'thread', 'deliverable'])
export const GRAPH_EDGE_TYPES = Object.freeze(['mission_job', 'job_role', 'thread_job', 'job_deliverable'])
