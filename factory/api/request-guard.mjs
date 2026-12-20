// D10-Guards vor dem API-Dispatch: Host, Origin und Content-Type. Der Guard
// kennt den tatsaechlich gebundenen Port erst nach listen(); server.mjs setzt
// ihn ueber setBound(), bevor Anfragen bedient werden. Allowlists kommen aus
// FACTORY_ALLOWED_HOSTS / FACTORY_ALLOWED_ORIGINS und werden beim Start streng
// geprueft, damit eine kaputte Konfiguration nicht still zu weit offen steht.
import { isIP } from 'node:net'
import { isLoopbackHost } from './auth.mjs'

const METHODS_WITH_BODY = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
const HOST_RE = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/
const ORIGIN_RE = /^(https?):\/\/(\[[0-9a-f:.]+\]|[^/:?#@\s]+)(?::(\d{1,5}))?$/

const failure = (status, error, code) => ({ ok: false, status, error, code })

function headerValue(headers, wanted) {
  if (!headers || typeof headers !== 'object') return null
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== wanted) continue
    if (Array.isArray(value)) return value.length === 1 && typeof value[0] === 'string' ? value[0] : ''
    return typeof value === 'string' ? value : ''
  }
  return null
}

function pathnameOf(url) {
  const raw = String(url ?? '')
  const cut = raw.indexOf('?')
  const path = cut >= 0 ? raw.slice(0, cut) : raw
  return path || '/'
}

function parsePort(value) {
  if (typeof value !== 'string' || !/^\d{1,5}$/.test(value)) return null
  const port = Number(value)
  return port >= 1 && port <= 65535 ? port : null
}

function validHostname(host) {
  if (isIP(host) === 4) return true
  if (/^[0-9.]+$/.test(host)) return false
  if (!host || host.length > 253 || !HOST_RE.test(host) || host.includes('..')) return false
  return host.split('.').every((label) => label.length <= 63 && !label.startsWith('-') && !label.endsWith('-'))
}

// Host-Header und Allowlist-Eintraege: hostname oder hostname:port, IPv6 in
// eckigen Klammern. Unbracketed IPv6 ist im Host-Header ungueltig.
function parseHostSpec(raw) {
  if (typeof raw !== 'string') return null
  const text = raw.trim().toLowerCase()
  if (!text || text.length > 260) return null
  if (text.startsWith('[')) {
    const match = /^\[([0-9a-f:.]+)\](?::(\d{1,5}))?$/.exec(text)
    if (!match || isIP(match[1]) !== 6) return null
    if (match[2] !== undefined && parsePort(match[2]) === null) return null
    return { host: match[1], port: match[2] === undefined ? null : parsePort(match[2]) }
  }
  const match = /^([^:]+)(?::(\d{1,5}))?$/.exec(text)
  if (!match || !validHostname(match[1])) return null
  if (match[2] !== undefined && parsePort(match[2]) === null) return null
  return { host: match[1], port: match[2] === undefined ? null : parsePort(match[2]) }
}

function parseBindHost(raw) {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim().toLowerCase()
  if (trimmed.startsWith('[') !== trimmed.endsWith(']')) return null
  const text = trimmed.replace(/^\[|\]$/g, '')
  if (!text || text.includes('/') || text.includes('@') || (text.includes(':') && isIP(text) !== 6)) return null
  return isIP(text) || validHostname(text) ? text : null
}

function normalizeOrigin(raw) {
  if (typeof raw !== 'string') return null
  const text = raw.trim().toLowerCase()
  if (!text || text === 'null') return null
  const match = ORIGIN_RE.exec(text)
  if (!match) return null
  const scheme = match[1]
  const parsedHost = parseHostSpec(match[2])
  if (!parsedHost || parsedHost.port !== null) return null
  let port = scheme === 'https' ? 443 : 80
  if (match[3] !== undefined) {
    port = parsePort(match[3])
    if (port === null) return null
  }
  const host = parsedHost.host
  const shown = host.includes(':') ? `[${host}]` : host
  const defaultPort = scheme === 'https' ? 443 : 80
  return { scheme, host, port, normalized: `${scheme}://${shown}${port === defaultPort ? '' : `:${port}`}` }
}

function listParts(value, name) {
  if (value === undefined || value === null) return []
  if (Array.isArray(value)) return value.map((entry) => String(entry).trim()).filter(Boolean)
  if (typeof value !== 'string') throw new Error(`Request-Guard: ${name} muss Text oder Liste sein`)
  return value.split(',').map((entry) => entry.trim()).filter(Boolean)
}

function parseAllowedHosts(value) {
  return listParts(value, 'FACTORY_ALLOWED_HOSTS').map((raw) => {
    const parsed = parseHostSpec(raw)
    if (!parsed) throw new Error(`Request-Guard: ungueltiger Host in FACTORY_ALLOWED_HOSTS: ${raw}`)
    return parsed
  })
}

