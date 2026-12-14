// Zentraler Transition-Guard fuer `jobs.state`.
//
// Ein Zustand, ein Schreiber. Jede Statusaenderung laeuft hier durch, mit CAS
// auf (state, state_version): ein verlorener CAS ist kein Fehler, sondern ein
// Fakt — der Aufrufer darf nicht blind weiterschreiben. Vorher schrieben Pump,
// Cancel, Manager-Wake, Heartbeat und Abschluss jeweils eigene UPDATEs; ein
// Abbruch konnte einen gerade geclaimten Job ueberschreiben.
import { get, run } from '../db.mjs'
import { TERMINAL_STATES } from './hierarchy.mjs'

export const JOB_STATES = new Set([
  'queued', 'running', 'waiting',
  'complete', 'failed', 'blocked', 'cancelled', 'complete_with_errors', 'retired',
])

// Ein terminaler Job ist ein Ergebnis. Er wird nicht wiederbelebt; eine
// Reparatur ist ein neuer Job mit `replaces_job_id`, kein Zustandswechsel.
//
// Dieselbe Menge wie im Ledger und im Release-Pfad: `domain/hierarchy.mjs` ist
// der Besitzer. Eine eigene Kopie hier war die vierte Fassung desselben Fakts
// und lief bei der naechsten Zustaendsaenderung auseinander.
export const TERMINAL_JOB_STATES = TERMINAL_STATES

// Eine Kante, eine Bedeutung. `finish` traegt das Ziel im Patch (complete,
// failed, blocked, cancelled, complete_with_errors), weil der Abschlusspfad
// den Zustand aus Contract und Exit ableitet.
export const TRANSITIONS = {
  claim: { from: ['queued'], to: 'running' },
  start: { from: ['queued', 'running'], to: 'running' },
  // Auch ein noch nicht gestarteter Job kann auf eine Nutzerentscheidung
  // warten. Ohne diese Kante muesste man ihn laufen lassen, nur um ihn dann
  // anzuhalten — oder am Guard vorbei schreiben.
  wait: { from: ['queued', 'running'], to: 'waiting' },
  resume: { from: ['waiting'], to: 'queued' },
  requeue: { from: ['running'], to: 'queued' },
  finish: { from: ['running'], to: null },
  block: { from: ['queued', 'running', 'waiting'], to: 'blocked' },
  cancel: { from: ['queued', 'waiting'], to: 'cancelled' },
  crash: { from: ['running'], to: 'failed' },
}

export function inferEvent(from, to) {
  if (to === 'running') return from === 'running' ? 'start' : 'claim'
  if (to === 'waiting') return 'wait'
  if (to === 'queued') return from === 'waiting' ? 'resume' : 'requeue'
  if (to === 'cancelled') return 'cancel'
  if (to === 'blocked') return 'block'
  if (TERMINAL_JOB_STATES.has(to)) return 'finish'
  return null
}

export function canTransition(from, event, to = null) {
  const rule = TRANSITIONS[event]
  if (!rule) return false
  if (!rule.from.includes(from)) return false
  const target = to || rule.to
  if (!target || !JOB_STATES.has(target)) return false
  if (rule.to && target !== rule.to) return false
  if (!rule.to && !TERMINAL_JOB_STATES.has(target)) return false
  return true
}

// `opts.db` ist fuer Tests da (In-Memory statt Singleton), der Produktionspfad
// nimmt die eine Verbindung aus db.mjs.
export function transition(jobId, requestedEvent, patch = {}, opts = {}) {
  const db = opts.db || { get, run }
  const row = db.get('SELECT id, state, state_version FROM jobs WHERE id = ?', jobId)
  if (!row) return { changed: false, state: null, reason: 'unknown_job' }

  const fields = { ...patch }
  delete fields.state_version
  const hasTarget = Object.prototype.hasOwnProperty.call(fields, 'state')
  const target = hasTarget ? fields.state : TRANSITIONS[requestedEvent]?.to || null
  delete fields.state

  if (TERMINAL_JOB_STATES.has(row.state) && !opts.allowTerminal) {
    return { changed: false, state: row.state, reason: 'terminal_state' }
  }
  if (!target || !JOB_STATES.has(target)) {
    return { changed: false, state: row.state, reason: 'illegal_transition' }
  }

  const event = requestedEvent === 'auto' ? inferEvent(row.state, target) : requestedEvent
  if (!canTransition(row.state, event, target)) {
    return { changed: false, state: row.state, reason: 'illegal_transition', event }
  }
  if (opts.expectState && opts.expectState !== row.state) {
    return { changed: false, state: row.state, reason: 'stale_state', event }
  }
  const version = Number(row.state_version ?? 1)
  if (opts.expectVersion !== undefined && opts.expectVersion !== null && Number(opts.expectVersion) !== version) {
    return { changed: false, state: row.state, reason: 'stale_version', event }
  }

  fields.state = target
  fields.state_version = version + 1
  const keys = Object.keys(fields)
  const written = db.run(
    `UPDATE jobs SET ${keys.map((key) => `${key} = ?`).join(', ')}
      WHERE id = ? AND state = ? AND COALESCE(state_version, 1) = ?`,
    ...keys.map((key) => fields[key]),
    jobId,
    row.state,
    version,
  )
  if (!written?.changes) {
    return { changed: false, state: row.state, reason: 'cas_lost', event }
  }
  const result = { changed: true, state: target, from: row.state, version: version + 1, event, reason: 'ok' }
  opts.onTrace?.(result)
  return result
}
