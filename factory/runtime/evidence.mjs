// Gate-Evidenz: freigegebene Testlaeufe (Whitelist) und echte Protokolle mit
// Exit-Code, stdout und stderr. Nur Pfade aus der Whitelist und freigegebene
// package.json-Skripte (Standard: test, laeuft ueber npm) werden
// gestartet; eine Ablehnung ist eine Eskalation, kein stiller Fehler.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { resolveFactoryHome } from '../core/factory-home.mjs'

// gate prueft am Ende, test-agent prueft in der Haertung: beide duerfen
// freigegebene Testlaeufe starten, damit echte Protokolle statt Statik zaehlen.
export const CHECK_ROLES = Object.freeze(['gate', 'test-agent'])
export const DEFAULT_CHECK_WHITELIST = Object.freeze([
  'tests/cli-test.mjs',
  'tests/mcp-smoke.mjs',
  'tests/mcp-http-test.mjs',
  'tests/skeleton.test.js',
  'tests/skeleton.test.mjs',
])
export const DEFAULT_SCRIPT_ALLOWLIST = Object.freeze(['test'])
const SAFE_TEST_PATH = /^tests\/[A-Za-z0-9][A-Za-z0-9._-]*\.(?:mjs|js)$/
const SAFE_SCRIPT = /^[a-z0-9][a-z0-9:_-]{0,63}$/
const SECRET_ENV = /(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL)/i
const DEFAULT_TIMEOUT_MS = 120000
const DEFAULT_MAX_CHARS = 20000

export function normalizeCheckPath(value) {
  if (typeof value !== 'string') return null
  let clean = value.trim().replace(/\\/g, '/')
  while (clean.startsWith('./')) clean = clean.slice(2)
  return clean || null
}

export function normalizeCheckWhitelist(list = DEFAULT_CHECK_WHITELIST) {
  const source = Array.isArray(list) ? list : DEFAULT_CHECK_WHITELIST
  const out = []
  for (const entry of source) {
    const clean = normalizeCheckPath(entry)
    if (clean && SAFE_TEST_PATH.test(clean) && !out.includes(clean)) out.push(clean)
  }
  return out.length > 0 ? out : [...DEFAULT_CHECK_WHITELIST]
}

export function checkWhitelistAllows(whitelist, requested) {
  const clean = normalizeCheckPath(requested)
  if (!clean) return null
  return normalizeCheckWhitelist(whitelist).includes(clean) ? clean : null
}

// Skriptnamen werden gegen die Allowlist geprueft und ohne freie Shell an npm
// uebergeben. "npm test", "npm run test" und "node --run test" sind Aliasse.
export function normalizeScriptName(value) {
  if (typeof value !== 'string') return null
  const clean = value.trim().replace(/^npm\s+(?:run\s+)?/i, '').replace(/^node\s+--run\s+/i, '').trim()
  return SAFE_SCRIPT.test(clean) ? clean : null
}

export function normalizeScriptAllowlist(list = DEFAULT_SCRIPT_ALLOWLIST) {
  const source = Array.isArray(list) ? list : DEFAULT_SCRIPT_ALLOWLIST
  const out = []
  for (const entry of source) {
    const clean = normalizeScriptName(entry)
    if (clean && !out.includes(clean)) out.push(clean)
  }
  return out.length > 0 ? out : [...DEFAULT_SCRIPT_ALLOWLIST]
}

export function resolveEvidenceDir({ root = process.cwd(), env = process.env, configured = null } = {}) {
  const base = path.resolve(root)
  if (typeof configured === 'string' && configured.trim()) {
    const raw = configured.trim()
    return path.isAbsolute(raw) ? path.normalize(raw) : path.resolve(base, raw)
  }
  return path.join(resolveFactoryHome({ root: base, env }).home, 'evidence')
}

function clipOutput(value, max = DEFAULT_MAX_CHARS) {
  const text = String(value ?? '')
  if (text.length <= max) return { text, truncated: false }
  return { text: `${text.slice(0, max)}\n...[gekuerzt]`, truncated: true }
}

function safeEnv(env) {
  const out = {}
  for (const [key, value] of Object.entries(env ?? {})) {
    if (typeof value !== 'string' || SECRET_ENV.test(key)) continue
    out[key] = value
  }
  return out
}

