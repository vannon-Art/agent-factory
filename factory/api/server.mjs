// HTTP-Server der Factory: erst die Auth-Wand, dann /api-Routen oder die
// gebaute UI aus factory/ui-dist. Der Request-Guard entsteht hier mit den
// Allowlists und bekommt nach listen() den tatsaechlich gebundenen Port;
// createRoutes prueft ihn vor dem Dispatch. Ein Fehler in einer Route wird
// als JSON beantwortet; der Server bleibt stehen.
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRoutes } from './routes.mjs'
import { createStaticHandler } from './static.mjs'
import { createRequestGuard } from './request-guard.mjs'
import { sendError } from './http.mjs'

const DEFAULT_STATIC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'ui-dist')

function urlHost(host, port) {
  const shown = String(host || '127.0.0.1')
  const wrapped = shown.includes(':') && !shown.startsWith('[') ? `[${shown}]` : shown
  return `http://${wrapped}:${port}`
}

export function createApiServer({
  runtime,
  auth,
  staticDir = DEFAULT_STATIC_DIR,
  autoTick = true,
  now = Date.now,
  openFolder,
  github,
  allowedHosts = '',
  allowedOrigins = '',
  guard,
} = {}) {
  if (!runtime) throw new Error('createApiServer: runtime fehlt')
  if (!auth || typeof auth.authorize !== 'function') throw new Error('createApiServer: auth fehlt')
  const requestGuard = guard || createRequestGuard({ allowedHosts, allowedOrigins })
  if (typeof requestGuard.check !== 'function' || typeof requestGuard.setBound !== 'function') {
    throw new Error('createApiServer: Request-Guard ungueltig')
  }
  const routes = createRoutes({ runtime, autoTick, now, guard: requestGuard, ...(openFolder ? { openFolder } : {}), ...(github ? { github } : {}) })
  const serveStatic = createStaticHandler({ staticDir })
  let server = null
  let boundUrl = null

  const handler = (req, res) => {
    const pathname = String(req.url || '/').split('?')[0]
    const decision = auth.authorize(req)
    if (!decision.ok) {
      req.resume()
      sendError(res, decision.status, decision.error, decision.code)
      return
    }
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      routes.handle(req, res)
      return
    }
    try {
      serveStatic(req, res, pathname)
    } catch {
      sendError(res, 400, 'Anfrage ungueltig', 'bad_request')
    }
  }

  return {
    get url() {
      return boundUrl
    },
    get server() {
      return server
    },
    get guard() {
      return requestGuard
    },
    start({ port = 0, host = '127.0.0.1' } = {}) {
      if (server) return Promise.reject(new Error('Server laeuft bereits'))
      return new Promise((resolve, reject) => {
        const candidate = http.createServer(handler)
        const onError = (error) => {
          candidate.removeListener('listening', onListening)
          reject(error)
        }
        const onListening = () => {
          candidate.removeListener('error', onError)
          server = candidate
          const address = candidate.address()
          const actualPort = typeof address === 'object' && address ? address.port : port
          requestGuard.setBound({ host, port: actualPort })
          boundUrl = urlHost(host, actualPort)
          resolve({ url: boundUrl, port: actualPort, host })
        }
        candidate.once('error', onError)
        candidate.once('listening', onListening)
        candidate.listen(port, host)
      })
    },
    close() {
      if (!server) return Promise.resolve()
      const current = server
      server = null
      boundUrl = null
      return new Promise((resolve) => {
        current.close(() => resolve())
        current.closeAllConnections?.()
      })
    },
  }
}
