// Reiner UI-Zustand: Der Snapshot liefert die Basis, danach zaehlt nur noch
// das Event-Log. Jedes Ereignis muss die naechste Sequenznummer tragen;
// Duplikate aendern nichts, Luecken erzwingen einen Resync statt zu raten.
import { applyThreadEvent, normalizeThreads, listThreads as copyThreads, listThreadMessages as copyThreadMessages } from './threads.mjs'
import { appendEventHistory, seedEvents, listEvents } from './leitstand.mjs'
import { isRetryEvent, mergeRetryHistory, normalizeRetryEvents } from './history.mjs'
import { normalizeEffort } from './effort.mjs'

const JOB_STATE_BY_EVENT = Object.freeze({
  'job.assigned': 'queued',
  'job.started': 'running',
  'job.waiting': 'partial',
  'job.blocked': 'blocked',
  'job.completed': 'complete',
  'job.failed': 'failed',
})

// Ereignisse, deren Details nur der Snapshot traegt (Bericht, Belege, Patch,
// Ergebnis). Der Client laedt danach einmal frisch statt eine Huelle zu zeigen.
const SNAPSHOT_REFRESH_EVENTS = new Set(['delivery.created', 'delivery.applied', 'job.started', 'job.completed', 'job.waiting', 'job.blocked', 'job.failed', 'thread.created', 'thread.message'])
// Evolution-Ereignisse tragen ihren Inhalt im Snapshot (Bloecke, Laeufe,
// Notizen); ein offener Tab braucht danach den frischen Stand.
const EVOLUTION_REFRESH_PREFIX = 'evolution.'
// job.assigned traegt keine MissionView; der Snapshot liefert die ehrliche Liste.
const MISSION_REFRESH_EVENTS = new Set(['job.assigned'])

export function needsSnapshotRefresh(event) {
  const type = typeof event?.type === 'string' ? event.type : ''
  return SNAPSHOT_REFRESH_EVENTS.has(type) || MISSION_REFRESH_EVENTS.has(type) || type.startsWith(EVOLUTION_REFRESH_PREFIX)
}

const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')

// Bericht der Beute: Belege und Risiken bleiben erhalten, nichts wird erfunden.
function buildLootReport(report) {
  const source = report && typeof report === 'object' && !Array.isArray(report) ? report : {}
  return {
    summary: cleanText(source.summary),
    tests: (Array.isArray(source.tests) ? source.tests : []).map((entry) => ({
      name: cleanText(entry?.name),
      status: cleanText(entry?.status),
      evidence: cleanText(entry?.evidence),
    })).filter((entry) => entry.name || entry.evidence),
    risks: (Array.isArray(source.risks) ? source.risks : []).map(cleanText).filter(Boolean),
    nextActions: (Array.isArray(source.nextActions) ? source.nextActions : []).map(cleanText).filter(Boolean),
  }
}

export function createUiState() {
  return {
    lastSeq: 0,
    connected: false,
    needsResync: false,
    applyReady: true,
    effort: null,
    graph: null,
    projection: null,
    jobs: {},
    order: [],
    missions: [],
    loot: {},
    figures: {},
    skipped: 0,
    threads: [],
    lastEvent: null,
    lastRoutineEvent: null,
    events: [],
    retryHistory: [],
  }
}

// Missionen kommen nur aus dem Snapshot; ungueltige Eintraege werden nicht
// erfunden, sondern verworfen und die echten Felder sauber normalisiert.
function buildMissions(source) {
  if (!Array.isArray(source)) return []
  const seen = new Set()
  const missions = []
  for (const entry of source) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const id = cleanText(entry.id)
    if (!id || seen.has(id)) continue
    seen.add(id)
    missions.push({
      id,
      goal: cleanText(entry.goal),
      stageIndex: Number.isInteger(entry.stageIndex) && entry.stageIndex >= 0 ? entry.stageIndex : null,
      stage: cleanText(entry.stage) || null,
      state: cleanText(entry.state) || 'unbekannt',
      jobIds: Array.isArray(entry.jobIds) ? entry.jobIds.map(cleanText).filter(Boolean) : [],
      createdAt: Number.isInteger(entry.createdAt) ? entry.createdAt : null,
      updatedAt: Number.isInteger(entry.updatedAt) ? entry.updatedAt : null,
    })
  }
  return missions
}

export function setConnected(state, connected) {
  return { ...state, connected: Boolean(connected) }
}

function roleLevelForXp(totalXp) {
  return 1 + Math.floor(Math.max(0, totalXp) / 100)
}

