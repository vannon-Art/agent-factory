// Chat-Ablauf der Runtime: Thread anlegen, Nachricht persistieren, Job
// beanspruchen, Turn mit Historie ausfuehren und die Antwort als Nachricht
// zurueckfuehren. Jeder Schritt nutzt den echten Store und das Event-Log.
// Antwortet der Orchestrator mit einer Delegation, laufen die echten Kinder
// nacheinander und erscheinen mit ihrem eigenen Job-Status im Thread.
import { RuntimeError } from './errors.mjs'
import { listRoles, loadRolePrompt, runTurn } from './turn.mjs'
import { saveContractSnapshot } from './contract-snapshots.mjs'
import { decorateDelegationGoal, delegationAllowed, jobDigest, planDelegation } from './orchestrator.mjs'
import { applyRepair, nextRepairStep } from './repair-plan.mjs'
import { preparePlanningChain } from './planning-chain.mjs'
import {
  HISTORY_LIMIT,
  appendThreadMessage,
  assistantReplyFor,
  createThreadRecord,
  historyForThread,
  normalizeMessageText,
  normalizeThreadTitle,
} from './chat.mjs'

function failJob(ctx, jobId, message, now) {
  ctx.store.finishJob(jobId, {
    state: 'failed',
    exit: 99,
    result: { error: message, code: 'runtime_error' },
    now: now(),
  })
  ctx.eventLog.append({ type: 'job.failed', jobId, payload: { state: 'failed' } })
}

