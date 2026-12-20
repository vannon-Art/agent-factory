// Eine Zaehlquelle fuer Kopfzeile, Graph und Chronik: Der Graph wird aus der
// Event-Log-Projektion abgeleitet. Jeder Knoten hat genau einen Zustand aus
// PROJECTION_STATES; Summe == Knotenzahl und Kopf == Graph werden geprueft.
export const PROJECTION_STATES = Object.freeze(['active', 'review', 'waiting', 'blocked', 'failed', 'done', 'idle'])

const REVIEW_ROLES = new Set(['crosscheck', 'evil-twin', 'test-agent', 'gate', 'red-team', 'reviewer'])
const RAW_STATE = Object.freeze({
  queued: 'waiting', waiting: 'waiting', partial: 'waiting',
  running: 'active', active: 'active', review: 'review',
  blocked: 'blocked', failed: 'failed', retired: 'failed',
  complete: 'done', complete_with_warnings: 'done', done: 'done',
  idle: 'idle',
})
const STATE_SET = new Set(PROJECTION_STATES)
const EVENT_STATE = Object.freeze({
  'job.assigned': 'queued', 'job.started': 'running', 'job.waiting': 'partial',
  'job.blocked': 'blocked', 'job.completed': 'complete', 'job.failed': 'failed',
})
const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export function canonicalState(raw, { role = '' } = {}) {
  const key = clean(raw).toLowerCase()
  if (!key) return null
  const mapped = RAW_STATE[key]
  if (!mapped) return null
  if (key === 'running' && REVIEW_ROLES.has(clean(role).toLowerCase())) return 'review'
  return mapped
}

export function jobStatesFromEvents(events = []) {
  const map = new Map()
  const list = Array.isArray(events) ? events.slice().sort((a, b) => (Number(a?.seq) || 0) - (Number(b?.seq) || 0)) : []
  for (const event of list) {
    if (!isRecord(event) || typeof event.jobId !== 'string' || !event.jobId) continue
    const type = clean(event.type)
    if (!type.startsWith('job.')) continue
    const payload = isRecord(event.payload) ? event.payload : {}
    const state = clean(payload.state) || EVENT_STATE[type] || ''
    if (state) map.set(event.jobId, state)
  }
  return map
}

function headerOf(nodes, states) {
  const jobs = nodes.filter((node) => node.type === 'job')
  const countJob = (state) => jobs.filter((node) => node.state === state).length
  const missions = nodes.filter((node) => node.type === 'mission')
  const threads = nodes.filter((node) => node.type === 'thread')
  return {
    queued: countJob('waiting'),
    running: countJob('active') + countJob('review'),
    blocked: countJob('blocked'),
    failed: countJob('failed'),
    done: countJob('done'),
    idle: countJob('idle'),
    missionsActive: missions.filter((node) => node.state === 'active').length,
    threads: threads.length,
    total: nodes.length,
    sum: PROJECTION_STATES.reduce((sum, state) => sum + (states[state] || 0), 0),
  }
}

function computeStates(nodes) {
  const states = Object.fromEntries(PROJECTION_STATES.map((state) => [state, 0]))
  for (const node of nodes) {
    if (node && STATE_SET.has(node.state)) states[node.state] += 1
  }
  return states
}

export function verifyProjection(graph) {
  const errors = []
  const nodes = Array.isArray(graph?.nodes) ? graph.nodes : []
  const projection = isRecord(graph?.projection) ? graph.projection : null
  if (!projection) return { ok: false, errors: ['projection fehlt'] }
  const counts = computeStates(nodes)
  for (const node of nodes) {
    if (!STATE_SET.has(node?.state)) errors.push(`Knoten ${node?.id ?? '?'} hat ungueltigen Zustand ${JSON.stringify(node?.state)}`)
  }
  for (const state of PROJECTION_STATES) {
    if ((projection.states?.[state] || 0) !== counts[state]) errors.push(`Zaehler ${state}: ${projection.states?.[state]} != ${counts[state]}`)
  }
  const sum = PROJECTION_STATES.reduce((total, state) => total + counts[state], 0)
  if (sum !== nodes.length) errors.push(`Summe ${sum} != Knotenzahl ${nodes.length}`)
  if (projection.total !== nodes.length) errors.push(`projection.total ${projection.total} != ${nodes.length}`)
  if (projection.sum !== sum) errors.push(`projection.sum ${projection.sum} != ${sum}`)
  const expectedHeader = headerOf(nodes, counts)
  for (const [key, value] of Object.entries(expectedHeader)) {
    if (key === 'total' || key === 'sum') continue
    if (projection.header?.[key] !== value) errors.push(`Kopf ${key}: ${projection.header?.[key]} != ${value}`)
  }
  if (projection.invariant?.ok === false && errors.length === 0) errors.push('Invariante als verletzt markiert')
  if (projection.errorState) errors.push(`Fehlerzustand: ${projection.errorState.code || 'unbekannt'}`)
  return { ok: errors.length === 0, errors }
}

