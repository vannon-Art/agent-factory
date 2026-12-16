// Abschluss eines Turns: Manager-Entscheid, terminaler Zustand und die
// Reihenfolge der Folgepfade. Die Schritte selbst stehen in `settle.mjs`; die
// Reihenfolge der Schreibvorgaenge und Traces ist aus `runJob` uebernommen.
import { nowIso } from '../../store.mjs'
import { get, run } from '../../db.mjs'
import { trace } from '../../trace.mjs'
import { saveAgentStatus, statusForContract } from '../../agent-state.mjs'
import { recordTurnIdentity } from '../../identities.mjs'
import { recordGuildTurn } from '../../guild.mjs'
import { commentOnThread } from '../../board-repo.mjs'
import { modelConfig } from '../../router.mjs'
import { MANAGER_ROLES } from '../../domain/hierarchy.mjs'
import { decideLoop } from '../../loop.mjs'
import { statusToExit } from '../../domain/contract.mjs'
import { isReviewRole } from '../../role-truth.mjs'
import { jobSucceeded } from '../../job-ledger.mjs'
import { transition } from '../../domain/transitions.mjs'
import { activeChildren, clearWait } from '../prompt.mjs'
import { childFailureReason, markManagerIdle, maxDelegationRounds, openChildReason } from '../manager.mjs'
import { JOB_EXIT } from '../../job-exit.mjs'
import { dispatchOutbox } from '../heartbeat.mjs'
import { adjustRole } from '../role-mode.mjs'
import { escalateForJob, escalateResultFailure } from './escalate.mjs'
import { stageForJob } from '../../tools/job-phase.mjs'
import { checkTurnSkills } from './skill-check.mjs'
import { advanceSkillSteps } from '../../skills/steps.mjs'
import {
  queueFollowUpOutjob, recordOutcomeScore, recordTurnTelemetry, syncTurnSkills, writeSessionNotes,
} from './settle.mjs'

export async function finishTurn(turn) {
  const { job } = turn
  const decision = await decideManagerOutcome(turn)
  if (decision.parked) return decision.result
  // Kein Ergebnis ist kein Abschluss: erst nach oben eskalieren, dann den
  // Ausgang schreiben. Das Battle uebernimmt den Streit; nur ohne Mission
  // (oder ohne aufstellbares Panel) bleibt der Job ein Fehlschlag.
  await escalateResultFailure(turn)
  const outcome = computeOutcome(turn)
  // Die Markdown-Skills sind Pruefregeln, nicht nur Prompt-Text: hier laufen
  // ihre Skripte gegen die echte Ausgabe. Ein Verstoss ist ein Befund im Trace,
  // kein stiller Erfolg.
  turn.skillCheck = await checkTurnSkills(turn)
  await recordTurnStatus(turn, outcome)
  writeTerminal(turn, outcome)
  if (turn.agent) run('UPDATE agents SET tokens = tokens + ? WHERE id = ?', outcome.tokens, turn.agent.id)
  await recordTurnTelemetry(turn, outcome)
  await trace('job.end', {
    jobId: job.id,
    role: job.role,
    status: outcome.status,
    exit: outcome.exit,
    contractOk: !turn.contractError,
  })
  await recordOutcomeScore(turn)
  await queueFollowUpOutjob(turn, outcome)
  await syncTurnSkills(turn)
  // Der Rollenmodus lernt aus Erfolg, nicht aus Exit 0. Ein `verdict: block`
  // ist ein Befund am Turn; die Regel steht in `domain/contract.mjs`.
  await adjustRole(job.role, jobSucceeded({
    exit: outcome.exit,
    status: outcome.status,
    contract: turn.contract,
    contract_error: turn.contractError,
  }))
  await writeSessionNotes(turn, outcome)
  if (job.threadId) {
    await commentOnThread(job.threadId, job.role, (turn.result?.content || '').slice(0, 4000) || '(leer)')
  }
  // Den Weckruf liefert das `job.end`-Event aus der Outbox. Ein direkter
  // wakeParent hier waere der zweite Pfad, den B2 entfernt.
  return {
    ...job,
    provider: turn.result?.provider || turn.providerId,
    state: outcome.jobState,
    status: outcome.status,
    exit: outcome.exit,
    contract: turn.contract,
    contractError: turn.contractError,
    usage: outcome.usage,
    key: turn.result?.key || null,
    finishedAt: outcome.finishedAt,
    skills: turn.skillCheck ? { ok: turn.skillCheck.ok, violations: turn.skillCheck.violations.length } : null,
  }
}



