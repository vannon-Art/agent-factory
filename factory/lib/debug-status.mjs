// Developer-Debug-Bericht: ein gebuendeltes Lagebild fuer Entwicklung und
// Benchmarks. Die Schnittstelle ist eine Developer-Option: ohne
// FACTORY_DEBUG=1 reagiert die Route nicht (siehe server/routes/system.mjs),
// dieser Bericht selbst bleibt fuer das lokale CLI-Werkzeug nutzbar.
//
// Eiserne Regel: Der Bericht enthaelt Namen, Quellen und Zustaende —
// niemals Werte. Eine Env-Variable erscheint hoechstens als
// { set: boolean, source: string|null }. Wer einen Wert hier braucht,
// ist am falschen Ort; Geheimnisse verlassen den Prozess nicht.
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ENV_NAMES, KNOWN_SECRET_NAMES, resolveEnv } from './env.mjs'
import { resolveMode, resolveDataPaths } from '../shared/runtime-mode.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

// Kernnamen, deren Quelle ein Entwickler sofort sehen will — auch wenn
// (gerade) kein Wert gesetzt ist: ein fehlender Modus oder Token ist
// eine Diagnose, kein Schweigen wert.
const DEBUG_CORE_NAMES = Object.freeze([
  'FACTORY_MODE', 'FACTORY_DEBUG', 'FACTORY_PORT', 'FACTORY_HOST',
  'FACTORY_DATA_DIR', 'FACTORY_DB', 'FACTORY_PROVIDER', 'FACTORY_MODEL',
  'FACTORY_TOKEN', 'FACTORY_SECRETS_DIR', 'FACTORY_SAMMEL_BRANCH', 'NODE_ENV',
])

export const DEBUG_ROUTES = Object.freeze([
  '/api/health', '/api/status', '/api/runs', '/api/trace', '/api/events',
  '/api/config', '/api/providers', '/api/pool', '/api/snapshot', '/api/debug',
  '/api/debug/snapshot', '/api/debug/config', '/api/debug/history',
  '/api/debug/job', '/api/debug/job/task', '/api/debug/events',
  '/api/debug/stats', '/api/debug/benchmark',
])

// Die Developer-Option ist eine ausdrueckliche Wahl, kein Modus-Default:
// Der Entwicklungsmodus ist auf Entwicklerrechnern der Normalfall und
// wuerde die Route sonst immer freischalten. Nur '1'/'true' gelten.
export function isDebugEnabled(env = process.env) {
  const value = String(env?.FACTORY_DEBUG || '').trim().toLowerCase()
  return value === '1' || value === 'true'
}

function resolveSafely(name, env) {
  try {
    const resolved = resolveEnv(name, { process: env })
    return { set: Boolean(resolved.set), source: resolved.source || null }
  } catch {
    return { set: false, source: null }
  }
}

// Worktrees tragen im Arbeitsbaum eine .git-Datei ("gitdir: ..."), kein
// Verzeichnis. HEAD liegt dann im Worktree-Gitdir, config/hooksPath im
// gemeinsamen Repo (commondir). Beides wird aufgeloest, sonst meldet der
// Debug-Bericht in einem Worktree faelschlich Hooks inaktiv.
function resolveGitDir(rootDir) {
  const dotGit = path.join(rootDir, '.git')
  if (statSync(dotGit).isDirectory()) return dotGit
  const match = readFileSync(dotGit, 'utf8').match(/^gitdir:\s*(.+?)\s*$/m)
  if (!match) return null
  return path.resolve(rootDir, match[1])
}

function readGitState(rootDir) {
  const git = { available: false, branch: null, head: null, hooksPath: null, hooksActive: false }
  try {
    const gitDir = resolveGitDir(rootDir)
    if (!gitDir) return git
    const head = readFileSync(path.join(gitDir, 'HEAD'), 'utf8').trim()
    git.available = true
    if (head.startsWith('ref:')) {
      git.branch = head.slice(4).trim().replace('refs/heads/', '')
    } else if (/^[0-9a-f]{40}$/i.test(head)) {
      git.head = head.slice(0, 7)
    }
    let commonDir = gitDir
    try {
      const rawCommon = readFileSync(path.join(gitDir, 'commondir'), 'utf8').trim()
      if (rawCommon) commonDir = path.resolve(gitDir, rawCommon)
    } catch {
      // Kein commondir (herkoemmlicher Klon): Konfiguration liegt im Gitdir.
    }
    let config = ''
    try { config = readFileSync(path.join(commonDir, 'config'), 'utf8') } catch {
      if (commonDir !== gitDir) config = readFileSync(path.join(gitDir, 'config'), 'utf8')
    }
    const match = config.match(/^\s*hooksPath\s*=\s*(.+)$/m)
    if (match) {
      git.hooksPath = match[1].trim()
      git.hooksActive = git.hooksPath.includes('.githooks')
    }
  } catch {
    // Kein .git (Tarball) oder unlesbarer Gitdir: ehrlich unbekannt melden.
  }
  return git
}

