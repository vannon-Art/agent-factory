// Modellschleife eines Turns: Aufruf, Vertragspruefung, Contract-Advance.
// Die Reihenfolge der Traces und der Abbruch nach `contractRetries` sind aus
// `runJob` uebernommen; nur die Schleife ist in Schritte geteilt.
import { config, ROOT } from '../../store.mjs'
import { all } from '../../db.mjs'
import { trace } from '../../trace.mjs'
import { emitStage } from '../../events/emit.mjs'
import { chat } from '../../llm.mjs'
import { agentStatuses } from '../../agent-state.mjs'
import { MANAGER_ROLES } from '../../domain/hierarchy.mjs'
import { independenceProofFor, isReviewRole, reviewReferencesFor } from '../../review-independence.mjs'
import { reviewSubmission } from '../../model-router.mjs'
import { normalizeContract, validateContract, extractContractResult, evidenceProblem } from '../../domain/contract.mjs'
import { maybeCompressOnModelSwitch } from '../../context-compression.mjs'
import { consumeInbox } from '../manager.mjs'
import { blockedWritesOf, directChildren } from '../prompt.mjs'
import { makeStepHook } from './step-hook.mjs'
import { releaseTurnRoute } from './route.mjs'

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
  // Contract kaputt war.
  turn.routeReason = 'no_key'
  const retries = Number(config.contractRetries || 1)
  for (let attempt = 0; attempt <= retries; attempt++) {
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
    const willRetry = attempt < retries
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

// Evidenz-Gate im Job-Pfad: `evidenceProblem` prueft Datei, Zeile, Ausbruch
// und Symlink. Bisher rief nur das Missions-Gate die Funktion; ein normaler Job
// kam mit `mission.mjs:99999` oder `fehlt.txt:1` als `complete` durch, waehrend
// dieselbe Evidenz eine Mission stoppte. Geprueft werden nur Eintraege, die
// eine Datei MIT Zeile behaupten — ein freier Satz bleibt gueltige Evidenz,
// ein Zeilenbeleg muss aber stimmen. Ohne Arbeitsbaum gibt es keinen Beleg:
// `job.workspaceRoot` setzt `setup.mjs`, der Rueckfall ist ROOT.
// Nicht jede Evidenz ist ein Datei-Beleg: ein freier Satz ("Tests 12/12") ist
// gueltige Evidenz, ein `datei:zeile` ist eine Behauptung, die stimmen muss.
// Diese Auswahl ist die eine Regel dafuer, und `evidenceProblem` prueft sie.
const FILE_CLAIM = /^[^\s:]+:\d+(?:-\d+)?$/

function claimedEvidence(contract) {
  const entries = Array.isArray(contract?.evidence) ? contract.evidence : []
  return entries.filter((entry) => {
    if (entry && typeof entry === 'object') {
      return typeof entry.path === 'string' && Number.isInteger(Number(entry.line)) && Number(entry.line) > 0
    }
    return typeof entry === 'string' && FILE_CLAIM.test(entry.trim())
  })
}

async function evidenceGateOf(turn) {
  const { job } = turn
  const claims = claimedEvidence(turn.contract)
  if (!claims.length) return null
  const problem = evidenceProblem({ evidence: claims }, job.workspaceRoot || ROOT)
  await trace('job.evidence_gate', {
    jobId: job.id,
    role: job.role,
    eintraege: claims.length,
    ok: !problem,
    problem,
  })
  return problem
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
  const noChild = MANAGER_ROLES.has(job.role) && ['complete', 'complete_with_warnings'].includes(turn.contract?.status) && !childRoles.length
  // Ein blockierter Schreibaufruf ist kein Ergebnis. Im echten Lauf
  // (mission-mxi9xbcy-13236b) meldete der Editor "complete", nachdem
  // `write_file` von der Schreibfreigabe gesperrt worden war — die Datei
  // existierte nicht, die Stufe haette sie aber abgenommen. Der Contract muss
  // die Wirklichkeit dieses Jobs abbilden; der Retry bekommt den Grund.
  const blockedWrites = ['complete', 'complete_with_warnings'].includes(turn.contract?.status) ? blockedWritesOf(job.id) : []
  const phantomWrite = blockedWrites.length
    ? `${job.role} meldet ${turn.contract.status}, aber ${blockedWrites.length} Schreibaufruf(e) wurden blockiert (${blockedWrites[0].ziel || 'ohne Pfad'}: ${String(blockedWrites[0].fehler || '').slice(0, 160)}) — eine Datei, die nicht geschrieben wurde, ist kein Ergebnis`
    : null
  const structural = validateContract(contractContext.catalog, job.role, turn.contract, boardStatusesOf(job), childRoles)
  // Reihenfolge: Form vor Inhalt. Ein kaputter Contract bekommt die Formmeldung,
  // ein formal gueltiger mit falschem Zeilenbeleg die Evidenzmeldung.
  const evidenceIssue = structural ? null : await evidenceGateOf(turn)
  turn.contractError = parseProblem || contractContext.error || (noChild ? `${job.role} hat keinen Kind-Job delegiert` : phantomWrite || structural || evidenceIssue)
  emitStage('validation', performance.now() - validateStarted, {
    jobId: job.id, sessionId: job.sessionId || null, role: job.role,
    extra: { ok: !turn.contractError, problem: turn.contractError || null },
  })
}

// Contract-Advance: die ausgefuehrte Route fliegt raus, der naechste Versuch
// geht auf den naechsten Kandidaten. Gibt es keinen, bleibt der Format-Retry
// auf derselben Route - ein kaputter JSON-Block ist dort reparierbar, ein
// strukturell unfaehiges Modell nicht.
async function advanceContractRoute(turn, response, attempt, { switchAllowed = true } = {}) {
  const { job, providerId, model } = turn
  const failedProvider = response.provider || providerId
  const failedModel = response.model || model.id
  const before = turn.activeRoutes.length
  const remaining = turn.activeRoutes.filter((route) => !(route.providerId === failedProvider && route.model.id === failedModel))
  // Kein Wechsel mehr moeglich: entweder ist die Route die letzte, oder der
  // Versuchsvorrat ist aufgebraucht. Beides ist ein Retry auf derselben Route
  // und muss als solcher sichtbar sein — ein Wechsel auf eine Route, die nie
  // aufgerufen wird, waere ein falscher Beleg.
  if (!switchAllowed || !remaining.length || remaining.length >= before) {
    await trace('routing.contract_retry', {
      jobId: job.id,
      role: job.role,
      versuch: attempt + 1,
      route: `${failedProvider}/${failedModel}`,
      grund: String(turn.contractError || '').slice(0, 200),
      rest: turn.activeRoutes.length,
      wechsel: false,
      letzter: !switchAllowed,
    })
    return
  }
  turn.activeRoutes = remaining
  turn.routeReason = 'contract_advance'
  await compressOnSwitch(turn)
  await trace('routing.contract_advance', {
    jobId: job.id,
    role: job.role,
    versuch: attempt + 1,
    von: failedProvider,
    vonModell: failedModel,
    nach: turn.activeRoutes[0].providerId,
    nachModell: turn.activeRoutes[0].model.id,
    grund: String(turn.contractError || '').slice(0, 200),
    rest: turn.activeRoutes.length,
  })
}

async function compressOnSwitch(turn) {
  const { job, agent } = turn
  try {
    await maybeCompressOnModelSwitch({
      messages: turn.messages,
      sessionId: job.sessionId || null,
      jobId: job.id,
      agentId: agent?.id || null,
      role: job.role,
      model: turn.activeRoutes[0].model,
      reason: 'contract_advance',
    })
  } catch (compressionError) {
    await trace('compression.error', {
      jobId: job.id, role: job.role, sessionId: job.sessionId || null,
      wechsel: 'contract_advance', fehler: compressionError.message,
    })
  }
}

// Das Board einer Stufe ist der Status ihrer Mission, nicht der Bootstrap des
// Daemons. `ensureLegacyTeam`/`ensureGitQaTeam` schreiben beim Start je eine
// idle-Zeile ohne `job_id` (`agent-repo.mjs:126,187`); zaehlten die als
// "andere Board-Status", muesste jeder Manager einen Legacy-Agenten in
// `board.checked` nennen, den er nie beauftragt hat — und der Contract scheitert
// an einer Zeile, die mit dieser Stufe nichts zu tun hat. Ohne Mission bleibt
// die bisherige Sicht: alle Status.
function boardStatusesOf(job) {
  const statuses = agentStatuses()
  if (!job?.mission_id) return statuses
  const inMission = new Set(
    all('SELECT id FROM jobs_active WHERE mission_id = ?', job.mission_id).map((row) => String(row.id)),
  )
  return statuses.filter((status) => inMission.has(String(status.jobId || '')))
}

function pushRetryPrompt(turn, response) {
  turn.messages.push({ role: 'assistant', content: response.content || '' })
  turn.messages.push({
    role: 'user',
    content: /keinen Kind-Job/.test(turn.contractError)
      ? `Dein CONTRACT ist ungueltig: ${turn.contractError}. Delegiere jetzt per dispatch_job oder dispatch_jobs mindestens einen Kind-Job und liefere erst danach einen Contract. Ein Report ohne Delegation zaehlt nicht.`
      : `Dein CONTRACT-Block ist ungueltig: ${turn.contractError}. Liefere denselben Report erneut, nur mit korrigiertem CONTRACT-Block.`,
  })
}
