// S4: model_scores ist abgeleitet, nicht fortgeschrieben. Ein Job = ein
// Ergebnis; ein 429 ohne Job ist kein Lernergebnis. quality kommt aus dem
// Job-Ergebnis, contractRejectRate ist eine eigene Dimension.
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { removeTree } from './lib/tmp-cleanup.mjs'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.job-ledger')
await removeTree(TMP)
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.FACTORY_PROVIDER = 'agnes'
delete process.env.FACTORY_MODEL
delete process.env.FACTORY_BASE_URL

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

try {
  const { run, closeDb, get } = await import('../lib/db.mjs')
  const { rebuildModelScores, recordJobOutcome, modelScores } = await import('../lib/model-router.mjs')
  const { loadScores } = await import('../lib/scoring/ledger.mjs')
  const { rankCandidates, SCOPE_WEIGHTS } = await import('../lib/routing-policy.mjs')

  // --- Eine Terminal-Menge ------------------------------------------------
  // Vorher vier Listen mit drei Mengen: `hierarchy` (6 Zustaende), `job-ledger`
  // (7, darunter das nie geschriebene `invalid_contract`), `release/common` (5,
  // ohne `cancelled`), `transitions` (6). Die Identitaetspruefung macht aus der
  // Kopie einen Fehler statt aus dem Ergebnis.
  const { TERMINAL_STATES: ledgerTerminal } = await import('../lib/job-ledger.mjs')
  const hierarchyModule = await import('../lib/domain/hierarchy.mjs')
  const releaseCommon = await import('../lib/release/common.mjs')
  const transitionsModule = await import('../lib/domain/transitions.mjs')
  ok('ledger.terminal_one_set',
    ledgerTerminal === hierarchyModule.TERMINAL_STATES &&
    releaseCommon.TERMINAL === hierarchyModule.TERMINAL_STATES &&
    transitionsModule.TERMINAL_JOB_STATES === hierarchyModule.TERMINAL_STATES,
    `ledger=${ledgerTerminal === hierarchyModule.TERMINAL_STATES} release=${releaseCommon.TERMINAL === hierarchyModule.TERMINAL_STATES} transitions=${transitionsModule.TERMINAL_JOB_STATES === hierarchyModule.TERMINAL_STATES}`)
  // Der belegte Fehler: `cancelled` fehlte in der Release-Menge. Ein
  // abgebrochener Job galt dort als aktiv, `prepareSessionRelease()` blockte
  // die Session dauerhaft mit "noch nicht fertig".
  ok('ledger.terminal_cancelled_is_terminal',
    hierarchyModule.TERMINAL_STATES.has('cancelled') && releaseCommon.TERMINAL.has('cancelled'))
  // Die Menge enthaelt Zustaende, nicht Ausgaenge: `running` und `queued` sind
  // nicht terminal, `complete` ist es.
  ok('ledger.terminal_states_are_states',
    hierarchyModule.isTerminalState('running') === false &&
    hierarchyModule.isTerminalState('queued') === false &&
    hierarchyModule.isTerminalState('complete') === true)

  // --- Eine Reject-Regel ---------------------------------------------------
  // Vorher formulierten `job-ledger.jobOutcomeFromRow` und `metrics.isRejected`
  // dieselbe Bedingung. Jetzt liest `metrics.mjs` die Funktion aus dem Ledger.
  const { isContractRejected, jobOutcomeFromRow } = await import('../lib/job-ledger.mjs')
  ok('ledger.contract_reject_rule',
    isContractRejected({ status: 'invalid_contract' }) === true &&
    isContractRejected({ status: 'complete', exit: 95 }) === true &&
    isContractRejected({ status: 'complete', exit: 0 }) === false &&
    isContractRejected({ status: 'complete_with_errors', exit: 0 }) === false)
  ok('ledger.contract_reject_from_row',
    jobOutcomeFromRow({ state: 'complete_with_errors', status: 'invalid_contract', exit: 0 }).contractRejected === true)
  const metricsSource = readFileSync(new URL('../lib/metrics.mjs', import.meta.url), 'utf8')
  ok('ledger.contract_reject_no_copy_in_metrics',
    !/invalid_contract/.test(metricsSource) && !/===\s*95/.test(metricsSource),
    /invalid_contract/.test(metricsSource) ? 'Kopie steht noch in metrics.mjs' : 'eine Regel')

  const at = (seconds) => new Date(Date.UTC(2026, 11, 6, 9, 0, seconds)).toISOString()
  const job = (id, { role = 'orchestrator', provider = 'agnes', model = 'agnes-2.5-flash', state = 'complete', status = 'complete', exit = 0, ms = 2000, tokens = 1000, task = 'Stage planen und delegieren', replaces = null } = {}) => {
    run(
      `INSERT INTO jobs(id, role, task, context, model, provider, state, status, exit, created_at, started_at, finished_at, usage, replaces_job_id)
       VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      role,
      task,
      model,
      provider,
      state,
      status,
      exit,
      at(0),
      at(0),
      new Date(Date.parse(at(0)) + ms).toISOString(),
      JSON.stringify({ prompt_tokens: tokens / 2, completion_tokens: tokens / 2 }),
      replaces,
    )
  }

  // Zwei saubere Jobs, ein Contract-Reject: drei Jobs, nicht fuenf Route-Versuche.
  job('job-a1')
  job('job-a2')
  job('job-a3', { state: 'complete_with_errors', status: 'invalid_contract', exit: 95, ms: 4000, tokens: 3000 })
  // Ein hart gescheiterter Job: quality 0, aber kein Contract-Reject.
  job('job-b1', { provider: 'nvidia', model: 'nvidia/test-model', state: 'failed', status: 'failed', exit: 99, ms: 5000, tokens: 500 })
  // Ein manuell gesetzter Score ohne Job: keine gelernte Wahrheit.
  run(
    `INSERT INTO model_scores(scope, provider, model, attempts, valid, failures, total_ms, total_tokens, peak_tokens, vector, updated_at)
     VALUES ('orchestration', 'fake', 'fake-model', 9, 9, 0, 1, 1, 1, '{"quality":1}', ?)`,
    at(10),
  )

  const written = rebuildModelScores()
  const agnes = modelScores('orchestration').find((row) => row.provider === 'agnes')
  const nvidia = modelScores('orchestration').find((row) => row.provider === 'nvidia')

  ok('ledger.attempts_is_jobs', agnes?.attempts === 3, JSON.stringify({ attempts: agnes?.attempts }))
  ok('ledger.contract_reject_rate', agnes?.contractRejects === 1 && agnes?.contractRejectRate === 0.3333, JSON.stringify({ rejects: agnes?.contractRejects, rate: agnes?.contractRejectRate }))
  ok('ledger.contract_dimension', agnes?.vector?.contractValidity === 0.6667, JSON.stringify(agnes?.vector))
  ok('ledger.quality_from_jobs', agnes?.vector?.quality === 1 && agnes?.vector?.reliability === 0.6667, JSON.stringify({ quality: agnes?.vector?.quality, reliability: agnes?.vector?.reliability }))
  ok('ledger.failed_job_quality_zero', nvidia?.vector?.quality === 0 && nvidia?.vector?.availability === 0 && nvidia?.contractRejectRate === 0, JSON.stringify(nvidia?.vector))
  // Repair markiert, statt zu loeschen: die Zeile ohne Job-Basis bleibt lesbar,
  // ihr Wert bleibt stehen, und sie rankt nicht mehr mit (loadScores).
  const orphan = modelScores('orchestration').find((row) => row.provider === 'fake')
  ok('ledger.stale_kept',
    !written.some((row) => row.provider === 'fake') && orphan?.stale === true &&
    orphan?.attempts === 9 && !loadScores('orchestration')['orchestration|fake|fake-model'],
    JSON.stringify({ written: written.length, orphan: orphan ? { stale: orphan.stale, attempts: orphan.attempts } : null }))

  const derived = () => JSON.stringify(modelScores('orchestration').map((row) => ({ provider: row.provider, attempts: row.attempts, vector: row.vector, rejects: row.contractRejects })))
  const before = derived()
  rebuildModelScores()
  ok('ledger.rebuild_idempotent', before === derived(), before === derived() ? '' : `vorher=${before.slice(0, 400)} nachher=${derived().slice(0, 400)}`)

  // Inkrementell: ein neuer Job aktualisiert genau seine Zeile, ohne Rebuild.
  job('job-a4', { ms: 2000, tokens: 1000 })
  recordJobOutcome('job-a4')
  const grown = modelScores('orchestration').find((row) => row.provider === 'agnes')
  ok('ledger.incremental_from_ledger', grown?.attempts === 4 && grown?.vector?.contractValidity === 0.75, JSON.stringify({ attempts: grown?.attempts, contractValidity: grown?.vector?.contractValidity }))

  // Eine Reparatur ist EIN Vorgang: der ersetzte Fehlversuch faellt aus den
  // Modell-Durchschnitten, der erfolgreiche Nachfolger zaehlt. Vorher standen
  // fuer einen Vorgang 2 Attempts und 1 Failure.
  job('job-r1', { provider: 'repairco', model: 'repair-model', state: 'failed', status: 'failed', exit: 99 })
  job('job-r2', { provider: 'repairco', model: 'repair-model', state: 'complete', status: 'complete', exit: 0, replaces: 'job-r1' })
  rebuildModelScores()
  const repaired = modelScores('orchestration').find((row) => row.provider === 'repairco')
  ok('ledger.repair_replaces_failure', repaired?.attempts === 1 && repaired?.failures === 0 && repaired?.vector?.quality === 1, JSON.stringify({ attempts: repaired?.attempts, failures: repaired?.failures, quality: repaired?.vector?.quality }))

  // Ein Fallback auf eine andere Route ist keine Reparatur: der Fehlversuch
  // der alten Route bleibt als Provider-Signal (Rate-Limit/Ausfall) stehen.
  job('job-f1', { provider: 'fallbackco', model: 'fallback-model', state: 'failed', status: 'failed', exit: 99 })
  job('job-f2', { provider: 'repairco', model: 'repair-model', state: 'complete', status: 'complete', exit: 0, replaces: 'job-f1' })
  rebuildModelScores()
  const fallbackOld = modelScores('orchestration').find((row) => row.provider === 'fallbackco')
  ok('ledger.fallback_keeps_failure', fallbackOld?.attempts === 1 && fallbackOld?.failures === 1, JSON.stringify({ attempts: fallbackOld?.attempts, failures: fallbackOld?.failures }))

  // Rangfolge: der Reject-Kandidat verliert gegen den sauberen bei gleicher Leistung.
  const clean = { vector: { quality: 1, reliability: 1, speed: 0.9, efficiency: 0.9, availability: 1, contractValidity: 1 }, attempts: 10, failures: 0, totalTokens: 1000, peakTokens: 1000 }
  const rejecting = { vector: { quality: 1, reliability: 1, speed: 0.9, efficiency: 0.9, availability: 1, contractValidity: 0 }, attempts: 10, failures: 0, totalTokens: 1000, peakTokens: 1000 }
  const ranked = rankCandidates([
    { providerId: 'a', model: { id: 'rejects', weight: 1 }, keyCount: 1, freeSlots: 10 },
    { providerId: 'b', model: { id: 'clean', weight: 1 }, keyCount: 1, freeSlots: 10 },
  ], {
    scope: 'orchestration',
    weights: SCOPE_WEIGHTS.orchestration,
    scores: { 'orchestration|a|rejects': rejecting, 'orchestration|b|clean': clean },
  })
  ok('ledger.rank_penalizes_rejects', ranked[0]?.model?.id === 'clean' && ranked[0].quality > ranked[1].quality, JSON.stringify(ranked.map((entry) => `${entry.model.id}:${entry.quality}`)))
} finally {
  const { closeDb } = await import('../lib/db.mjs')
  closeDb()
  await removeTree(TMP)
}

if (failed) process.exit(1)
console.log('Ledger-Pruefungen gruen (S4: Job-Ergebnisse sind die Score-Wahrheit)')
