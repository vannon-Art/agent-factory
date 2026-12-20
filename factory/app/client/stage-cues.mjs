// Cue-Schicht der Buehne: aus echten Ereignissen (und echten Job-Zustandswechseln)
// entstehen kurze Uebergaben entlang der echten Kanten. Ein Cue hat Start, Richtung
// und Ankunft und verschwindet danach; es gibt keine Endlosschleife und keinen Cue
// ohne Erzeuger. Alles rein: Zeit und ID-Zaehler kommen von aussen.
import { clipText, placeFloatingPill, pillWidth, truncatePillText } from './stage-labels.mjs'

export const CUE_MAX = 12
export const CUE_PENDING_MS = 3000

const clean = (value) => (typeof value === 'string' ? value.trim() : '')

export const ease = (t) => 1 - (1 - t) ** 3
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2)

// Punkt auf einer Kante ohne DOM: curve = [x0,y0,c1x,c1y,c2x,c2y,x1,y1].
export function bezierAt(curve, t) {
  const u = 1 - t
  return {
    x: u * u * u * curve[0] + 3 * u * u * t * curve[2] + 3 * u * t * t * curve[4] + t * t * t * curve[6],
    y: u * u * u * curve[1] + 3 * u * u * t * curve[3] + 3 * u * t * t * curve[5] + t * t * t * curve[7],
  }
}

const STATE_EVENT = Object.freeze({
  queued: 'job.assigned', running: 'job.started', waiting: 'job.waiting', blocked: 'job.blocked',
  complete: 'job.completed', complete_with_warnings: 'job.completed', partial: 'job.completed',
  failed: 'job.failed',
})

// Zustandswechsel aus dem Snapshot als gleichwertiges Ereignis: faengt gebuendelte
// oder verpasste SSE-Ereignisse; derselbe Schluessel verhindert Doppel-Cues.
export function eventForJobState(jobId, state) {
  const id = clean(jobId)
  const type = Object.hasOwn(STATE_EVENT, clean(state)) ? STATE_EVENT[clean(state)] : ''
  return id && type ? { type, jobId: id, payload: { state: clean(state) }, seq: null } : null
}

export function initialSeenSeq(events, lastEvent, lastSeq) {
  let maxSeq = Number.isInteger(lastSeq) && lastSeq >= 0 ? lastSeq : 0
  for (const event of Array.isArray(events) ? events : []) if (Number.isInteger(event?.seq)) maxSeq = Math.max(maxSeq, event.seq)
  if (Number.isInteger(lastEvent?.seq)) maxSeq = Math.max(maxSeq, lastEvent.seq)
  return maxSeq
}

// Ein frischer Snapshot (events leer, kein lastEvent) hebt den Altbestand auf
// lastSeq, bevor die Historie nachgeladen wird. So toesten alte Events nicht.
export function baselineSeq(seenSeq, lastSeq, events, lastEvent) {
  const hasEvents = Array.isArray(events) && events.length > 0
  if (hasEvents || lastEvent) return seenSeq
  return Number.isInteger(lastSeq) && lastSeq > seenSeq ? lastSeq : seenSeq
}

export function cueKey(event) {
  if (!event || typeof event !== 'object') return null
  const type = clean(event.type)
  if (type.startsWith('job.') && clean(event.jobId)) return `j:${clean(event.jobId)}:${type}`
  return Number.isInteger(event.seq) ? `e:${event.seq}` : null
}

const packet = (edgeType, side, nodeId, label, tone, extra = {}) => ({
  kind: 'packet', edgeType, side, nodeId, label, tone, reverse: false, delay: 0, dur: 1100, limit: 1, ...extra,
})
const pulse = (nodeId, tone, extra = {}) => ({ kind: 'pulse', nodeId, tone, label: '', delay: 0, dur: 1100, ...extra })

