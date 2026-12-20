// Eine Auth-Wand vor allen /api-Routen. Loopback ist ohne Token frei, sobald
// ein Token gesetzt ist oder der Host exponiert bindet, gilt es fuer jede
// /api-Route — nur /api/health bleibt offen. Ein exponierter Host ohne Token
// startet gar nicht erst; ein Query-Token wird nie akzeptiert, weil es in
// Logs und Verlauf landen wuerde. Die Wand liefert den Aufrufer: operator,
// local-owner (Loopback ohne Operator-Token) oder approver-token, das nur auf
// der Approval-Route zur Registry-Pruefung durchgelassen wird.
import { timingSafeEqual } from 'node:crypto'
import { isIP } from 'node:net'

export function isLoopbackHost(host) {
  if (typeof host !== 'string') return false
  const value = host.trim().toLowerCase().replace(/^\[|\]$/g, '')
  if (!value) return false
  if (value === 'localhost' || value === '::1' || value === '::ffff:127.0.0.1') return true
  return isIP(value) === 4 && value.startsWith('127.')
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

function presentedToken(headers) {
  const authorization = headerValue(headers, 'authorization')
  if (typeof authorization === 'string') {
    const match = /^Bearer\s+(.+)$/i.exec(authorization)
    if (match) return match[1]
  }
  return headerValue(headers, 'x-factory-token')
}

function sameSecret(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string') return false
  const a = Buffer.from(given, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export function isApprovalPath(path, method) {
  if (String(method || '').toUpperCase() !== 'POST') return false
  return /^\/api\/workspaces\/[^/]+\/github\/pull-requests\/[^/]+\/approval$/.test(path)
}

export function createAuthWall({ token = process.env.FACTORY_AUTH_TOKEN, host = '127.0.0.1' } = {}) {
  const expected = String(token ?? '').trim()
  const exposed = !isLoopbackHost(host)
  if (exposed && !expected) {
    throw new Error('Auth-Wand: exponierter Host braucht FACTORY_AUTH_TOKEN')
  }
  const required = Boolean(expected) || exposed
  const denied = { ok: false, status: 401, error: 'nicht autorisiert', code: 'unauthorized' }
  return {
    required,
    exposed,
    authorize(req) {
      const path = pathnameOf(req?.url)
      const isApi = path === '/api' || path.startsWith('/api/')
      if (!isApi || path === '/api/health') return { ok: true, principal: { kind: 'public' } }
      const presented = presentedToken(req?.headers || {})
      if (presented !== null && expected && sameSecret(presented, expected)) {
        return { ok: true, principal: { kind: 'operator' } }
      }
      if (isApprovalPath(path, req?.method) && presented !== null) {
        return { ok: true, principal: { kind: 'approver-token', token: presented } }
      }
      if (!required) return { ok: true, principal: { kind: 'local-owner' } }
      return { ...denied }
    },
  }
}
