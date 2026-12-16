// Modellschleife eines Turns: Aufruf, Vertragspruefung, Contract-Advance.
// Die Reihenfolge der Traces und der Abbruch nach `contractRetries` sind aus
// `runJob` uebernommen; nur die Schleife ist in Schritte geteilt.
import { config, ROOT } from '../../store.mjs'
import { all, get } from '../../db.mjs'
import { trace } from '../../trace.mjs'
import { emitStage } from '../../events/emit.mjs'
import { chat } from '../../llm.mjs'
import { agentStatuses } from '../../agent-state.mjs'
import { MANAGER_ROLES } from '../../domain/hierarchy.mjs'
import { independenceProofFor, isReviewRole, reviewReferencesFor } from '../../review-independence.mjs'
import { reviewSubmission } from '../../model-router.mjs'
import { normalizeContract, validateContract, extractContractResult } from '../../domain/contract.mjs'
import { missingInputProblem, resultEvidenceProblem } from '../../domain/result-evidence.mjs'
import { consumeInbox } from '../manager.mjs'
import { blockedWritesOf, directChildren, successfulWritesOf } from '../prompt.mjs'
import { makeStepHook } from './step-hook.mjs'
import { releaseTurnRoute } from './route.mjs'
import { advanceContractRoute, pushRetryPrompt } from './contract-route.mjs'
import { repairableField } from './repair-prompt.mjs'
import { stageForJob } from '../../tools/job-phase.mjs'

export async function exchangeTurn(turn) {
  turn.contract = null
  turn.contractError = null
  turn.result = null
  // Jeder gescheiterte Modellaufruf landet hier: Route, Grund, Fehlercode.
  // Der Abort-Trace braucht diese Historie, sonst ersetzt der ReferenceError
  // die eigentliche Fehlerbehandlung und der Job meldet Exit 99 statt Kapazitaet.
  turn.attemptHistory = []
  // Warum die naechste Runde auf einer anderen Route laeuft. Der Trace darf
  // nicht behaupten, ein Schluessel habe gefehlt, wenn in Wahrheit der
  // Contract kaputt war. Deshalb kein Startwert: `null` heisst "noch kein
  // Grund", und `prepareChat` leitet ihn aus Schluesseln und Rangfolge ab.
  // Ein einmal gesetzter Grund (Contract-Advance) bleibt fuer den Job stehen.
  if (turn.routeReason === undefined) turn.routeReason = null
  const retries = Number(config.contractRetries || 1)
  // Ein benanntes Feld bekommt genau eine zusaetzliche Runde: der Fehler ist
  // mit dem Feldnamen behebbar, ein Teilbaum soll daran nicht sterben.
  let repairBudget = 0
  for (let attempt = 0; attempt <= retries + repairBudget; attempt++) {
    const response = await callModel(turn, attempt)
    turn.result = response
    // Erst jetzt ist die Nachricht wirklich zugestellt: ein Modellaufruf hat
    // stattgefunden und der Prompt enthielt sie.
    if (turn.inboxPendingRows.length) consumeInbox(turn.inboxPendingRows)
    await checkTurnContract(turn, response)
    if (!turn.contractError) break
    await trace('job.contract', {
      jobId: turn.job.id,
      role: turn.job.role,
      ok: false,
      versuch: attempt + 1,
      grund: turn.contractError,
    })
    // Auch der letzte Versuch wird protokolliert. Vorher lief der Abbruch
    // ohne Trace: bei einer Route sah es aus, als waere nie ein Retry
    // versucht worden, und bei mehreren Routen fehlte der Beleg, dass die
    // letzte Route keinen Nachfolger mehr hatte.
    const willRetry = attempt < retries + repairBudget
    const field = willRetry || repairBudget ? null : repairableField(turn.contractError)
    if (field) {
      // Gezielte Reparaturrunde auf derselben Route: kein Modellwechsel, nur
      // der benannte Fehler. Sie wird als eigener Trace gefuehrt.
      repairBudget = 1
      await trace('job.contract_repair', { jobId: turn.job.id, role: turn.job.role, feld: field, grund: String(turn.contractError).slice(0, 200) })
      await advanceContractRoute(turn, response, attempt, { switchAllowed: false })
      pushRetryPrompt(turn, response)
      continue
    }
    await advanceContractRoute(turn, response, attempt, { switchAllowed: willRetry })
    if (willRetry) pushRetryPrompt(turn, response)
  }
  // Die Route wird nur fuer die Modellschleife reserviert; danach darf der
  // naechste Job den freien Platz sofort bekommen.
  releaseTurnRoute(turn)
}

