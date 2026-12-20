// Durchsatz des letzten Laufs mit echten Token-Zahlen: tokens/s kommt aus
// result.usage des Jobs, den der SSE-Abgleich in den Snapshot holt. Meldet ein
// Anbieter keine usage, bleibt die Anzeige ehrlich leer statt geraten.
const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const jobList = (jobs) => (Array.isArray(jobs) ? jobs : isRecord(jobs) ? Object.values(jobs) : [])

export function latestThroughput(jobs = []) {
  let latest = null
  for (const job of jobList(jobs)) {
    if (!isRecord(job) || !isRecord(job.result)) continue
    const usage = job.result.usage
    if (!isRecord(usage)) continue
    const perSecond = Number.isFinite(usage.tokensPerSecond) ? usage.tokensPerSecond : null
    if (perSecond === null) continue
    const at = Number.isFinite(job.updatedAt) ? job.updatedAt : 0
    if (latest && at < latest.at) continue
    latest = {
      tokensPerSecond: Math.round(perSecond * 10) / 10,
      completionTokens: Number.isFinite(usage.completion) ? usage.completion : null,
      totalTokens: Number.isFinite(usage.total) ? usage.total : null,
      jobId: clean(job.id) || null,
      at,
    }
  }
  return latest
}

export function throughputLabel(entry) {
  if (!entry) return 'Tokens/s —'
  const perSecond = Number.isFinite(entry.tokensPerSecond) ? entry.tokensPerSecond.toFixed(1) : null
  return perSecond === null ? 'Tokens/s —' : `Tokens/s ${perSecond}`
}
