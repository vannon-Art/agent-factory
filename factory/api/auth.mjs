// Eine Auth-Wand vor allen /api-Routen. Loopback ist ohne Token frei, sobald
// ein Token gesetzt ist oder der Host exponiert bindet, gilt es fuer jede
// /api-Route — nur /api/health bleibt offen. Ein exponierter Host ohne Token
// startet gar nicht erst; ein Query-Token wird nie akzeptiert, weil es in
// Logs und Verlauf landen wuerde.
import { timingSafeEqual } from 'node:crypto'

export function isLoopbackHost(host) {
  if (typeof host !== 'string') return false
  const value = host.trim().toLowerCase().replace(/^\[|\]$/g, '')
  if (!value) return false
  if (value === 'localhost' || value === '::1' || value === '::ffff:127.0.0.1') return true
  return /^127(?:\.\d{1,3}){3}$/.test(value)
}

function pathnameOf(url) {
  const raw = String(url ?? '')
  const cut = raw.indexOf('?')
  const path = cut >= 0 ? raw.slice(0, cut) : raw
  return path || '/'
}

function headerValue(headers, wanted) {
  if (!headers || typeof headers !== 'object') return null
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== wanted) continue
    if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : null
    return typeof value === 'string' ? value : null
  }
  return null
}

function sameSecret(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string') return false
  const a = Buffer.from(given, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export function createAuthWall({ token = process.env.FACTORY_AUTH_TOKEN, host = '127.0.0.1' } = {}) {
  const expected = String(token ?? '').trim()
  const exposed = !isLoopbackHost(host)
  if (exposed && !expected) {
    throw new Error('Auth-Wand: exponierter Host braucht FACTORY_AUTH_TOKEN')
  }
  const required = Boolean(expected) || exposed
  return {
    required,
    exposed,
    authorize(req) {
      const path = pathnameOf(req?.url)
      const isApi = path === '/api' || path.startsWith('/api/')
      if (!isApi) return { ok: true }
      if (path === '/api/health') return { ok: true }
      if (!required) return { ok: true }
      const headers = req?.headers || {}
      let presented = null
      const authorization = headerValue(headers, 'authorization')
      if (typeof authorization === 'string') {
        const match = /^Bearer\s+(.+)$/i.exec(authorization)
        if (match) presented = match[1]
      }
      if (presented === null) presented = headerValue(headers, 'x-factory-token')
      if (presented !== null && sameSecret(presented, expected)) return { ok: true }
      return { ok: false, status: 401, error: 'nicht autorisiert', code: 'unauthorized' }
    },
  }
}
