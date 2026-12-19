// Konfiguration der Factory: eine Datei, sichere Defaults, klare Fehler.
// Autonomie steht standardmaessig auf 2 (lernen, automatisch): das System
// bremst sich nicht selbst aus, wenn niemand eine Stufe setzt.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const CONFIG_FILE_ENV = 'FACTORY_CONFIG_FILE'

export class ConfigError extends Error {
  constructor(message, { file = null, field = null } = {}) {
    super(message)
    this.name = 'ConfigError'
    this.file = file
    this.field = field
  }
}

//   1 = manuell (keine automatischen Outjobs)
//   2 = lernen (Outjob startet nach sauberer Arbeit)
//   3 = fusion (zusaetzlich Skill-Fusion)
export const AUTONOMY_LEVELS = Object.freeze({
  1: Object.freeze({ level: 1, key: 'manuell', label: 'Manuell', automatic: false, fusion: false }),
  2: Object.freeze({ level: 2, key: 'lernen', label: 'Lernen', automatic: true, fusion: false }),
  3: Object.freeze({ level: 3, key: 'fusion', label: 'Fusion', automatic: true, fusion: true }),
})

export function autonomyPolicy(value) {
  const level = Number(value)
  if (typeof value === 'boolean' || value === null || value === '' || !Number.isInteger(level) || !AUTONOMY_LEVELS[level]) {
    throw new ConfigError('autonomy muss 1, 2 oder 3 sein')
  }
  return AUTONOMY_LEVELS[level]
}

const RUN_EFFORT_VALUES = new Set(['auto', 'quick', 'balanced', 'thorough'])

export const CONFIG_DEFAULTS = Object.freeze({
  port: 7717,
  host: '127.0.0.1',
  workers: 3,
  maxSteps: 6,
  heartbeatMs: 30000,
  autonomy: 2,
  runEffort: 'balanced',
  budgets: Object.freeze({ turnTokens: 0, requestTimeoutMs: 120000 }),
})

function configFail(message, { file = null, field = null } = {}) {
  const prefix = file ? `Konfiguration ${file}: ` : ''
  return new ConfigError(`${prefix}${message}`, { file, field })
}

function pickInt(source, field, { min, max, fallback }, context) {
  const value = source[field]
  if (value === undefined || value === null) return fallback
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw configFail(`Feld ${field} muss eine ganze Zahl von ${min} bis ${max} sein`, { ...context, field })
  }
  return value
}

function validateHost(raw, context) {
  const host = raw.host ?? CONFIG_DEFAULTS.host
  if (typeof host !== 'string' || !host.trim() || host.trim().length > 255) {
    throw configFail('Feld host muss eine nicht-leere Zeichenkette sein', { ...context, field: 'host' })
  }
  return host.trim()
}

function validateAutonomy(raw, context) {
  const autonomy = raw.autonomy ?? CONFIG_DEFAULTS.autonomy
  if (typeof autonomy !== 'number' || !Number.isInteger(autonomy) || !AUTONOMY_LEVELS[autonomy]) {
    throw configFail('Feld autonomy muss 1, 2 oder 3 sein', { ...context, field: 'autonomy' })
  }
  return autonomy
}

function validateRunEffort(raw, context) {
  const value = raw.runEffort ?? CONFIG_DEFAULTS.runEffort
  if (typeof value !== 'string' || !RUN_EFFORT_VALUES.has(value.trim().toLowerCase())) {
    throw configFail('Feld runEffort muss auto, quick, balanced oder thorough sein', { ...context, field: 'runEffort' })
  }
  return value.trim().toLowerCase()
}