export function createChatService({
  writeContext, settings, skills, client, roles, clock, nextJobId, evolutionFor = null, keyPool = null, effortFor = null,
} = {}) {
  function createThread({ title, role, workspace } = {}) {
    loadRolePrompt(role, roles)
    const cleanRole = String(role).trim()
    const cleanTitle = normalizeThreadTitle(title, cleanRole)
    const ctx = writeContext(workspace)
    return createThreadRecord({
      store: ctx.store,
      eventLog: ctx.eventLog,
      title: cleanTitle,
      role: cleanRole,
      now: clock(),
    })
  }

  async function turnFor(ctx, job, extra = {}) {
    const evolution = typeof evolutionFor === 'function' ? evolutionFor(ctx) : null
    const effort = typeof effortFor === 'function' ? effortFor({ store: ctx.store, job }) : null
    return runTurn({
      job,
      settings,
      store: ctx.store,
      eventLog: ctx.eventLog,
      workspace: ctx.workspace,
      skillEngine: skills,
      llm: client,
      rolesDir: roles,
      now: clock,
      evolution,
      keyPool,
      effort,
      ...extra,
    })
  }

  async function postMessage({ threadId, text, workspace } = {}) {
    if (typeof threadId !== 'string' || !threadId.trim()) {
      throw new RuntimeError('bad_request', 'threadId fehlt')
    }
    const cleanText = normalizeMessageText(text)
    const ctx = writeContext(workspace)
    const thread = ctx.store.getThread(threadId.trim())
    if (!thread) throw new RuntimeError('thread_missing', `Thread fehlt: ${threadId}`)
    // Ein archivierter Thread ist Geschichte: er wird zuerst wiederhergestellt.
    if (thread.archivedAt) throw new RuntimeError('thread_archived', `Thread ist archiviert: ${thread.id}`)
    const history = historyForThread(ctx.store, thread.id, { limit: HISTORY_LIMIT })
    const userMessage = appendThreadMessage({
      store: ctx.store,
      eventLog: ctx.eventLog,
      threadId: thread.id,
      author: 'user',
      role: 'user',
      text: cleanText,
      now: clock(),
    })
    const job = ctx.store.createJob({
      id: nextJobId(),
      role: thread.role,
      goal: cleanText,
      now: clock(),
    })
    ctx.eventLog.append({ type: 'job.assigned', jobId: job.id, payload: { state: 'queued' } })
    if (thread.role === 'orchestrator') {
      await preparePlanningChain({ ctx, job, nextJobId, clock, runTurn: (entry, extra = {}) => turnFor(ctx, entry, extra) })
    }
    const claimed = ctx.store.claimJob(job.id)
    if (!claimed) {
      failJob(ctx, job.id, `Chat-Job nicht beanspruchbar: ${job.id}`, clock)
    } else {
      try {
        await turnFor(ctx, claimed, { history })
      } catch (error) {
        const stored = ctx.store.getJob(job.id)
        if (stored && stored.state === 'running') {
          failJob(ctx, job.id, error?.message || String(error), clock)
        }
      }
    }
    const finished = ctx.store.getJob(job.id)
    const reply = assistantReplyFor(finished)
    const assistantMessage = appendThreadMessage({
      store: ctx.store,
      eventLog: ctx.eventLog,
      threadId: thread.id,
      author: 'assistant',
      role: thread.role,
      text: reply.text,
      jobId: job.id,
      status: reply.status,
      now: clock(),
    })
    const delegatedJobs = await runDelegation(ctx, thread, finished)
    if (typeof evolutionFor === 'function' && finished?.id) {
      evolutionFor(ctx)?.afterTurn(finished, { jobId: finished.id, state: finished.state })
    }
    return {
      thread: ctx.store.getThread(thread.id),
      userMessage,
      assistantMessage,
      job: finished,
      delegatedJobs,
    }
  }

  // Ein delegiertes Kind inline ausfuehren und seine Antwort in den Thread
  // schreiben; jeder Job erscheint mit eigener ID und eigenem Status.
  async function runInlineChild(ctx, thread, jobId) {
    const claimed = ctx.store.claimJob(jobId)
    if (!claimed) {
      failJob(ctx, jobId, `Delegierter Job nicht beanspruchbar: ${jobId}`, clock)
    } else {
      try {
        await turnFor(ctx, claimed, { history: [] })
      } catch (error) {
        const stored = ctx.store.getJob(jobId)
        if (stored && stored.state === 'running') failJob(ctx, jobId, error?.message || String(error), clock)
      }
    }
    const finished = ctx.store.getJob(jobId)
    if (!finished) return null
    const childReply = assistantReplyFor(finished)
    appendThreadMessage({
      store: ctx.store, eventLog: ctx.eventLog, threadId: thread.id,
      author: 'assistant', role: finished.role, text: childReply.text,
      jobId: finished.id, status: childReply.status, now: clock(),
    })
    return finished
  }

  // Orchestrator-Delegation im Thread: Contract-Snapshot sichern, Kinder als
  // echte Jobs anlegen, beanspruchen und nacheinander ausfuehren. Jedes Kind
  // bekommt eine eigene Thread-Nachricht mit Job-ID, Status und Ergebnistext;
  // scheitert ein Gate an echten Protokollen, laeuft dieselbe Reparaturkette
  // wie in der Queue (Editor repariert, Gate prueft erneut).
  async function runDelegation(ctx, thread, parent) {
    const done = []
    const contract = parent?.result?.contract
    if (!parent || parent.role !== 'orchestrator' || !contract || typeof contract !== 'object' || !delegationAllowed(contract) || /\[(?:gate|review)-(?:reparatur|nachpruefung)\]/.test(String(parent.goal || ''))) return done
    if (Array.isArray(parent.result?.errors) && parent.result.errors.length) return done
    let snapshot = null
    try {
      snapshot = saveContractSnapshot({
        workspaceRoot: ctx.workspace?.root,
        job: parent,
        contract,
        source: { kind: 'thread', threadId: thread.id },
        now: clock(),
      })
    } catch {
      snapshot = null
    }
    const workspaceFiles = ctx.workspace && typeof ctx.workspace.readTree === 'function'
      ? Object.keys(ctx.workspace.readTree())
      : []
    const knownRoles = Array.isArray(settings?.knownRoles) && settings.knownRoles.length
      ? settings.knownRoles
      : listRoles(roles)
    // Nachrichten liegen im Store, nicht am Thread-Objekt: fruehere Jobs
    // desselben Threads speisen den Digest fuer die Delegationsplanung.
    const earlier = (typeof ctx.store.listMessages === 'function' ? ctx.store.listMessages(thread.id) : [])
      .filter((message) => message.jobId && message.jobId !== parent.id)
      .map((message) => ctx.store.getJob(message.jobId))
      .filter(Boolean)
      .map(jobDigest)
      .join('\n')
    const planned = planDelegation({
      contract,
      workspaceEmpty: workspaceFiles.length === 0,
      knownRoles,
      snapshotPath: snapshot?.path || '',
      parentGoal: parent.goal,
      prior: earlier,
    })
    let prior = ''
    for (const child of planned) {
      const goal = decorateDelegationGoal({ child, parentJob: parent, snapshotPath: snapshot?.path || '', prior })
      const created = ctx.store.createJob({
        id: nextJobId(), role: child.role, goal,
        stage: child.role === 'gate' ? 'final-gate' : null, now: clock(),
      })
      ctx.eventLog.append({
        type: 'job.assigned',
        jobId: created.id,
        payload: { state: 'queued', delegatedBy: parent.id },
      })
      let finishedChild = await runInlineChild(ctx, thread, created.id)
      if (!finishedChild) continue
      done.push(finishedChild)
      prior = `${prior}${jobDigest(finishedChild)}\n`.slice(-1800)
      for (let round = 0; round < 12; round += 1) {
        const repair = applyRepair({ ctx, job: finishedChild, newJobId: nextJobId, now: clock })
        const nextJob = repair.job || (repair.handled ? null : nextRepairStep({ ctx, job: finishedChild, newJobId: nextJobId, now: clock }))
        if (!nextJob) break
        const next = await runInlineChild(ctx, thread, nextJob.id)
        if (!next) break
        done.push(next)
        prior = `${prior}${jobDigest(next)}\n`.slice(-1800)
        finishedChild = next
      }
    }
    return done
  }

  // Archivieren und Wiederherstellen eines Threads; der Store setzt archived_at.
  function archiveThread({ threadId, archived = true, workspace } = {}) {
    if (typeof threadId !== 'string' || !threadId.trim()) {
      throw new RuntimeError('bad_request', 'threadId fehlt')
    }
    const ctx = writeContext(workspace)
    return ctx.store.archiveThread(threadId.trim(), { archived: archived !== false, now: clock() })
  }

  return { createThread, postMessage, archiveThread }
}
