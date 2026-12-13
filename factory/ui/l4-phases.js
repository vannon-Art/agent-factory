export function phaseOfJob(job) {
  if (!job || typeof job !== 'object') {
    return { id: 'queued', label: 'eingereiht', order: 0, outcome: 'unknown' }
  }
  const state = String(job.state || 'queued')
  const status = String(job.status || '')
  if (state === 'queued') {
    return { id: 'queued', label: 'eingereiht', order: 0, outcome: 'pending' }
  }
  if (state === 'waiting') {
    return { id: 'waiting', label: 'wartet', order: 2, outcome: 'waiting' }
  }
  if (state === 'running') {
    if (job.cancelRequested || status === 'verifying' || status === 'retrying') {
      return { id: 'verifying', label: 'pruefung', order: 3, outcome: job.cancelRequested ? 'cancelling' : status }
    }
    return { id: 'running', label: 'laeuft', order: 1, outcome: 'active' }
  }
  if (state === 'complete' && Number(job.exit) === 0) {
    return {
      id: 'terminal',
      label: status === 'complete_with_errors' ? 'abgeschlossen (warnung)' : 'fertig',
      order: 4,
      outcome: status === 'complete_with_errors' ? 'warn' : 'complete',
    }
  }
  if (state === 'cancelled' || Number(job.exit) === 98) {
    return { id: 'terminal', label: 'abgebrochen', order: 4, outcome: 'cancelled' }
  }
  if (state === 'blocked' || Number(job.exit) === 96) {
    return { id: 'terminal', label: 'blockiert', order: 4, outcome: 'blocked' }
  }
  return { id: 'terminal', label: 'gescheitert', order: 4, outcome: 'failed' }
}

export function phaseSummary(jobs = []) {
  const counts = { queued: 0, running: 0, waiting: 0, verifying: 0, terminal: 0 }
  for (const job of jobs || []) {
    const phase = phaseOfJob(job)
    counts[phase.id] = (counts[phase.id] || 0) + 1
  }
  return counts
}