// Welche Uebergaben ein echtes Ereignis ausloest. Unbekannte Typen: keine Cues.
export function cueSpecsFor(event) {
  if (!event || typeof event !== 'object') return []
  const type = clean(event.type)
  const payload = event.payload && typeof event.payload === 'object' ? event.payload : {}
  const jobId = clean(event.jobId)
  const job = `job:${jobId}`
  const state = clean(payload.state)
  if (type.startsWith('job.') && !jobId) return []
  if (type === 'job.assigned') {
    return [packet('mission_job', 'to', job, 'Stufe', 'info'), packet('job_role', 'from', job, 'Auftrag', 'info', { delay: 500 })]
  }
  if (type === 'job.started') return [packet('job_role', 'from', job, 'legt Hand an', 'good', { reverse: true })]
  if (type === 'job.waiting') return [packet('job_role', 'from', job, 'wartet', 'info', { reverse: true })]
  if (type === 'job.blocked') {
    return [packet('job_role', 'from', job, 'blockiert', 'warn', { reverse: true }), pulse(job, 'warn', { delay: 600 })]
  }
  if (type === 'job.completed') {
    const warned = state === 'complete_with_warnings' || state === 'partial'
    return [
      packet('job_role', 'from', job, warned ? 'mit Narben' : 'fertig', warned ? 'warn' : 'good', { reverse: true }),
      packet('job_deliverable', 'from', job, 'Lieferung', 'loot', { delay: 600 }),
      pulse(job, warned ? 'warn' : 'good', { delay: 600 }),
    ]
  }
  if (type === 'job.failed') {
    return [packet('job_role', 'from', job, 'Bug-Biss', 'bad', { reverse: true }), pulse(job, 'bad', { delay: 500 })]
  }
  if (type === 'thread.message') {
    const threadId = clean(event.threadId) || clean(payload.threadId)
    if (!threadId) return []
    const raw = clean(payload.text)
    const label = truncatePillText(raw, 16) || 'Nachricht'
    return [packet('thread_job', 'from', `thread:${threadId}`, label, payload.status === 'error' ? 'bad' : 'info', { limit: 2, detail: clipText(raw, 120) })]
  }
  if (type === 'delivery.created' || type === 'delivery.applied') {
    const id = clean(payload.deliveryId)
    if (!id) return []
    const applied = type === 'delivery.applied'
    return [packet('job_deliverable', 'to', `deliverable:${id}`, applied ? 'angewendet' : 'Beute', applied ? 'good' : 'loot')]
  }
  if (type === 'progression.level_up' && clean(payload.role)) return [pulse(`role:${clean(payload.role)}`, 'level', { dur: 1400 })]

  if (type === 'job.tick' && jobId) {
    const seq = Number.isInteger(payload.seq) ? payload.seq : 0
    const tks = Number.isInteger(payload.tokens) && payload.tokens > 0
      ? (payload.tokens >= 1000 ? `${Math.round(payload.tokens / 100) / 10}k` : String(payload.tokens))
      : ''
    const label = tks ? `${seq}·${tks}` : (seq > 0 ? String(seq) : null)
    if (!label) return []
    return [packet('job_role', 'from', job, label, 'info', { limit: 3 })]
  }
  if ((type === 'skill.learned' || type === 'skill.upgraded') && clean(payload.role)) {
    return [pulse(`role:${clean(payload.role)}`, 'skill', { dur: 1300 })]
  }
  return []
}

// Bindet eine Spezifikation an die aktuell vorhandenen Kanten/Knoten. Fehlt das
// Ziel noch (der Snapshot hinkt dem Ereignis hinterher), liefert sie null und
// der Aufrufer versucht es spaeter erneut.
export function resolveSpec(spec, ctx, now, makeId) {
  const t0 = now + (spec.delay || 0)
  if (spec.kind === 'pulse') {
    if (!ctx.nodeIds.has(spec.nodeId)) return null
    return [{ id: makeId(), kind: 'pulse', nodeId: spec.nodeId, tone: spec.tone, label: '', t0, dur: spec.dur }]
  }
  const hits = ctx.edges.filter((edge) => edge.type === spec.edgeType && edge[spec.side] === spec.nodeId)
  if (!hits.length) return null
  return hits.slice(-(spec.limit || 1)).map((edge) => ({
    id: makeId(), kind: 'packet', edgeId: edge.id, reverse: Boolean(spec.reverse),
    tone: spec.tone, label: spec.label, detail: spec.detail || '', t0, dur: spec.dur,
  }))
}

