// Job-Ledger: die Wahrheit fuer gelernte Scores sind Job-Ergebnisse, nicht
// Provider-Versuche. Ein 429 auf Route A ist kein Job von Modell A; ein Job,
// der auf Route B fertig wurde, ist genau ein Ergebnis fuer Modell B - auch
// wenn er intern drei Routen probiert hat.
import { all, mapStores } from './db.mjs'
import { classifyTask, clamp01 } from './routing-policy.mjs'
import { TERMINAL_STATES } from './domain/hierarchy.mjs'
import { blockingFindings } from './domain/contract.mjs'
import { isContractRejected } from './job-rules.mjs'

export { isContractRejected }

// Erfolg ist Exit UND Urteil. Forum, Ledger, Risiko und Rollenmodus lasen
// bisher nur Exit und Status; ein `verdict: block` bei Exit 0 zaehlte dort als
// Erfolg, und ein blockierter Review verdiente XP wie ein sauberer. Diese
// Funktion ist die eine Regel fuer "der Job hat geliefert"; jeder Leser behaelt
// seine eigene Statusmenge, aber keiner eine vierte Meinung ueber das Urteil.
export function jobSucceeded(row = {}) {
  const exit = row.exit
  if (exit === null || exit === undefined || Number(exit) !== 0) return false
  if (row.contractError || row.contract_error) return false
  const state = String(row.state || '')
  if (state && state !== 'complete') return false
  const status = String(row.status || '')
  if (status && !['complete', 'complete_with_errors', 'complete_with_warnings'].includes(status)) return false
  let contract = row.contract
  if (typeof contract === 'string') {
    try { contract = JSON.parse(contract) } catch { return false }
  }
  return blockingFindings(contract).length === 0
}

// Eine Quelle fuer "entschieden": Report, API-Rate und Ledger muessen dieselbe
// Menge zaehlen, sonst zeigt die UI eine andere Zahl als der Report. Die Menge
// steht in `domain/hierarchy.mjs`; hier wird sie re-exportiert, damit
// `report-weights.mjs` und `routing/metrics.mjs` ihren Import behalten.
//
// Achtung beim Lesen: ein `Set` hat kein `.map`. Wo eine SQL-Platzhalterliste
// gebraucht wird, steht `[...TERMINAL_STATES]` — vorher war es ein Array mit
// sieben Eintraegen, darunter das nie geschriebene `invalid_contract`.
export { TERMINAL_STATES }
const TERMINAL = TERMINAL_STATES

const round = (value) => Number(Number(value).toFixed(4))

export function usageTokens(row = {}) {
  try {
    const usage = JSON.parse(row.usage || '{}')
    return (Number(usage.prompt_tokens) || 0) + (Number(usage.completion_tokens) || 0)
  } catch {
    return 0
  }
}

// Ein Job ist ein Ergebnis. Was der Provider dabei an HTTP-Status geliefert hat,
// steht im Trace, nicht im Score: der Job hat geliefert oder nicht.
export function jobOutcomeFromRow(row = {}) {
  const state = String(row.state || '')
  const status = String(row.status || state)
  const exit = Number(row.exit)
  const contractRejected = isContractRejected({ status, exit })
  const cancelled = state === 'cancelled'
  const failed = state === 'failed' || state === 'blocked' || cancelled
  const valid = exit === 0 && !contractRejected && !cancelled
  const finishedAt = row.finished_at ? Date.parse(row.finished_at) : 0
  const startedAt = row.started_at ? Date.parse(row.started_at) : 0
  return {
    jobId: row.id,
    role: row.role,
    scope: classifyTask(row.role, row.task),
    provider: row.provider,
    model: row.model,
    state,
    status,
    exit,
    valid,
    failed,
    cancelled,
    contractRejected,
    ms: finishedAt > 0 && startedAt > 0 ? Math.max(0, finishedAt - startedAt) : 0,
    tokens: usageTokens(row),
  }
}