function buildFigures(progression) {
  const figures = {}
  for (const row of Array.isArray(progression) ? progression : []) {
    if (!row || typeof row.role !== 'string' || !row.role) continue
    if (!figures[row.role]) figures[row.role] = { role: row.role, xp: 0, level: 1, skills: {} }
    if (typeof row.skillId === 'string' && row.skillId) {
      figures[row.role].skills[row.skillId] = {
        xp: Number.isInteger(row.xp) ? row.xp : 0,
        level: Number.isInteger(row.level) ? row.level : 1,
      }
    }
  }
  for (const figure of Object.values(figures)) {
    figure.xp = Object.values(figure.skills).reduce((sum, skill) => sum + skill.xp, 0)
    figure.level = roleLevelForXp(figure.xp)
  }
  return figures
}

// Snapshot ersetzt den abgeleiteten Zustand vollstaendig und hebt einen
// offenen Resync-Bedarf auf. Die Verbindungsanzeige bleibt erhalten.
export function applySnapshot(state, snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    throw new Error('Snapshot ungueltig: Objekt erwartet')
  }
  if (!Number.isInteger(snapshot.lastSeq) || snapshot.lastSeq < 0) {
    throw new Error('Snapshot ungueltig: lastSeq muss eine ganze Zahl >= 0 sein')
  }
  const jobs = {}
  const order = []
  for (const job of Array.isArray(snapshot.jobs) ? snapshot.jobs : []) {
    if (!job || typeof job.id !== 'string' || !job.id) continue
    jobs[job.id] = { ...job }
    order.push(job.id)
  }
  const loot = {}
  for (const item of Array.isArray(snapshot.deliverables) ? snapshot.deliverables : []) {
    if (!item || typeof item.id !== 'string' || !item.id) continue
    const report = buildLootReport(item.report)
    loot[item.id] = {
      id: item.id,
      jobId: item.jobId ?? null,
      status: typeof item.status === 'string' ? item.status : 'unbekannt',
      files: Array.isArray(item.files) ? item.files.slice() : [],
      summary: report.summary || cleanText(item.summary),
      patch: typeof item.patch === 'string' ? item.patch : '',
      report,
      applied: Boolean(item.applied),
      appliedAt: cleanText(item.appliedAt) || null,
      appliedTo: cleanText(item.appliedTo) || null,
    }
  }
  const applyReady = snapshot.apply && typeof snapshot.apply.ready === 'boolean' ? snapshot.apply.ready : true
  return {
    lastSeq: snapshot.lastSeq,
    connected: Boolean(state?.connected),
    needsResync: false,
    applyReady,
    effort: normalizeEffort(snapshot.effort),
    graph: snapshot.graph && typeof snapshot.graph === 'object' && !Array.isArray(snapshot.graph) ? snapshot.graph : null,
    projection: snapshot.projection ?? snapshot.graph?.projection ?? null,
    jobs,
    order,
    missions: buildMissions(snapshot.missions),
    threads: normalizeThreads(snapshot.threads),
    lastEvent: null,
    lastRoutineEvent: null,
    events: [],
    retryHistory: normalizeRetryEvents(snapshot.retryEvents),
    loot,
    figures: buildFigures(snapshot.progression),
    skipped: 0,
  }
}

function updateJob(state, event, jobState) {
  const id = typeof event.jobId === 'string' && event.jobId ? event.jobId : null
  if (!id) return state
  const previous = state.jobs[id] || { id, state: jobState, role: null, goal: '' }
  const payload = event.payload && typeof event.payload === 'object' ? event.payload : {}
  const job = { ...previous, state: jobState }
  if (typeof payload.role === 'string' && payload.role) job.role = payload.role
  if (typeof payload.goal === 'string' && payload.goal) job.goal = payload.goal
  if (Number.isInteger(payload.exit)) job.exit = payload.exit
  const order = state.order.includes(id) ? state.order : [...state.order, id]
  return { ...state, jobs: { ...state.jobs, [id]: job }, order }
}

function updateFigureSkill(state, payload) {
  const role = typeof payload?.role === 'string' && payload.role ? payload.role : null
  if (!role) return state
  const figure = state.figures[role] || { role, xp: 0, level: 1, skills: {} }
  const skills = { ...figure.skills }
  if (typeof payload.skillId === 'string' && payload.skillId) {
    const before = skills[payload.skillId] || { xp: 0, level: 1 }
    skills[payload.skillId] = {
      xp: Number.isInteger(payload.xp) ? payload.xp : before.xp,
      level: Number.isInteger(payload.level) ? payload.level : before.level,
    }
  }
  const xp = Object.values(skills).reduce((sum, skill) => sum + skill.xp, 0)
  return {
    ...state,
    figures: { ...state.figures, [role]: { role, xp, level: roleLevelForXp(xp), skills } },
  }
}