// Spezifikationen sofort aufloesen; was noch keinen Knoten/keine Kante hat,
// wartet begrenzt auf den naechsten Snapshot (CUE_PENDING_MS).
export function enqueueSpecs(specs, ctx, now, makeId) {
  const cues = []
  const pending = []
  for (const spec of Array.isArray(specs) ? specs : []) {
    if (!spec || typeof spec !== 'object') continue
    const resolved = resolveSpec(spec, ctx, now, makeId)
    if (resolved) cues.push(...resolved)
    else pending.push({ spec, expiresAt: now + CUE_PENDING_MS })
  }
  return { cues, pending }
}

export function resolvePending(pending, ctx, now, makeId) {
  const cues = []
  const waiting = []
  for (const entry of Array.isArray(pending) ? pending : []) {
    if (!entry || !entry.spec || entry.expiresAt <= now) continue
    const resolved = resolveSpec(entry.spec, ctx, now, makeId)
    if (resolved) cues.push(...resolved)
    else waiting.push(entry)
  }
  return { cues, pending: waiting }
}

// Viele Cues auf einmal (Replay): leicht gestaffelt und kuerzer, damit man sie liest.
export function spreadBurst(cues) {
  if (cues.length <= 4) return cues
  return cues.map((cue, index) => ({ ...cue, t0: cue.t0 + Math.min(index, 10) * 70, dur: Math.round(cue.dur * 0.7) }))
}

export function capCues(list, max = CUE_MAX) {
  return list.length > max ? list.slice(-max) : list
}

export function liveCues(cues, now) {
  return cues.filter((cue) => now - cue.t0 < cue.dur)
}

// Zustand eines Cues zum Zeitpunkt now: sichtbar, Position, Deckkraft.
// optionale place-Angaben (obstacles/bounds) halten die Label-Pille von
// Detailkarten und Rollen fern; ohne sie bleibt die Pille am Standardplatz.
export function cueFrame(cue, now, edgesById, positionOf, place = {}) {
  const age = now - cue.t0
  if (age < 0) return { visible: false, done: false }
  if (age >= cue.dur) return { visible: false, done: true }
  const progress = age / cue.dur
  if (cue.kind === 'pulse') {
    const at = positionOf(cue.nodeId)
    if (!at) return { visible: false, done: false }
    return { visible: true, done: false, x: at.x, y: at.y, r: 14 + 46 * ease(progress), opacity: 1 - progress }
  }
  const edge = edgesById.get(cue.edgeId)
  if (!edge || !Array.isArray(edge.curve)) return { visible: false, done: false }
  const moved = easeInOut(progress)
  const at = bezierAt(edge.curve, cue.reverse ? 1 - moved : moved)
  const fade = progress < 0.12 ? progress / 0.12 : progress > 0.86 ? (1 - progress) / 0.14 : 1
  const base = { visible: true, done: false, x: at.x, y: at.y, opacity: fade }
  if (!cue.label) return base
  const label = truncatePillText(cue.label, 16)
  const size = { w: pillWidth(label, { charWidth: 5.8, padding: 16, min: 44, max: 118 }), h: 20 }
  const spot = placeFloatingPill({ x: at.x, y: at.y - 21 }, size, { obstacles: place.obstacles, bounds: place.bounds })
  return { ...base, labelDx: spot.dx, labelDy: -21 + spot.dy }
}