export function jobOutcomes({ provider = '', model = '', scope = '' } = {}) {
  const marks = [...TERMINAL].map(() => '?').join(', ')
  // Jobs leben in ihren Workspace-Stores; das Ledger ist die Summe aller
  // Stores in derselben Ordnung wie bisher (fertiggestellt, dann Kennung).
  const rows = []
  for (const { value } of mapStores(() => all(
    `SELECT id, role, task, provider, model, state, status, exit, started_at, finished_at, usage, replaces_job_id
       FROM jobs
      WHERE state IN (${marks}) AND provider IS NOT NULL AND provider <> '' AND model IS NOT NULL AND model <> ''`,
    ...TERMINAL,
  ))) rows.push(...value)
  rows.sort((a, b) => String(a.finished_at).localeCompare(String(b.finished_at)) || String(a.id).localeCompare(String(b.id)))
  // Eine Reparatur ersetzt ihren Vorgaenger: derselbe Vorgang ist EIN Ergebnis,
  // nicht zwei Versuche und ein Fehlschlag. Nur ein erfolgreicher Nachfolger
  // (complete, Exit 0) darf den alten Fehlversuch aus dem Score nehmen; ein
  // selbst gescheiterter Reparaturjob laesst den Fehlschlag stehen. Und nur
  // DESSELBE Modell: ein Fallback auf eine andere Route (429, Ausfall) ist ein
  // Provider-Signal fuer die alte Route und bleibt als eigener Versuch stehen.
  const byId = new Map(rows.map((row) => [row.id, row]))
  const superseded = new Set(
    rows
      .filter((row) => {
        if (!row.replaces_job_id) return false
        if (row.state !== 'complete' || (row.exit !== null && Number(row.exit) !== 0)) return false
        const previous = byId.get(row.replaces_job_id)
        if (!previous) return false
        return String(previous.provider || '') === String(row.provider || '') &&
          String(previous.model || '') === String(row.model || '')
      })
      .map((row) => row.replaces_job_id),
  )
  return rows
    .filter((row) => !superseded.has(row.id))
    .map(jobOutcomeFromRow)
    .filter((outcome) => (!provider || outcome.provider === provider) &&
      (!model || outcome.model === model) &&
      (!scope || outcome.scope === scope))
}

// Reine Aggregation je (Scope, Provider, Modell). Kein EWMA: der Ledger ist die
// Wahrheit, nicht die Reihenfolge der Schreibvorgaenge. `quality` bewertet nur
// gelieferte Jobs; ein nie gelieferter Contract senkt `contractValidity`, nicht
// die Qualitaet eines Jobs, der nie stattfand.
export function aggregateOutcomes(outcomes = []) {
  // Ein Abbruch ist kein Urteil ueber das Modell: der Job wurde von aussen
  // beendet, nicht schlecht geliefert. Er bleibt im Ledger sichtbar (eigene
  // Zeile, Trace), zaehlt aber nicht in den Modell-Durchschnitten.
  const list = (outcomes || []).filter((outcome) => outcome && !outcome.cancelled)
  if (!list.length) return null
  const attempts = list.length
  const rejected = list.filter((outcome) => outcome.contractRejected).length
  const failed = list.filter((outcome) => outcome.failed).length
  const valid = list.filter((outcome) => outcome.valid).length
  const delivered = list.filter((outcome) => !outcome.failed && !outcome.contractRejected)
  // Versuche ohne jeden Contract (Timeout, Exit 99, kein CONTRACT-Block) sind
  // keine ungueltigen Contracts - sie sind gar keine.
  const recordsSeen = attempts - list.filter((outcome) => outcome.failed && !outcome.contractRejected).length
  const qualitySum = delivered.reduce((sum, outcome) => sum + (outcome.status === 'complete_with_warnings' ? 0.8 : 1), 0)
  const timed = delivered.filter((outcome) => Number(outcome.ms) > 0)
  const avgMs = timed.length ? timed.reduce((sum, outcome) => sum + outcome.ms, 0) / timed.length : 0
  const avgTokens = delivered.length
    ? delivered.reduce((sum, outcome) => sum + (Number(outcome.tokens) || 0), 0) / delivered.length
    : 0
  const peakTokens = list.reduce((max, outcome) => Math.max(max, Number(outcome.tokens) || 0), 0)
  return {
    attempts,
    valid,
    failures: failed,
    contractRejects: rejected,
    // Zwei verschiedene Fragen, zwei Zahlen: `contractRejectRate` fragt, wie oft
    // ein Versuch verworfen wurde; `contractValidity` fragt, wie sauber die
    // Contracts waren, die tatsaechlich ankamen. Ein Timeout hat keinen
    // Contract geliefert und darf die Gueltigkeit nicht auf 1.0 heben.
    contractRejectRate: round(rejected / attempts),
    contractsSeen: recordsSeen,
    quality: round(delivered.length ? qualitySum / delivered.length : 0),
    reliability: round(valid / attempts),
    // Ohne gelieferten Job gibt es keine belastbare Dauer: neutral, nicht bestraft.
    speed: timed.length ? round(clamp01(1 - avgMs / 60000)) : 0.5,
    efficiency: delivered.length ? round(clamp01(1 - avgTokens / 24000)) : 0.5,
    availability: round(clamp01((attempts - failed) / attempts)),
    contractValidity: recordsSeen ? round(clamp01(1 - rejected / recordsSeen)) : 0.5,
    totalMs: timed.reduce((sum, outcome) => sum + outcome.ms, 0),
    totalTokens: delivered.reduce((sum, outcome) => sum + (Number(outcome.tokens) || 0), 0),
    peakTokens,
  }
}
