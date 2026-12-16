// Debug-Routen fuer den eigenen Debug-Listener (factory/server/debug.mjs).
// Die Haupt-API behaelt ihre /api/debug-Route in system.mjs; hier lebt der
// gesteuerte Blick: Snapshot, History (Parser ueber DB), Live-Events
// (Recorder-Puffer, verzoegert) und die laufende Tracking-Konfiguration.
// Ohne FACTORY_DEBUG antwortet jede Route mit 404 — unsichtbar statt
// verlockend, gleiche Fehlerform wie die Haus-API.
import { timingSafeEqual } from 'node:crypto'
import { json, bodyOf, statusFor } from '../../lib/http.mjs'
import { isDebugEnabled, buildDebugReport } from '../../lib/debug-status.mjs'
import { serializeDebugConfig } from '../../lib/debug/config.mjs'
import { normalizeEvent } from '../../lib/debug/parser.mjs'
import { tail } from '../../lib/trace.mjs'
import { createBenchmarkRunner, parseIssueUrl } from '../../lib/debug/benchmark.mjs'

async function defaultFetchHistory() {
  // tail deckelt intern bei 2000 und liefert ASC aus dem juengsten Fenster.
  return tail(2000, 0)
}

// Whitelist statt Vollobjekt: context/result/key/usage/error bleiben in der
// DB — die Debug-Oberflaeche bekommt nur die Arbeitsfelder des Jobs.
const JOB_FIELDS = ['id', 'runId', 'role', 'task', 'model', 'provider', 'priority', 'sessionId', 'workspace', 'parentId', 'replacesJobId', 'missionId', 'revision', 'acceptance', 'jobKind', 'targetAgentKey', 'guildIdentityId', 'sourceJobId', 'skillOutjob', 'activatedSkills', 'threadId', 'state', 'status', 'exit', 'agentId', 'contract', 'contractError', 'resultPreview', 'trimmed', 'contextWindow', 'createdAt', 'startedAt', 'finishedAt']

function pickJob(job) {
  const safe = {}
  for (const field of JOB_FIELDS) if (job && field in job) safe[field] = job[field]
  return safe
}

// Fehlercode -> HTTP-Status kommt aus lib/http.mjs (statusFor). Ein eigener
// Mini-Mapping hier wuerde enqueue-Codes wie unknown_role/stale_revision/
// session_closed faelschlich als 500 melden.

// Schreibende Debug-Routen brauchen einen Beweis gegen fremde Browser:
// ein Simple-Request (text/plain, kein Preflight) kann JSON senden, aber
// keinen Custom-Header setzen. Deshalb: x-factory-debug: 1 Pflicht, und
// eine gesetzte Origin muss zur eigenen Host passen (kein Cross-Site).
// Ist ein Token konfiguriert, brauchen Requests ohne Origin (curl/lokale
// Prozesse) zusaetzlich das Token; die eigene Oberflaeche auf gleicher
// Origin kommt per Custom-Header + Same-Origin durch, ohne das Token zu
// kennen. Lesende Routen bleiben wie bisher tokenfrei auf Loopback.
function tokenMatches(req, expected) {
  const header = String(req.headers?.authorization || '')
  const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
  const direct = String(req.headers?.['x-factory-token'] || '').trim()
  const given = bearer || direct
  const a = Buffer.from(given)
  const b = Buffer.from(String(expected || ''))
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b)
}

function mutatingRejection(req, url, expectedToken) {
  const headers = req.headers || {}
  const custom = String(headers['x-factory-debug'] || '') === '1'
  const origin = String(headers.origin || '')
  const fetchSite = String(headers['sec-fetch-site'] || '').toLowerCase()
  let originOk = true
  if (origin) {
    try { originOk = new URL(origin).host === String(headers.host || url?.host || '') } catch { originOk = false }
  }
  if (fetchSite === 'cross-site' || !originOk) {
    return { status: 403, error: 'Origin nicht erlaubt', nextAction: 'Debug-Oberflaeche auf eigener Origin nutzen' }
  }
  if (expectedToken) {
    if (tokenMatches(req, expectedToken)) return null
    if (origin && custom && originOk) return null
    return { status: 401, error: 'Token fehlt oder ungueltig', nextAction: 'x-factory-token senden oder eigene Debug-Oberflaeche nutzen' }
  }
  if (!custom) {
    return { status: 403, error: 'Schreibende Debug-Route braucht x-factory-debug: 1', nextAction: 'Custom-Header x-factory-debug setzen (CSRF-Schutz)' }
  }
  return null
}

