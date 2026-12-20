// Leitstand-Helfer der UI: echte Event-Historie, ehrliche Kennzahlen und
// kurze Anzeige-Texte. Keine Daten werden erfunden; unbekannte Felder bleiben
// leer und werden nicht durch erfundene Werte ersetzt.

const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export const EVENT_HISTORY_LIMIT = 40

export const EVENT_LABELS = Object.freeze({
  'provider.resolved': 'Anbieter gewaehlt',
  'job.assigned': 'Auftrag eingereiht',
  'job.started': 'Arbeit gestartet',
  'job.waiting': 'Wartet auf Eingang',
  'job.blocked': 'Blockiert',
  'job.completed': 'Abgeschlossen',
  'job.failed': 'Gescheitert',
  'job.tick': 'Schritt im Lauf',
  'skill.activated': 'Skill aktiv',
  'skill.learned': 'Skill gelernt',
  'skill.upgraded': 'Skill aufgestuft',
  'progression.level_up': 'Level-Aufstieg',
  'delivery.created': 'Lieferung erstellt',
  'delivery.applied': 'Lieferung angewendet',
  'thread.created': 'Thread eroeffnet',
  'thread.message': 'Nachricht', 'thread.deleted': 'Chat geloescht',
  'evolution.routine.queued': 'Routine eingereiht',
  'evolution.routine.completed': 'Routine abgeschlossen',
  'evolution.routine.failed': 'Routine gescheitert',
  'evolution.block.generated': 'Baustein erzeugt',
  'evolution.intent.updated': 'Intent aktualisiert',
  'evolution.model.changed': 'Routine-Modell geaendert', 'role.rejected': 'Rolle abgelehnt',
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
  if (payload.retry === true) {
    const attempt = Number.isInteger(payload.attempt) ? payload.attempt : null
    const maxAttempts = Number.isInteger(payload.maxAttempts) ? payload.maxAttempts : null
    if (attempt) parts.push(maxAttempts ? `Wiederholung ${attempt}/${maxAttempts}` : `Wiederholung ${attempt}`)
    const reason = cleanText(payload.reason)
    if (reason) parts.push(`Grund ${reason}`)
    const replacesJobId = cleanText(payload.replacesJobId)
    if (replacesJobId) parts.push(`ersetzt ${replacesJobId}`)
  }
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
  const runId = cleanText(payload.runId)
  if (runId) parts.push(runId)
  const triggerJobId = cleanText(payload.triggerJobId)
  if (triggerJobId) parts.push(`Job ${triggerJobId}`)
  const status = cleanText(payload.status)
  if (status) parts.push(status)
  const code = cleanText(payload.code)
  if (code) parts.push(code)
  const kind = cleanText(payload.kind)
  if (kind) parts.push(kind)
  const blockId = cleanText(payload.blockId)
  if (blockId) parts.push(blockId)
  const intentId = cleanText(payload.intentId)
  if (intentId) parts.push(intentId)
  const eventJobId = cleanText(event?.jobId)
  if (eventJobId && !parts.includes(`Job ${eventJobId}`)) parts.push(`Job ${eventJobId}`)
  const threadId = cleanText(event?.threadId)
  if (threadId) parts.push(`Thread ${threadId}`)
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
  let latestAt = -Infinity
  for (const job of jobList(jobs)) {
    if (!isRecord(job) || cleanText(job.role) !== wanted) continue
    const at = Number.isFinite(job.updatedAt) ? job.updatedAt : -Infinity
    if (at >= latestAt) { latest = job; latestAt = at }
  }
  return latest
}

// Detailakte: eine verlinkte Job-ID gewinnt; ohne ID gilt der letzte Job der Rolle.
export function stageJobForRole(jobs, role, jobId = '') {
  const list = jobList(jobs)
  const wanted = cleanText(jobId)
  if (wanted) return list.find((job) => isRecord(job) && cleanText(job.id) === wanted) || null
  return latestJobForRole(list, role)
}

const LOOP_GUARD_LABELS = Object.freeze({
  errors_repeat: 'Wiederholte Fehler',
  open_tasks_repeat: 'Wiederholte offene Aufgaben',
  too_many_steps: 'Zu viele Schritte',
  step_budget_exceeded: 'Schrittbudget erschoepft',
  repair_budget_exceeded: 'Reparaturbudget erschoepft',
})

// Laufdauer-Daten eines Jobs: nur echte Werte aus job.result.effort/steps.
export function jobEffort(job) {
  const effort = isRecord(job?.result?.effort) ? job.result.effort : null
  if (!effort) return null
  const profile = cleanText(effort.profile)
  const mode = cleanText(effort.mode)
  if (!profile && !mode) return null
  return {
    mode: mode || null,
    profile: profile || null,
    label: cleanText(effort.label) || profile || mode || 'unbekannt',
    size: cleanText(effort.size) || null,
    score: Number.isInteger(effort.score) ? effort.score : null,
    maxSteps: Number.isInteger(effort.maxSteps) ? effort.maxSteps : null,
    maxGenerations: Number.isInteger(effort.maxGenerations) ? effort.maxGenerations : null,
    chainSteps: Number.isInteger(effort.chainSteps) ? effort.chainSteps : null,
    timeoutMs: Number.isInteger(effort.timeoutMs) ? effort.timeoutMs : null,
    inheritedFrom: cleanText(effort.inheritedFrom) || null,
    steps: Number.isInteger(job?.result?.steps) ? job.result.steps : null,
  }
}

export function effortSummary(job) {
  const effort = jobEffort(job)
  if (!effort) return ''
  const parts = [effort.label]
  if (effort.mode === 'auto' && effort.size) parts.push(`Auto/${effort.size}`)
  if (effort.maxSteps !== null) parts.push(`${effort.maxSteps} Schritte`)
  if (effort.maxGenerations !== null) parts.push(`${effort.maxGenerations} Gen.`)
  if (effort.steps !== null) parts.push(`${effort.steps} genutzt`)
  return parts.join(' · ')
}

export function loopGuardSummary(job) {
  const guard = isRecord(job?.result?.loopGuard) ? job.result.loopGuard : null
  if (!guard || guard.stopped !== true) return null
  const reason = cleanText(guard.reason) || 'unbekannt'
  return {
    stopped: true,
    reason,
    label: LOOP_GUARD_LABELS[reason] || reason,
    evidence: Array.isArray(guard.evidence) ? guard.evidence.map(cleanText).filter(Boolean) : [],
    usedSteps: Number.isInteger(guard.usedSteps) ? guard.usedSteps : null,
    budget: Number.isInteger(guard.budget) ? guard.budget : null,
  }
}

export function messageJobReference(message, jobs = []) {
  const jobId = cleanText(message?.jobId)
  if (!jobId) return { jobId: null, linked: false, status: null, role: null, goal: null, label: 'kein Jobbezug' }
  const job = jobList(jobs).find((entry) => isRecord(entry) && cleanText(entry.id) === jobId) || null
  return {
    jobId,
    linked: true,
    status: job ? (cleanText(job.state) || null) : null,
    role: job ? (cleanText(job.role) || null) : null,
    goal: job ? (clip(job.goal, 60) || null) : null,
    label: `Job ${jobId}`,
  }
}

export function jobErrorSummary(job) {
  const result = isRecord(job?.result) ? job.result : {}
  const code = cleanText(result.code) || null
  const error = cleanText(result.error) || null
  const attempts = Array.isArray(result.attempts)
    ? result.attempts.filter(isRecord).map((entry) => ({
        keyName: cleanText(entry.keyName) || null,
        code: cleanText(entry.code) || null,
        status: Number.isInteger(entry.status) ? entry.status : null,
      })).filter((entry) => entry.keyName || entry.code || entry.status !== null)
    : []
  return { hasError: Boolean(code || error), code, error, attempts }
}
