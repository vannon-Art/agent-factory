// Routen der Factory-API. Jede Antwort ist JSON { ... } oder { error, code };
// Jobs werden validiert, bevor sie in die Runtime gehen, und jede Liste kommt
// direkt aus Store, Event-Log oder Skill-Engine — nichts wird erfunden.
import { HttpError, sendJson, readJsonBody, requireMethod, requestUrl } from './http.mjs'
import { openSse, parseAfter } from './sse.mjs'
import { roleLevelForXp } from '../skills/progression.mjs'
import { missionErrorToHttp, missionView, missionsView, parseMissionInput } from './missions.mjs'

function withApplied(deliverable) {
  return {
    ...deliverable,
    applied: Boolean(deliverable.applied),
    appliedAt: deliverable.appliedAt ?? null,
    appliedTo: deliverable.appliedTo ?? null,
  }
}

function deliverablesOf(jobs) {
  return jobs
    .filter((job) => job && job.deliverable)
    .map((job) => ({ ...withApplied(job.deliverable), jobId: job.id }))
}

function agentsOf(rows) {
  const roles = new Map()
  for (const row of rows) {
    if (!roles.has(row.role)) roles.set(row.role, { role: row.role, xp: 0, skills: [] })
    const entry = roles.get(row.role)
    entry.xp += row.xp
    entry.skills.push({ skillId: row.skillId, xp: row.xp, level: row.level })
  }
  return [...roles.values()]
    .map((entry) => ({
      ...entry,
      level: roleLevelForXp(entry.xp),
      skills: entry.skills.sort((a, b) => (a.skillId < b.skillId ? -1 : a.skillId > b.skillId ? 1 : 0)),
    }))
    .sort((a, b) => (a.role < b.role ? -1 : a.role > b.role ? 1 : 0))
}

function jobInput(body) {
  const role = typeof body.role === 'string' ? body.role.trim() : ''
  const goal = typeof body.goal === 'string' ? body.goal.trim() : ''
  if (!role) throw new HttpError(400, 'role fehlt', 'bad_request')
  if (!goal) throw new HttpError(400, 'goal fehlt', 'bad_request')
  const input = { role, goal }
  for (const field of ['missionId', 'stage']) {
    if (body[field] === undefined) continue
    if (typeof body[field] !== 'string' || !body[field].trim()) {
      throw new HttpError(400, `${field} muss ein nicht-leerer Text sein`, 'bad_request')
    }
    input[field] = body[field].trim()
  }
  return input
}

function decodeSegment(raw) {
  try {
    return decodeURIComponent(raw)
  } catch {
    throw new HttpError(400, 'Pfad ungueltig', 'bad_request')
  }
}

function runtimeErrorToHttp(error) {
  const code = String(error?.code || '')
  if (code === 'unknown_role' || code === 'bad_request' || code === 'unknown_stage') {
    return new HttpError(400, String(error?.message || code), code)
  }
  return error
}

export function createRoutes({ runtime, autoTick = true, now = Date.now } = {}) {
  if (!runtime || !runtime.store || !runtime.eventLog || !runtime.skillEngine) {
    throw new Error('createRoutes: runtime mit store, eventLog und skillEngine fehlt')
  }
  const { store, eventLog, skillEngine } = runtime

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
    if (sub === 'deliverable') {
      requireMethod(req, ['GET'])
      const job = store.getJob(decodeSegment(id))
      if (!job) throw new HttpError(404, 'Job nicht gefunden', 'not_found')
      if (!job.deliverable) throw new HttpError(404, 'Keine Lieferung fuer diesen Job', 'not_found')
      sendJson(res, 200, withApplied(job.deliverable))
      return
    }
    if (sub !== undefined) throw new HttpError(404, 'nicht gefunden', 'not_found')
    if (id === undefined) {
      const method = requireMethod(req, ['GET', 'POST'])
      if (method === 'GET') {
        sendJson(res, 200, { jobs: store.listJobs() })
        return
      }
      const input = jobInput(await readJsonBody(req))
      let job
      try {
        job = runtime.submitJob(input)
      } catch (error) {
        throw runtimeErrorToHttp(error)
      }
      scheduleTick()
      sendJson(res, 201, { job })
      return
    }
    requireMethod(req, ['GET'])
    const job = store.getJob(decodeSegment(id))
    if (!job) throw new HttpError(404, 'Job nicht gefunden', 'not_found')
    sendJson(res, 200, { job })
  }

  async function handleMissions(req, res, id) {
    if (id !== undefined) {
      requireMethod(req, ['GET'])
      const mission = store.getMission(decodeSegment(id))
      if (!mission) throw new HttpError(404, 'Mission nicht gefunden', 'mission_missing')
      sendJson(res, 200, { mission: missionView(mission, store.listJobs()) })
      return
    }
    const method = requireMethod(req, ['GET', 'POST'])
    if (method === 'GET') {
      sendJson(res, 200, { missions: missionsView(store.listMissions(), store.listJobs()) })
      return
    }
    const input = parseMissionInput(await readJsonBody(req))
    let submitted
    try {
      submitted = runtime.submitMission(input)
    } catch (error) {
      throw missionErrorToHttp(error) || runtimeErrorToHttp(error)
    }
    scheduleTick()
    sendJson(res, 201, { mission: missionView(submitted.mission, store.listJobs()) })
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
    if (resource === 'snapshot' && parts.length === 2) {
      requireMethod(req, ['GET'])
      const jobs = store.listJobs()
      sendJson(res, 200, {
        lastSeq: eventLog.lastSeq(),
        jobs,
        missions: missionsView(store.listMissions(), jobs),
        deliverables: deliverablesOf(jobs),
        progression: store.listSkillProgress(),
        apply: { ready: Boolean(runtime.applyStatus?.()?.ready) },
      })
      return
    }
    if (resource === 'jobs' && parts.length >= 2 && parts.length <= 4) {
      await handleJob(req, res, url, id, parts.length === 4 ? sub : undefined)
      return
    }
    if (resource === 'missions' && parts.length >= 2) {
      if (parts.length > 3) throw new HttpError(404, 'nicht gefunden', 'not_found')
      await handleMissions(req, res, id)
      return
    }
    if (resource === 'deliverables' && parts.length === 2) {
      requireMethod(req, ['GET'])
      sendJson(res, 200, { deliverables: deliverablesOf(store.listJobs()) })
      return
    }
    if (resource === 'deliverables' && parts.length === 4 && sub === 'apply') {
      requireMethod(req, ['POST'])
      const deliveryId = decodeSegment(id)
      try {
        const result = await runtime.applyDeliverable(deliveryId)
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
      sendJson(res, 200, { agents: agentsOf(store.listSkillProgress()) })
      return
    }
    if (resource === 'events' && parts.length === 2) {
      requireMethod(req, ['GET'])
      const after = parseAfter(url.searchParams.get('after'))
      sendJson(res, 200, { events: eventLog.list({ after }), lastSeq: eventLog.lastSeq() })
      return
    }
    if (resource === 'events' && parts.length === 3 && id === 'stream') {
      requireMethod(req, ['GET'])
      const after = parseAfter(url.searchParams.get('after'))
      openSse({ req, res, eventLog, after })
      return
    }
    if (extra !== undefined && resource !== undefined) throw new HttpError(404, 'nicht gefunden', 'not_found')
    throw new HttpError(404, 'nicht gefunden', 'not_found')
  }

  return {
    async handle(req, res) {
      try {
        const url = requestUrl(req)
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
