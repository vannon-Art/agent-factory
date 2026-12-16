// Nachlauf eines terminalen Turns: Score, Folgejob, Progression, Session-
// Bericht. Jeder Schritt ist eigenstaendig abgesichert; ein Fehler hier kippt
// den Job nicht mehr, er steht im Trace.
import { config } from '../../store.mjs'
import { all, get, withGlobal } from '../../db.mjs'
import { trace } from '../../trace.mjs'
import { recordJobOutcome } from '../../model-router.mjs'
import { syncProgression } from '../../progression.mjs'
import { classifyWorkDomain, recordAgentWorkTelemetry } from '../../skills.mjs'
import { finalizeTurn } from '../../relation.mjs'
import { recordSessionNote } from '../../session-repo.mjs'
import { appendSessionReport } from '../../context-compression.mjs'
import { scheduleSkillOutjob } from '../api.mjs'

// Telemetrie und Beziehungs-Evidenz entstehen am terminalen Job, nicht erst
// beim naechsten Heartbeat. Beides ist idempotent (job_id ist der Schluessel).
export async function recordTurnTelemetry(turn, outcome) {
  const { job, agent } = turn
  if (!agent || turn.skillOutjob) return
  try {
    const taskDomain = classifyWorkDomain({ task: job.task, context: job.context, role: job.role })
    const outcomeJob = {
      ...job,
      state: outcome.jobState,
      status: outcome.status,
      exit: outcome.exit,
      agent_id: agent.id,
      jobKind: 'work',
      provider: turn.result?.provider || turn.providerId,
      model: turn.result?.model || turn.model.id,
      usage: outcome.usage ? JSON.stringify(outcome.usage) : null,
      contract: turn.contract ? JSON.stringify(turn.contract) : null,
      contract_error: turn.contractError,
      result_preview: (turn.result?.content || '').slice(0, 4000),
      finished_at: outcome.finishedAt,
    }
    recordAgentWorkTelemetry(outcomeJob, { agentId: agent.id, taskDomain })
    const relationTurn = finalizeTurn({
      job: { ...outcomeJob, guildIdentityId: job.guildIdentityId || null },
      agent,
      contract: turn.contract,
      contractError: turn.contractError,
      status: outcome.status,
    })
    if (relationTurn?.evidence) {
      await trace('relation.turn', {
        jobId: job.id,
        role: job.role,
        actorId: relationTurn.actorId,
        focus: relationTurn.focus,
        escalation: relationTurn.escalation,
        evidence: relationTurn.evidence,
      })
    }
  } catch (error) {
    await trace('relation.error', { jobId: job.id, role: job.role, fehler: error.message })
  }
}

// S4: Ein Score pro Job aus dem Ledger. Route-Versuche (429, Fallback) sind
// Trace, nicht Lernergebnis; nur der fertige Job zaehlt fuer das Modell, das
// ihn geliefert hat.
export async function recordOutcomeScore(turn) {
  try {
    recordJobOutcome(turn.job.id)
  } catch (error) {
    await trace('routing.score_error', { jobId: turn.job.id, role: turn.job.role, fehler: error.message })
  }
}

export async function queueFollowUpOutjob(turn, outcome) {
  const { job, agent } = turn
  const shouldRunOutjob = outcome.jobState === 'complete' && outcome.exit === 0 && !turn.contractError && Boolean(
    job.skillOutjob
    || config.skillOutjob
    || (job.sessionId && Number(get('SELECT skill_outjob FROM sessions WHERE id = ?', job.sessionId)?.skill_outjob || 0) === 1),
  )
  if (!shouldRunOutjob || job.jobKind === 'skill_outjob') return
  try {
    const queuedOutjob = await scheduleSkillOutjob(job.id)
    if (!queuedOutjob.alreadyExists) {
      await trace('skill.outjob.queued', {
        outjobId: queuedOutjob.outjob.id, sourceJobId: job.id,
        agentId: agent?.id || null, role: job.role,
      })
    }
  } catch (error) {
    await trace('skill.outjob.error', { sourceJobId: job.id, role: job.role, fehler: error.message })
  }
}

export async function syncTurnSkills(turn) {
  const { job } = turn
  try {
    // Progression und Skills sind globaler Bestand (Audit skill.sync_error):
    // der Snapshot kommt aus dem Store des Jobs, geschrieben wird global.
    // Frueher lief der Sync im Job-Store — Impulse blieben global unsichtbar
    // und Event-IDs fremder Stores liefen in globale FK-Beziehungen.
    const snapshot = {
      jobs: all('SELECT * FROM jobs ORDER BY created_at ASC'),
      stages: all('SELECT * FROM mission_stages'),
      receipts: all('SELECT * FROM receipts'),
    }
    const progSync = withGlobal(() => syncProgression(snapshot))
    for (const impulse of progSync.skillImpulses || []) {
      const eventType = impulse.action === 'learned' ? 'skill.learned'
        : impulse.action === 'upgraded' ? 'skill.upgraded'
          : impulse.action === 'fused' ? 'skill.fused' : 'skill.xp'
      await trace(eventType, {
        agentId: impulse.agentId, role: impulse.role, jobId: impulse.jobId,
        domain: impulse.domain, skillKey: impulse.skillKey, skillName: impulse.skillName,
        prevLevel: impulse.prevLevel, newLevel: impulse.newLevel,
        xpGain: impulse.xpGain, summary: impulse.summary,
      })
      if (impulse.autoFused) {
        await trace('skill.fused', {
          agentId: impulse.autoFused.skill.agentId || impulse.agentId,
          role: impulse.role, skillName: impulse.autoFused.skill.name,
          level: impulse.autoFused.skill.level, fusedNames: impulse.autoFused.fusedNames,
          behaviorDelta: impulse.autoFused.behaviorDelta ?? null,
          source: 'auto', summary: impulse.autoFused.summary,
        })
      }
    }
  } catch (error) {
    await trace('skill.sync_error', { jobId: job.id, role: job.role, fehler: error.message })
  }
}

export async function writeSessionNotes(turn, outcome) {
  const { job } = turn
  if (!job.sessionId) return
  try {
    recordSessionNote({
      sessionId: job.sessionId,
      jobId: job.id,
      role: job.role,
      contract: turn.contract,
      status: outcome.status,
    })
  } catch (error) {
    await trace('session.note_error', { jobId: job.id, sessionId: job.sessionId, fehler: error.message })
  }
  try {
    await appendSessionReport({
      sessionId: job.sessionId,
      job: { ...job, state: outcome.jobState, status: outcome.status },
      contract: turn.contract,
      status: outcome.status,
      exit: outcome.exit,
      provider: turn.result?.provider || turn.providerId,
      model: turn.result?.model || turn.model.id,
      usage: outcome.usage,
      error: turn.contractError || '',
    })
  } catch (error) {
    await trace('session.report_error', { jobId: job.id, sessionId: job.sessionId, fehler: error.message })
  }
}