export function createDebugHandler({ recorder, getSnapshot, fetchHistory, benchmarkRunner, getJob, createJob, setJobTask, getSession, token = '' } = {}) {
  const runner = benchmarkRunner || createBenchmarkRunner()
  const auditLog = []
  function audit(action, fields = {}) {
    auditLog.push({ at: new Date().toISOString(), action, ...fields })
    if (auditLog.length > 100) auditLog.shift()
  }
  const enabled = () => (recorder ? Boolean(recorder.config?.enabled) : isDebugEnabled())

  return async function debugRoutes({ req, res, url, route }) {
    if (!route.startsWith('/api/debug/')) return false
    if (!enabled()) {
      json(res, 404, { error: 'Route unbekannt', code: 'not_found', route, nextAction: 'FACTORY_DEBUG=1 setzen' })
      return true
    }
    if (req.method === 'POST') {
      const rejection = mutatingRejection(req, url, String(token || '').trim())
      if (rejection) {
        audit('post.rejected', { route, status: rejection.status })
        json(res, rejection.status, { error: rejection.error, code: 'forbidden', route, nextAction: rejection.nextAction })
        return true
      }
    }

    if (route === '/api/debug/snapshot' && req.method === 'GET') {
      json(res, 200, getSnapshot ? getSnapshot() : buildDebugReport({}))
      return true
    }

    if (route === '/api/debug/config' && req.method === 'GET') {
      json(res, 200, { config: serializeDebugConfig(recorder?.config || {}) })
      return true
    }

    if (route === '/api/debug/config' && req.method === 'POST') {
      const body = await bodyOf(req).catch(() => null)
      if (!body || typeof body !== 'object') {
        json(res, 400, { error: 'JSON-Body fehlt', code: 'bad_request', route, nextAction: 'JSON mit track/flushMs/liveDelayMs senden' })
        return true
      }
      if (body.track !== undefined && !Array.isArray(body.track)) {
        json(res, 400, { error: 'track muss ein Array sein', code: 'bad_request', route, nextAction: 'track als Liste von Dimensionsnamen senden' })
        return true
      }
      if (recorder?.updateConfig) {
        recorder.updateConfig({
          track: body.track,
          flushMs: body.flushMs,
          liveDelayMs: body.liveDelayMs,
          bufferMax: body.bufferMax,
        })
      }
      json(res, 200, {
        config: serializeDebugConfig(recorder?.config || {}),
        persisted: false,
        note: 'Nur Laufzeit — die Konfiguration lebt in ENV/Launch, nicht in der DB',
      })
      return true
    }

    if (route === '/api/debug/history' && req.method === 'GET') {
      const jobId = url.searchParams.get('jobId') || null
      const rawLimit = Number(url.searchParams.get('limit') || 500)
      // Deckel wie in tail() (2000): angefragte 5000 waeren ohnehin gelogen.
      const limit = Number.isFinite(rawLimit) ? Math.min(2000, Math.max(1, Math.trunc(rawLimit))) : 500
      const rows = await (fetchHistory ? fetchHistory() : defaultFetchHistory())
      let runStartMs = null
      for (const row of rows || []) {
        const ts = Date.parse(row?.t || row?.at || '')
        if (Number.isFinite(ts) && (runStartMs === null || ts < runStartMs)) runStartMs = ts
      }
      let events = (rows || []).map((row) => normalizeEvent(row, { runStartMs }))
      if (jobId) events = events.filter((event) => event.jobId === jobId)
      // tail liefert ASC aus dem juengsten Fenster: das juengste Limit ist
      // das Ende, nicht der Anfang.
      json(res, 200, { events: events.slice(-limit), count: events.length })
      return true
    }

    if (route === '/api/debug/job' && req.method === 'GET') {
      const jobId = url.searchParams.get('id') || url.searchParams.get('jobId') || ''
      if (!jobId) {
        json(res, 400, { error: 'jobId fehlt', code: 'bad_request', route, nextAction: 'id als Query-Parameter senden' })
        return true
      }
      try {
        let job = null
        if (getJob) {
          job = await getJob(jobId)
        } else {
          const { get } = await import('../../lib/db.mjs')
          const { jobFromRow } = await import('../../lib/records.mjs')
          const row = get('SELECT * FROM jobs WHERE id = ?', jobId)
          job = row ? jobFromRow(row) : null
        }
        if (!job) {
          json(res, 404, { error: 'Job nicht gefunden', code: 'not_found', route, nextAction: 'jobId pruefen oder Verlauf laden' })
          return true
        }
        json(res, 200, { job: pickJob(job) })
      } catch (error) {
        json(res, statusFor(error), { error: 'Job nicht ladbar', code: error?.code || 'internal_error', route, detail: error.message })
      }
      return true
    }

    if (route === '/api/debug/job' && req.method === 'POST') {
      const body = await bodyOf(req).catch(() => null)
      const task = String(body?.task || '').trim()
      const role = String(body?.role || 'editor').trim().toLowerCase()
      const workspace = String(body?.workspace || '').trim()
      const model = String(body?.model || '').trim()
      const sessionId = String(body?.sessionId || body?.session_id || '').trim()
      const missionId = String(body?.missionId || body?.mission_id || '').trim()
      const revisionRaw = Number(body?.revision)
      const revision = Number.isInteger(revisionRaw) && revisionRaw > 0 ? revisionRaw : undefined
      const acceptance = String(body?.acceptance || '').trim()
      if (task.length < 3 || task.length > 8000) {
        json(res, 400, { error: 'task muss 3..8000 Zeichen haben', code: 'bad_request', route, nextAction: 'Aufgabe im Editor formulieren' })
        return true
      }
      if (!/^[a-z][a-z0-9-]*$/.test(role) || role.length > 64) {
        json(res, 400, { error: 'role ist ungueltig', code: 'bad_request', route, nextAction: 'Rollenname wie editor waehlen' })
        return true
      }
      try {
        // Session ist die Tuer-Pruefung (enqueue traut internen Aufrufern):
        // unbekannt -> 404, geschlossen/archiviert -> session_closed, und ein
        // expliziter Workspace muss zur Session-Bindung passen, statt still
        // ignoriert zu werden. Ohne Workspace gewinnt die Bindung.
        let effectiveWorkspace = workspace
        if (sessionId) {
          const sessionMod = await import('../../lib/session-repo.mjs')
          const session = getSession ? await getSession(sessionId) : sessionMod.getSession(sessionId)
          if (!session) throw Object.assign(new Error(`Session unbekannt: ${sessionId}`), { code: 'not_found' })
          if (session.state !== 'active') throw Object.assign(new Error('Session ist geschlossen oder archiviert'), { code: 'session_closed' })
          effectiveWorkspace = sessionMod.boundWorkspace(session, workspace)
        }
        let job = null
        if (createJob) {
          job = await createJob({ role, task, workspace: effectiveWorkspace, model: model || null, sessionId: sessionId || null, missionId: missionId || null, revision: revision ?? null, acceptance })
        } else {
          // Kanonischer Weg: enqueue() validiert Rolle/Mission/Shape, schreibt
          // transaktional inkl. Batch, tracet job.queued + routing.dispatch
          // und pumpt den Daemon an. Kein Direkt-Insert mehr.
          const { enqueue } = await import('../../lib/job-queue.mjs')
          const { createSession } = await import('../../lib/session-repo.mjs')
          const sid = sessionId || createSession({ name: `Debug ${role}`, project: 'debug', workspace: effectiveWorkspace }).id
          job = await enqueue({ role, task, workspace: effectiveWorkspace || undefined, model: model || undefined, sessionId: sid, missionId: missionId || undefined, revision, acceptance: acceptance || undefined })
        }
        audit('job.create', { jobId: job?.id || null, role })
        json(res, 201, { job: pickJob(job) })
      } catch (error) {
        audit('job.create_failed', { role, error: error.message || 'unbekannt' })
        json(res, statusFor(error), { error: error.message || 'Job nicht anlegbar', code: error?.code || 'internal_error', route })
      }
      return true
    }

    if (route === '/api/debug/job/task' && req.method === 'POST') {
      const body = await bodyOf(req).catch(() => null)
      const id = String(body?.id || body?.jobId || '').trim()
      const task = String(body?.task || '').trim()
      if (!id || task.length < 3 || task.length > 8000) {
        json(res, 400, { error: 'id und task (3..8000 Zeichen) sind Pflicht', code: 'bad_request', route, nextAction: 'Job laden, Task-Text aendern, dann speichern' })
        return true
      }
      try {
        let result
        if (setJobTask) {
          result = await setJobTask(id, task)
        } else {
          const mod = await import('../../lib/orchestrator/api/jobs.mjs')
          result = await mod.setJobTask(id, task)
        }
        audit('job.task.edit', { jobId: id })
        json(res, 200, { result })
      } catch (error) {
        audit('job.task.edit_failed', { jobId: id, error: error.message || 'unbekannt' })
        json(res, statusFor(error), { error: error.message || 'Task nicht speicherbar', code: error?.code || 'internal_error', route })
      }
      return true
    }

    if (route === '/api/debug/events' && req.method === 'GET') {
      const since = Math.max(0, Number(url.searchParams.get('since') || 0) || 0)
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      })
      let closed = false
      const write = (chunk) => { if (!closed) res.write(chunk) }
      write('retry: 3000\nevent: ready\ndata: {"ok":true,"schemaVersion":1}\n\n')
      if (recorder?.buffer) {
        for (const env of recorder.buffer.replaySince(since, 5000)) {
          write(`id: ${env.seq || 0}\ndata: ${JSON.stringify({ ...env, replay: true })}\n\n`)
        }
      }
      const unsubscribe = recorder?.subscribe
        ? recorder.subscribe((env) => write(`id: ${env.seq || 0}\ndata: ${JSON.stringify(env)}\n\n`))
        : () => {}
      const beat = setInterval(() => write('event: heartbeat\ndata: {}\n\n'), 15000)
      beat.unref?.()
      if (typeof res.on === 'function') {
        res.on('close', () => {
          closed = true
          clearInterval(beat)
          unsubscribe()
        })
      }
      return true
    }

    if (route === '/api/debug/stats' && req.method === 'GET') {
      json(res, 200, { stats: recorder?.stats ? recorder.stats() : null, audit: auditLog.slice(-20) })
      return true
    }

    if (route === '/api/debug/benchmark' && req.method === 'GET') {
      json(res, 200, { runs: runner.list() })
      return true
    }

    if (route === '/api/debug/benchmark' && req.method === 'POST') {
      const body = await bodyOf(req).catch(() => null)
      const issueUrl = body?.issueUrl || body?.url || ''
      if (!parseIssueUrl(issueUrl)) {
        json(res, 400, { error: 'Ungueltige Issue-URL', code: 'bad_request', route, nextAction: 'GitHub-Issue-Link pasten, z.B. https://github.com/vercel/ms/issues/284' })
        return true
      }
      const run = runner.start(issueUrl, { rerun: Boolean(body?.rerun) })
      if (!run) {
        json(res, 409, { error: 'Zu viele Benchmark-Laeufe aktiv', code: 'conflict', route, nextAction: 'Lauf beenden oder warten, bis ein Platz frei ist' })
        return true
      }
      json(res, 201, { run })
      return true
    }

    const benchMatch = route.match(/^\/api\/debug\/benchmark\/(.+)$/)
    if (benchMatch && req.method === 'GET') {
      const run = runner.get(decodeURIComponent(benchMatch[1]))
      if (!run) {
        json(res, 404, { error: 'Benchmark-Lauf nicht gefunden', code: 'not_found', route, nextAction: 'Lauf ueber POST /api/debug/benchmark starten' })
        return true
      }
      json(res, 200, { run })
      return true
    }

    json(res, 404, { error: 'Route unbekannt', code: 'not_found', route, nextAction: 'Route pruefen' })
    return true
  }
}
