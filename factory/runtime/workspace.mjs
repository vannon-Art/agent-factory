// Workspace-Zugriff fuer Werkzeuge und Lieferung: ein Wurzelverzeichnis,
// Textbaeume als Schnappschuss, Lese- und Schreibschutz aus dem Kern.
// Geheimnisse (`.env`, `keys.env`, `factory/secrets`) tauchen nie im Baum
// oder im Modellkontext auf. Symlinks und Junctions duerfen den Workspace
// weder beim Lesen noch beim Schreiben verlassen.
import fs from 'node:fs'
import path from 'node:path'
import { PathError, isProtectedRead, resolveWorkspacePath } from '../core/paths.mjs'

const SKIP_PARTS = new Set(['.git', 'node_modules', '.freebuff', 'ui-dist'])
const SKIP_PREFIXES = ['factory/data/', 'factory/state/', 'factory/secrets/', '.factory/']
const MAX_FILES = 500
const MAX_BYTES = 256 * 1024

function isIgnored(rel) {
  const parts = rel.split('/')
  if (parts.some((part) => SKIP_PARTS.has(part))) return true
  if (SKIP_PREFIXES.some((prefix) => rel.startsWith(prefix))) return true
  if (rel === 'factory/data' || rel === 'factory/state' || rel === 'factory/secrets' || rel === '.factory') return true
  return isProtectedRead(rel)
}

function isInside(base, target) {
  const rel = path.relative(base, target)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

// Naechster existierender Vorfahr, damit auch noch nicht angelegte Pfade
// geprueft werden koennen, ohne den Baum zu beruehren.
function nearestExisting(target) {
  let dir = target
  while (!fs.existsSync(dir)) {
    const up = path.dirname(dir)
    if (up === dir) return null
    dir = up
  }
  return dir
}

function realRootOf(absRoot) {
  const existing = nearestExisting(absRoot)
  if (!existing) return absRoot
  const real = fs.realpathSync(existing)
  const rest = path.relative(existing, absRoot)
  return rest ? path.join(real, rest) : real
}

// Prueft den naechsten existierenden Vorfahren des Ziels und (optional) das
// Ziel selbst gegen den echten Wurzelpfad. Ein Zwischenverzeichnis als
// Junction oder ein Symlink-Ziel nach aussen faellt hier auf.
function assertRealInside(absRoot, target, rel, { checkTarget = true } = {}) {
  const realRoot = realRootOf(absRoot)
  const ancestor = nearestExisting(path.dirname(target))
  if (ancestor && !isInside(realRoot, fs.realpathSync(ancestor))) {
    throw new PathError('path_escape', `Pfad verlaesst den Workspace ueber Symlink: ${rel}`)
  }
  if (checkTarget && fs.existsSync(target) && !isInside(realRoot, fs.realpathSync(target))) {
    throw new PathError('path_escape', `Pfad verlaesst den Workspace ueber Symlink: ${rel}`)
  }
}

function collectFiles(root) {
  const out = []
  const visit = (dir, base) => {
    if (out.length >= MAX_FILES) return
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch (error) {
      return
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    for (const entry of entries) {
      if (out.length >= MAX_FILES) return
      if (entry.isSymbolicLink()) continue
      const rel = base ? `${base}/${entry.name}` : entry.name
      if (isIgnored(rel)) continue
      const abs = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        visit(abs, rel)
        continue
      }
      if (!entry.isFile()) continue
      try {
        const stat = fs.statSync(abs)
        if (stat.size > MAX_BYTES) continue
        const buffer = fs.readFileSync(abs)
        if (buffer.includes(0)) continue
        out.push([rel, buffer.toString('utf8')])
      } catch (error) {
        continue
      }
    }
  }
  visit(root, '')
  return out
}

export function createWorkspace({ root } = {}) {
  if (typeof root !== 'string' || !root.trim()) throw new Error('Workspace-Root fehlt')
  const absRoot = path.resolve(root)
  const absolute = (rel) => path.join(absRoot, ...String(rel).split('/'))

  function readTree() {
    if (!fs.existsSync(absRoot)) return {}
    return Object.fromEntries(collectFiles(absRoot))
  }

  function read(rel) {
    const clean = resolveWorkspacePath(absRoot, rel)
    const target = absolute(clean)
    assertRealInside(absRoot, target, clean)
    return fs.readFileSync(target, 'utf8')
  }

  function write(rel, content) {
    const clean = resolveWorkspacePath(absRoot, rel, { write: true })
    if (typeof content !== 'string') throw new Error('Inhalt muss Text sein')
    const target = absolute(clean)
    if (fs.existsSync(target) && fs.lstatSync(target).isSymbolicLink()) {
      throw new Error(`Symlink ist schreibgeschuetzt: ${clean}`)
    }
    // Vor mkdir pruefen: ein Zwischenverzeichnis als Junction nach aussen
    // wuerde sonst beim Anlegen der Ordner schon ausserhalb schreiben.
    assertRealInside(absRoot, target, clean, { checkTarget: false })
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, content, 'utf8')
    return clean
  }

  return {
    root: absRoot,
    readTree,
    read,
    write,
    list: () => Object.keys(readTree()),
  }
}