function writeProtocolFile({ protocolDir, jobId, protocol }) {
  if (!protocolDir) return null
  try {
    const safeJob = String(jobId ?? 'job').replace(/[^A-Za-z0-9._-]/g, '_')
    const dir = path.join(protocolDir, safeJob)
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, `${protocol.path.replace(/[^A-Za-z0-9._-]/g, '_')}.json`)
    fs.writeFileSync(file, `${JSON.stringify(protocol, null, 2)}\n`, 'utf8')
    return file
  } catch {
    return null
  }
}

function spawnProtocol({ command, args, workspaceRoot, timeoutMs, maxChars, env, spawn }) {
  const started = Date.now()
  const res = spawn(command, args, {
    cwd: workspaceRoot, encoding: 'utf8', timeout: Number.isInteger(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS,
    maxBuffer: 8 * 1024 * 1024, shell: false, windowsHide: true, env: safeEnv(env),
  })
  const stdout = clipOutput(res?.stdout, maxChars)
  let rawStderr = String(res?.stderr ?? '')
  if (res?.error) rawStderr = `${rawStderr}${rawStderr ? '\n' : ''}[spawn] ${res.error.message}`
  if (res?.signal) rawStderr = `${rawStderr}${rawStderr ? '\n' : ''}[signal] ${res.signal}`
  const stderr = clipOutput(rawStderr, maxChars)
  const exitCode = Number.isInteger(res?.status) ? res.status : null
  return {
    exitCode, ok: exitCode === 0, stdout: stdout.text, stderr: stderr.text,
    truncated: stdout.truncated || stderr.truncated, durationMs: Math.max(0, Date.now() - started),
  }
}

// Fuehrt genau eine Testdatei aus der Whitelist mit node aus (keine freie
// Kommandozeile, kein Shell-Interpreter). Ergebnis ist das volle Protokoll.
export function runWhitelistedCheck({
  workspaceRoot, path: requested, script = null, whitelist, scriptAllowlist, jobId = null, role = null, protocolDir = null,
  timeoutMs = DEFAULT_TIMEOUT_MS, maxChars = DEFAULT_MAX_CHARS, env = process.env, spawn = spawnSync,
} = {}) {
  if (script !== null && script !== undefined) {
    return runWhitelistedScript({
      workspaceRoot, script, allowlist: scriptAllowlist, jobId, role, protocolDir, timeoutMs, maxChars, env, spawn,
    })
  }
  const allowed = normalizeCheckWhitelist(whitelist)
  const clean = checkWhitelistAllows(allowed, requested)
  if (!clean) {
    const escalation = {
      code: 'check_not_whitelisted',
      role: role ?? null,
      requested: String(requested ?? '').slice(0, 200),
      allowed,
      message: 'Testpfad steht nicht auf der Pruefliste; er wurde nicht ausgefuehrt.',
    }
    return {
      denied: true, escalation,
      output: { error: escalation.message, code: escalation.code, whitelist: allowed, escalation: true },
    }
  }
  const protocol = {
    path: clean, command: `node ${clean}`,
    ...spawnProtocol({ command: process.execPath, args: [clean], workspaceRoot, timeoutMs, maxChars, env, spawn }),
  }
  const protocolFile = writeProtocolFile({ protocolDir, jobId, protocol })
  if (protocolFile) protocol.protocolFile = protocolFile
  return { denied: false, protocol, output: protocol }
}

// Fuehrt ein freigegebenes package.json-Skript ueber npm aus. Der Skriptname
// ist auf die Allowlist begrenzt; es gibt keine freie Kommandozeile. npm gibt
// den Exit-Code des Skripts weiter (node --run tut das nicht). Exit-Code, stdout
// und stderr werden wie bei einer Testdatei als echtes Protokoll festgehalten.
function npmInvocation(script, env) {
  if (process.platform === 'win32') {
    const shell = (env && env.ComSpec) || process.env.ComSpec || 'cmd.exe'
    return { command: shell, args: ['/d', '/s', '/c', `npm run --silent ${script}`] }
  }
  return { command: 'npm', args: ['run', '--silent', script] }
}

export function runWhitelistedScript({
  workspaceRoot, script: requested, allowlist, jobId = null, role = null, protocolDir = null,
  timeoutMs = DEFAULT_TIMEOUT_MS, maxChars = DEFAULT_MAX_CHARS, env = process.env, spawn = spawnSync,
} = {}) {
  const allowed = normalizeScriptAllowlist(allowlist)
  const clean = normalizeScriptName(requested)
  if (!clean || !allowed.includes(clean)) {
    const escalation = {
      code: 'check_not_whitelisted', role: role ?? null,
      requested: `npm:${String(requested ?? '').slice(0, 120)}`,
      allowed: allowed.map((name) => `npm:${name}`),
      message: 'Skript steht nicht auf der Pruefliste; es wurde nicht ausgefuehrt.',
    }
    return {
      denied: true, escalation,
      output: { error: escalation.message, code: escalation.code, whitelist: escalation.allowed, escalation: true },
    }
  }
  const invocation = npmInvocation(clean, env)
  const protocol = {
    kind: 'script', path: `npm:${clean}`, script: clean, command: `npm run --silent ${clean}`,
    ...spawnProtocol({ command: invocation.command, args: invocation.args, workspaceRoot, timeoutMs, maxChars, env, spawn }),
  }
  // --silent unterdrueckt npm-Diagnosen (z. B. fehlendes Skript); der Gate braucht einen Grund.
  if (!protocol.ok && !protocol.stderr) {
    protocol.stderr = `npm run --silent ${clean}: kein Testskript oder npm-Fehler; package.json pruefen.`
  }
  const protocolFile = writeProtocolFile({ protocolDir, jobId, protocol })
  if (protocolFile) protocol.protocolFile = protocolFile
  return { denied: false, protocol, output: protocol }
}

// Eine Behauptung passt zu einem Protokoll, wenn sie den Dateipfad oder das
// Skript-Alias (npm test, npm run test, node --run test) nennt. Der blosse
// Skriptname "test" reicht nicht, damit kein Datei-Claim still durchrutscht.
function protocolMatchesName(protocol, name) {
  const rel = String(protocol?.path ?? '')
  if (rel && (name === rel || name.includes(rel) || name.includes(path.posix.basename(rel)))) return true
  const script = String(protocol?.script ?? '')
  if (!script) return false
  const lower = name.toLowerCase()
  const aliases = [`npm:${script}`, `npm run ${script}`, `node --run ${script}`, `package.json#${script}`]
  if (script === 'test') aliases.push('npm test')
  return aliases.some((alias) => lower.includes(alias.toLowerCase()))
}

// Laufzeit-Wahrheit fuer Pruefrollen (gate und test-agent): eine behauptete
// bestandene Pruefung gilt nur, wenn das letzte echte Protokoll dazu Exit-Code 0 hat.
export function verifyGateClaims({ role, contract, protocols = [] } = {}) {
  if (!CHECK_ROLES.includes(String(role ?? ''))) return []
  const tests = Array.isArray(contract?.tests) ? contract.tests : []
  const findings = []
  for (const [index, entry] of tests.entries()) {
    if (!entry || typeof entry !== 'object' || entry.status !== 'passed') continue
    const name = typeof entry.name === 'string' ? entry.name.trim() : ''
    const matching = protocols.filter((protocol) => name && protocolMatchesName(protocol, name))
    if (matching.length === 0) {
      findings.push({
        skill: 'runtime-evidence', validator: 'protocol', code: 'test_without_protocol', testName: name,
        detail: `tests[${index}] ${name || '(ohne Namen)'} behauptet passed ohne echtes Protokoll.`,
      })
      continue
    }
    const last = matching[matching.length - 1]
    if (last.ok !== true) {
      findings.push({
        skill: 'runtime-evidence', validator: 'protocol', code: 'protocol_contradicts_claim', testName: name,
        detail: `tests[${index}] ${name}: Protokoll Exit-Code ${last.exitCode} widerspricht passed.`,
      })
    }
  }
  return findings
}

export function evidencePatch(tools) {
  const protocols = Array.isArray(tools?.protocols) ? tools.protocols : []
  const escalations = Array.isArray(tools?.escalations) ? tools.escalations : []
  if (protocols.length === 0 && escalations.length === 0) return null
  return {
    ...(protocols.length ? { testProtocols: protocols } : {}),
    ...(escalations.length ? { escalations } : {}),
  }
}
