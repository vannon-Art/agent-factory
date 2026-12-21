// Die Runtime als Ganzes: Auftraege annehmen, autonom abarbeiten (inklusive
// Reparaturpfad Gate -> Editor -> Gate), Missionsstufen begrenzt wiederholen
// und Deliverables anwenden; mit Router laufen getrennte Workspaces im Kern.
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createEventLog } from '../events/log.mjs'
import { createSkillEngine } from '../skills/index.mjs'
import { createLlmClient } from './llm-client.mjs'
import { loadProviders } from './providers.mjs'
import { createStore } from './store.mjs'
import { createWorkspace } from './workspace.mjs'
import { MISSION_STAGES, advanceMission, initialMission, stageGoal, stageRole } from './missions.mjs'
import { loadRolePrompt, listRoles, runTurn } from './turn.mjs'
import { createRunControl } from './run-control.mjs'
import { RuntimeError } from './errors.mjs'
import { assertSeparateTarget, resolveApplyDir, targetLabel } from './apply-target.mjs'
import { createApplyHelpers } from './service-apply.mjs'
import {
  adaptContractSnapshot, getContractSnapshot, latestSnapshotForMission, listContractSnapshots, saveContractSnapshot,
} from './contract-snapshots.mjs'
import { decorateDelegationGoal, delegationAllowed, planDelegation } from './orchestrator.mjs'
import { createWorkspaceGateway } from './service-workspaces.mjs'
import { createChatService } from './chat-service.mjs'
import { createEvolutionHub, evolutionApi } from '../evolution/service.mjs'
import { createKeyRouter } from '../routing/router.mjs'
import { isReviewRole } from './routing.mjs'
import { missionRetryDecision, retryEventPayload } from './mission-retry.mjs'
import { applyRepair } from './repair-plan.mjs'
import { preparePlanningChain } from './planning-chain.mjs'
import { normalizeCheckWhitelist, normalizeScriptAllowlist, resolveEvidenceDir } from './evidence.mjs'
const DEFAULT_ROLES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'roles'); const CONTINUABLE_EXITS = new Set([96])
export function createRuntime({
  store,
  eventLog,
  workspace,
  router,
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
  applyDir, evolution = null, checkWhitelist = null, evidenceDir = null, checkScripts = null,
} = {}) {
  const roles = rolesDir || DEFAULT_ROLES_DIR
  const clock = typeof now === 'function' ? now : () => now
  const rootDir = root ?? process.cwd(); const multi = Boolean(router); const gateway = multi ? createWorkspaceGateway({ router, rootDir, env, applyDir }) : null
  const defaultCtx = multi ? gateway.defaultContext : null
  const st = multi ? defaultCtx.store : (store ?? createStore({ now: clock })); const events = multi ? defaultCtx.eventLog : (eventLog ?? createEventLog({ now: clock }))
  const ws = multi ? defaultCtx.workspace : (workspace ?? createWorkspace({ root: rootDir })); const targetDir = multi
    ? defaultCtx.targetDir
    : assertSeparateTarget(resolveApplyDir({ root: rootDir, env, applyDir }), ws.root)
  const targetName = multi ? defaultCtx.targetName : targetLabel(rootDir, targetDir)
  const skills = skillEngine ?? createSkillEngine({ rolesDir: roles }); const client = llm ?? createLlmClient(); const providerList = providers ?? loadProviders()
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
    checkWhitelist: normalizeCheckWhitelist(checkWhitelist ?? config.checkWhitelist),
    checkScripts: normalizeScriptAllowlist(checkScripts ?? config.checkScripts),
    checkTimeoutMs: budgets.checkTimeoutMs ?? 120000, evidenceDir: resolveEvidenceDir({ root: rootDir, env, configured: evidenceDir ?? config.evidenceDir }),
  }
  const keyPool = createKeyRouter({ now: clock, env }); const control = createRunControl({ config, env, clock, base: { maxSteps: settings.maxSteps, timeoutMs: settings.timeoutMs } })
  const evolutionHub = evolution ? createEvolutionHub({
    config: evolution === true ? {} : evolution, skillEngine: skills, llm: client, settings,
    providers: providerList, env, root: rootDir, getValues, now: clock, readContext, writeContext, keyPool,
  }) : null
  let sequence = 0
  const nextJobId = () => {
    sequence += 1
    return `job-${clock().toString(36)}-${sequence.toString(36)}-${randomUUID().slice(0, 6)}`
  }
  const singleCtx = () => ({ id: 'default', store: st, eventLog: events, workspace: ws, targetDir, targetName })
  function readContext(workspaceId) {
    if (multi) return gateway.resolve(workspaceId)
    if (workspaceId !== undefined && workspaceId !== null && workspaceId !== 'default') {
      throw new RuntimeError('unknown_workspace', `Workspace unbekannt: ${workspaceId}`)
    }
    return singleCtx()
  }
  function writeContext(workspaceId) {
    return multi ? gateway.requireWritable(workspaceId) : readContext(workspaceId)
  }
  function checkGoal(goal, message) {
    const cleanGoal = typeof goal === 'string' ? goal.trim() : ''
    if (!cleanGoal) throw new RuntimeError('bad_request', message)
    return cleanGoal
  }
  function submitJob({ role, goal, missionId = null, stage = null, workspace: workspaceId } = {}) {
    const cleanGoal = checkGoal(goal, 'Auftrag braucht ein nicht-leeres Ziel')
    try {
      loadRolePrompt(role, roles)
    } catch (error) {
      throw new RuntimeError(error?.code || 'unknown_role', error?.message || `Rolle unbekannt: ${role}`)
    }
    if (stage !== null && stage !== undefined) stageRole(stage)
    const ctx = writeContext(workspaceId)
    const job = ctx.store.createJob({
      id: nextJobId(), role, goal: cleanGoal, missionId, stage,
      now: clock(),
    })
    ctx.eventLog.append({ type: 'job.assigned', jobId: job.id, payload: { state: 'queued' } })
    return job
  }
  function enqueueStageJob(mission, stage, ctx, history = [], snapshot = null) {
    let goal = stageGoal(mission, stage, history)
    if (snapshot?.path && ['plan-review', 'adversarial-review'].includes(stage)) {
      goal += `\n\nKontrakt-Snapshot: ${snapshot.path}\nLies diesen Contract-Snapshot ZUERST statisch vollstaendig (read_file) und pruefe ihn auf Wasserdichtigkeit; lies danach die Codebasis.`
    }
    const job = ctx.store.createJob({
      id: nextJobId(), role: stageRole(stage), goal,
      missionId: mission.id, stage, now: clock(),
    })
    ctx.eventLog.append({ type: 'job.assigned', jobId: job.id, payload: { state: 'queued' } })
    return job
  }
  function storeMission(ctx, cleanGoal) {
    const draft = initialMission({ id: `mission-${clock().toString(36)}-${randomUUID().slice(0, 6)}`, goal: cleanGoal })
    const stored = ctx.store.createMission({ id: draft.id, goal: draft.goal, now: clock() })
    return { ...stored, stage: MISSION_STAGES[stored.stageIndex] }
  }
  function createMission({ goal, workspace: workspaceId } = {}) {
    const cleanGoal = checkGoal(goal, 'Mission braucht ein nicht-leeres Ziel')
    return storeMission(writeContext(workspaceId), cleanGoal)
  }
  // Eine Mission startet auf der ersten Stufe; jede weitere Stufe entsteht
  // erst aus dem Ergebnis der laufenden. Keine Freigabe dazwischen.
  function submitMission({ goal, workspace: workspaceId } = {}) {
    const cleanGoal = checkGoal(goal, 'Mission braucht ein nicht-leeres Ziel'); const ctx = writeContext(workspaceId)
    const mission = storeMission(ctx, cleanGoal); const job = enqueueStageJob(mission, mission.stage, ctx)
    return { mission, job }
  }

  function advanceForMission(job, outcome, ctx) {
    if (!job.missionId) return null
    const stored = ctx.store.getMission(job.missionId)
    if (!stored) return null
    const mission = { ...stored, stage: MISSION_STAGES[stored.stageIndex] }
    if (job.stage && job.stage !== mission.stage) return null
    const contract = ctx.store.getJob(job.id)?.result?.contract; const verdict = isReviewRole(job.role) ? contract?.verdict : undefined
    const next = advanceMission(mission, { ...outcome, verdict })
    const updated = ctx.store.updateMission(mission.id, {
      stageIndex: next.stageIndex, state: next.state, now: clock(),
    })
    if (next.state !== 'active') return null
    const history = ctx.store.listJobs().filter((entry) => entry.missionId === mission.id)
    let snapshot = null
    if (['plan-review', 'adversarial-review'].includes(next.stage)) {
      snapshot = latestSnapshotForMission({ workspaceRoot: ctx.workspace?.root, missionId: mission.id })
    }
    return enqueueStageJob({ id: updated.id, goal: stored.goal }, next.stage, ctx, history, snapshot)
  }
  // Orchestrator-Delegation ausserhalb von Chats: Snapshot sichern, Kinder einreihen; der Tick arbeitet sie ab.
  function enqueueDelegation(job, ctx) {
    const parent = ctx.store.getJob(job.id); const contract = parent?.result?.contract
    if (!parent || parent.role !== 'orchestrator' || !contract || typeof contract !== 'object' || !delegationAllowed(contract) || /\[(?:gate|review)-(?:reparatur|nachpruefung)\]/.test(String(parent.goal || ''))) return []
    if (Array.isArray(parent.result?.errors) && parent.result.errors.length) return []
    let snapshot = null
    try { snapshot = saveContractSnapshot({ workspaceRoot: ctx.workspace?.root, job: parent, contract, now: clock() }) } catch { snapshot = null }
    const files = ctx.workspace && typeof ctx.workspace.readTree === 'function' ? Object.keys(ctx.workspace.readTree()) : []
    const planned = planDelegation({ contract, workspaceEmpty: files.length === 0, knownRoles: settings.knownRoles,
      snapshotPath: snapshot?.path || '', parentGoal: parent.goal })
    return planned.map((child) => {
      const created = ctx.store.createJob({
        id: nextJobId(), role: child.role, stage: child.role === 'gate' ? 'final-gate' : null,
        goal: decorateDelegationGoal({ child, parentJob: parent, snapshotPath: snapshot?.path || '' }), now: clock(),
      })
      ctx.eventLog.append({ type: 'job.assigned', jobId: created.id, payload: { state: 'queued', delegatedBy: parent.id } })
      return created
    })
  }
  function enqueueContinuation(job, ctx, retry = null) {
    // Ein blockierter Job wartet auf Eingang oder Abbruch; nur partial/failed laufen weiter.
    if (ctx.store.getJob(job.id)?.state === 'blocked') return null
    const next = ctx.store.createJob({
      id: nextJobId(), role: job.role, goal: job.goal, missionId: job.missionId, stage: job.stage,
      replacesJobId: job.id, generation: job.generation + 1, now: clock(),
    })
    ctx.eventLog.append({ type: 'job.assigned', jobId: next.id, payload: retryEventPayload(job, retry) })
    return next
  }
  async function runNext({ workspace: workspaceId } = {}) {
    let ctx = null; let job = null
    if (multi) {
      const candidates = workspaceId === undefined || workspaceId === null ? gateway.all() : [gateway.resolve(workspaceId)]
      for (const candidate of candidates) {
        const next = candidate.store.claimNextJob({ now: clock() })
        if (next) { ctx = candidate; job = next; break }
      }
    } else {
      ctx = readContext(workspaceId)
      job = ctx.store.claimNextJob({ now: clock() })
    }
    if (!job) return null
    const effort = control.forJob({ store: ctx.store, job })
    const turnArgs = { settings, store: ctx.store, eventLog: ctx.eventLog, workspace: ctx.workspace, skillEngine: skills, llm: client, rolesDir: roles, now: clock, evolution: evolutionHub ? evolutionHub.get(ctx) : null, keyPool, effort }
    job = await preparePlanningChain({ ctx, job, nextJobId, clock, runTurn: (entry) => runTurn({ ...turnArgs, job: entry }) })
    const outcome = await runTurn({ ...turnArgs, job })
    enqueueDelegation(job, ctx)
    const repair = applyRepair({ ctx, job, newJobId: nextJobId, now: clock }); const mission = job.missionId ? ctx.store.getMission(job.missionId) : null
    const retry = missionRetryDecision({ job, outcome, mission, result: ctx.store.getJob(job.id)?.result, jobs: ctx.store.listJobs() })
    const continuable = !repair.handled && CONTINUABLE_EXITS.has(outcome.exit) && job.generation < effort.maxGenerations
    const loopStopped = continuable && !retry && control.stopLoop({ store: ctx.store, job, effort })
    if (!retry && (!repair.handled || repair.stopped)) advanceForMission(job, outcome, ctx)
    const missionFailed = Boolean(job.missionId) && ctx.store.getMission(job.missionId)?.state === 'failed'
    if (retry) enqueueContinuation(job, ctx, retry)
    else if (continuable && !loopStopped && !missionFailed) enqueueContinuation(job, ctx)
    if (evolutionHub) evolutionHub.get(ctx).afterTurn(job, outcome)
    // Drain auch am runNext-Aufrufer; vorher werden seit einer Stunde hanging
    // Laeufe ehrlich gescheitert erklaert, statt die Queue zu blockieren.
    const staleBefore = clock() - 60 * 60 * 1000
    const ctxs = multi && workspaceId !== undefined && workspaceId !== null ? [gateway.resolve(workspaceId)] : (multi ? gateway.all() : [readContext(workspaceId)])
    for (const entry of ctxs) {
      for (const stale of entry.store.listRoutineRuns({ limit: 500 }).filter((item) => item.status === 'running' && item.updatedAt < staleBefore)) {
        entry.store.updateRoutineRun(stale.id, { status: 'failed', error: 'routine_recovered: Lauf hing ohne Abschluss, nach einer Stunde fuer gescheitert erklaert.', now: clock() })
        entry.eventLog.append({ type: 'evolution.routine.failed', payload: { runId: stale.id, code: 'routine_recovered' } })
      }
    }
    if (evolutionHub) await evolutionHub.drain(ctxs)
    return outcome
  }

  async function tick({ max = 50, workspace: workspaceId, concurrency } = {}) {
    const outcomes = []; const configured = Number.isInteger(config.workers) && config.workers > 1 ? Math.min(config.workers, 16) : 1
    const limit = Number.isInteger(concurrency) && concurrency > 0 ? Math.min(concurrency, 16) : configured; let started = 0
    const worker = async () => {
      while (started < max) {
        started += 1
        const outcome = await runNext({ workspace: workspaceId })
        if (!outcome) { started -= 1; break }
        outcomes.push(outcome)
      }
    }
    await Promise.all(Array.from({ length: Math.min(limit, max) }, () => worker()))
    if (evolutionHub) {
      const contexts = multi && workspaceId !== undefined && workspaceId !== null ? [gateway.resolve(workspaceId)] : (multi ? gateway.all() : [readContext(workspaceId)])
      await evolutionHub.drain(contexts)
    }
    return outcomes
  }

  const apply = createApplyHelpers({ multi, gateway, readContext, clock }); const { applyDeliverable, applyStatus } = apply

  const chat = createChatService({
    writeContext, settings, skills, client, roles, clock, nextJobId,
    evolutionFor: evolutionHub ? (ctx) => evolutionHub.get(ctx) : null, keyPool,
    effortFor: ({ store, job }) => control.forJob({ store, job }),
  })

  return {
    store: st,
    eventLog: events,
    skillEngine: skills,
    workspace: ws,
    workspaces: multi ? router : null,
    settings,
    keyPool,
    submitJob,
    createMission,
    submitMission,
    runNext,
    tick,
    applyDeliverable,
    applyStatus,
    effortConfig: (input = {}) => control.config({ store: readContext(input?.workspace).store }),
    setEffortMode: (input = {}) => {
      const ctx = writeContext(input?.workspace)
      return control.setMode({ store: ctx.store, mode: input?.mode, now: clock() })
    },
    ...evolutionApi(evolutionHub),
    createThread: chat.createThread,
    postMessage: chat.postMessage,
    archiveThread: chat.archiveThread,
    listContractSnapshots: (input = {}) => listContractSnapshots({ workspaceRoot: readContext(input?.workspace).workspace.root }),
    getContractSnapshot: (input = {}) => getContractSnapshot({ workspaceRoot: readContext(input?.workspace).workspace.root, id: input?.id }),
    adaptContractSnapshot: (input = {}) => adaptContractSnapshot({
      workspaceRoot: writeContext(input?.workspace).workspace.root, id: input?.id, patch: input?.patch,
      knownRoles: settings.knownRoles, now: clock(),
    }),
  }
}
