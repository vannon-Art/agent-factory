// Chat-Ablauf der Runtime: Thread anlegen, Nachricht persistieren, Job
// beanspruchen, Turn mit Historie ausfuehren und die Antwort als Nachricht
// zurueckfuehren. Jeder Schritt nutzt den echten Store und das Event-Log.
import { RuntimeError } from './errors.mjs'
import { loadRolePrompt, runTurn } from './turn.mjs'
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
    const evolution = typeof evolutionFor === 'function' ? evolutionFor(ctx) : null
    if (!claimed) {
      failJob(ctx, job.id, `Chat-Job nicht beanspruchbar: ${job.id}`, clock)
    } else {
      try {
        const effort = typeof effortFor === 'function' ? effortFor({ store: ctx.store, job: claimed }) : null
        await runTurn({
          job: claimed,
          settings,
          store: ctx.store,
          eventLog: ctx.eventLog,
          workspace: ctx.workspace,
          skillEngine: skills,
          llm: client,
          rolesDir: roles,
          now: clock,
          history,
          evolution,
          keyPool,
          effort,
        })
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
    if (typeof evolutionFor === 'function' && finished?.id) {
      evolutionFor(ctx)?.afterTurn(finished, { jobId: finished.id, state: finished.state })
    }
    return {
      thread: ctx.store.getThread(thread.id),
      userMessage,
      assistantMessage,
      job: finished,
    }
  }

  return { createThread, postMessage }
}
