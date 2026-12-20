// Eine Keys-Datei fuer alle Anbieter. Kein Sonderweg je Provider, kein Cache:
// jede Abfrage liest frisch, damit eine rotierte Datei ohne Neustart wirkt.
// Nach aussen gehen nur Metadaten (Name, Quelle, Anzahl), niemals Werte.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveFactoryHome } from './factory-home.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const DEFAULT_KEYS_FILE = 'factory/keys.env'
// Weitere uebliche Fundorte: <FACTORY_HOME>/keys.env und <FACTORY_HOME>/.env
// (ohne Override .factory/keys.env und .factory/.env), factory/keys.env,
// factory/.env und .env im Projektroot.
export const FACTORY_ENV_FILE = 'factory/.env'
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
  const layout = resolveFactoryHome({ root, env })
  if (fs.existsSync(layout.keysFile)) return layout.keysFile
  const homeEnv = path.join(layout.home, '.env')
  if (fs.existsSync(homeEnv)) return homeEnv
  const primary = path.join(root, DEFAULT_KEYS_FILE)
  if (fs.existsSync(primary)) return primary
  const factoryEnv = path.join(root, FACTORY_ENV_FILE)
  if (fs.existsSync(factoryEnv)) return factoryEnv
  const rootEnv = path.join(root, ROOT_ENV_FILE)
  if (fs.existsSync(rootEnv)) return rootEnv
  return primary
}

// Unquoted Werte duerfen eine Komma-Liste sein (NVIDIA_API_KEYS=nv1,nv2).
// Quoted Werte bleiben ein einzelner Wert, damit Kommas im Key erlaubt sind.
function splitList(value) {
  return String(value ?? '').split(',').map((part) => part.trim()).filter(Boolean)
}

// Logische Zeilen: BOM weg, CRLF tolerieren, Fortsetzung mit Backslash am
// Zeilenende anhaengen (Kommentarzeilen werden nicht fortgesetzt). Die
// Zeilennummer bleibt die Startzeile fuer klare Fehlermeldungen.
function logicalLines(text) {
  const raw = String(text ?? '').replace(/^\uFEFF/, '').split(/\r?\n/)
  const out = []
  for (let index = 0; index < raw.length; index += 1) {
    const line = index + 1
    let body = raw[index]
    let guard = 0
    while (!body.trim().startsWith('#') && /\\$/.test(body) && index + 1 < raw.length && guard < 100) {
      body = body.slice(0, -1) + raw[index + 1].trim()
      index += 1
      guard += 1
    }
    out.push({ line, body })
  }
  return out
}

function decodeValue(raw, file, line) {
  const text = raw.trim()
  if (!text) return []
  const first = text[0]
  if (first === '"' || first === "'") {
    const end = text.lastIndexOf(first)
    const rest = end > 0 ? text.slice(end + 1).trim() : ''
    const comment = end > 0 && (rest === '' || (rest.startsWith('#') && /\s/.test(text[end + 1] ?? '')))
    if (end < 1 || !comment) {
      throw new KeysError(`Keys-Datei ${file}, Zeile ${line}: Anfuehrungszeichen nicht geschlossen`, { file, line })
    }
    const inner = text.slice(1, end)
    return inner ? [inner] : []
  }
  // Inline-Kommentar nur nach Leerzeichen; a#b bleibt ein Wert.
  if (text.startsWith('#')) return []
  const marker = text.search(/\s#/)
  const value = marker >= 0 ? text.slice(0, marker).trim() : text
  return splitList(value)
}

// Notiz-Dateien tragen Schluessel oft als Freitext ohne "NAME=wert". Bekannte
// Praefixe werden erkannt und zu einem Pool je Anbieter gebuendelt; explizite
// Zeilen behalten Vorrang, Freitext ohne bekannten Praefix bleibt folgenlos.
// Nur Praefixe der Anbieter im Katalog; fremde Tools aus der Key-Liste
// bekommen keinen Sonderweg.
export const DUMP_PREFIXES = Object.freeze([
  ['sk-or-', 'OPENROUTER_API_KEY'],
  ['sk-pro-', 'OPENROUTER_API_KEY'],
  ['nvapi-', 'NVIDIA_API_KEY'],
  ['sk-lnv', 'AGNES_API_KEY'],
])
const DUMP_MAX_PER_NAME = 10
const DUMP_MIN_LENGTH = 12
const DUMP_TOKEN_RE = /(?:sk-or-|sk-pro-|nvapi-|sk-lnv)[A-Za-z0-9._-]*/g

function dumpNameFor(token) {
  for (const [prefix, name] of DUMP_PREFIXES) {
    if (token.startsWith(prefix)) return name
  }
  return null
}

function collectDumpTokens(line, target) {
  for (const match of String(line).matchAll(DUMP_TOKEN_RE)) {
    const token = match[0].replace(/[.,;]+$/, '')
    if (token.length < DUMP_MIN_LENGTH) continue
    const name = dumpNameFor(token)
    if (!name) continue
    if (!(name in target)) target[name] = []
    if (target[name].includes(token) || target[name].length >= DUMP_MAX_PER_NAME) continue
    target[name].push(token)
  }
}

export function parseKeys(text, { file = 'keys.env', loose = false } = {}) {
  const entries = Object.create(null)
  const dumped = Object.create(null)
  const lines = logicalLines(text)
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].line
    let body = lines[index].body.trim()
    if (!body || body.startsWith('#')) continue
    body = body.replace(/^export\s+/, '')
    const eq = body.indexOf('=')
    if (eq < 0) {
      if (loose) {
        collectDumpTokens(body, dumped)
        continue
      }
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
  if (loose) {
    for (const [name, values] of Object.entries(dumped)) {
      if (!(name in entries)) entries[name] = values
    }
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
  return parseKeys(text, { file, loose: true })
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