function validateBudgets(raw, context) {
  const budgets = raw.budgets ?? {}
  if (typeof budgets !== 'object' || budgets === null || Array.isArray(budgets)) {
    throw configFail('Feld budgets muss ein Objekt sein', { ...context, field: 'budgets' })
  }
  const timeoutSource = budgets.requestTimeoutMs !== undefined
    ? budgets
    : { requestTimeoutMs: raw.requestTimeoutMs }
  return {
    turnTokens: pickInt(budgets, 'turnTokens', { min: 0, max: 100000000, fallback: CONFIG_DEFAULTS.budgets.turnTokens }, context),
    requestTimeoutMs: pickInt(timeoutSource, 'requestTimeoutMs', {
      min: 1000,
      max: 3600000,
      fallback: CONFIG_DEFAULTS.budgets.requestTimeoutMs,
    }, context),
  }
}

// Optionale Gate-Freigaben: nur gesetzte Felder erscheinen im Ergebnis, damit
// Defaults und bestehende Konfigurationsformen unveraendert bleiben.
function validateOptional(raw, context) {
  const out = {}
  for (const field of ['checkWhitelist', 'checkScripts']) {
    const value = raw[field]
    if (value === undefined || value === null) continue
    if (!Array.isArray(value) || value.length > 32
      || value.some((entry) => typeof entry !== 'string' || !entry.trim() || entry.length > 100)) {
      throw configFail(`Feld ${field} muss eine Liste nicht-leerer Zeichenketten sein`, { ...context, field })
    }
    out[field] = value.map((entry) => entry.trim())
  }
  const dir = raw.evidenceDir
  if (dir !== undefined && dir !== null) {
    if (typeof dir !== 'string' || !dir.trim() || dir.length > 500) {
      throw configFail('Feld evidenceDir muss eine nicht-leere Zeichenkette sein', { ...context, field: 'evidenceDir' })
    }
    out.evidenceDir = dir.trim()
  }
  return out
}

export function validateConfig(raw = {}, { file = null } = {}) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw configFail('erwartet ein JSON-Objekt', { file })
  }
  const context = { file }
  return {
    port: pickInt(raw, 'port', { min: 1, max: 65535, fallback: CONFIG_DEFAULTS.port }, context),
    host: validateHost(raw, context),
    workers: pickInt(raw, 'workers', { min: 1, max: 16, fallback: CONFIG_DEFAULTS.workers }, context),
    maxSteps: pickInt(raw, 'maxSteps', { min: 1, max: 100, fallback: CONFIG_DEFAULTS.maxSteps }, context),
    heartbeatMs: pickInt(raw, 'heartbeatMs', { min: 1000, max: 3600000, fallback: CONFIG_DEFAULTS.heartbeatMs }, context),
    autonomy: validateAutonomy(raw, context),
    runEffort: validateRunEffort(raw, context),
    budgets: validateBudgets(raw, context),
    ...validateOptional(raw, context),
  }
}

export function configFilePath({ env = process.env, root = ROOT } = {}) {
  const configured = String(env[CONFIG_FILE_ENV] ?? '').trim()
  if (!configured) return path.join(root, 'factory', 'config.json')
  return path.isAbsolute(configured) ? path.normalize(configured) : path.resolve(root, configured)
}

// Fehlende Datei = Defaults (frischer Klon laeuft sofort). Kaputte Datei =
// benannter Fehler; still auf Defaults zurueckfallen waere ein stiller Gruener.
export function loadConfig({ file, env = process.env, root = ROOT } = {}) {
  const resolved = file
    ? (path.isAbsolute(file) ? path.normalize(file) : path.resolve(root, file))
    : configFilePath({ env, root })
  let text
  try {
    text = fs.readFileSync(resolved, 'utf8')
  } catch (error) {
    if (error && error.code === 'ENOENT') return validateConfig({}, { file: resolved })
    throw new ConfigError(`Konfiguration ${resolved} nicht lesbar (${error?.code || 'Fehler'})`, { file: resolved })
  }
  let raw
  try {
    raw = JSON.parse(text)
  } catch (error) {
    throw new ConfigError(`Konfiguration ${resolved}: kein gueltiges JSON (${error?.message || 'Syntaxfehler'})`, { file: resolved })
  }
  return validateConfig(raw, { file: resolved })
}
