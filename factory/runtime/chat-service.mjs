// Chat-Ablauf der Runtime: Thread anlegen, Nachricht persistieren, Job
// beanspruchen, Turn mit Historie ausfuehren und die Antwort als Nachricht
// zurueckfuehren. Jeder Schritt nutzt den echten Store und das Event-Log.
// Antwortet der Orchestrator mit einer Delegation, laufen die echten Kinder
// nacheinander und erscheinen mit ihrem eigenen Job-Status im Thread.
import { RuntimeError } from './errors.mjs'
import { listRoles, loadRolePrompt, runTurn } from './turn.mjs'
import { saveContractSnapshot } from './contract-snapshots.mjs'
import { decorateDelegationGoal, delegationAllowed, jobDigest, planDelegation } from './orchestrator.mjs'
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

  // Orchestrator-Delegation im Thread: Contract-Snapshot sichern, Kinder als
  // echte Jobs anlegen, beanspruchen und nacheinander ausfuehren. Jedes Kind
  // bekommt eine eigene Thread-Nachricht mit Job-ID, Status und Ergebnistext.
  async function runDelegation(ctx, thread, parent) {
    const done = []
    const contract = parent?.result?.contract
    if (!parent || parent.role !== 'orchestrator' || !contract || typeof contract !== 'object' || !delegationAllowed(contract)) return done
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
    const planned = planDelegation({
      contract,
      workspaceEmpty: workspaceFiles.length === 0,
      knownRoles,
      snapshotPath: snapshot?.path || '',
      parentGoal: parent.goal,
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
      const claimed = ctx.store.claimJob(created.id)
      if (!claimed) {
        failJob(ctx, created.id, `Delegierter Job nicht beanspruchbar: ${created.id}`, clock)
      } else {
        try {
          await turnFor(ctx, claimed, { history: [] })
        } catch (error) {
          const stored = ctx.store.getJob(created.id)
          if (stored && stored.state === 'running') failJob(ctx, created.id, error?.message || String(error), clock)
        }
      }
      const finishedChild = ctx.store.getJob(created.id)
      if (!finishedChild) continue
      done.push(finishedChild)
      const childReply = assistantReplyFor(finishedChild)
      appendThreadMessage({
        store: ctx.store,
        eventLog: ctx.eventLog,
        threadId: thread.id,
        author: 'assistant',
        role: finishedChild.role,
        text: childReply.text,
        jobId: finishedChild.id,
        status: childReply.status,
        now: clock(),
      })
      prior = `${prior}${jobDigest(finishedChild)}\n`.slice(-1800)
    }
    return done
  }

  return { createThread, postMessage }
}