// Ein Manager ist erst fertig, wenn sein direkter Kind-Baum terminal ist.
// Er gibt den Worker frei, geht auf idle und wird vom Heartbeat (oder direkt
// nach dem letzten Kind-Ende) mit den Ergebnissen wieder geweckt.
async function decideManagerOutcome(turn) {
  const { job, previousWait } = turn
  const manager = MANAGER_ROLES.has(job.role)
  const active = manager ? activeChildren(job.id) : []
  const round = Number(previousWait?.rounds) || 0
  const limit = maxDelegationRounds()
  const completeStatus = ['complete', 'complete_with_warnings'].includes(turn.contract?.status)
  // Den Kind-Fehler nur lesen, wenn der Manager ohne aktive Kinder abschliesst.
  const childFailure = manager && !active.length && !turn.contractError && completeStatus ? childFailureReason(job.id) : null
  turn.childOpen = manager && !active.length && !turn.contractError && completeStatus ? openChildReason(job.id) : null
  const step = decideLoop('manager_turn', {
    manager, activeChildren: active.length, rounds: round,
    maxRounds: limit, contractStatus: turn.contract?.status, contractError: Boolean(turn.contractError), childFailure,
  })
  if (step.action === 'block_rounds') {
    // Kein Rundenlimit als Grabstein: der Streit geht ins Battle, der Manager
    // wartet weiter. Erst wenn gar kein Battle moeglich ist (keine Mission),
    // bleibt der alte Blockpfad.
    const escalated = await escalateForJob(turn, {
      problem: `${job.role} kommt nach ${round} Runde(n) nicht zum Abschluss; ${active.length} Kind-Job(s) sind noch aktiv`,
      findings: active.map((child) => `${child.role}:${child.id}`),
    })
    if (escalated) {
      turn.battleStarted = escalated
      return { parked: true, result: await parkManagerTurn(turn, { round, limit, active }) }
    }
    turn.contractError = `${job.role} hat das Delegationslimit von ${limit} Runden erreicht; ${active.length} Kind-Job(s) sind noch aktiv`
    await trace('manager.delegation_limit', { jobId: job.id, role: job.role, runde: round, limit, aktiv: active.map((child) => child.id) })
    return { parked: false }
  }
  if (step.action === 'wait') return { parked: true, result: await parkManagerTurn(turn, { round, limit, active }) }
  // Ein gescheitertes Kind ist kein ungueltiger Vertrag. Der Unterschied ist
  // nicht kosmetisch: `invalid_contract` (Exit 95) heisst "das Modell hat
  // gelogen", `blocked` (Exit 96) heisst "die Arbeit ist nicht fertig". Wer
  // beides gleich nennt, sucht den Fehler im Contract statt beim Kind.
  // Ein Einwand ist aber eine Stimme, kein Urteil: er eskaliert ins Battle.
  if (step.action === 'reject_complete') {
    const escalated = await escalateForJob(turn, {
      problem: `Kind-Einwand: ${childFailure}`,
      findings: [childFailure],
    })
    if (escalated) turn.battleStarted = escalated
    else turn.childFailure = childFailure
  }
  return { parked: false }
}



async function parkManagerTurn(turn, { round, limit, active }) {
  const { job, agent } = turn
  const nextRound = round + 1
  const at = nowIso()
  const waitUsage = turn.result?.usage || null
  const waitTokens = (waitUsage?.prompt_tokens || 0) + (waitUsage?.completion_tokens || 0)
  run(
    `INSERT INTO job_waits(job_id, rounds, waiting_at, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(job_id) DO UPDATE SET rounds = excluded.rounds, updated_at = excluded.updated_at`,
    job.id, nextRound, at, at,
  )
  transition(job.id, 'wait', {
    status: 'waiting',
    exit: null,
    error: null,
    finished_at: null,
    contract: turn.contract ? JSON.stringify(turn.contract) : null,
    contract_error: turn.contractError,
    result: turn.result?.content || '',
    result_preview: (turn.result?.content || '').slice(0, 4000),
    model: turn.result?.model || turn.model.id,
    provider: turn.result?.provider || turn.providerId,
    usage: waitUsage ? JSON.stringify(waitUsage) : null,
    key_id: turn.result?.key || null,
  })
  if (agent) {
    run('UPDATE agents SET tokens = tokens + ? WHERE id = ?', waitTokens, agent.id)
    markManagerIdle(agent, job.id, nextRound, active)
  }
  await trace('job.waiting', {
    jobId: job.id,
    role: job.role,
    agentId: agent?.id || null,
    runde: nextRound,
    limit,
    kinder: active.map((child) => `${child.role}:${child.id}`),
  })
  // Race: Das letzte Kind kann zwischen Contract und Wartezustand fertig
  // geworden sein. Der Wait ist jetzt persistiert; der Handler der Outbox
  // sieht ihn und weckt nur, wenn kein aktives Kind mehr da ist.
  await trace('manager.wait', { jobId: job.id, role: job.role, step: nextRound })
  await dispatchOutbox()
  return { ...job, state: 'waiting', status: 'waiting', contract: turn.contract, contractError: turn.contractError, usage: waitUsage, finishedAt: null }
}

