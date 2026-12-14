// Team-Meeting-Job: Battle ausfuehren, persistieren und als Job abschliessen.
// Die Mission bleibt blockiert; `approveBattleForMission` ist der einzige Weg
// zum Plan-Job. Kein Agent, kein Rollen-Contract, kein Folgejob.
import { nowIso } from '../../store.mjs'
import { trace } from '../../trace.mjs'
import { JOB_EXIT, exitForError } from '../../job-exit.mjs'
import { appendSessionReport } from '../../context-compression.mjs'
import { transition } from '../../domain/transitions.mjs'
import { clearWait } from '../prompt.mjs'

export async function runTeamMeetingJob(job, deps = {}) {
  const startedAt = nowIso()
  job.startedAt = startedAt
  // Auch Start-Trace und Import liegen im Schutzblock. Sonst kann ein Fehler
  // vor dem Battle-Executor den Job zwar failed machen, die Stage aber auf
  // running lassen — genau der 13:05-Zombie.
  try {
    const battle = await executeMeeting(job, startedAt, deps)
    return await completeMeeting(job, battle)
  } catch (error) {
    return await failMeeting(job, error)
  }
}

async function executeMeeting(job, startedAt, deps) {
  transition(job.id, 'start', { started_at: startedAt })
  await trace('battle.job.start', {
    jobId: job.id,
    missionId: job.missionId || job.mission_id || null,
  })
  const { executeConfiguredBattleJob } = await import('../../mission/battle-store.mjs')
  const result = await executeConfiguredBattleJob(job, deps)
  return result.battle
}

function meetingContract(job, battle, summary) {
  return {
    role: job.role,
    status: 'complete',
    summary,
    evidence: [`battle:${battle.id}`, `catalog:${battle.catalogId}`],
    scope: `Battle ${battle.id}`,
    acceptance: 'Battle gespeichert; Nutzer-Freigabe offen.',
    board: {
      state: 'done',
      summary,
      openTasks: [],
      knownIssues: [],
      checked: [job.role],
      handoff: '',
    },
  }
}

async function completeMeeting(job, battle) {
  const finishedAt = nowIso()
  const summary = `Team-Meeting ${battle.id}: ${battle.vote.outcome}; ${battle.answers.length} Antworten, ${battle.vote.ballots.length} Stimmen; Nutzer-Freigabe offen.`
  const contract = meetingContract(job, battle, summary)
  const resultJson = JSON.stringify({
    battleId: battle.id,
    status: battle.status,
    outcome: battle.vote.outcome,
    fingerprints: battle.pins.map((pin) => pin.fingerprint),
  })
  transition(job.id, 'finish', {
    state: 'complete',
    status: 'complete',
    exit: 0,
    finished_at: finishedAt,
    contract: JSON.stringify(contract),
    contract_error: null,
    result: resultJson,
    result_preview: summary.slice(0, 4000),
    context_bytes: Buffer.byteLength(String(job.context || ''), 'utf8'),
    context_window: 0,
  })
  clearWait(job.id)
  await trace('battle.job.end', {
    jobId: job.id,
    battleId: battle.id,
    missionId: battle.missionId,
    outcome: battle.vote.outcome,
    status: battle.status,
  })
  await reportMeeting(job, contract, { status: 'complete', exit: 0, error: '' })
  await trace('job.end', { jobId: job.id, role: job.role, status: 'complete', exit: 0 })
  return { ...job, state: 'complete', status: 'complete', exit: 0, contract, result: resultJson, finishedAt }
}

// Ein Providerfehler bleibt ein Providerfehler. Vorher wurde jeder Fehler
// im Battle-Koerper zu Exit 97; ein 401 sah damit wie ein Setup-Fehler aus.
// Klassifizierte Provider-/Vertragsfehler behalten ihren Code; ein
// unklassifizierter Fehler im Job-Koerper bleibt der bekannte Body-Fehler.
// Eine leere/ungueltige Modellantwort ist ein Contract-Fehler (95), kein
// "unerwarteter" 99er.
async function failMeeting(job, error) {
  const finishedAt = nowIso()
  const exit = error?.code === 'battle_invalid'
    ? JOB_EXIT.contractInvalid
    : error?.code ? exitForError(error) : JOB_EXIT.jobError
  transition(job.id, 'finish', {
    state: 'failed',
    exit,
    error: error.message,
    finished_at: finishedAt,
  })
  clearWait(job.id)
  // Der Executor markiert seine eigenen Fehler. Dieser Aufruf deckt die
  // Fehler davor (Start, Trace, Import) und ist fuer den Rest idempotent.
  try {
    const { failTeamMeetingStage } = await import('../../mission/battle-store.mjs')
    await failTeamMeetingStage(job.missionId || job.mission_id || null, job, error)
  } catch (stageError) {
    await trace('battle.stage_error', { jobId: job.id, fehler: stageError.message })
  }
  await trace('battle.job.error', { jobId: job.id, fehler: error.message, exit })
  await reportMeeting(job, null, { status: 'failed', exit, error: error.message })
  await trace('job.end', { jobId: job.id, role: job.role, status: 'failed', exit })
  job.state = 'failed'
  job.exit = exit
  job.error = error.message
  job.finishedAt = finishedAt
  return job
}

async function reportMeeting(job, contract, outcome) {
  if (!job.sessionId) return
  try {
    await appendSessionReport({
      sessionId: job.sessionId,
      job: { ...job, state: outcome.status, status: outcome.status },
      contract,
      status: outcome.status,
      exit: outcome.exit,
      provider: null,
      model: null,
      usage: null,
      error: outcome.error,
    })
  } catch (error) {
    await trace('session.report_error', { jobId: job.id, sessionId: job.sessionId, fehler: error.message })
  }
}
