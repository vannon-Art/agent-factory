// Kleine HTTP-Helfer der API: einheitliche JSON-Antworten, Fehlerform
// { error, code } und ein begrenzter JSON-Body. Kein stilles Schlucken:
// zu grosse oder kaputte Bodies werden benannt abgelehnt.

export const JSON_LIMIT = 1024 * 1024

export class HttpError extends Error {
  constructor(status, error, code, { allow = null } = {}) {
    super(error)
    this.name = 'HttpError'
    this.status = status
    this.code = code
    this.allow = allow
  }
}

export function sendJson(res, status, body, headers = {}) {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    ...headers,
  })
  res.end(text)
}

export function sendError(res, status, error, code, extra = {}) {
  const headers = {}
  if (extra.allow) headers.Allow = extra.allow
  sendJson(res, status, { error, code }, headers)
}

export function requestUrl(req) {
  try {
    return new URL(req.url || '/', 'http://factory.local')
  } catch {
    throw new HttpError(400, 'URL ungueltig', 'bad_request')
  }
}

// Liest einen JSON-Objekt-Body bis zur Grenze. Zu grosse Bodies werden
// abgelehnt, nicht abgeschnitten und nicht in den Speicher gezogen.
export function readJsonBody(req, { limit = JSON_LIMIT } = {}) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers?.['content-length'])
    if (Number.isFinite(declared) && declared > limit) {
      req.resume()
      reject(new HttpError(413, 'Anfrage zu gross', 'payload_too_large'))
      return
    }
    const chunks = []
    let size = 0
    let failed = false
    const fail = (error) => {
      if (failed) return
      failed = true
      reject(error)
    }
    req.on('data', (chunk) => {
      if (failed) return
      size += chunk.length
      if (size > limit) {
        req.resume()
        fail(new HttpError(413, 'Anfrage zu gross', 'payload_too_large'))
        return
      }
      chunks.push(chunk)
    })
    req.on('error', () => fail(new HttpError(400, 'Anfrage nicht lesbar', 'bad_request')))
    req.on('end', () => {
      if (failed) return
      const text = Buffer.concat(chunks).toString('utf8').trim()
      if (!text) {
        fail(new HttpError(400, 'Body fehlt', 'bad_request'))
        return
      }
      let parsed
      try {
        parsed = JSON.parse(text)
      } catch {
        fail(new HttpError(400, 'kein gueltiges JSON', 'bad_request'))
        return
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        fail(new HttpError(400, 'JSON-Objekt erwartet', 'bad_request'))
        return
      }
      resolve(parsed)
    })
  })
}

export function requireMethod(req, allowed) {
  const method = String(req.method || 'GET').toUpperCase()
  if (!allowed.includes(method)) {
    throw new HttpError(405, 'Methode nicht erlaubt', 'method_not_allowed', { allow: allowed.join(', ') })
  }
  return method
}