// Reine Abbildung Vertrag -> Ausgang, damit die Unterscheidung ohne Modell
// und ohne Datenbank pruefbar ist.
export function outcomeFor({ cancelled = false, contractError = null, childFailure = null, childOpen = null, contractStatus = '', battleStarted = false, resultFailure = null, needsInput = false, reviewRole = false, verdict = '' } = {}) {
  const limitReached = /Delegationslimit/.test(contractError || '')
  // Ein Review mit verdict block hat seine Arbeit getan: es hat den Plan
  // abgelehnt und die Findings geliefert. Das ist kein offener Auftrag und
  // darf keine Reparaturkette ausloesen; der Manager uebernimmt die Findings.
  const blockingReview = reviewRole && String(verdict || '').toLowerCase() === 'block'
    && !cancelled && !contractError && !resultFailure
  // Ein gestartetes Battle ist der Weiterweg: der Einwand ist damit nicht
  // erledigt, aber er blockiert den Lauf nicht mehr.
  const failedChild = !contractError && Boolean(childFailure)
  // Ein fehlendes Ergebnis bleibt ein Fehlschlag (`failed`, Exit 88), auch wenn
  // ein Battle den Weiterweg startet: der Trace soll das nicht ueberschreiben.
  const noResult = Boolean(resultFailure)
  // Eine Rueckfrage ohne benannten Eingang ist kein abgeschlossenes Ergebnis,
  // aber auch kein Fehlschlag: der Job hat geliefert und wartet auf den
  // Nutzer. Das gilt nur fuer Jobs ohne Mission; ein Missionsjob hat keinen
  // Nutzer im Loop, dort eskaliert der fehlende Eingang ins Battle.
  const waiting = needsInput && !cancelled && !battleStarted && !noResult
  // Offenes Kind = Vermerk, kein Grabstein: `complete_with_warnings` mit Exit 0.
  const openChild = !cancelled && !battleStarted && !noResult && !waiting && !limitReached && !failedChild && Boolean(childOpen)
  const status = blockingReview ? 'complete'
    : cancelled ? 'cancelled'
      : noResult ? 'failed'
        : battleStarted ? 'complete_with_warnings'
          : waiting ? 'partial'
            : limitReached || failedChild ? 'blocked'
              : openChild ? 'complete_with_warnings'
                : contractError ? 'invalid_contract' : contractStatus || 'blocked'
  const exit = blockingReview ? 0
    : cancelled ? 98
      : noResult ? JOB_EXIT.noResult
        : battleStarted ? 0
          : waiting ? 96
            : limitReached || failedChild ? 96
              : contractError ? JOB_EXIT.contractInvalid : statusToExit(contractStatus)
  const jobState = blockingReview ? 'complete'
    : cancelled ? 'cancelled'
      : noResult ? 'failed'
        : battleStarted ? 'complete'
          : waiting ? 'complete_with_errors'
            : exit === 0 ? 'complete' : status === 'blocked' ? 'blocked' : 'complete_with_errors'
  return { status, exit, jobState, error: noResult ? resultFailure : waiting ? null : contractError || childFailure || null }
}

