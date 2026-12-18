// Reine Spielgefuehl-Helfer: nur echte Event- und Zustandsdaten. Keine
// erfundenen XP, Level oder Geheimnisse; unbekannte Ereignisse bleiben leer.
const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const asRecord = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {})
const clip = (value, max = 60) => {
  const text = clean(value)
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function badge(label, detail, tone) {
  return { label, detail, tone }
}

export function stageEventBadge(event) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) return null
  const type = clean(event.type)
  const payload = asRecord(event.payload)
  const jobId = clean(event.jobId) || clean(payload.jobId)
  if (type === 'progression.level_up') {
    const role = clip(payload.role, 32)
    const level = Number.isInteger(payload.level) && payload.level > 0 ? payload.level : null
    const parts = []
    if (role) parts.push(role)
    if (level !== null) parts.push(`Level ${level}`)
    return badge('Level up', parts.join(' · '), 'level')
  }
  if (type === 'skill.learned') {
    const skillId = clip(payload.skillId, 40)
    if (!skillId) return null
    const role = clip(payload.role, 32)
    const xp = Number.isInteger(payload.xp) && payload.xp > 0 ? payload.xp : null
    const parts = []
    if (role) parts.push(role)
    if (xp !== null) parts.push(`+${xp} XP`)
    return badge(`Neue Spur: ${skillId}`, parts.join(' · '), 'skill')
  }
  if (type === 'skill.upgraded') {
    const skillId = clip(payload.skillId, 40)
    if (!skillId) return null
    const role = clip(payload.role, 32)
    const level = Number.isInteger(payload.level) && payload.level > 0 ? payload.level : null
    const parts = []
    if (role) parts.push(role)
    if (level !== null) parts.push(`Lv ${level}`)
    return badge(`Skill aufgestiegen: ${skillId}`, parts.join(' · '), 'skill')
  }
  if (type === 'job.completed') return badge('Quest abgeschlossen', jobId ? `Job ${jobId}` : '', 'good')
  if (type === 'job.failed') return badge('Quest gescheitert', jobId ? `Job ${jobId}` : '', 'bad')
  if (type === 'job.blocked') return badge('Quest blockiert', jobId ? `Job ${jobId}` : '', 'warn')
  if (type === 'delivery.created') {
    const deliveryId = clip(payload.deliveryId, 40)
    return badge('Beute eingegangen', deliveryId ? `Lieferung ${deliveryId}` : '', 'loot')
  }
  return null
}

// Gebuendelte SSE-Ereignisse: liefert alle neuen Badges seit afterSeq in
// Sequenzreihenfolge, damit kein Level-/Skill-Event still uebersprungen wird.
export function collectEventBadges(events, afterSeq = 0) {
  const start = Number.isInteger(afterSeq) && afterSeq >= 0 ? afterSeq : 0
  const list = (Array.isArray(events) ? events : [])
    .filter((event) => event && Number.isInteger(event.seq) && event.seq > start)
    .sort((a, b) => a.seq - b.seq)
  const badges = []
  let maxSeq = start
  for (const event of list) {
    if (event.seq > maxSeq) maxSeq = event.seq
    const next = stageEventBadge(event)
    if (!next) continue
    const payload = asRecord(event.payload)
    const jobId = clean(event.jobId) || clean(payload.jobId)
    const key = clean(event.type).startsWith('job.') && jobId ? `job-${jobId}` : `event-${event.seq}`
    badges.push({ ...next, key, seq: event.seq, type: clean(event.type) })
  }
  return { badges, maxSeq }
}

// Echte Job-Zustaende aus dem Snapshot: faengt auch gebuendelte SSE-Ereignisse.
export function jobStateBadge(job) {
  const id = clean(job?.id)
  const state = clean(job?.state)
  if (!id) return null
  if (state === 'failed') return badge('Quest gescheitert', `Job ${id}`, 'bad')
  if (state === 'complete') return badge('Quest abgeschlossen', `Job ${id}`, 'good')
  if (state === 'complete_with_warnings') return badge('Quest abgeschlossen mit Hinweis', `Job ${id}`, 'warn')
  if (state === 'blocked') return badge('Quest blockiert', `Job ${id}`, 'warn')
  return null
}

const MOOD_LABELS = Object.freeze({
  idle: 'bereit',
  queued: 'wartet',
  running: 'am Werk',
  waiting: 'wartet',
  blocked: 'blockiert',
  failed: 'gescheitert',
  partial: 'teilweise',
  complete: 'fertig',
  complete_with_warnings: 'fertig mit Hinweis',
  review: 'prueft',
  active: 'am Werk',
  done: 'fertig',
})

export function figureMoodLabel(state) {
  const key = clean(state)
  return MOOD_LABELS[key] || 'unbekannt'
}
