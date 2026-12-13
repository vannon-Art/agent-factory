// Die drei P0-Kennzahlen fuer die Routing-Antwort. Reine Leseschicht: keine
// Key-, Limit- oder Warte-Logik, deshalb eigenes Modul. Gerechnet wird mit
// denselben Funktionen wie `report-weights`, nur ueber ein kleineres Fenster
// und gecacht: die UI fragt alle paar Sekunden.
import { all } from '../db.mjs'
import { routeRegret, contractRejectRate, contextLossRate } from '../metrics.mjs'
import { parseDigestEvents } from '../session-repo.mjs'
import { TERMINAL_STATES } from '../job-ledger.mjs'
import { escalationLevel } from '../weighting.mjs'
import { mapStores } from '../db/stores.mjs'

const METRIC_WINDOW = 200
const METRIC_CACHE_MS = 3000
let metricCache = { at: 0, value: null }

function metricBox(metric, value, samples) {
  // `Number(null)` ist 0 — und 0 liegt unter jeder Schwelle, also kaeme ohne
  // diesen Zweig Level `ok` fuer eine Messung, die nie stattfand. Kein Wert,
  // kein Urteil: `unknown`.
  const number = value === null || value === undefined ? NaN : Number(value)
  const valid = Number.isFinite(number)
  return {
    value: valid ? number : null,
    level: valid ? escalationLevel(metric, number) : 'unknown',
    samples,
  }
}

function computeRoutingMetrics() {
  const regretRows = all("SELECT data FROM events WHERE type = 'routing.model' ORDER BY seq DESC LIMIT ?", METRIC_WINDOW)
  const regrets = regretRows
    .map((row) => { try { return JSON.parse(row.data) } catch { return null } })
    .filter(Boolean)
    .map((event) => routeRegret({
      chosen: event.score ?? event.chosen,
      alternatives: Array.isArray(event.alternatives)
        ? event.alternatives.map((entry) => (typeof entry === 'number' ? entry : entry?.score))
        : [],
    }))
    .filter((value) => value !== null)
  const regretAvg = regrets.length
    ? Number((regrets.reduce((sum, value) => sum + value, 0) / regrets.length).toFixed(4))
    : null

  // Der Nenner sind entschiedene Jobs. `queued`/`running` haben nichts
  // geliefert und wuerden die Ablehnungsquote kuenstlich druecken; `job-ledger`
  // und `report-weights` zaehlen dieselbe terminale Menge, damit UI und Report
  // nicht zwei verschiedene Zahlen fuer dieselbe Frage zeigen.
  // Eine Quelle: dieselbe terminale Menge wie Ledger und Report.
  const terminalMarks = [...TERMINAL_STATES].map(() => '?').join(', ')
  const jobs = all(
    `SELECT status, exit, error FROM jobs WHERE state IN (${terminalMarks}) ORDER BY created_at DESC LIMIT ?`,
    ...TERMINAL_STATES,
    METRIC_WINDOW,
  )
  const digests = parseDigestEvents(all("SELECT data FROM events WHERE type = 'session.digest' ORDER BY seq DESC LIMIT ?", METRIC_WINDOW))

  return {
    window: { limit: METRIC_WINDOW, jobs: jobs.length, routingEvents: regrets.length, digests: digests.length },
    routeRegret: metricBox('routeRegret', regretAvg, regrets.length),
    contractRejectRate: metricBox('contractRejectRate', contractRejectRate(jobs), jobs.length),
    contextLossRate: metricBox('contextLossRate', contextLossRate(digests), digests.length),
  }
}

// Kein Wert ohne Stichprobe: ohne Datenbasis bleibt `value` null und `level`
// `unknown`. 0.0 waere hier eine Luege ueber eine Messung, die nie stattfand.
export function routingMetrics() {
  if (metricCache.value && Date.now() - metricCache.at < METRIC_CACHE_MS) return metricCache.value
  const value = computeRoutingMetrics()
  metricCache = { at: Date.now(), value }
  return value
}

// Zwei neue Lesesichten fuer den Smart-Router. Beide sagen, was sie nicht
// wissen: Token aus Bytes sind geschaetzt, und ohne Fallback-/Score-Daten
// bleibt die Verfuegbarkeit `null` statt einer erfundenen 99,9 %.
export function routingSavings() {
  let compressions = 0
  let savedBytes = 0
  let from = null
  let to = null
  for (const entry of mapStores(() => all(
    'SELECT COUNT(*) AS n, COALESCE(SUM(saved_bytes), 0) AS saved, MIN(created_at) AS first, MAX(created_at) AS last FROM context_compressions',
  ))) {
    const row = entry.value?.[0]
    compressions += Number(row?.n || 0)
    savedBytes += Number(row?.saved || 0)
    if (row?.first && (!from || row.first < from)) from = row.first
    if (row?.last && (!to || row.last > to)) to = row.last
  }
  const retries = all("SELECT COUNT(*) AS n FROM events WHERE type IN ('routing.key_wait', 'routing.fallback')")[0]
  return {
    compressions,
    savedBytes,
    estimatedTokens: Math.round(savedBytes / 3),
    estimation: 'bytes/3',
    exactTokens: false,
    // Ohne Stichprobe keine Aussage: `samples` sagt, worauf die Zahl ruht, und
    // `period` ist der gemessene Zeitraum aus den Zeilen selbst — keine geratene
    // "letzte 24 Stunden".
    samples: compressions,
    period: compressions ? { from, to } : null,
    retries: Number(retries?.n || 0),
    note: compressions ? 'gemessene Bytes, Token geschaetzt' : 'keine Kompression gemessen',
  }
}

export function routingStability() {
  const fallbackRows = all("SELECT data FROM events WHERE type = 'routing.fallback' ORDER BY seq DESC LIMIT 500")
  const fallbackJobs = new Set(fallbackRows.map((row) => {
    try { return JSON.parse(row.data)?.jobId } catch { return null }
  }).filter(Boolean))
  let bridged = 0
  if (fallbackJobs.size) {
    const marks = [...fallbackJobs]
    const rows = all(
      `SELECT data FROM events WHERE type = 'job.end' AND data LIKE '%"status":"complete%' ORDER BY seq DESC LIMIT 2000`,
    )
    bridged = new Set(rows.map((row) => { try { return JSON.parse(row.data)?.jobId } catch { return null } })
      .filter((id) => id && fallbackJobs.has(id))).size
  }
  const score = all('SELECT COALESCE(SUM(attempts), 0) AS attempts, COALESCE(SUM(failures), 0) AS failures FROM model_scores')[0]
  const attempts = Number(score?.attempts || 0)
  const failures = Number(score?.failures || 0)
  return {
    fallbackEvents: fallbackRows.length,
    fallbackJobs: fallbackJobs.size,
    bridged,
    availability: attempts ? Number(((attempts - failures) / attempts).toFixed(4)) : null,
    samples: attempts,
    note: attempts ? 'aus Modell-Ledger' : 'keine belastbare Messung',
  }
}