function parseAllowedOrigins(value) {
  const origins = new Set()
  for (const raw of listParts(value, 'FACTORY_ALLOWED_ORIGINS')) {
    const parsed = normalizeOrigin(raw)
    if (!parsed) throw new Error(`Request-Guard: ungueltiger Origin in FACTORY_ALLOWED_ORIGINS: ${raw}`)
    origins.add(parsed.normalized)
  }
  return origins
}

export function isJsonContentType(value) {
  if (typeof value !== 'string') return false
  return value.split(';')[0].trim().toLowerCase() === 'application/json'
}

function hasRequestBody(req) {
  const headers = req?.headers || {}
  const length = headerValue(headers, 'content-length')
  if (length !== null) {
    const trimmed = length.trim()
    if (!/^\d+$/.test(trimmed)) return true
    if (Number(trimmed) > 0) return true
  }
  const encoding = headerValue(headers, 'transfer-encoding')
  return encoding !== null && encoding.trim() !== '' && encoding.trim().toLowerCase() !== 'identity'
}

function contentTypeFailure(req) {
  const contentType = headerValue(req?.headers, 'content-type')
  const method = String(req?.method || 'GET').toUpperCase()
  const message = 'Content-Type muss application/json sein'
  if (hasRequestBody(req)) return isJsonContentType(contentType) ? null : failure(415, message, 'unsupported_media_type')
  if (METHODS_WITH_BODY.has(method) && contentType !== null && contentType.trim() !== '' && !isJsonContentType(contentType)) {
    return failure(415, message, 'unsupported_media_type')
  }
  return null
}

const isWildcard = (host) => host === '0.0.0.0' || host === '::' || host === '0:0:0:0:0:0:0:0'

export function createRequestGuard({
  bindHost = '127.0.0.1',
  allowedHosts = '',
  allowedOrigins = '',
} = {}) {
  const configuredBind = parseBindHost(bindHost)
  if (!configuredBind) throw new Error('Request-Guard: ungueltiger Bind-Host')
  const hosts = parseAllowedHosts(allowedHosts)
  const origins = parseAllowedOrigins(allowedOrigins)
  let boundHost = configuredBind
  let boundPort = null

  function hostAllowed(hostname, rawPort) {
    if (isLoopbackHost(hostname)) return true
    const effectivePort = rawPort ?? 80
    if (!isWildcard(boundHost) && hostname === boundHost) {
      return boundPort !== null && effectivePort === boundPort
    }
    return hosts.some((rule) => rule.host === hostname && (rule.port === null || rule.port === effectivePort))
  }

  function originAllowed(raw) {
    const parsed = normalizeOrigin(raw)
    if (!parsed || boundPort === null || parsed.port !== boundPort) return false
    return hostAllowed(parsed.host, parsed.port)
  }

  return {
    get boundHost() {
      return boundHost
    },
    get boundPort() {
      return boundPort
    },
    setBound({ host = boundHost, port } = {}) {
      const nextHost = parseBindHost(host)
      if (!nextHost) throw new Error('Request-Guard: ungueltiger Bind-Host')
      if (port !== undefined && port !== null) {
        const nextPort = Number(port)
        if (!Number.isInteger(nextPort) || nextPort < 1 || nextPort > 65535) throw new Error('Request-Guard: ungueltiger Port')
        boundPort = nextPort
      }
      boundHost = nextHost
    },
    check(req, pathname) {
      const path = typeof pathname === 'string' ? pathname : pathnameOf(req?.url)
      if (path !== '/api' && !path.startsWith('/api/')) return { ok: true }
      if (path === '/api/health') return { ok: true }
      if (boundPort === null) return failure(403, 'Guard nicht gebunden', 'invalid_host')
      const hostRaw = headerValue(req?.headers, 'host')
      const host = parseHostSpec(hostRaw)
      if (!host || !hostAllowed(host.host, host.port)) {
        return failure(403, 'Host nicht erlaubt', 'invalid_host')
      }
      const originRaw = headerValue(req?.headers, 'origin')
      if (originRaw !== null) {
        if (originRaw.trim().toLowerCase() === 'null') return failure(403, 'Origin nicht erlaubt', 'forbidden_origin')
        const parsedOrigin = normalizeOrigin(originRaw)
        if (!parsedOrigin) return failure(403, 'Origin nicht erlaubt', 'forbidden_origin')
        const explicit = origins.has(parsedOrigin.normalized)
        if (!explicit && !originAllowed(originRaw)) return failure(403, 'Origin nicht erlaubt', 'forbidden_origin')
      }
      const typeError = contentTypeFailure(req)
      if (typeError) return typeError
      return { ok: true }
    },
  }
}
