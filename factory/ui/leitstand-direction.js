// Regie: aus dem Lauf wird ein Ablauf. Auftrag kommt rein, Aufteilung wird
// sichtbar, Arbeit laeuft, Ergebnis, bei Konflikt Eskalation.
//
// Die Phasen sind keine Animation, sondern eine Lesart der echten Zeitstempel:
// `createdAt`, `startedAt`, `finishedAt` und `exit` eines Jobs. Es gibt keine
// erfundene Dramaturgie — nur eine Reihenfolge, die man ohne Zahlen versteht.
const INTAKE_MS = 2500
const RESULT_MS = 6000
const ESCALATION_MS = 60_000

function stamp(value) {
  if (!value) return 0
  const parsed = typeof value === 'number' ? value : Date.parse(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function shortTask(text, max = 72) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  return `${clean.slice(0, max - 1).trim()}…`
}

// Der neueste Job gibt die Phase vor. Mehrere Jobs derselben Welle werden
// gezaehlt, nicht erfunden: „3 Rollen, 1 laeuft“ ist eine Summe aus Status.
export function deriveDirection({ jobs = [], now = Date.now() } = {}) {
  const live = (jobs || []).filter((job) => job && job.id)
  if (!live.length) {
    return { phase: 'idle', label: 'Kein Auftrag', detail: '', tone: 'calm', jobId: null, sinceMs: 0 }
  }
  const sorted = [...live].sort((a, b) => stamp(b.createdAt) - stamp(a.createdAt))
  const newest = sorted[0]
  const running = live.filter((job) => job.state === 'running')
  const queued = live.filter((job) => job.state === 'queued')
  const failed = live.filter((job) => stamp(job.finishedAt) > 0 && now - stamp(job.finishedAt) < ESCALATION_MS && Number(job.exit) !== 0)
  // Konfliktrollen: die Rollen der fehlgeschlagenen Jobs, ohne Duplikate.
  // Sie sind die echten Gegenspieler, nicht eine erfundene Paarung.
  const conflictRoles = [...new Set(failed.map((job) => String(job.role || '')).filter(Boolean))].slice(0, 2)
  const done = live.filter((job) => job.state === 'done' && stamp(job.finishedAt) > 0 && now - stamp(job.finishedAt) < RESULT_MS)

  const createdAt = stamp(newest.createdAt)
  const finishedAt = stamp(newest.finishedAt)

  if (running.length) {
    const active = running[0]
    return {
      phase: 'work',
      label: `${active.role || 'Rolle'} arbeitet`,
      detail: `${shortTask(active.task)} · ${running.length} laeuft, ${queued.length} wartet`,
      tone: 'focus',
      jobId: active.id,
      sinceMs: now - stamp(active.startedAt || active.createdAt),
    }
  }
  if (failed.length && failed.length >= 2) {
    const rolesText = conflictRoles.length >= 2 ? `${conflictRoles[0]} gegen ${conflictRoles[1]}` : `${failed.length} Fehlschlaege`
    return {
      phase: 'escalation',
      label: 'Eskalation',
      detail: `${rolesText} · ${shortTask(failed[0].task, 48)}`,
      tone: 'alarm',
      jobId: failed[0].id,
      sinceMs: now - stamp(failed[0].finishedAt),
      conflictRoles,
    }
  }
  if (done.length) {
    const last = done.sort((a, b) => stamp(b.finishedAt) - stamp(a.finishedAt))[0]
    return {
      phase: 'result',
      label: `${last.role || 'Rolle'} ist fertig`,
      detail: shortTask(last.task),
      tone: 'warm',
      jobId: last.id,
      sinceMs: now - stamp(last.finishedAt),
    }
  }
  if (failed.length) {
    return {
      phase: 'result',
      label: `${failed[0].role || 'Rolle'} gescheitert`,
      detail: `Exit ${failed[0].exit} · ${shortTask(failed[0].task, 48)}`,
      tone: 'alarm',
      jobId: failed[0].id,
      sinceMs: now - stamp(failed[0].finishedAt),
    }
  }
  if (createdAt && now - createdAt < INTAKE_MS) {
    return {
      phase: 'intake',
      label: 'Auftrag kommt rein',
      detail: `${newest.role || 'Rolle'} · ${shortTask(newest.task)}`,
      tone: 'cool',
      jobId: newest.id,
      sinceMs: now - createdAt,
    }
  }
  if (queued.length) {
    return {
      phase: 'assign',
      label: 'Aufteilung',
      detail: `${queued.length} Rolle${queued.length === 1 ? '' : 'n'} in der Schlange · ${shortTask(newest.task, 48)}`,
      tone: 'cool',
      jobId: queued[0].id,
      sinceMs: now - stamp(queued[0].createdAt),
    }
  }
  return {
    phase: finishedAt ? 'result' : 'assign',
    label: finishedAt ? 'Auftrag abgeschlossen' : 'Aufteilung',
    detail: shortTask(newest.task, 56),
    tone: 'calm',
    jobId: newest.id,
    sinceMs: now - (finishedAt || createdAt),
  }
}

// Wie weit die Regie in ihrer Phase ist, 0..1. Wird fuer das Ein-/Ausblenden
// des Banners benutzt, nicht fuer Inhalt.
export function phaseProgress(direction, now = Date.now()) {
  if (!direction) return 0
  const hold = direction.phase === 'result' ? RESULT_MS : direction.phase === 'intake' ? INTAKE_MS : 4000
  return Math.max(0, Math.min(1, (direction.sinceMs || 0) / hold))
}

export const DIRECTION_WINDOWS = Object.freeze({ INTAKE_MS, RESULT_MS, ESCALATION_MS })
export { shortTask }
