// Pfadwaechter fuer Workspace-Zugriffe: rein lexikalisch, plattformunabhaengig.
// Jeder Pfad wird relativ zum Workspace-Root normalisiert; Ausbrueche ueber
// `..`, absolute Pfade sowie Lese- und Schreibzugriffe auf Geheimnisse sind
// verboten. Die Pruefung ist bewusst ohne Dateisystem — Symlinks prueft der
// Aufrufer.

export class PathError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'PathError'
    this.code = code
  }
}

const isText = (value) => typeof value === 'string' && value.trim().length > 0

// Geschuetzte Pfade sind weder lesbar noch schreibbar: Historie, Hooks,
// Umgebungs- und Schluesseldateien sowie der Secrets-Ordner. Das Leseverbot
// haelt Geheimnisse aus dem Modellkontext, das Schreibverbot schuetzt sie.
export function isProtectedRead(relPath) {
  if (!isText(relPath)) return false
  // Case-insensitiv vergleichen: auf Windows zeigt jedes Dateisystem .ENV wie .env.
  const parts = String(relPath).replace(/\\/g, '/').split('/').filter(Boolean).map((part) => part.toLowerCase())
  if (!parts.length) return false
  if (parts.includes('.git') || parts.includes('.githooks')) return true
  const base = parts[parts.length - 1]
  if (base === '.env' || base.startsWith('.env.')) return true
  if (base === 'keys.env') return true
  if (parts[0] === 'factory' && parts[1] === 'secrets') return true
  return false
}

export function isProtectedWrite(relPath) {
  return isProtectedRead(relPath)
}

function normalizeRelative(rawPath) {
  if (!isText(rawPath)) throw new PathError('path_invalid', 'Pfad fehlt oder ist kein String')
  if (rawPath.includes('\0')) throw new PathError('path_invalid', 'Pfad enthaelt ein Nullbyte')
  const value = rawPath.trim().replace(/\\/g, '/')
  if (value.startsWith('/') || /^[A-Za-z]:\//.test(value)) {
    throw new PathError('path_absolute', `absoluter Pfad ist verboten: ${rawPath}`)
  }
  const stack = []
  for (const part of value.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') {
      if (!stack.length) throw new PathError('path_escape', `Pfad verlaesst den Workspace: ${rawPath}`)
      stack.pop()
      continue
    }
    stack.push(part)
  }
  if (!stack.length) throw new PathError('path_invalid', `Pfad ist leer: ${JSON.stringify(rawPath)}`)
  return stack.join('/')
}

// Liefert den normalisierten relativen POSIX-Pfad innerhalb des Workspace.
// Geschuetzte Pfade werden beim Lesen und Schreiben abgewiesen.
export function resolveWorkspacePath(root, rawPath, { write = false } = {}) {
  if (!isText(root)) throw new PathError('path_invalid', 'Workspace-Root fehlt')
  const rel = normalizeRelative(rawPath)
  if (write && isProtectedWrite(rel)) {
    throw new PathError('path_protected_write', `Pfad ist schreibgeschuetzt: ${rel}`)
  }
  if (!write && isProtectedRead(rel)) {
    throw new PathError('path_protected_read', `Pfad ist lesegeschuetzt: ${rel}`)
  }
  return rel
}

export function assertWritable(relPath) {
  const rel = normalizeRelative(relPath)
  if (isProtectedWrite(rel)) {
    throw new PathError('path_protected_write', `Pfad ist schreibgeschuetzt: ${rel}`)
  }
  return rel
}
