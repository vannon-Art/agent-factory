// Leitstand-Helfer der UI: echte Event-Historie, ehrliche Kennzahlen und
// kurze Anzeige-Texte. Keine Daten werden erfunden; unbekannte Felder bleiben
// leer und werden nicht durch erfundene Werte ersetzt.

const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export const EVENT_HISTORY_LIMIT = 40

const EVENT_LABELS = Object.freeze({
  'provider.resolved': 'Anbieter gewaehlt',
  'job.assigned': 'Auftrag eingereiht',
  'job.started': 'Arbeit gestartet',
  'job.waiting': 'Wartet auf Eingang',
  'job.blocked': 'Blockiert',
  'job.completed': 'Abgeschlossen',
  'job.failed': 'Gescheitert',
  'skill.activated': 'Skill aktiv',
  'skill.learned': 'Skill gelernt',
  'skill.upgraded': 'Skill aufgestuft',
  'progression.level_up': 'Level-Aufstieg',
  'delivery.created': 'Lieferung erstellt',
  'delivery.applied': 'Lieferung angewendet',
  'thread.created': 'Thread eroeffnet',
  'thread.message': 'Nachricht',
})

function toEvent(raw) {
  if (!isRecord(raw)) return null
  if (!Number.isInteger(raw.seq) || raw.seq < 0) return null
  const type = cleanText(raw.type)
  if (!type) return null
  const event = {
    seq: raw.seq,
    type,
    payload: isRecord(raw.payload) ? { ...raw.payload } : {},
  }
  const jobId = cleanText(raw.jobId)
  if (jobId) event.jobId = jobId
  const threadId = cleanText(raw.threadId)
  if (threadId) event.threadId = threadId
  if (Number.isInteger(raw.at)) event.at = raw.at
  return event
}

export function normalizeEvents(source, limit = EVENT_HISTORY_LIMIT) {
  const max = Number.isInteger(limit) && limit > 0 ? limit : EVENT_HISTORY_LIMIT
  if (!Array.isArray(source)) return []
  const bySeq = new Map()
  for (const raw of source) {
    const event = toEvent(raw)
    if (!event || bySeq.has(event.seq)) continue
    bySeq.set(event.seq, event)
  }
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq).slice(-max)
}

export function appendEventHistory(events, event, limit = EVENT_HISTORY_LIMIT) {
  const current = normalizeEvents(events, Number.MAX_SAFE_INTEGER)
  const entry = toEvent(event)
  if (!entry) return current.slice(-Math.max(1, limit || EVENT_HISTORY_LIMIT))
  if (current.some((item) => item.seq === entry.seq)) {
    return current.slice(-Math.max(1, limit || EVENT_HISTORY_LIMIT))
  }
  const merged = [...current, entry].sort((a, b) => a.seq - b.seq)
  return merged.slice(-Math.max(1, limit || EVENT_HISTORY_LIMIT))
}

export function seedEvents(state, events, { limit = EVENT_HISTORY_LIMIT } = {}) {
  const normalized = normalizeEvents(events, limit)
  // Nach einem Snapshot-Refresh ist lastEvent leer; der juengste echte
  // Historieneintrag uebernimmt dann den Ticker, statt einen alten zu erfinden.
  let lastEvent = state?.lastEvent ?? null
  if (!lastEvent && normalized.length > 0) {
    const latest = normalized[normalized.length - 1]
    lastEvent = { seq: latest.seq, type: latest.type, payload: { ...latest.payload } }
    if (Number.isInteger(latest.at)) lastEvent.at = latest.at
  }
  return { ...state, events: normalized, lastEvent }
}

export function listEvents(state) {
  const events = Array.isArray(state?.events) ? state.events : []
  return events.map((event) => {
    const payload = isRecord(event?.payload) ? event.payload : {}
    return { ...event, payload: typeof structuredClone === 'function' ? structuredClone(payload) : JSON.parse(JSON.stringify(payload)) }
  })
}

function jobList(jobs) {
  if (Array.isArray(jobs)) return jobs
  return isRecord(jobs) ? Object.values(jobs) : []
}

export function kpiCounts(jobs, missions, threads) {
  const counts = {
    queued: 0,
    running: 0,
    blocked: 0,
    done: 0,
    failed: 0,
    missionsActive: 0,
    threads: 0,
  }
  for (const job of jobList(jobs)) {
    const state = cleanText(job?.state)
    if (state === 'queued') counts.queued += 1
    else if (state === 'running') counts.running += 1
    else if (state === 'blocked' || state === 'partial') counts.blocked += 1
    else if (state === 'complete' || state === 'complete_with_warnings') counts.done += 1
    else if (state === 'failed') counts.failed += 1
  }
  for (const mission of Array.isArray(missions) ? missions : []) {
    if (cleanText(mission?.state) === 'active') counts.missionsActive += 1
  }
  counts.threads = (Array.isArray(threads) ? threads : []).filter((thread) => isRecord(thread) && cleanText(thread.id)).length
  return counts
}

export function eventLabel(type) {
  const key = cleanText(type)
  if (!key) return 'unbekannt'
  return EVENT_LABELS[key] || key
}

function clip(value, max = 80) {
  const text = cleanText(value)
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

export function eventDetail(event) {
  const payload = isRecord(event?.payload) ? event.payload : {}
  const parts = []
  const role = cleanText(payload.role)
  if (role) parts.push(role)
  const state = cleanText(payload.state)
  if (state) parts.push(state)
  const title = clip(payload.title)
  if (title) parts.push(title)
  const text = clip(payload.text)
  if (text) parts.push(text)
  const summary = clip(payload.summary)
  if (summary) parts.push(summary)
  const providerId = cleanText(payload.providerId)
  const model = cleanText(payload.model)
  if (providerId) parts.push(model ? `${providerId}/${model}` : providerId)
  const deliveryId = cleanText(payload.deliveryId)
  if (deliveryId) parts.push(deliveryId)
  const skillId = cleanText(payload.skillId)
  if (skillId) parts.push(skillId)
  if (Number.isInteger(payload.level)) parts.push(`Level ${payload.level}`)
  if (Number.isInteger(payload.xp)) parts.push(`${payload.xp} XP`)
  return parts.join(' · ')
}

export function eventTime(at) {
  if (!Number.isInteger(at)) return null
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return null
  const pad = (value) => String(value).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export function latestJobForRole(jobs, role) {
  const wanted = cleanText(role)
  if (!wanted) return null
  let latest = null
  for (const job of jobList(jobs)) {
    if (isRecord(job) && cleanText(job.role) === wanted) latest = job
  }
  return latest
}
