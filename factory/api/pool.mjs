// Pool-API: die Provider- und key-uebergreifende Sicht fuer die UI.
// Jeder Key ist eine eigene Budget-Einheit (totalKeys); die Live-Zaehler
// kommen aus dem Key-Router, der Verbrauch aus echten Job-Ergebnissen.
// Antworten tragen keine Key-Werte.
import { requireMethod, sendJson } from './http.mjs'
import { listAvailableProviders } from '../runtime/providers.mjs'

const text = (value) => (typeof value === 'string' ? value.trim() : '')
const positive = (value) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Math.round(Number(value)) : 0)

// Verbrauch je Anbieter und Modell aus den echten Ergebnissen: Anzahl Jobs,
// bestandene und gescheiterte, Tokens und Laufzeit. Jobs ohne Provider nennt
// die Sicht nicht, sondern laesst sie weg.
export function usageOf(jobs = []) {
  const rows = new Map()
  for (const job of Array.isArray(jobs) ? jobs : []) {
    const result = job?.result && typeof job.result === 'object' ? job.result : null
    const provider = result?.provider && typeof result.provider === 'object' ? result.provider : null
    if (!provider) continue
    const providerId = text(provider.providerId) || 'unbekannt'
    const model = text(provider.model) || 'unbekannt'
    const key = `${providerId}|${model}`
    if (!rows.has(key)) rows.set(key, { providerId, model, jobs: 0, ok: 0, failed: 0, tokens: 0, durationMs: 0 })
    const row = rows.get(key)
    row.jobs += 1
    if (job.state === 'failed' || job.state === 'blocked') row.failed += 1
    else row.ok += 1
    const usage = result.usage && typeof result.usage === 'object' ? result.usage : null
    if (usage) {
      row.tokens += positive(usage.total)
      row.durationMs += positive(usage.durationMs)
    }
  }
  return [...rows.values()].sort((a, b) => (b.tokens - a.tokens) || (b.jobs - a.jobs)
    || (a.providerId < b.providerId ? -1 : a.providerId > b.providerId ? 1 : 0)
    || (a.model < b.model ? -1 : a.model > b.model ? 1 : 0))
}

export function handlePool({ req, res, runtime, store } = {}) {
  requireMethod(req, ['GET'])
  const pools = listAvailableProviders({
    providers: runtime.settings?.providers,
    env: runtime.settings?.env,
    root: runtime.settings?.root,
    getValues: runtime.settings?.getValues,
  })
  const live = typeof runtime.keyPool?.snapshot === 'function' ? runtime.keyPool.snapshot() : []
  const jobs = typeof store?.listJobs === 'function' ? store.listJobs() : []
  sendJson(res, 200, { pool: pools, live, usage: usageOf(jobs) })
}
