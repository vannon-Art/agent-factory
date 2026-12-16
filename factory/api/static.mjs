// Statische Auslieferung der gebauten UI aus factory/ui-dist. Nur Dateien
// innerhalb des Ordners, kein Verzeichnislisting, kein Pfadausbruch — ein
// Request nach /../../etc/passwd endet als 404 und nie als Datei.
import fs from 'node:fs'
import path from 'node:path'
import { sendError, HttpError } from './http.mjs'

const CONTENT_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
})

function decodePath(raw) {
  try {
    return decodeURIComponent(raw)
  } catch {
    throw new HttpError(400, 'Pfad ungueltig', 'bad_request')
  }
}

function resolveTarget(root, pathname) {
  const clean = pathname === '/' ? '/index.html' : pathname
  if (clean.includes('\0') || clean.includes('\\')) return null
  const parts = clean.split('/')
  if (parts.some((part) => part === '..')) return null
  const target = path.resolve(root, `.${clean}`)
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) return null
  return target
}

export function createStaticHandler({ staticDir } = {}) {
  if (typeof staticDir !== 'string' || !staticDir.trim()) {
    throw new Error('createStaticHandler: staticDir fehlt')
  }
  const root = path.resolve(staticDir)
  return function serveStatic(req, res, pathname) {
    const method = String(req.method || 'GET').toUpperCase()
    if (method !== 'GET' && method !== 'HEAD') {
      sendError(res, 405, 'Methode nicht erlaubt', 'method_not_allowed', { allow: 'GET, HEAD' })
      return
    }
    const target = resolveTarget(root, decodePath(pathname || '/'))
    if (!target) {
      sendError(res, 404, 'nicht gefunden', 'not_found')
      return
    }
    let stat
    try {
      stat = fs.statSync(target)
    } catch {
      sendError(res, 404, 'nicht gefunden', 'not_found')
      return
    }
    if (!stat.isFile()) {
      sendError(res, 404, 'nicht gefunden', 'not_found')
      return
    }
    let data
    try {
      data = fs.readFileSync(target)
    } catch {
      sendError(res, 500, 'Datei nicht lesbar', 'internal_error')
      return
    }
    const type = CONTENT_TYPES[path.extname(target).toLowerCase()] || 'application/octet-stream'
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': data.length,
      'Cache-Control': path.extname(target) === '.html' ? 'no-cache' : 'public, max-age=60',
      'X-Content-Type-Options': 'nosniff',
    })
    if (method === 'HEAD') res.end()
    else res.end(data)
  }
}