function updateFigureLevel(state, payload) {
  const role = typeof payload?.role === 'string' && payload.role ? payload.role : null
  if (!role) return state
  const figure = state.figures[role] || { role, xp: 0, level: 1, skills: {} }
  const level = Number.isInteger(payload.level) ? payload.level : figure.level
  return { ...state, figures: { ...state.figures, [role]: { ...figure, level } } }
}

// Ein Ereignis zaehlt nur, wenn seine Sequenz direkt an lastSeq anschliesst.
export function applyEvent(state, event) {
  if (!event || typeof event !== 'object' || Array.isArray(event) || !Number.isInteger(event.seq)) {
    return { ...state, skipped: (state.skipped || 0) + 1 }
  }
  if (event.seq <= state.lastSeq) return state
  if (event.seq > state.lastSeq + 1) return { ...state, needsResync: true }
  const type = typeof event.type === 'string' ? event.type : ''
  const payload = event.payload && typeof event.payload === 'object' ? event.payload : {}
  const lastEvent = { seq: event.seq, type, payload }
  if (Number.isInteger(event.at)) lastEvent.at = event.at
  const next = { ...state, lastSeq: event.seq, lastEvent, events: appendEventHistory(state.events, event) }
  if (isRetryEvent(event)) next.retryHistory = mergeRetryHistory(state.retryHistory, [event])
  if (type.startsWith('evolution.')) return { ...next, lastRoutineEvent: lastEvent }
  if (type === 'provider.resolved' || type === 'skill.activated') return next
  if (type === 'thread.created' || type === 'thread.message') {
    const result = applyThreadEvent(next, event, payload)
    if (result) return result
  }
  if (Object.prototype.hasOwnProperty.call(JOB_STATE_BY_EVENT, type)) {
    // Das Payload traegt den echten Zustand (complete_with_warnings, partial);
    // der Event-Typ ist nur der Rueckfall, wenn er fehlt.
    const label = typeof payload.state === 'string' && payload.state.trim() ? payload.state.trim() : JOB_STATE_BY_EVENT[type]
    return updateJob(next, event, label)
  }
  if (type === 'delivery.created') {
    const id = typeof payload.deliveryId === 'string' && payload.deliveryId ? payload.deliveryId : null
    if (!id) return { ...next, skipped: (next.skipped || 0) + 1 }
    const entry = {
      id,
      jobId: typeof event.jobId === 'string' && event.jobId ? event.jobId : null,
      status: typeof payload.status === 'string' && payload.status ? payload.status : 'unbekannt',
      applied: false,
    }
    return { ...next, loot: { ...next.loot, [id]: entry } }
  }
  if (type === 'delivery.applied') {
    const id = typeof payload.deliveryId === 'string' && payload.deliveryId ? payload.deliveryId : null
    if (!id) return { ...next, skipped: (next.skipped || 0) + 1 }
    const existing = next.loot[id] || {
      id,
      jobId: typeof event.jobId === 'string' && event.jobId ? event.jobId : null,
      status: 'unbekannt',
      applied: false,
    }
    const updated = { ...existing, applied: true }
    const appliedAt = cleanText(payload.appliedAt)
    if (appliedAt) updated.appliedAt = appliedAt
    const appliedTo = cleanText(payload.appliedTo) || cleanText(payload.target)
    if (appliedTo) updated.appliedTo = appliedTo
    return { ...next, loot: { ...next.loot, [id]: updated } }
  }
  if (type === 'skill.learned' || type === 'skill.upgraded') return updateFigureSkill(next, payload)
  if (type === 'progression.level_up') return updateFigureLevel(next, payload)
  // job.tick ist ein Herdzeichen: aktualisiert den Zustand nicht, sondern
  // setzt nur lastSeq fort, damit der Client neu rendert und die Buehne pulsiert.
  if (type === 'job.tick') return next
  return { ...next, skipped: (next.skipped || 0) + 1 }
}

export function listJobs(state) {
  return state.order.map((id) => state.jobs[id]).filter(Boolean)
}

export function listLoot(state) {
  return Object.values(state.loot)
}

export function listMissions(state) {
  return Array.isArray(state?.missions) ? state.missions.slice() : []
}

export function listThreads(state) {
  return copyThreads(state)
}

export function listThreadMessages(state, threadId) {
  return copyThreadMessages(state, threadId)
}

export { seedEvents, listEvents }