async function callModel(turn, attempt) {
  const { job, agent, model, providerId } = turn
  const providerStarted = performance.now()
  try {
    const response = await chat({
      config,
      messages: [...turn.messages],
      model: job.model,
      providerId,
      allowGlobalBase: turn.allowGlobalBase,
      routes: turn.activeRoutes,
      fallbackReason: turn.routeReason,
      maxSteps: config.maxSteps,
      limitRpm: Number(config.rpmLimit || 0),
      role: job.role,
      jobId: job.id,
      agentId: agent.id,
      contract: job.contract || null,
      sessionId: job.sessionId || null,
      workspaceRoot: job.workspaceRoot || ROOT,
      workspaceName: job.workspace || null,
      workspaceReadOnly: job.workspaceReadOnly === true,
      factoryWorktree: job.factoryWorktree || null,
      stepHook: makeStepHook(turn),
    })
    emitStage('provider_call', performance.now() - providerStarted, {
      jobId: job.id, sessionId: job.sessionId || null, role: job.role,
      extra: { provider: providerId, model: job.model || null },
    })
    return response
  } catch (error) {
    releaseTurnRoute(turn)
    turn.attemptHistory.push({
      versuch: attempt + 1,
      provider: providerId,
      modell: model?.id || null,
      code: error.code || null,
      fehler: error.message,
    })
    await trace('routing.retry_abort', {
      jobId: job.id,
      role: job.role,
      versuch: attempt + 1,
      code: error.code || null,
      fehler: error.message,
      outcomes: turn.attemptHistory,
      anzahl: turn.attemptHistory.length,
    })
    throw error
  }
}

// Fremdpruefung: den Nachweis schreibt die Runtime, nicht das Modell. Ein
// Pruefer kann nicht belegen, wer ihn zugewiesen hat. Fehlt der Nachweis,
// weist `validateContract` den Contract ab; fehlende Diversitaet ist ein
// Vermerk im Contract, kein Abbruch.
async function checkTurnContract(turn, response) {
  const { job, providerId, contractContext } = turn
  const extracted = extractContractResult(response.content)
  turn.contract = extracted.contract
  if (turn.contract && isReviewRole(job.role)) {
    turn.contract.independence = independenceProofFor({ reviewerModel: response.model || job.model, reviewerProvider: response.provider || providerId, submission: reviewSubmission(job.id) })
    // Maschinenlesbar: WELCHE Ergebnisse unter WELCHER Revision geprueft
    // wurden und mit welchem Hash. Die Runtime kennt die Zeilen; das Modell
    // erfindet diese Referenz nicht.
    turn.contract.reviewed = reviewReferencesFor(job.id, { all })
    await trace('review.independence', { jobId: job.id, ...turn.contract.independence, reviewed: turn.contract.reviewed.length })
  }
  const parseProblem = extracted.problem
  const resolveStarted = performance.now()
  const normalized = normalizeContract(turn.contract, contractContext.catalog)
  emitStage('contract_resolve', performance.now() - resolveStarted, {
    jobId: job.id, sessionId: job.sessionId || null, role: job.role,
    extra: {
      felder: normalized.length,
      contractVersion: turn.contract?.version ?? null,
      source: contractContext.source,
      schemaVersion: contractContext.schemaVersion,
      fallback: contractContext.fallback,
      resolveError: contractContext.error || null,
    },
  })
  if (normalized.length) {
    await trace('job.contract_normalized', { jobId: job.id, role: job.role, felder: normalized })
  }
  const validateStarted = performance.now()
  const childRoles = directChildren(job.id).map((child) => child.role)
  // Ein Manager, der ohne jeden Kind-Job "complete" meldet, hat nicht
  // orchestriert. Dieser Fehler hat Vorrang vor dem Board-Check; sonst
  // meldet die unbekannte checked-Rolle zuerst und der Retry bekommt den
  // falschen Auftrag.
  // In plan-review ist evil-twin reine Pruefrolle und darf dort nicht
  // delegieren; die Manager-Pflicht auf ein Kind gilt fuer sie nicht.
  const reviewOnly = isReviewRole(job.role) && stageForJob(job.id) === 'plan-review'
  const noChild = MANAGER_ROLES.has(job.role) && !reviewOnly && ['complete', 'complete_with_warnings'].includes(turn.contract?.status) && !childRoles.length
  // Ein blockierter Schreibaufruf ist kein Ergebnis. Im echten Lauf
  // (mission-mxi9xbcy-13236b) meldete der Editor "complete", nachdem
  // `write_file` von der Schreibfreigabe gesperrt worden war — die Datei
  // existierte nicht, die Stufe haette sie aber abgenommen. Der Contract muss
  // die Wirklichkeit dieses Jobs abbilden; der Retry bekommt den Grund.
  const stage = stageForJob(job.id)
  // In plan und plan-review schreiben Orchestrator und Pruefer nicht in den
  // Workspace. Ein gesperrter Versuch dort ist kein Phantom-Ergebnis.
  const writableStage = !['plan', 'plan-review'].includes(stage)
  const blockedWrites = writableStage && ['complete', 'complete_with_warnings'].includes(turn.contract?.status) ? blockedWritesOf(job.id) : []
  const phantomWrite = blockedWrites.length
    ? `${job.role} meldet ${turn.contract.status}, aber ${blockedWrites.length} Schreibaufruf(e) wurden blockiert (${blockedWrites[0].ziel || 'ohne Pfad'}: ${String(blockedWrites[0].fehler || '').slice(0, 160)}) — eine Datei, die nicht geschrieben wurde, ist kein Ergebnis`
    : null
  await contractEvidenceProblem(turn, childRoles)
  turn.contractError = parseProblem || contractContext.error || (noChild ? `${job.role} hat keinen Kind-Job delegiert` : phantomWrite || validateContract(contractContext.catalog, job.role, turn.contract, boardStatusesOf(job), childRoles) || turn.resultFailure || turn.inputFailure)
  emitStage('validation', performance.now() - validateStarted, {
    jobId: job.id, sessionId: job.sessionId || null, role: job.role,
    extra: { ok: !turn.contractError, problem: turn.contractError || null },
  })
}

