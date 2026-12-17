// Die Runtime als Ganzes: Auftraege annehmen, autonom abarbeiten, offene oder
// vertragsgescheiterte Laeufe genau dreimal fortsetzen und Deliverables
// anwenden. Keine Freigabeschleuse, keine Warteschleife auf den Menschen.
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createEventLog } from '../events/log.mjs'
import { applyDeliverableToDirectory } from '../delivery/fs-apply.mjs'
import { createSkillEngine } from '../skills/index.mjs'
import { createLlmClient } from './llm-client.mjs'
import { loadProviders } from './providers.mjs'
import { createStore } from './store.mjs'
import { createWorkspace } from './workspace.mjs'
import { MISSION_STAGES, advanceMission, initialMission, stageRole } from './missions.mjs'
import { loadRolePrompt, listRoles, runTurn } from './turn.mjs'
import { chainJobs, detectRepeatedFailure } from './loop-guard.mjs'
import { RuntimeError } from './errors.mjs'
import { applyTargetStatus, assertSeparateTarget, resolveApplyDir, targetLabel } from './apply-target.mjs'

const DEFAULT_ROLES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'roles')
const MAX_GENERATIONS = 3
const CONTINUABLE_EXITS = new Set([95, 96])

export function createRuntime({
  store,
  eventLog,
  workspace,
  config = {},
  skillEngine,
  llm,
  providers,
  env = process.env,
  root,
  rolesDir,
  now = Date.now,
  getValues,
  provider,
  model,
  applyDir,
} = {}) {
  const roles = rolesDir || DEFAULT_ROLES_DIR
  const clock = typeof now === 'function' ? now : () => now
  const rootDir = root ?? process.cwd()
  const st = store ?? createStore({ now: clock })
  const events = eventLog ?? createEventLog({ now: clock })
  const ws = workspace ?? createWorkspace({ root: rootDir })
  const targetDir = assertSeparateTarget(resolveApplyDir({ root: rootDir, env, applyDir }), ws.root)
  const targetName = targetLabel(rootDir, targetDir)
  const skills = skillEngine ?? createSkillEngine({ rolesDir: roles })
  const client = llm ?? createLlmClient()
  const providerList = providers ?? loadProviders()
  const budgets = config?.budgets ?? {}
  const settings = {
    providers: providerList,
    env,
    root,
    getValues,
    provider,
    model,
    maxSteps: Number.isInteger(config.maxSteps) ? config.maxSteps : 6,
    timeoutMs: budgets.requestTimeoutMs ?? config.requestTimeoutMs ?? 120000,
    knownRoles: listRoles(roles),
  }
  let sequence = 0
  const nextJobId = () => {
    sequence += 1
    return `job-${clock().toString(36)}-${sequence.toString(36)}-${randomUUID().slice(0, 6)}`
  }

  function submitJob({ role, goal, missionId = null, stage = null } = {}) {
    const cleanGoal = typeof goal === 'string' ? goal.trim() : ''
    if (!cleanGoal) throw new RuntimeError('bad_request', 'Auftrag braucht ein nicht-leeres Ziel')
    try {
      loadRolePrompt(role, roles)
    } catch (error) {
      throw new RuntimeError(error?.code || 'unknown_role', error?.message || `Rolle unbekannt: ${role}`)
    }
    if (stage !== null && stage !== undefined) stageRole(stage)
    const job = st.createJob({
      id: nextJobId(), role, goal: cleanGoal, missionId, stage,
      now: clock(),
    })
    events.append({ type: 'job.assigned', jobId: job.id, payload: { state: 'queued' } })
    return job
  }

  function enqueueStageJob(mission, stage) {
    const job = st.createJob({
      id: nextJobId(), role: stageRole(stage), goal: mission.goal,
      missionId: mission.id, stage, now: clock(),
    })
    events.append({ type: 'job.assigned', jobId: job.id, payload: { state: 'queued' } })
    return job
  }

  function createMission({ goal } = {}) {
    const cleanGoal = typeof goal === 'string' ? goal.trim() : ''
    if (!cleanGoal) throw new RuntimeError('bad_request', 'Mission braucht ein nicht-leeres Ziel')
    const draft = initialMission({ id: `mission-${clock().toString(36)}-${randomUUID().slice(0, 6)}`, goal: cleanGoal })
    const stored = st.createMission({ id: draft.id, goal: draft.goal, now: clock() })
    return { ...stored, stage: MISSION_STAGES[stored.stageIndex] }
  }

  // Eine Mission startet auf der ersten Stufe; jede weitere Stufe entsteht
  // erst aus dem Ergebnis der laufenden. Keine Freigabe dazwischen.
  function submitMission({ goal } = {}) {
    const mission = createMission({ goal })
    const job = enqueueStageJob(mission, mission.stage)
    return { mission, job }
  }

  function advanceForMission(job, outcome) {
    if (!job.missionId) return null
    const stored = st.getMission(job.missionId)
    if (!stored) return null
    const mission = { ...stored, stage: MISSION_STAGES[stored.stageIndex] }
    if (job.stage && job.stage !== mission.stage) return null
    const next = advanceMission(mission, outcome)
    const updated = st.updateMission(mission.id, {
      stageIndex: next.stageIndex, state: next.state, now: clock(),
    })
    if (next.state !== 'active') return null
    return enqueueStageJob({ id: updated.id, goal: stored.goal }, next.stage)
  }

  function enqueueContinuation(job) {
    const next = st.createJob({
      id: nextJobId(), role: job.role, goal: job.goal, missionId: job.missionId, stage: job.stage,
      replacesJobId: job.id, generation: job.generation + 1, now: clock(),
    })
    events.append({ type: 'job.assigned', jobId: next.id, payload: { state: 'queued' } })
    return next
  }

  // Gleiche Fehlersignatur in zwei Generationen beendet die Kette sichtbar;
  // die Markierung liegt im bestehenden Ergebnis-JSON, kein neues Schema.
  function stopRepeatedLoop(job) {
    const stored = st.getJob(job.id)
    if (!stored) return false
    const detection = detectRepeatedFailure(chainJobs(st.listJobs(), job.id))
    if (!detection.repeated) return false
    const result = {
      ...(stored.result && typeof stored.result === 'object' ? stored.result : {}),
      loopGuard: { stopped: true, reason: detection.reason, evidence: detection.evidence },
    }
    st.finishJob(job.id, {
      state: stored.state, exit: stored.exit, result, deliverable: stored.deliverable, now: clock(),
    })
    return true
  }

  async function runNext() {
    const job = st.claimNextJob({ now: clock() })
    if (!job) return null
    const outcome = await runTurn({
      job, settings, store: st, eventLog: events, workspace: ws,
      skillEngine: skills, llm: client, rolesDir: roles, now: clock,
    })
    const continuable = CONTINUABLE_EXITS.has(outcome.exit) && job.generation < MAX_GENERATIONS
    const loopStopped = continuable && stopRepeatedLoop(job)
    advanceForMission(job, outcome)
    const missionFailed = Boolean(job.missionId) && st.getMission(job.missionId)?.state === 'failed'
    if (continuable && !loopStopped && !missionFailed) enqueueContinuation(job)
    return outcome
  }

  async function tick({ max = 50 } = {}) {
    const outcomes = []
    for (let index = 0; index < max; index += 1) {
      const outcome = await runNext()
      if (!outcome) break
      outcomes.push(outcome)
    }
    return outcomes
  }

  function applyDeliverable(id) {
    const job = st.listJobs().find((entry) => entry.deliverable && entry.deliverable.id === id)
    if (!job) throw new RuntimeError('deliverable_missing', `Deliverable fehlt: ${id}`)
    if (job.deliverable.applied) throw new RuntimeError('already_applied', `Deliverable bereits angewendet: ${id}`)
    if (!applyTargetStatus(targetDir).ready) throw new RuntimeError('apply_target_missing', 'Anwendungsziel fehlt')
    // Erst schreiben, dann persistieren: ein Kontextfehler laesst Ziel und
    // Store unberuehrt; eine erfolgreiche Anwendung bleibt ueber Neustarts da.
    const result = applyDeliverableToDirectory(job.deliverable, targetDir)
    const appliedAt = new Date(clock()).toISOString()
    st.markDeliverableApplied(job.id, { target: targetName, appliedAt, now: clock() })
    events.append({
      type: 'delivery.applied', jobId: job.id,
      payload: { deliveryId: id, appliedAt, target: targetName },
    })
    return { applied: result.applied, removed: result.removed, target: targetName, appliedAt }
  }

  return {
    store: st,
    eventLog: events,
    skillEngine: skills,
    workspace: ws,
    settings,
    submitJob,
    createMission,
    submitMission,
    runNext,
    tick,
    applyDeliverable,
    applyStatus: () => ({ ready: applyTargetStatus(targetDir).ready }),
  }
}
