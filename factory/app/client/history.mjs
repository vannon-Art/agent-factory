// Dauerhafte Retry- und Job-Historie fuer den Leitstand. Sie baut
// ausschliesslich aus persistierten job.assigned-Retry-Events und echten
// Snapshot-Jobs eine Anzeige; keine erfundenen Versuche, keine 40-Event-Grenze.
const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const isInt = (value) => Number.isInteger(value)

export function isRetryEvent(event) {
  return isRecord(event) && event.type === 'job.assigned' && isRecord(event.payload) && event.payload.retry === true
}

function normalizeRetryEvent(raw) {
  if (!isRetryEvent(raw)) return null
  if (!isInt(raw.seq) || raw.seq < 0) return null
  const jobId = cleanText(raw.jobId) || cleanText(raw.payload.jobId)
  const attempt = raw.payload.attempt
  const maxAttempts = raw.payload.maxAttempts
  const reason = cleanText(raw.payload.reason)
  const replacesJobId = cleanText(raw.payload.replacesJobId)
  if (!jobId || !isInt(attempt) || attempt < 1 || !isInt(maxAttempts) || maxAttempts < attempt) return null
  if (!reason || !replacesJobId) return null
  const entry = {
    seq: raw.seq,
    type: 'job.assigned',
    jobId,
    payload: { state: 'queued', retry: true, attempt, maxAttempts, replacesJobId, reason },
  }
  if (isInt(raw.at)) entry.at = raw.at
  return entry
}

export function normalizeRetryEvents(source) {
  if (!Array.isArray(source)) return []
  const bySeq = new Map()
  for (const raw of source) {
    const entry = normalizeRetryEvent(raw)
    if (!entry || bySeq.has(entry.seq)) continue
    bySeq.set(entry.seq, entry)
  }
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq)
}

export function mergeRetryHistory(current, incoming) {
  return normalizeRetryEvents([
    ...(Array.isArray(current) ? current : []),
    ...(Array.isArray(incoming) ? incoming : []),
  ])
}

function jobList(jobs) {
  if (Array.isArray(jobs)) return jobs
  return isRecord(jobs) ? Object.values(jobs) : []
}

// Missions- und Job-Historie: jeder echte Missionsjob erscheint, Retry-Jobs
// tragen Versuch N/M, Grund und ersetzten Job aus dem persistierten Event.
// Ein Retry-Event ohne Snapshot-Job bleibt als eigener Eintrag sichtbar.
export function missionHistoryView(missions = [], jobs = [], retryHistory = []) {
  const retryEvents = normalizeRetryEvents(retryHistory)
  const retryByJob = new Map(retryEvents.map((event) => [event.jobId, event]))
  const jobRows = jobList(jobs).filter((job) => isRecord(job) && cleanText(job.id))
  const jobById = new Map(jobRows.map((job) => [cleanText(job.id), job]))
  const missionById = new Map()
  for (const mission of Array.isArray(missions) ? missions : []) {
    if (isRecord(mission) && cleanText(mission.id)) missionById.set(cleanText(mission.id), mission)
  }

  const chainMax = new Map()
  for (const event of retryEvents) {
    const job = jobById.get(event.jobId)
    const missionId = cleanText(job?.missionId)
    const stage = cleanText(job?.stage)
    if (!missionId || !stage) continue
    const key = `${missionId}|${stage}`
    chainMax.set(key, Math.max(chainMax.get(key) || 0, event.payload.maxAttempts))
  }

  const entries = []
  const seenRetry = new Set()
  for (const job of jobRows) {
    const jobId = cleanText(job.id)
    const missionId = cleanText(job.missionId)
    if (!missionId) continue
    const mission = missionById.get(missionId) || null
    const retry = retryByJob.get(jobId) || null
    const generation = isInt(job.generation) && job.generation > 0 ? job.generation : 1
    const attempt = retry ? retry.payload.attempt : generation
    const maxAttempts = retry
      ? retry.payload.maxAttempts
      : (chainMax.get(`${missionId}|${cleanText(job.stage)}`) || null)
    const replacesJobId = cleanText(job.replacesJobId) || (retry ? retry.payload.replacesJobId : '') || null
    entries.push({
      jobId,
      missionId,
      goal: cleanText(mission?.goal) || cleanText(job.goal),
      stage: cleanText(job.stage) || null,
      role: cleanText(job.role) || null,
      state: cleanText(job.state) || 'unbekannt',
      attempt,
      maxAttempts,
      retry: Boolean(retry),
      reason: retry ? retry.payload.reason : null,
      replacesJobId,
      seq: retry ? retry.seq : null,
      createdAt: isInt(job.createdAt) ? job.createdAt : null,
    })
    if (retry) seenRetry.add(jobId)
  }

  for (const event of retryEvents) {
    if (seenRetry.has(event.jobId)) continue
    const job = jobById.get(event.jobId) || null
    entries.push({
      jobId: event.jobId,
      missionId: cleanText(job?.missionId) || null,
      goal: '',
      stage: cleanText(job?.stage) || null,
      role: cleanText(job?.role) || null,
      state: cleanText(job?.state) || 'queued',
      attempt: event.payload.attempt,
      maxAttempts: event.payload.maxAttempts,
      retry: true,
      reason: event.payload.reason,
      replacesJobId: event.payload.replacesJobId,
      seq: event.seq,
      createdAt: isInt(job?.createdAt) ? job.createdAt : null,
    })
  }

  entries.sort((a, b) => {
    const byTime = (b.createdAt ?? 0) - (a.createdAt ?? 0)
    if (byTime) return byTime
    if (a.jobId < b.jobId) return -1
    if (a.jobId > b.jobId) return 1
    return (a.seq ?? 0) - (b.seq ?? 0)
  })
  return entries
}
