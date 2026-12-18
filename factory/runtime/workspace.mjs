// Workspace-Zugriff fuer Werkzeuge und Lieferung: ein Wurzelverzeichnis,
// Textbaeume als Schnappschuss, Schreibschutz aus dem Kern. Geheimnisse
// (`.env`, `keys.env`, `factory/secrets`) tauchen nie im Baum auf.
import fs from 'node:fs'
import path from 'node:path'
import { isProtectedWrite, resolveWorkspacePath } from '../core/paths.mjs'

const SKIP_PARTS = new Set(['.git', 'node_modules', '.freebuff', 'ui-dist'])
const SKIP_PREFIXES = ['factory/data/', 'factory/state/', 'factory/secrets/', '.factory/']
const MAX_FILES = 500
const MAX_BYTES = 256 * 1024

function isIgnored(rel) {
  const parts = rel.split('/')
  if (parts.some((part) => SKIP_PARTS.has(part))) return true
  if (SKIP_PREFIXES.some((prefix) => rel.startsWith(prefix))) return true
  if (rel === 'factory/data' || rel === 'factory/state' || rel === 'factory/secrets' || rel === '.factory') return true
  return isProtectedWrite(rel)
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
    return fs.readFileSync(absolute(clean), 'utf8')
  }

  function write(rel, content) {
    const clean = resolveWorkspacePath(absRoot, rel, { write: true })
    if (typeof content !== 'string') throw new Error('Inhalt muss Text sein')
    const target = absolute(clean)
    if (fs.existsSync(target) && fs.lstatSync(target).isSymbolicLink()) {
      throw new Error(`Symlink ist schreibgeschuetzt: ${clean}`)
    }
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
