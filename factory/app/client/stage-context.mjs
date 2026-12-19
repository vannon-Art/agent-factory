// Reine Kontext-Helfer fuer die Buehne: Ebenen-Filter (Untermenue),
// Knoten-Fokus fuer Tooltip und Subpanel sowie die ehrliche Lage-Uebersicht.
// Alle Werte stammen aus snapshot.graph, Jobs, Threads und Missionen; nichts
// wird erfunden, fehlende Verweise bleiben null.
import { graphTypeCounts, nodeDetail, nodeTypeLabel, normalizeGraph, edgeTypeLabel } from './graph.mjs'
import { FX_ANIMATIONS, fxSeed, shuffleAnimations } from './fx-pool.mjs'
import { missionStageLabel, missionStateLabel } from './missions.mjs'

const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export const STAGE_FILTERS = Object.freeze([
  Object.freeze({ id: 'all', label: 'Alle' }),
  Object.freeze({ id: 'mission', label: 'Missionen' }),
  Object.freeze({ id: 'job', label: 'Jobs' }),
  Object.freeze({ id: 'role', label: 'Rollen' }),
  Object.freeze({ id: 'thread', label: 'Threads' }),
  Object.freeze({ id: 'deliverable', label: 'Lieferungen' }),
  Object.freeze({ id: 'mob', label: 'Gegner' }),
])

const OPEN_JOB_STATES = new Set(['queued', 'running', 'waiting', 'blocked', 'failed', 'review', 'partial'])

export function stageLayerOptions(graph) {
  const view = normalizeGraph(graph)
  const counts = new Map(graphTypeCounts(view).map((entry) => [entry.type, entry.count]))
  const total = view.nodes.length
  const all = { id: 'all', label: 'Alle', count: total }
  if (total === 0) return [all]
  const types = STAGE_FILTERS.filter((entry) => entry.id !== 'all' && (counts.get(entry.id) || 0) > 0)
    .map((entry) => ({ id: entry.id, label: entry.label, count: counts.get(entry.id) || 0 }))
  return [all, ...types]
}

export function stageNodeMatches(node, layer) {
  if (!layer || layer === 'all') return true
  return isRecord(node) && cleanText(node.type) === layer
}

export function stageEdgeVisible(edge, nodesById, layer) {
  if (!layer || layer === 'all') return true
  if (!isRecord(edge) || !nodesById || typeof nodesById.get !== 'function') return false
  const from = nodesById.get(cleanText(edge.from))
  const to = nodesById.get(cleanText(edge.to))
  return stageNodeMatches(from, layer) || stageNodeMatches(to, layer)
}

// Richtung nicht doppeln: traegt das Kantenlabel schon einen Pfeil, bleibt es;
// sonst bekommt die Zeile einen ehrlichen Pfeil aus der echten Richtung.
export function relationLabel(entry) {
  if (!isRecord(entry)) return ''
  const label = cleanText(entry.edgeLabel) || 'Beziehung'
  if (label.includes('→') || label.includes('←')) return label
  return `${entry.direction === 'out' ? '→' : '←'} ${label}`
}

// Ebenen-Filter, der wirklich filtert: nicht passende Knoten verschwinden
// (Rollen bleiben als Anker, ausser die Ebene ist 'role'). Kanten bleiben nur,
// wenn beide Enden sichtbar sind.
export function stageFilterGraph(graph, layer = 'all') {
  const view = normalizeGraph(graph)
  const active = cleanText(layer).toLowerCase()
  if (!active || active === 'all') return { nodes: view.nodes, edges: view.edges }
  const nodes = view.nodes.filter((node) => stageNodeMatches(node, active) || (active !== 'role' && node.type === 'role'))
  const ids = new Set(nodes.map((node) => node.id))
  const edges = view.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to))
  return { nodes, edges }
}

// Ebenenwechsel-Animation: deterministischer Shuffle verteilt die Knoten auf
// eine Welle (34 ms Versatz je Position), die Wellenform kommt aus dem FX-Pool.
export function layerEntrance(layer = 'all', count = 0) {
  const total = Number.isInteger(count) && count > 0 ? count : 0
  const seed = fxSeed(`${cleanText(layer)}|${total}`)
  const order = shuffleAnimations(seed, Array.from({ length: total }, (_, index) => index))
  const delays = new Array(total).fill(0)
  order.forEach((index, position) => { delays[index] = position * 34 })
  return { wave: FX_ANIMATIONS[seed % FX_ANIMATIONS.length] || 'pop', delays, seed }
}

function listOf(value) {
  if (Array.isArray(value)) return value.filter(isRecord)
  if (isRecord(value)) return Object.values(value).filter(isRecord)
  return []
}

function findRoleNode(view, role) {
  const wanted = cleanText(role)
  if (!wanted) return null
  return view.nodes.find((node) => node.type === 'role' && cleanText(node.role || node.id.replace(/^role:/, '')) === wanted) || null
}

