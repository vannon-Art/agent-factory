// Mikro-Deltas fuer Live-Updates: nur wirklich geaenderte Karten bekommen
// einen kurzen Puls, identische Folge-Zustaende bleiben still. Kein DOM,
// keine erfundenen Aenderungen.
export const LIVE_DELTA_MS = 1400
const clean = (value) => (typeof value === 'string' ? value.trim() : '')

export function jobSignature(job) {
  if (!job || typeof job !== 'object') return ''
  const exit = job.exit === null || job.exit === undefined ? '' : String(job.exit)
  return [clean(job.state), exit].join('|')
}

export function missionSignature(mission) {
  if (!mission || typeof mission !== 'object') return ''
  const stage = Number.isInteger(mission.stageIndex) ? String(mission.stageIndex) : ''
  return [clean(mission.state), stage, clean(mission.stage)].join('|')
}

export function signaturesOf(items, signatureOf) {
  const map = new Map()
  for (const item of Array.isArray(items) ? items : []) {
    const id = clean(item?.id)
    if (!id) continue
    map.set(id, signatureOf(item))
  }
  return map
}

export function changedIds(previous, items, signatureOf) {
  const prev = previous instanceof Map ? previous : new Map()
  const changed = []
  const seen = new Set()
  for (const item of Array.isArray(items) ? items : []) {
    const id = clean(item?.id)
    if (!id || seen.has(id)) continue
    seen.add(id)
    if (!prev.has(id)) continue
    if (prev.get(id) !== signatureOf(item)) changed.push(id)
  }
  return changed
}
