// Ereignis-Katalog: Jedes Runtime-Ereignis bekommt genau eine Animation.
// Keine zweite Wahrheit: ein Ereignis entsteht nur aus einem echten
// Zustandswechsel (Job, Battle, Fusion, Level). Was sich nicht geaendert
// hat, loest nichts aus. Die Szene liest nur `kind` und `jobId`/`battleId`.
import { jobGroup } from './api.js'

export const EVENT_KINDS = Object.freeze([
  'start', 'done', 'blocked', 'failed', 'level',
  'vote', 'approve', 'veto', 'fusion', 'ping',
])

// Sichtbare Entsprechung je Ereignis: Symbol + Wort. Farbe traegt nie allein.
export const EVENT_WORD = Object.freeze({
  start: { symbol: '▶', word: 'Arbeit gestartet' },
  done: { symbol: '✓', word: 'Fertig mit Beleg' },
  blocked: { symbol: '!', word: 'Blockiert' },
  failed: { symbol: '✕', word: 'Gescheitert' },
  level: { symbol: '★', word: 'Level-Aufstieg' },
  vote: { symbol: '◆', word: 'Stimme abgegeben' },
  approve: { symbol: '✓', word: 'Freigegeben' },
  veto: { symbol: '✕', word: 'Veto' },
  fusion: { symbol: '✦', word: 'Fusion' },
  ping: { symbol: '●', word: 'Ping' },
})

// Job-Wechsel: nur wenn der Zustand wirklich wechselt. `done` nur bei
// `complete`/`done` — ein blockierter oder gescheiterter Job ist nie fertig.
export function jobEvents(previousJobs = [], nextJobs = []) {
  const before = new Map((previousJobs || []).map((job) => [job.id, String(job.state)]))
  const events = []
  for (const job of nextJobs || []) {
    const was = before.get(job.id)
    const now = String(job.state)
    if (was === now) continue
    const group = jobGroup(now)
    if (group === 'laeuft' && was !== 'running' && was !== 'claimed') {
      events.push({ kind: 'start', jobId: job.id, role: job.role })
    } else if (group === 'fertig') {
      events.push({ kind: 'done', jobId: job.id, role: job.role })
    } else if (group === 'blockiert') {
      events.push({ kind: 'blocked', jobId: job.id, role: job.role })
    } else if (group === 'fehler') {
      events.push({ kind: 'failed', jobId: job.id, role: job.role })
    }
  }
  return events
}

// Battle-Wechsel: Stimmen zaehlen, Freigabe/Veto folgen dem Status.
// Stimmen stehen im Server-Vertrag unter vote.ballots (tallyVotes).
const ballotCount = (battle) => {
  if (Array.isArray(battle?.vote?.ballots)) return battle.vote.ballots.length
  if (Array.isArray(battle?.votes)) return battle.votes.length
  return null
}

export function battleEvents(previous = null, next = null) {
  if (!next) return []
  const events = []
  const beforeVotes = ballotCount(previous)
  const nowVotes = ballotCount(next)
  if (beforeVotes !== null && nowVotes !== null && nowVotes > beforeVotes) {
    events.push({ kind: 'vote', battleId: next.id, count: nowVotes })
  }
  const was = previous?.status || null
  if (was && was !== next.status) {
    if (next.status === 'approved') events.push({ kind: 'approve', battleId: next.id })
    if (next.status === 'vetoed') events.push({ kind: 'veto', battleId: next.id })
  }
  return events
}

// Level-Aufstieg nur, wenn die Runtime einen hoeheren Stand meldet.
export function levelEvent(previousLevel, nextLevel) {
  if (previousLevel === null || previousLevel === undefined) return null
  if (nextLevel === null || nextLevel === undefined) return null
  return Number(nextLevel) > Number(previousLevel) ? { kind: 'level', level: Number(nextLevel) } : null
}

// Fusion: nur aus dem echten API-Ergebnis, nie aus der Animation selbst.
export function fusionEvent(result) {
  if (!result?.skill) return null
  return { kind: 'fusion', skill: result.skill.name || null, level: result.skill.level ?? null }
}
