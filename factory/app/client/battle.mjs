// Kampf Rendern aus echten Daten: Jeder gescheiterte oder blockierte Job ist
// ein Gegner (mob-pool). Folgt man der echten replacesJobId-Kette, besiegt ein
// spaeterer erfolgreicher Job denselben Gegner; die Trefferzahl ist die Laenge
// der echten Kette, keine erfundene Zahl. Fehler-Ereignisse mit Text spawnen
// zusaetzliche Gegner.
import { mobForJob, mobForError } from './mob-pool.mjs'

const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const SUCCESS = new Set(['complete', 'complete_with_warnings'])
const FAILURE = new Set(['failed', 'blocked', 'partial', 'retired', 'cancelled'])
const clip = (value, max = 120) => {
  const text = clean(value)
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function successorOf(list, id) {
  return list
    .filter((entry) => clean(entry.replacesJobId) === id)
    .sort((a, b) => ((Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
      || (String(a.id) < String(b.id) ? 1 : String(a.id) > String(b.id) ? -1 : 0))[0] || null
}

// Eine echte Kette ruckwaerts/forward: Schritte bis zum ersten Erfolg.
export function chainForJob(jobs, job) {
  const list = Array.isArray(jobs) ? jobs.filter(isRecord) : []
  const steps = [{ id: clean(job?.id), role: clean(job?.role), state: clean(job?.state) }]
  const seen = new Set([clean(job?.id)])
  let cursor = job
  let winner = SUCCESS.has(clean(job?.state)) ? job : null
  for (let guard = 0; guard < 40 && cursor; guard += 1) {
    const next = successorOf(list, clean(cursor.id))
    if (!next || seen.has(clean(next.id))) break
    seen.add(clean(next.id))
    steps.push({ id: clean(next.id), role: clean(next.role), state: clean(next.state) })
    cursor = next
    if (!winner && SUCCESS.has(clean(next.state))) winner = next
  }
  return { steps, winner }
}

// Kampf aus Jobs: aktive und besiegte Gegner mit echten Ketten-Schritten.
export function battleFromJobs(jobs = [], { limit = 8 } = {}) {
  const list = Array.isArray(jobs) ? jobs.filter(isRecord) : []
  const entries = []
  const seen = new Set()
  for (const job of list) {
    const mob = mobForJob(job)
    if (!mob || seen.has(mob.jobId)) continue
    seen.add(mob.jobId)
    const { steps, winner } = chainForJob(list, job)
    const blows = steps.filter((step) => FAILURE.has(step.state)).length || 1
    entries.push({
      mob,
      status: winner ? 'defeated' : 'active',
      blows,
      rounds: Math.max(0, steps.length - 1),
      winner: winner ? { id: clean(winner.id), role: clean(winner.role) || null } : null,
      at: Number.isFinite(job.updatedAt) ? job.updatedAt : 0,
    })
  }
  entries.sort((a, b) => (b.at - a.at) || (a.mob.jobId < b.mob.jobId ? -1 : a.mob.jobId > b.mob.jobId ? 1 : 0))
  const max = Number.isInteger(limit) && limit > 0 ? limit : 8
  const shown = entries.slice(0, max)
  return {
    entries: shown,
    active: entries.filter((entry) => entry.status === 'active').length,
    defeated: entries.filter((entry) => entry.status === 'defeated').length,
    total: entries.length,
  }
}

// Spawns aus echten Fehler-Ereignissen (z. B. evolution.routine.failed mit
// payload.error): nur Ereignisse mit Fehlertext erzeugen einen Gegner.
export function spawnsFromEvents(events = [], { limit = 4 } = {}) {
  const out = []
  const seen = new Set()
  for (const event of Array.isArray(events) ? events : []) {
    if (!isRecord(event)) continue
    const type = clean(event.type)
    if (!type.endsWith('.failed')) continue
    const payload = isRecord(event.payload) ? event.payload : {}
    const message = [clean(payload.code), clean(payload.error), clean(payload.reason), clean(payload.message)].filter(Boolean).join(' · ')
    if (!message) continue
    const key = `${type}|${message}`
    if (seen.has(key)) continue
    seen.add(key)
    const mob = mobForError({ message, state: 'failed' })
    if (!mob) continue
    out.push({
      ...mob,
      id: `spawn:${Number.isInteger(event.seq) ? event.seq : type}`,
      source: type,
      detail: clip(message, 120),
      at: Number.isInteger(event.at) ? event.at : (Number.isInteger(event.seq) ? event.seq : 0),
    })
  }
  const max = Number.isInteger(limit) && limit > 0 ? limit : 4
  return out.slice(-max).reverse()
}