function computeOutcome(turn) {
  const { job } = turn
  const finishedAt = nowIso()
  // Ein Abbruchwunsch ist verbindlich: der Job endet als cancelled, nicht als
  // complete, nur weil das Modell noch geantwortet hat.
  const cancelled = Number(get('SELECT cancel_requested FROM jobs WHERE id = ?', job.id)?.cancel_requested || 0) === 1
  // Der fehlende Eingang ist ein Wartezustand, kein Fehlschlag. Er wird nur
  // gesetzt, wenn der Job wirklich auf `partial` steht; ein `complete` ohne
  // Beleg bleibt ein Fehlschlag (Exit 88).
  const needsInput = Boolean(turn.inputFailure) && turn.contract?.status === 'partial'
  // Auch der Plan-Review-Manager gibt mit verdict block ein fertiges Pruefergebnis ab.
  const managerReview = stageForJob(job.id) === 'plan-review' && job.role === 'department-manager'
  const mapped = outcomeFor({ cancelled, contractError: turn.contractError, childFailure: turn.childFailure, childOpen: turn.childOpen, contractStatus: turn.contract?.status, battleStarted: Boolean(turn.battleStarted), resultFailure: turn.resultFailure, needsInput, reviewRole: isReviewRole(job.role) || managerReview, verdict: turn.contract?.verdict })
  const usage = turn.result?.usage || null
  const tokens = (usage?.prompt_tokens || 0) + (usage?.completion_tokens || 0)
  return { finishedAt, cancelled, ...mapped, usage, tokens }
}

async function recordTurnStatus(turn, outcome) {
  const { job, agent, contract } = turn
  if (!agent) return
  // Bei einem Fehler darf board.state nicht den Fehler uebermalen. Sonst steht
  // der Agent auf "done", waehrend der Job invalid ist. Ein Kind-Fehler zaehlt
  // wie ein Vertragsfehler: der Manager meldet `done`, der Job ist `blocked`.
  // Genau dieser Zustand war der Defekt, gegen den der Kommentar warnte.
  // Ein fehlendes Ergebnis bleibt ein Fehlschlag, auch wenn ein Battle den
  // Weiterweg uebernimmt. Der Agent darf nicht auf "done" stehen, waehrend
  // sein Job mit Exit 88 endet.
  const failed = turn.contractError || turn.childFailure || turn.resultFailure || null
  saveAgentStatus(agent, statusForContract(
    failed ? null : contract,
    failed ? 'blocked' : outcome.jobState === 'complete' ? 'idle' : 'blocked',
    failed || contract?.summary || outcome.status,
  ), job.id)
  // Der Turn ist durch: Status-Dialog, Idle-Satz und Buehnen-Text landen im
  // Identitaets-Pool. Ein Fehler hier darf den Job nicht kippen — die
  // Buehne ist eine Sicht, kein Gate.
  if (!contract || !(outcome.jobState === 'complete' || outcome.jobState === 'complete_with_errors')) return
  try {
    recordTurnIdentity({ role: agent.role, result: contract.summary || outcome.status,
      followUp: contract.board?.handoff || '', stageText: contract.stageText || '', jobId: job.id })
    recordGuildTurn({ provider: turn.result?.provider || turn.providerId, model: turn.result?.model || turn.model.id,
      role: agent.role, identityId: job.guildIdentityId || null, result: contract.summary || outcome.status,
      followUp: contract.board?.handoff || '', stageText: contract.stageText || '', jobId: job.id })
  // Bestand: ein fehlender Kontext-Frame ist kein Abschlussfehler; der Job-Zustand ist bereits geschrieben.
  } catch {}
}

function writeTerminal(turn, outcome) {
  const { job } = turn
  transition(job.id, 'finish', {
    state: outcome.jobState,
    status: outcome.status,
    exit: outcome.exit,
    finished_at: outcome.finishedAt,
    contract: turn.contract ? JSON.stringify(turn.contract) : null,
    contract_error: turn.contractError,
    // Der Grund des Kindfehlers muss am Job lesbar sein, nicht nur im Trace.
    error: outcome.error,
    result: turn.result?.content || '',
    result_preview: (turn.result?.content || '').slice(0, 4000),
    model: turn.result?.model || turn.model.id,
    provider: turn.result?.provider || turn.providerId,
    usage: outcome.usage ? JSON.stringify(outcome.usage) : null,
    key_id: turn.result?.key || null,
    context_bytes: Buffer.byteLength(job.context || '', 'utf8'),
    context_window: modelConfig(turn.result?.model || job.model, turn.result?.provider || turn.providerId).contextWindow,
  })
  clearWait(job.id)
  // Skill-Schritte: Abschluss dieses Jobs gibt abhaengige Schritte frei.
  try { advanceSkillSteps(job.id) } catch {}
}
