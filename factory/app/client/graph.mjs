// Reine Graph-Helfer: normalisieren, zaehlen, gruppieren und deterministisch
// anordnen. Alle Werte stammen aus snapshot.graph/GET /api/graph; nichts wird
// erfunden, ungueltige Knoten oder Kanten werden ehrlich verworfen.
const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const nullableText = (value) => cleanText(value) || null

export const GRAPH_NODE_TYPES = Object.freeze(['mission', 'job', 'role', 'thread', 'deliverable', 'mob'])
export const GRAPH_EDGE_TYPES = Object.freeze(['mission_job', 'job_role', 'thread_job', 'job_deliverable', 'job_mob'])

const NODE_LABELS = Object.freeze({
  mission: 'Mission',
  job: 'Job',
  role: 'Rolle',
  thread: 'Thread',
  deliverable: 'Lieferung',
  mob: 'Gegner',
})

const EDGE_LABELS = Object.freeze({
  mission_job: 'Mission → Job',
  job_role: 'Job → Rolle',
  thread_job: 'Thread → Job',
  job_deliverable: 'Job → Lieferung',
  job_mob: 'Job → Gegner',
})

const NODE_ORDER = Object.freeze(Object.fromEntries(GRAPH_NODE_TYPES.map((type, index) => [type, index])))
const EDGE_ORDER = Object.freeze(Object.fromEntries(GRAPH_EDGE_TYPES.map((type, index) => [type, index])))
const NODE_COLUMN = Object.freeze({ mission: 0, thread: 0, job: 1, role: 2, deliverable: 2, mob: 2 })

export function nodeTypeLabel(type) {
  const key = cleanText(type).toLowerCase()
  return NODE_LABELS[key] || key || 'unbekannt'
}

export function edgeTypeLabel(type) {
  const key = cleanText(type).toLowerCase()
  if (EDGE_LABELS[key]) return EDGE_LABELS[key]
  return key === 'relation' ? 'Beziehung' : (key || 'unbekannt')
}

function compareNodes(a, b) {
  const order = (NODE_ORDER[a.type] ?? 99) - (NODE_ORDER[b.type] ?? 99)
  return order || a.id.localeCompare(b.id)
}

function compareEdges(a, b) {
  const order = (EDGE_ORDER[a.type] ?? 99) - (EDGE_ORDER[b.type] ?? 99)
  if (order) return order
  const from = a.from.localeCompare(b.from)
  if (from) return from
  const to = a.to.localeCompare(b.to)
  return to || a.id.localeCompare(b.id)
}

export function normalizeGraph(source) {
  const raw = isRecord(source?.graph) ? source.graph : (isRecord(source) ? source : {})
  const nodesById = new Map()
  for (const entry of Array.isArray(raw.nodes) ? raw.nodes : []) {
    if (!isRecord(entry)) continue
    const id = cleanText(entry.id)
    const type = cleanText(entry.type).toLowerCase()
    if (!id || !GRAPH_NODE_TYPES.includes(type) || nodesById.has(id)) continue
    nodesById.set(id, {
      id,
      type,
      label: cleanText(entry.label) || id,
      state: nullableText(entry.state),
      role: nullableText(entry.role),
      missionId: nullableText(entry.missionId),
      jobId: nullableText(entry.jobId),
      threadId: nullableText(entry.threadId),
      archetype: nullableText(entry.archetype),
      reason: nullableText(entry.reason),
      glyph: nullableText(entry.glyph),
    })
  }
  const nodes = [...nodesById.values()].sort(compareNodes)
  const ids = new Set(nodes.map((node) => node.id))
  const edgesById = new Map()
  for (const entry of Array.isArray(raw.edges) ? raw.edges : []) {
    if (!isRecord(entry)) continue
    const from = cleanText(entry.from)
    const to = cleanText(entry.to)
    if (!from || !to || from === to || !ids.has(from) || !ids.has(to)) continue
    const type = cleanText(entry.type).toLowerCase() || 'relation'
    const id = cleanText(entry.id) || `${type}:${from}->${to}`
    if (edgesById.has(id)) continue
    edgesById.set(id, {
      id,
      from,
      to,
      type,
      label: cleanText(entry.label) || edgeTypeLabel(type),
    })
  }
  const edges = [...edgesById.values()].sort(compareEdges)
  return { nodes, edges, counts: { nodes: nodes.length, edges: edges.length } }
}

export function graphTypeCounts(graph) {
  const view = normalizeGraph(graph)
  const counts = new Map()
  for (const node of view.nodes) counts.set(node.type, (counts.get(node.type) || 0) + 1)
  return GRAPH_NODE_TYPES
    .filter((type) => counts.has(type))
    .map((type) => ({ type, label: nodeTypeLabel(type), count: counts.get(type) }))
}

export function graphSummary(graph) {
  const view = normalizeGraph(graph)
  if (view.nodes.length === 0) return 'Noch keine Szene.'
  const nodes = `${view.nodes.length} Knoten`
  const edges = view.edges.length === 1 ? '1 Kante' : `${view.edges.length} Kanten`
  return `${nodes} · ${edges}`
}

export function nodeDetail(node) {
  if (!isRecord(node)) return ''
  const parts = []
  if (cleanText(node.state)) parts.push(cleanText(node.state))
  if (cleanText(node.role)) parts.push(`Rolle ${cleanText(node.role)}`)
  if (cleanText(node.missionId)) parts.push(`Mission ${cleanText(node.missionId)}`)
  if (cleanText(node.jobId)) parts.push(`Job ${cleanText(node.jobId)}`)
  if (cleanText(node.threadId)) parts.push(`Thread ${cleanText(node.threadId)}`)
  if (cleanText(node.reason)) parts.push(cleanText(node.reason))
  return parts.join(' · ')
}

export function layoutGraph(graph) {
  const view = normalizeGraph(graph)
  const padX = 90
  const padY = 70
  const colGap = 250
  const rowGap = 78
  const rows = [0, 0, 0]
  const nodes = view.nodes.map((node) => {
    const column = NODE_COLUMN[node.type] ?? 1
    const row = rows[column]
    rows[column] += 1
    return {
      ...node,
      column,
      row,
      x: padX + column * colGap,
      y: padY + row * rowGap,
    }
  })
  const maxRows = Math.max(1, ...rows)
  const width = Math.max(520, padX * 2 + colGap * 2)
  const height = Math.max(220, padY * 2 + (maxRows - 1) * rowGap)
  return { nodes, edges: view.edges, width, height, counts: { nodes: nodes.length, edges: view.edges.length } }
}