function findJob(jobs, node) {
  if (!node) return null
  if (cleanText(node.jobId)) {
    const linked = jobs.find((job) => cleanText(job.id) === cleanText(node.jobId))
    if (linked) return linked
  }
  if (node.type === 'job') {
    const own = jobs.find((job) => cleanText(job.id) === cleanText(node.id) || cleanText(job.id) === cleanText(node.label))
    if (own) return own
  }
  if (node.type === 'role') {
    const role = cleanText(node.role || node.id.replace(/^role:/, ''))
    let latest = null
    for (const job of jobs) if (cleanText(job.role) === role) latest = job
    return latest
  }
  return null
}

export function stageFocusContext({ nodeId = '', role = '', graph = null, jobs = [], threads = [], missions = [] } = {}) {
  const view = normalizeGraph(graph)
  const wantedId = cleanText(nodeId)
  let node = wantedId ? view.nodes.find((entry) => entry.id === wantedId) || null : null
  if (wantedId && !node) return null
  if (!node && cleanText(role)) {
    node = findRoleNode(view, role) || {
      id: `role:${cleanText(role)}`, type: 'role', role: cleanText(role), label: cleanText(role),
      state: null, missionId: null, jobId: null, threadId: null,
    }
  }
  if (!node) return null
  const jobList = listOf(jobs)
  const threadList = listOf(threads)
  const missionList = listOf(missions)
  const job = findJob(jobList, node)
  const missionId = cleanText(node.missionId) || cleanText(job?.missionId)
  const mission = missionList.find((entry) => cleanText(entry.id) === missionId) || null
  const thread = (cleanText(node.threadId) && threadList.find((entry) => cleanText(entry.id) === cleanText(node.threadId)))
    || (job && threadList.find((entry) => Array.isArray(entry.jobIds) && entry.jobIds.includes(job.id)))
    || null
  const byId = new Map(view.nodes.map((entry) => [entry.id, entry]))
  const relations = view.edges
    .filter((edge) => edge.from === node.id || edge.to === node.id)
    .map((edge) => {
      const other = byId.get(edge.from === node.id ? edge.to : edge.from)
      if (!other) return null
      return {
        edgeId: edge.id,
        edgeLabel: edgeTypeLabel(edge.type),
        direction: edge.from === node.id ? 'out' : 'in',
        id: other.id,
        type: other.type,
        typeLabel: nodeTypeLabel(other.type),
        label: other.label,
      }
    })
    .filter(Boolean)
    .sort((a, b) => a.label.localeCompare(b.label))
  return {
    node: {
      id: node.id, type: node.type, typeLabel: nodeTypeLabel(node.type), label: node.label || node.id,
      state: node.state || null, role: node.role || null,
      missionId: cleanText(node.missionId) || null, jobId: cleanText(node.jobId) || null,
      threadId: cleanText(node.threadId) || null,
    },
    detail: nodeDetail(node),
    job: job ? { id: job.id || '', role: job.role || '', goal: job.goal || '', state: job.state || '', exit: Number.isInteger(job.exit) ? job.exit : null, stage: job.stage || '', missionId: job.missionId || '' } : null,
    thread: thread ? { id: thread.id || '', title: thread.title || '', role: thread.role || '', messages: Array.isArray(thread.messages) ? thread.messages.length : 0 } : null,
    mission: mission ? { id: mission.id || '', goal: mission.goal || '', state: mission.state || '', stateLabel: missionStateLabel(mission.state), stageLabel: missionStageLabel(mission) } : null,
    relations,
  }
}

export function stageOverview({ jobs = [], threads = [], missions = [], activeThreadId = '' } = {}) {
  const jobList = listOf(jobs)
  const threadList = listOf(threads)
  const missionList = listOf(missions)
  const activeThread = threadList.find((thread) => cleanText(thread.id) === cleanText(activeThreadId)) || null
  const lastMessage = activeThread && Array.isArray(activeThread.messages) && activeThread.messages.length > 0
    ? activeThread.messages[activeThread.messages.length - 1]
    : null
  return {
    activeThread: activeThread ? {
      id: activeThread.id || '', title: activeThread.title || '', role: activeThread.role || '',
      messages: Array.isArray(activeThread.messages) ? activeThread.messages.length : 0,
      lastText: lastMessage && typeof lastMessage.text === 'string' ? lastMessage.text : '',
    } : null,
    openJobs: jobList
      .filter((job) => OPEN_JOB_STATES.has(cleanText(job.state)))
      .map((job) => ({ id: job.id || '', role: job.role || '', goal: job.goal || '', state: job.state || '' })),
    missions: missionList.map((mission) => ({
      id: mission.id || '', goal: mission.goal || '', state: mission.state || '',
      stateLabel: missionStateLabel(mission.state), stageLabel: missionStageLabel(mission),
    })),
  }
}

export function stageTooltipPlacement(node, width = 1000, height = 620) {
  const w = Number.isFinite(width) && width > 0 ? width : 1000
  const h = Number.isFinite(height) && height > 0 ? height : 620
  const x = isRecord(node) && Number.isFinite(node.x) ? node.x / w : 0.5
  const y = isRecord(node) && Number.isFinite(node.y) ? node.y / h : 0.5
  return {
    horizontal: x > 0.66 ? 'left' : x < 0.34 ? 'right' : 'center',
    vertical: y < 0.3 ? 'below' : 'above',
  }
}