// Status ist ein Befund: `partial` braucht einen fehlenden Eingang,
// Erkundung/Editor brauchen Diff oder Messung. Die Zahlen kommen aus dem
// Trace und der DB, nicht aus dem Bericht. Ein Verstoss ist ein Contract-
// Fehler und geht durch denselben Retry wie ein kaputtes Feld.
async function contractEvidenceProblem(turn, childRoles) {
  const { job } = turn
  const outcomeKnown = (table, id) => {
    try { return Boolean(get(`SELECT 1 AS x FROM ${table} WHERE id = ? AND status = 'approved'`, id)) }
    // Bestand: eine fehlende Tabelle ist kein vorhandener Eingang; sie zaehlt
    // als unbekannt und damit als fehlend.
    catch { return false }
  }
  const evidenceInput = missingInputProblem(turn.contract, {
    root: job.workspaceRoot,
    decisionKnown: (id) => outcomeKnown('contract_requests', id),
    permissionKnown: (id) => outcomeKnown('permission_requests', id),
  })
  const writes = successfulWritesOf(job.id)
  const evidenceResult = resultEvidenceProblem(turn.contract, {
    role: job.role,
    writes: writes.length,
    children: childRoles.length,
    root: job.workspaceRoot,
    writable: Boolean(job.factoryWorktree),
  })
  turn.resultEvidence = { input: evidenceInput, result: evidenceResult }
  // Zwei Befunde, zwei Ausgaenge. Ein fehlendes Ergebnis ist ein Fehlschlag
  // (`failed`, Exit 88). Eine Rueckfrage ohne benannten Eingang ist keiner:
  // der Job endet als `partial` und wartet auf den Nutzer, statt als
  // Fehlschlag zu sterben. Beides wird im Contract-Feld gleich behandelt
  // (Ablehnung, Retry), aber nicht am Job-Ende.
  turn.inputFailure = evidenceInput || null
  turn.resultFailure = evidenceResult || null
  // Ein Missionsjob hat keinen Nutzer im Loop. Eine Freitextfrage wuerde die
  // Stufe dort stehen lassen; sie ist darum ein Fehlschlag und eskaliert ins
  // Battle. Ohne Mission bleibt die Rueckfrage ein Wartezustand.
  if ((job.missionId || job.mission_id) && turn.inputFailure) turn.resultFailure = turn.inputFailure
  const failure = turn.resultFailure || turn.inputFailure
  if (!failure) return
  await trace('job.result_refused', {
    jobId: job.id,
    role: job.role,
    status: turn.contract?.status || null,
    grund: failure,
    art: turn.resultFailure ? 'ergebnis' : 'eingang',
    diff: writes.length,
    kinder: childRoles.length,
  })
}

function boardStatusesOf(job) {
  const statuses = agentStatuses()
  if (!job?.mission_id) return statuses
  const inMission = new Set(
    all('SELECT id FROM jobs_active WHERE mission_id = ?', job.mission_id).map((row) => String(row.id)),
  )
  return statuses.filter((status) => inMission.has(String(status.jobId || '')))
}
