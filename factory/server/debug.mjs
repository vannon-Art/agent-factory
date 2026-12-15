// Zweiter Listener desselben Daemon-Prozesses, nur fuer die
// Developer-Oberflaeche: startet ausschliesslich mit aktiver
// Debug-Option (FACTORY_DEBUG=1), lauscht sonst gar nicht. Der
// Live-Bus und die Event-DB sind Prozess-Inventar — ein separater
// Prozess braeuchte IPC oder DB-Polling fuer denselben Strom.
import http from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import { json } from '../lib/http.mjs'
import { isDebugEnabled } from '../lib/debug-status.mjs'
import { createDebugHandler } from './routes/debug.mjs'
import { createBenchmarkRunner } from '../lib/debug/benchmark.mjs'
import { DEBUG_PAGE } from './debug-page.mjs'

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])

export function resolveDebugPort(env = process.env, mainPort) {
  const explicit = Number(env?.FACTORY_DEBUG_PORT)
  if (Number.isInteger(explicit) && explicit >= 1 && explicit <= 65535) return explicit
  const base = Number(mainPort)
  if (!Number.isInteger(base) || base < 1 || base > 65535) return 7718
  return base + 1 > 65535 ? base - 1 : base + 1
}

function tokenOk(req, token) {
  const header = String(req.headers?.authorization || '')
  const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
  const direct = String(req.headers?.['x-factory-token'] || '').trim()
  const given = bearer || direct
  const a = Buffer.from(given)
  const b = Buffer.from(String(token || ''))
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b)
}

export async function startDebugServer({
  recorder, getSnapshot, fetchHistory,
  port, host = '127.0.0.1', token = '', env = process.env,
  startIssueJob, loadJob,
} = {}) {
  const enabled = recorder ? Boolean(recorder.config?.enabled) : isDebugEnabled(env)
  if (!enabled) return null
  const loopback = LOOPBACK_HOSTS.has(String(host).toLowerCase())
  const effectiveToken = String(token || env?.FACTORY_TOKEN || '').trim()
  if (!loopback && !effectiveToken) {
    throw new Error('factory debug: exponierte Bindung ohne FACTORY_TOKEN verweigert')
  }
  // Benchmark-Runner mit Starter verdrahten: Gegebene Issues ohne
  // vorregistrierten Lauf werden zu echten Factory-Jobs, statt als
  // "unsupported" abgelehnt zu werden. Ohne Starter (Standalone-Tests)
  // bleibt der Runner beim ehrlichen unsupported.
  const benchmarkRunner = startIssueJob ? createBenchmarkRunner({ startIssueJob, loadJob }) : undefined
  const handler = createDebugHandler({ recorder, getSnapshot, fetchHistory, token: effectiveToken, benchmarkRunner })
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${host}:${port || 0}`)
      const route = url.pathname
      if (!loopback && !tokenOk(req, effectiveToken)) {
        json(res, 401, { error: 'Token fehlt oder ungueltig', code: 'forbidden', route, nextAction: 'x-factory-token senden' })
        return
      }
      if (route === '/' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end(DEBUG_PAGE)
        return
      }
      if (await handler({ req, res, url, route })) return
      json(res, 404, { error: 'Route unbekannt', code: 'not_found', route, nextAction: 'Route pruefen' })
    } catch {
      try { json(res, 500, { error: 'Interner Fehler', code: 'internal_error' }) } catch { /* Antwort schon halb gesendet */ }
    }
  })
  await new Promise((resolve, reject) => {
    const onError = (error) => reject(error)
    server.once('error', onError)
    server.listen(port || 0, host, () => {
      server.off('error', onError)
      resolve()
    })
  })
  const actual = server.address()?.port || port || 0
  return {
    server,
    host,
    port: actual,
    // SSE-Verbindungen der Debug-Seite halten close() sonst offen und
    // blockieren den Daemon-Shutdown. Erst schliessen, dann alle Sockets
    // beenden, damit der Close-Callback sicher kommt.
    close: () => new Promise((resolve) => {
      try {
        server.close(() => resolve())
        server.closeAllConnections?.()
      } catch {
        resolve()
      }
    }),
  }
}