export function projectGraph(graph, { jobs = [], events = [] } = {}) {
  const base = isRecord(graph) ? graph : { nodes: [], edges: [] }
  const rawNodes = Array.isArray(base.nodes) ? base.nodes : []
  const edges = Array.isArray(base.edges) ? base.edges : []
  const jobList = Array.isArray(jobs) ? jobs.filter(isRecord) : (isRecord(jobs) ? Object.values(jobs).filter(isRecord) : [])
  const jobById = new Map(jobList.filter((job) => clean(job.id)).map((job) => [job.id, job]))
  const eventStates = jobStatesFromEvents(events)
  const latestRoleJob = new Map()
  for (const job of jobList) {
    const role = clean(job.role)
    if (!role) continue
    const at = Number.isFinite(job.updatedAt) ? job.updatedAt : -Infinity
    const prev = latestRoleJob.get(role)
    if (!prev || at >= prev.at) latestRoleJob.set(role, { job, at })
  }
  const violations = []
  const rawOfJob = (id, fallback) => eventStates.get(id) ?? jobById.get(id)?.state ?? fallback
  const isCanonical = (value) => STATE_SET.has(clean(value).toLowerCase())
  const resolveJob = (jobId, node, role) => {
    const raw = rawOfJob(jobId, node?.state)
    if (isCanonical(raw)) return clean(raw).toLowerCase()
    const mapped = canonicalState(raw, { role })
    if (mapped) return mapped
    if (clean(raw) === '') return isCanonical(node?.state) ? clean(node.state).toLowerCase() : 'idle'
    violations.push({ code: 'unknown_node_state', nodeId: clean(node?.id) || `job:${jobId}`, rawState: String(raw) })
    return 'failed'
  }
  const jobState = new Map()
  for (const node of rawNodes) {
    if (node?.type !== 'job') continue
    const id = clean(node.jobId) || clean(node.id).replace(/^job:/, '')
    const role = clean(node.role) || clean(jobById.get(id)?.role)
    jobState.set(id, resolveJob(id, node, role))
  }
  const linkedJobs = new Map()
  for (const edge of edges) {
    if (edge?.type !== 'thread_job') continue
    const jobId = clean(edge.to).replace(/^job:/, '')
    if (!linkedJobs.has(edge.from)) linkedJobs.set(edge.from, [])
    linkedJobs.get(edge.from).push(jobId)
  }
  const nodes = rawNodes.map((node) => {
    if (!isRecord(node)) return node
    let state = 'idle'
    if (node.type === 'job') {
      const id = clean(node.jobId) || clean(node.id).replace(/^job:/, '')
      state = jobState.get(id) || resolveJob(id, node, clean(node.role))
    } else if (node.type === 'role') {
      const role = clean(node.role) || clean(node.id).replace(/^role:/, '')
      const latest = latestRoleJob.get(role)
      if (latest) state = resolveJob(clean(latest.job.id), node, role)
      else if (isCanonical(node.state)) state = clean(node.state).toLowerCase()
    } else if (node.type === 'mission') {
      const raw = clean(node.state)
      if (isCanonical(raw)) state = raw.toLowerCase()
      else {
        const mapped = canonicalState(raw)
        if (mapped) state = mapped
        else if (raw) { violations.push({ code: 'unknown_node_state', nodeId: clean(node.id), rawState: raw }); state = 'failed' }
      }
    } else if (node.type === 'thread') {
      const ids = linkedJobs.get(node.id) || []
      const last = ids.map((id) => jobState.get(id)).filter(Boolean).at(-1)
      state = last || (isCanonical(node.state) ? clean(node.state).toLowerCase() : 'idle')
    } else if (node.type === 'deliverable') {
      state = jobState.get(clean(node.jobId)) || (isCanonical(node.state) ? clean(node.state).toLowerCase() : 'idle')
    } else if (isCanonical(node.state)) {
      state = clean(node.state).toLowerCase()
    }
    return { ...node, state }
  })
  const states = computeStates(nodes)
  const header = headerOf(nodes, states)
  const sum = PROJECTION_STATES.reduce((total, state) => total + states[state], 0)
  const errors = violations.map((entry) => `${entry.nodeId}: unbekannter Zustand ${entry.rawState}`)
  if (sum !== nodes.length) errors.push(`Summe ${sum} != Knotenzahl ${nodes.length}`)
  const projection = {
    source: 'event-log',
    states, total: nodes.length, sum, header,
    invariant: { ok: errors.length === 0, errors },
    errorState: violations.length > 0 || sum !== nodes.length ? { code: 'projection_invalid', violations } : null,
  }
  return {
    ...base,
    nodes,
    edges,
    counts: { nodes: nodes.length, edges: edges.length },
    projection,
  }
}

export function projectionCounts(graph, options = {}) {
  return projectGraph(graph, options).projection.header
}

export function percentWithDenominator(part, total, label = '') {
  if (!Number.isFinite(total) || total <= 0) return `${part} (Nenner fehlt)`
  const pct = Math.round((part / total) * 100)
  return `${part}/${total} (${pct} %)${label ? ` ${label}` : ''}`
}
