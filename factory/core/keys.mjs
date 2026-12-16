// Eine Keys-Datei fuer alle Anbieter. Kein Sonderweg je Provider, kein Cache:
// jede Abfrage liest frisch, damit eine rotierte Datei ohne Neustart wirkt.
// Nach aussen gehen nur Metadaten (Name, Quelle, Anzahl), niemals Werte.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const DEFAULT_KEYS_FILE = 'factory/keys.env'
// Ist die Standarddatei nicht da, zaehlt die eine Keys-Datei im Projektroot.
export const ROOT_ENV_FILE = '.env'
export const KEYS_FILE_ENV = 'FACTORY_KEYS_FILE'
const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/
const ENV_KEY_LIKE = /(^|_)(API_KEY|API_KEYS|TOKEN|KEYS?)$/

export class KeysError extends Error {
  constructor(message, { file = null, line = null } = {}) {
    super(message)
    this.name = 'KeysError'
    this.file = file
    this.line = line
  }
}

export function resolveKeyName(name) {
  if (typeof name !== 'string' || !NAME_RE.test(name)) {
    throw new KeysError('ungueltiger Schluesselname')
  }
  return name
}

export function keysFilePath({ env = process.env, root = ROOT } = {}) {
  const configured = String(env[KEYS_FILE_ENV] ?? '').trim()
  if (configured) return path.isAbsolute(configured) ? path.normalize(configured) : path.resolve(root, configured)
  const primary = path.join(root, DEFAULT_KEYS_FILE)
  if (fs.existsSync(primary)) return primary
  const rootEnv = path.join(root, ROOT_ENV_FILE)
  if (fs.existsSync(rootEnv)) return rootEnv
  return primary
}

// Unquoted Werte duerfen eine Komma-Liste sein (NVIDIA_API_KEYS=nv1,nv2).
// Quoted Werte bleiben ein einzelner Wert, damit Kommas im Key erlaubt sind.
function splitList(value) {
  return String(value ?? '').split(',').map((part) => part.trim()).filter(Boolean)
}

function decodeValue(raw, file, line) {
  const text = raw.trim()
  if (!text) return []
  const first = text[0]
  if (first === '"' || first === "'") {
    if (text.length < 2 || text[text.length - 1] !== first) {
      throw new KeysError(`Keys-Datei ${file}, Zeile ${line}: Anfuehrungszeichen nicht geschlossen`, { file, line })
    }
    const inner = text.slice(1, -1)
    return inner ? [inner] : []
  }
  return splitList(text)
}

export function parseKeys(text, { file = 'keys.env' } = {}) {
  const entries = Object.create(null)
  const lines = String(text ?? '').split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    const line = index + 1
    let body = lines[index].trim()
    if (!body || body.startsWith('#')) continue
    body = body.replace(/^export\s+/, '')
    const eq = body.indexOf('=')
    if (eq < 0) {
      throw new KeysError(`Keys-Datei ${file}, Zeile ${line}: erwartet NAME=wert`, { file, line })
    }
    const name = body.slice(0, eq).trim()
    if (!NAME_RE.test(name)) {
      throw new KeysError(`Keys-Datei ${file}, Zeile ${line}: ungueltiger Name`, { file, line })
    }
    const values = decodeValue(body.slice(eq + 1), file, line)
    if (values.length === 0) continue
    if (!(name in entries)) entries[name] = []
    entries[name].push(...values)
  }
  return entries
}

export function readKeysFile(file) {
  let text
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch (error) {
    if (error && error.code === 'ENOENT') return Object.create(null)
    throw new KeysError(`Keys-Datei ${file} nicht lesbar (${error?.code || 'Fehler'})`, { file })
  }
  return parseKeys(text, { file })
}

function resolvePath({ file, env, root }) {
  if (!file) return keysFilePath({ env, root })
  return path.isAbsolute(file) ? path.normalize(file) : path.resolve(root, file)
}

// Prozess-Env schlaegt die Datei: ist der Name dort gesetzt, gilt nur der
// Prozesswert. Sonst zaehlen alle Werte aus der Datei in Reihenfolge.
export function getKeyValues(name, { env = process.env, root = ROOT, file } = {}) {
  const key = resolveKeyName(name)
  const fromEnv = splitList(env[key])
  if (fromEnv.length > 0) return fromEnv
  const entries = readKeysFile(resolvePath({ file, env, root }))
  return Object.prototype.hasOwnProperty.call(entries, key) ? entries[key].slice() : []
}

function collectNames(entries, env, requested) {
  const wanted = new Set(Object.keys(entries))
  if (Array.isArray(requested)) {
    for (const name of requested) if (NAME_RE.test(String(name))) wanted.add(String(name))
  }
  for (const name of Object.keys(env)) {
    if (ENV_KEY_LIKE.test(name) && splitList(env[name]).length > 0) wanted.add(name)
  }
  return [...wanted].sort()
}

export function keyMeta({ env = process.env, root = ROOT, file, names } = {}) {
  const resolved = resolvePath({ file, env, root })
  const entries = readKeysFile(resolved)
  const list = collectNames(entries, env, names).map((name) => {
    const fileCount = Object.prototype.hasOwnProperty.call(entries, name) ? entries[name].length : 0
    const envCount = splitList(env[name]).length
    return { name, count: envCount > 0 ? envCount : fileCount, sources: { env: envCount, file: fileCount } }
  })
  return { file: resolved, exists: fs.existsSync(resolved), names: list }
}
