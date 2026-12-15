// Debug-Routen fuer den eigenen Debug-Listener (factory/server/debug.mjs).
// Die Haupt-API behaelt ihre /api/debug-Route in system.mjs; hier lebt der
// gesteuerte Blick: Snapshot, History (Parser ueber DB), Live-Events
// (Recorder-Puffer, verzoegert) und die laufende Tracking-Konfiguration.
// Ohne FACTORY_DEBUG antwortet jede Route mit 404 — unsichtbar statt
// verlockend, gleiche Fehlerform wie die Haus-API.
import { json, bodyOf } from '../../lib/http.mjs'
import { isDebugEnabled, buildDebugReport } from '../../lib/debug-status.mjs'
import { serializeDebugConfig } from '../../lib/debug/config.mjs'
import { normalizeEvent } from '../../lib/debug/parser.mjs'
import { tail } from '../../lib/trace.mjs'

async function defaultFetchHistory() {
  return tail(2000, 0)
}

export function createDebugHandler({ recorder, getSnapshot, fetchHistory } = {}) {
  const enabled = () => (recorder ? Boolean(recorder.config?.enabled) : isDebugEnabled())

  return async function debugRoutes({ req, res, url, route }) {
    if (!route.startsWith('/api/debug/')) return false
    if (!enabled()) {
      json(res, 404, { error: 'Route unbekannt', code: 'not_found', route, nextAction: 'FACTORY_DEBUG=1 setzen' })
      return true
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
      const limit = Number.isFinite(rawLimit) ? Math.min(2000, Math.max(1, Math.trunc(rawLimit))) : 500
      const rows = await (fetchHistory ? fetchHistory() : defaultFetchHistory())
      const first = rows?.[0]
      const firstTs = Date.parse(first?.t || first?.at || '')
      const runStartMs = Number.isFinite(firstTs) ? firstTs : null
      let events = (rows || []).map((row) => normalizeEvent(row, { runStartMs }))
      if (jobId) events = events.filter((event) => event.jobId === jobId)
      json(res, 200, { events: events.slice(0, limit), count: events.length })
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

    json(res, 404, { error: 'Route unbekannt', code: 'not_found', route, nextAction: 'Route pruefen' })
    return true
  }
}