function statOrNull(file) {
  try { return file ? statSync(file) : null } catch { return null }
}

function sanitizeProviders(input) {
  const entry = (id, value) => {
    // providerStatus() berechnet available/keyCount aus echter
    // Schluessel-Praesenz. Das keys-Feld dagegen listet nur
    // Umgebungsvariablen-NAMEN und darf nie als Anwesenheit zaehlen
    // (Live-Befund: sonst meldet jeder Provider konfiguriert).
    const explicit = value?.hasKey ?? value?.configured ?? value?.keySet
    const configured = explicit !== undefined
      ? Boolean(explicit)
      : typeof value?.available === 'boolean'
        ? value.available
        : typeof value?.keyCount === 'number'
          ? value.keyCount > 0
          : false
    return { id: String(id || 'unknown'), configured }
  }
  if (Array.isArray(input)) {
    return input
      .filter((item) => item && typeof item === 'object')
      .map((item) => entry(item.id || item.name || item.provider, item))
  }
  if (input && typeof input === 'object') {
    return Object.entries(input).map(([id, value]) => entry(id, value && typeof value === 'object' ? value : { hasKey: Boolean(value) }))
  }
  return []
}

function sanitizeCounts(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {}
  const out = {}
  for (const [key, value] of Object.entries(input)) {
    if (Number.isFinite(value)) out[key] = value
  }
  return out
}

export function buildDebugReport(options = {}) {
  const env = options.env || process.env
  const rootDir = options.rootDir || ROOT
  const now = options.now instanceof Date ? options.now : new Date(options.now || Date.now())
  const issues = []

  let mode = null
  try {
    mode = resolveMode(env)
  } catch (error) {
    issues.push(`Runtime-Modus ungueltig: ${error.message}`)
  }

  let dataDir = null
  let dbFile = options.dbFile || null
  try {
    const resolved = resolveDataPaths(env, mode || 'development')
    dataDir = resolved.dataDir
    if (!dbFile) dbFile = resolved.dbFile
  } catch (error) {
    issues.push(`Datenpfade unaufloesbar: ${error.message}`)
  }
  if (dbFile && !dataDir) dataDir = path.dirname(dbFile)

  let version = null
  try {
    const pkg = JSON.parse(readFileSync(path.join(rootDir, 'package.json'), 'utf8'))
    version = { name: pkg.name || null, version: pkg.version || null }
  } catch {
    issues.push('package.json nicht lesbar — Versionsangabe fehlt')
  }

  const names = {}
  for (const name of new Set([...DEBUG_CORE_NAMES, ...ENV_NAMES, ...KNOWN_SECRET_NAMES])) {
    names[name] = resolveSafely(name, env)
  }

  const dbStat = statOrNull(dbFile)
  const secretsDir = String(env.FACTORY_SECRETS_DIR || '').trim() || '/run/secrets'
  const paths = {
    root: rootDir,
    dataDir,
    dbFile,
    dbExists: Boolean(dbStat),
    dbBytes: dbStat ? dbStat.size : null,
    projectEnvExists: existsSync(path.join(rootDir, 'factory', '.env')),
    overlayEnvExists: dataDir ? existsSync(path.join(dataDir, 'env')) : false,
    secretsDir,
    secretsDirExists: existsSync(secretsDir),
  }
  if (!dbStat) issues.push('Datenbank fehlt — der Start legt sie an (factory.db)')
  if (process.platform === 'win32' && !String(env.FACTORY_SECRETS_DIR || '').trim()) {
    issues.push('Secret-Default /run/secrets ist ein Linux-Pfad; unter Windows FACTORY_SECRETS_DIR auf ein Verzeichnis mit Secret-Dateien setzen')
  }

  const git = readGitState(rootDir)
  if (!git.hooksActive) {
    issues.push('core.hooksPath ist nicht .githooks — Hooks inaktiv (npm run hooks:install behebt das)')
  }

  return {
    debug: isDebugEnabled(env),
    generatedAt: now.toISOString(),
    version,
    runtime: { mode, pid: process.pid, uptimeSec: Math.round(process.uptime()) },
    env: { names },
    paths,
    git,
    providers: sanitizeProviders(options.providers),
    counts: sanitizeCounts(options.counts),
    routes: [...DEBUG_ROUTES],
    issues,
  }
}
