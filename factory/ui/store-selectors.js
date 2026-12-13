// Reine Vergleichs- und Fensterfunktionen fuer Store und React-Bundle.
// Sie liegen absichtlich ausserhalb von store.js: der L4-Bundle importiert nur
// diese Helfer und zieht damit keine zweite Store-Instanz in den Browser.
export function shallowEqual(a, b) {
  if (Object.is(a, b)) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i += 1) if (!Object.is(a[i], b[i])) return false
    return true
  }
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  for (let i = 0; i < ka.length; i += 1) {
    const k = ka[i]
    if (!Object.hasOwn(b, k) || !Object.is(a[k], b[k])) return false
  }
  return true
}

export const LIVE_JOB_STATES = new Set(['queued', 'running', 'waiting'])

// Eine Regel für alle Panels: ein laufender Orchestrator ist nur dann der
// Adressat einer Session, wenn Job, Rolle und Session zusammenpassen. Die
// Skill-Schmiede-Outjobs sind keine Manager und dürfen den Chat nicht
// übernehmen. `allowAny` ist ausschließlich für die lesende Gesamtansicht.
export function findLiveOrchestrator(jobs, sessionId, { allowAny = false } = {}) {
  const sid = String(sessionId || '')
  if (!allowAny && !sid) return null
  return (Array.isArray(jobs) ? jobs : []).find((job) =>
    job &&
    job.role === 'orchestrator' &&
    String(job.jobKind || 'work') !== 'skill_outjob' &&
    LIVE_JOB_STATES.has(job.state) &&
    (allowAny || job.sessionId === sid)
  ) || null
}

export function computeVisibleWindow({
  itemCount = 0,
  itemHeight = 44,
  scrollTop = 0,
  viewportHeight = 320,
  overscan = 4,
  threshold = 40,
} = {}) {
  const total = Math.max(0, Number(itemCount) || 0)
  const h = Math.max(16, Number(itemHeight) || 44)
  if (total === 0) return { virtualized: false, startIndex: 0, endIndex: 0, topPx: 0, bottomPx: 0 }
  if (total <= threshold) return { virtualized: false, startIndex: 0, endIndex: total, topPx: 0, bottomPx: 0 }

  const viewH = Math.max(h, Number(viewportHeight) || 320)
  const sTop = Math.max(0, Number(scrollTop) || 0)
  const rawStart = Math.floor(sTop / h) - overscan
  const rawEnd = Math.ceil((sTop + viewH) / h) + overscan
  const startIndex = Math.max(0, Math.min(total - 1, rawStart))
  const endIndex = Math.max(startIndex + 1, Math.min(total, rawEnd))
  const topPx = startIndex * h
  const bottomPx = Math.max(0, (total - endIndex) * h)
  return { virtualized: true, startIndex, endIndex, topPx, bottomPx }
}
