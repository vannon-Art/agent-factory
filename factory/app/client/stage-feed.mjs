// Reiner Cue-Feed der Buehne: sammelt echte Events, Snapshot-Job-Zustaende und
// wartende Spezifikationen. Kein DOM, keine Zeitquelle, keine React-Hooks; der
// Workspace-Reset leert Sequenz, Dedupe und Job-Baseline, damit ein Wechsel
// weder alte Events verschluckt noch Altbestand als frische Cues toest.
import {
  CUE_MAX, baselineSeq, capCues, cueKey, cueSpecsFor, enqueueSpecs, eventForJobState,
  initialSeenSeq, liveCues, resolvePending, spreadBurst,
} from './stage-cues.mjs'

export function resetStageFeed(feed, { events = [], lastEvent = null, lastSeq = 0 } = {}) {
  feed.seenSeq = initialSeenSeq(events, lastEvent, lastSeq)
  feed.seenKeys = new Set()
  feed.seenJobs = null
  feed.pending = []
  feed.id = 0
  return feed
}

export function createStageFeed(initial = {}) {
  return resetStageFeed({ seenSeq: 0, seenKeys: new Set(), seenJobs: null, pending: [], id: 0 }, initial)
}

function makeId(feed) {
  feed.id += 1
  return `cue-${feed.id}`
}

function ingest(feed, list, { now, ctx, reduced = false } = {}) {
  const before = feed.seenSeq ?? 0
  let maxSeq = before
  let fresh = []
  for (const event of Array.isArray(list) ? list : []) {
    if (!event || typeof event !== 'object') continue
    const seq = Number.isInteger(event.seq) ? event.seq : null
    if (seq !== null && seq <= before) continue
    const key = cueKey(event) || (seq !== null ? `e:${seq}` : null)
    if (key) {
      if (feed.seenKeys.has(key)) continue
      feed.seenKeys.add(key)
      if (feed.seenKeys.size > 400) feed.seenKeys.delete(feed.seenKeys.values().next().value)
    }
    fresh.push(event)
    if (seq !== null) maxSeq = Math.max(maxSeq, seq)
  }
  feed.seenSeq = Math.max(before, maxSeq)
  if (!fresh.length) return { cues: [], fresh: 0 }
  fresh.sort((a, b) => (a?.seq ?? 0) - (b?.seq ?? 0))
  if (fresh.length > CUE_MAX) fresh = fresh.slice(-CUE_MAX)
  if (reduced) return { cues: [], fresh: fresh.length }
  const cues = []
  const pending = []
  for (const event of fresh) {
    const specs = cueSpecsFor(event)
    if (!specs.length) continue
    const resolved = enqueueSpecs(specs, ctx, now, () => makeId(feed))
    cues.push(...resolved.cues)
    pending.push(...resolved.pending)
  }
  if (pending.length) feed.pending = [...feed.pending, ...pending].slice(-CUE_MAX * 2)
  return { cues, fresh: fresh.length }
}

// Ein leerer Snapshot (events leer, kein lastEvent) hebt die Sequenz auf
// lastSeq, bevor die Historie nachgeladen wird; Altbestand erzeugt so keine Cues.
export function ingestEvents(feed, { events, lastEvent, lastSeq, now, ctx, reduced = false } = {}) {
  const before = feed.seenSeq ?? 0
  const baseline = baselineSeq(before, lastSeq, events, lastEvent)
  if (baseline !== before) {
    feed.seenSeq = baseline
    return { cues: [], fresh: 0, baseline: true }
  }
  const list = Array.isArray(events) ? events.slice() : []
  if (lastEvent && Number.isInteger(lastEvent.seq) && !list.some((event) => event?.seq === lastEvent.seq)) list.push(lastEvent)
  if (!list.length) return { cues: [], fresh: 0 }
  return ingest(feed, list, { now, ctx, reduced })
}

// Der erste Job-Snapshot ist Baseline; erst ein spaeterer Zustandswechsel wird
// zu einem Ereignis. Eine leere Liste setzt die Baseline zurueck.
export function ingestJobStates(feed, { jobs, now, ctx, reduced = false } = {}) {
  const list = Array.isArray(jobs) ? jobs : []
  if (!list.length) {
    feed.seenJobs = null
    return { cues: [], fresh: 0 }
  }
  const states = new Map(list.filter((job) => job?.id).map((job) => [job.id, job.state]))
  const prev = feed.seenJobs
  if (prev === null) {
    feed.seenJobs = states
    return { cues: [], fresh: 0 }
  }
  const synthetic = []
  for (const job of list) {
    if (!job?.id || prev.get(job.id) === job.state) continue
    const event = eventForJobState(job.id, job.state)
    if (event) synthetic.push(event)
  }
  feed.seenJobs = states
  if (!synthetic.length) return { cues: [], fresh: 0 }
  return ingest(feed, synthetic, { now, ctx, reduced })
}

// Wartende Spezifikationen werden nur bei neuer Geometrie geprueft, nicht pro
// Frame; reduced laesst sie unaufgeloest liegen.
export function retryPending(feed, { ctx, now, reduced = false } = {}) {
  if (!feed.pending.length || reduced) return { cues: [], pending: feed.pending.length }
  const resolved = resolvePending(feed.pending, ctx, now, () => makeId(feed))
  feed.pending = resolved.pending
  return { cues: resolved.cues, pending: resolved.pending.length }
}

export function mergeCues(existing, added, now) {
  if (!Array.isArray(added) || !added.length) return null
  return capCues([...liveCues(Array.isArray(existing) ? existing : [], now), ...spreadBurst(added)], CUE_MAX)
}
