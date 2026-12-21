// Routen der Factory-API. Jede Antwort ist JSON { ... } oder { error, code };
// Jobs werden validiert, bevor sie in die Runtime gehen, und jede Liste kommt
// direkt aus Store, Event-Log oder Skill-Engine — nichts wird erfunden.
import { HttpError, sendJson, readJsonBody, requireMethod, requestUrl } from './http.mjs'
import { openSse, parseAfter } from './sse.mjs'
import { missionErrorToHttp, missionView, missionsView, parseMissionInput } from './missions.mjs'
import { handleThreads, threadsView } from './threads.mjs'
import { agentsOf, decodeSegment, deliverablesOf, jobInput, runtimeErrorToHttp, withApplied } from './route-helpers.mjs'
import { handleWorkspaces, hasWorkspaceRouter, parseBodyWorkspace, resolveWorkspaceContext, tagWorkspace, workspaceParam } from './workspaces.mjs'
import { handleEvolution } from './evolution.mjs'
import { handleHub } from './hub.mjs'
import { handleEffort } from './effort.mjs'
import { handleContracts } from './contracts.mjs'
import { buildGraph } from '../core/graph.mjs'
import { projectGraph } from '../core/projection.mjs'
import { handlePool } from './pool.mjs'

export function createRoutes({ runtime, autoTick = true, now = Date.now, openFolder, github, guard } = {}) {
  if (!runtime || !runtime.store || !runtime.eventLog || !runtime.skillEngine) {
    throw new Error('createRoutes: runtime mit store, eventLog und skillEngine fehlt')
  }
  if (!guard || typeof guard.check !== 'function') throw new Error('createRoutes: Request-Guard fehlt')
  const { skillEngine } = runtime
  const multi = hasWorkspaceRouter(runtime)
  const ctxFor = (workspaceId) => resolveWorkspaceContext(runtime, workspaceId)
  const tag = (items, id) => tagWorkspace(items, id, multi)

  function graphFor(ctx) {
    const jobs = ctx.store.listJobs()
    const rawThreads = typeof ctx.store.listThreads === 'function' ? ctx.store.listThreads() : []
    const threads = threadsView(rawThreads, (threadId) => ctx.store.listMessages(threadId))
    const events = ctx.eventLog.list({ after: 0 })
    return projectGraph(buildGraph({
      jobs, missions: ctx.store.listMissions(), threads, deliverables: deliverablesOf(jobs),
    }), { jobs, events })
  }

  function scheduleTick() {
    if (!autoTick) return
    queueMicrotask(() => {
      Promise.resolve()
        .then(() => runtime.tick())
        .catch((error) => {
          // Der HTTP-Aufruf ist schon beantwortet; ein Hintergrundfehler darf
          // den Server nicht toeten, wird aber sichtbar gemeldet.
          console.error(`Hintergrund-Tick fehlgeschlagen: ${error?.message || error}`)
        })
    })
  }

  async function handleJob(req, res, url, id, sub) {
    const queryWs = workspaceParam(url)
    if (sub === 'deliverable') {
      requireMethod(req, ['GET'])
      const ctx = ctxFor(queryWs)
      const job = ctx.store.getJob(decodeSegment(id))
      if (!job) throw new HttpError(404, 'Job nicht gefunden', 'not_found')
      if (!job.deliverable) throw new HttpError(404, 'Keine Lieferung fuer diesen Job', 'not_found')
      sendJson(res, 200, withApplied(job.deliverable))
      return
    }
    if (sub !== undefined) throw new HttpError(404, 'nicht gefunden', 'not_found')
    if (id === undefined) {
      const method = requireMethod(req, ['GET', 'POST'])
      if (method === 'GET') {
        const ctx = ctxFor(queryWs)
        sendJson(res, 200, { jobs: tag(ctx.store.listJobs(), ctx.id) })
        return
      }
      const body = await readJsonBody(req)
      const input = jobInput(body)
      const bodyWs = parseBodyWorkspace(body.workspace)
      const wsId = bodyWs ?? queryWs
      const target = ctxFor(wsId)
      let job
      try {
        job = runtime.submitJob(wsId === undefined ? input : { ...input, workspace: target.id })
      } catch (error) {
        throw runtimeErrorToHttp(error)
      }
      scheduleTick()
      sendJson(res, 201, { job: tag(job, target.id) })
      return
    }
    requireMethod(req, ['GET'])
    const ctx = ctxFor(queryWs)
    const job = ctx.store.getJob(decodeSegment(id))
    if (!job) throw new HttpError(404, 'Job nicht gefunden', 'not_found')
    sendJson(res, 200, { job: tag(job, ctx.id) })
  }

  async function handleMissions(req, res, url, id) {
    const queryWs = workspaceParam(url)
    if (id !== undefined) {
      requireMethod(req, ['GET'])
      const ctx = ctxFor(queryWs)
      const mission = ctx.store.getMission(decodeSegment(id))
      if (!mission) throw new HttpError(404, 'Mission nicht gefunden', 'mission_missing')
      sendJson(res, 200, { mission: tag(missionView(mission, ctx.store.listJobs()), ctx.id) })
      return
    }
    const method = requireMethod(req, ['GET', 'POST'])
    if (method === 'GET') {
      const ctx = ctxFor(queryWs)
      sendJson(res, 200, { missions: tag(missionsView(ctx.store.listMissions(), ctx.store.listJobs()), ctx.id) })
      return
    }
    const input = parseMissionInput(await readJsonBody(req))
    const wsId = input.workspace ?? queryWs
    const target = ctxFor(wsId)
    let submitted
    try {
      submitted = runtime.submitMission(wsId === undefined ? { goal: input.goal } : { goal: input.goal, workspace: target.id })
    } catch (error) {
      throw missionErrorToHttp(error) || runtimeErrorToHttp(error)
    }
    scheduleTick()
    const view = missionView(submitted.mission, target.store.listJobs())
    sendJson(res, 201, { mission: tag(view, target.id) })
  }

  async function route(req, res, url) {
    const parts = url.pathname.split('/').filter(Boolean)
    if (parts[0] !== 'api') {
      sendJson(res, 404, { error: 'nicht gefunden', code: 'not_found' })
      return
    }
    const [, resource, id, sub, extra] = parts
    if (resource === 'health' && parts.length === 2) {
      requireMethod(req, ['GET'])
      sendJson(res, 200, { ok: true, at: now() })
      return
    }
    if (resource === 'workspaces' && parts.length >= 2 && parts.length <= 4) {
      await handleWorkspaces(req, res, {
        runtime, url,
        id: parts.length >= 3 ? decodeSegment(id) : undefined,
        sub: parts.length === 4 ? sub : undefined,
        ...(openFolder ? { openFolder } : {}),
        ...(github ? { github } : {}),
      })
      return
    }
    if (resource === 'snapshot' && parts.length === 2) {
      requireMethod(req, ['GET'])
      const ctx = ctxFor(workspaceParam(url))
      const rawJobs = ctx.store.listJobs()
      const jobs = tag(rawJobs, ctx.id)
      const rawThreads = typeof ctx.store.listThreads === 'function' ? ctx.store.listThreads() : []
      const threads = threadsView(rawThreads, (threadId) => ctx.store.listMessages(threadId))
      const rawMissions = ctx.store.listMissions()
      const projected = graphFor(ctx)
      const body = {
        lastSeq: ctx.eventLog.lastSeq(),
        jobs,
        missions: tag(missionsView(rawMissions, rawJobs), ctx.id),
        threads: tag(threads, ctx.id),
        deliverables: deliverablesOf(jobs),
        graph: projected, projection: projected.projection,
        progression: ctx.store.listSkillProgress(),
        effort: typeof runtime.effortConfig === 'function' ? runtime.effortConfig({ workspace: ctx.id }) : null,
        apply: { ready: Boolean(runtime.applyStatus?.({ workspace: ctx.id })?.ready) },
        retryEvents: ctx.eventLog.list({ after: 0 }).filter((event) => event.type === 'job.assigned' && event.payload?.retry === true),
      }
      if (multi) body.workspace = ctx.id
      sendJson(res, 200, body)
      return
    }
    if (resource === 'graph') {
      if (parts.length !== 2) throw new HttpError(404, 'nicht gefunden', 'not_found')
      requireMethod(req, ['GET'])
      const ctx = ctxFor(workspaceParam(url))
      const graph = graphFor(ctx)
      sendJson(res, 200, { graph, projection: graph.projection })
      return
    }
    if (resource === 'jobs' && parts.length >= 2 && parts.length <= 4) {
      await handleJob(req, res, url, id, parts.length === 4 ? sub : undefined)
      return
    }
    if (resource === 'missions' && parts.length >= 2) {
      if (parts.length > 3) throw new HttpError(404, 'nicht gefunden', 'not_found')
      await handleMissions(req, res, url, id)
      return
    }
    if (resource === 'threads' && parts.length >= 2 && parts.length <= 4) {
      await handleThreads(req, res, {
        runtime, url,
        id: parts.length >= 3 ? id : undefined,
        sub: parts.length === 4 ? sub : undefined,
        ctxFor, tag, scheduleTick,
      })
      return
    }
    if (resource === 'deliverables' && parts.length === 2) {
      requireMethod(req, ['GET'])
      const ctx = ctxFor(workspaceParam(url))
      sendJson(res, 200, { deliverables: deliverablesOf(ctx.store.listJobs()) })
      return
    }
    if (resource === 'deliverables' && parts.length === 4 && sub === 'apply') {
      requireMethod(req, ['POST'])
      const deliveryId = decodeSegment(id)
      try {
        const result = await runtime.applyDeliverable(deliveryId, workspaceParam(url) !== undefined ? { workspace: ctxFor(workspaceParam(url)).id } : {})
        sendJson(res, 200, {
          applied: result?.applied ?? null,
          removed: result?.removed ?? [],
          target: result?.target ?? null,
          appliedAt: result?.appliedAt ?? null,
        })
      } catch (error) {
        if (error?.code === 'deliverable_missing') {
          throw new HttpError(404, 'Lieferung nicht gefunden', 'deliverable_missing')
        }
        throw new HttpError(409, String(error?.message || 'Anwenden fehlgeschlagen'), String(error?.code || 'apply_failed'))
      }
      return
    }
    if (resource === 'skills' && parts.length === 2) {
      requireMethod(req, ['GET'])
      sendJson(res, 200, { skills: skillEngine.list() })
      return
    }
    if (resource === 'agents' && parts.length === 2) {
      requireMethod(req, ['GET'])
      const ctx = ctxFor(workspaceParam(url))
      sendJson(res, 200, { agents: agentsOf(ctx.store.listSkillProgress()) })
      return
    }
    if (resource === 'events' && parts.length === 2) {
      requireMethod(req, ['GET'])
      const ctx = ctxFor(workspaceParam(url))
      const after = parseAfter(url.searchParams.get('after'))
      sendJson(res, 200, { events: ctx.eventLog.list({ after }), lastSeq: ctx.eventLog.lastSeq() })
      return
    }
    if (resource === 'events' && parts.length === 3 && id === 'stream') {
      requireMethod(req, ['GET'])
      const ctx = ctxFor(workspaceParam(url))
      const after = parseAfter(url.searchParams.get('after'))
      openSse({ req, res, eventLog: ctx.eventLog, after })
      return
    }
    if (resource === 'evolution' && parts.length >= 2 && parts.length <= 4) {
      await handleEvolution({ req, res, url, runtime, ctxFor, id, sub })
      return
    }
    if (resource === 'hub' && parts.length >= 2 && parts.length <= 3) {
      await handleHub({ req, res, url, runtime, ctxFor, id: parts.length === 3 ? id : undefined })
      return
    }
    if (resource === 'effort' && parts.length >= 2 && parts.length <= 4) {
      await handleEffort({ req, res, url, runtime, ctxFor, id, sub })
      return
    }
    if (resource === 'contracts' && parts.length >= 2 && parts.length <= 3) {
      await handleContracts({ req, res, url, runtime, ctxFor, rawId: parts.length === 3 ? id : undefined })
      return
    }
    if (resource === 'pool' && parts.length === 2) {
      handlePool({ req, res, runtime, store: ctxFor(workspaceParam(url)).store })
      return
    }
    if (extra !== undefined && resource !== undefined) throw new HttpError(404, 'nicht gefunden', 'not_found')
    throw new HttpError(404, 'nicht gefunden', 'not_found')
  }

  return {
    async handle(req, res) {
      try {
        const url = requestUrl(req)
        const verdict = guard.check(req, url.pathname)
        if (!verdict.ok) {
          sendJson(res, verdict.status, { error: verdict.error, code: verdict.code })
          return
        }
        await route(req, res, url)
      } catch (error) {
        if (res.headersSent) {
          res.end()
          return
        }
        if (error instanceof HttpError) {
          const headers = {}
          if (error.allow) headers.allow = error.allow
          sendJson(res, error.status, { error: error.message, code: error.code }, headers)
          return
        }
        sendJson(res, 500, { error: 'interner Fehler', code: 'internal_error' })
      }
    },
  }
}
