// Gate-Evidenz: freigegebene Testlaeufe (Whitelist) und echte Protokolle mit
// Exit-Code, stdout und stderr. Nur Pfade aus der Whitelist werden gestartet;
// eine Ablehnung ist eine Eskalation, kein stiller Fehler.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { resolveFactoryHome } from '../core/factory-home.mjs'

export const CHECK_ROLES = Object.freeze(['gate'])
export const DEFAULT_CHECK_WHITELIST = Object.freeze([
  'tests/cli-test.mjs',
  'tests/mcp-smoke.mjs',
  'tests/mcp-http-test.mjs',
])
const SAFE_TEST_PATH = /^tests\/[A-Za-z0-9][A-Za-z0-9._-]*\.mjs$/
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

// Fuehrt genau eine Testdatei aus der Whitelist mit node aus (keine freie
// Kommandozeile, kein Shell-Interpreter). Ergebnis ist das volle Protokoll.
export function runWhitelistedCheck({
  workspaceRoot, path: requested, whitelist, jobId = null, role = null, protocolDir = null,
  timeoutMs = DEFAULT_TIMEOUT_MS, maxChars = DEFAULT_MAX_CHARS, env = process.env, spawn = spawnSync,
} = {}) {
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
  const started = Date.now()
  const res = spawn(process.execPath, [clean], {
    cwd: workspaceRoot, encoding: 'utf8', timeout: Number.isInteger(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS,
    maxBuffer: 8 * 1024 * 1024, shell: false, windowsHide: true, env: safeEnv(env),
  })
  const stdout = clipOutput(res?.stdout, maxChars)
  let rawStderr = String(res?.stderr ?? '')
  if (res?.error) rawStderr = `${rawStderr}${rawStderr ? '\n' : ''}[spawn] ${res.error.message}`
  if (res?.signal) rawStderr = `${rawStderr}${rawStderr ? '\n' : ''}[signal] ${res.signal}`
  const stderr = clipOutput(rawStderr, maxChars)
  const exitCode = Number.isInteger(res?.status) ? res.status : null
  const protocol = {
    path: clean,
    command: `node ${clean}`,
    exitCode,
    ok: exitCode === 0,
    stdout: stdout.text,
    stderr: stderr.text,
    truncated: stdout.truncated || stderr.truncated,
    durationMs: Math.max(0, Date.now() - started),
  }
  const protocolFile = writeProtocolFile({ protocolDir, jobId, protocol })
  if (protocolFile) protocol.protocolFile = protocolFile
  return { denied: false, protocol, output: protocol }
}

// Laufzeit-Wahrheit fuer die Gate-Rolle: eine behauptete bestandene Pruefung
// gilt nur, wenn das letzte echte Protokoll dazu Exit-Code 0 hat.
export function verifyGateClaims({ role, contract, protocols = [] } = {}) {
  if (String(role ?? '') !== 'gate') return []
  const tests = Array.isArray(contract?.tests) ? contract.tests : []
  const findings = []
  for (const [index, entry] of tests.entries()) {
    if (!entry || typeof entry !== 'object' || entry.status !== 'passed') continue
    const name = typeof entry.name === 'string' ? entry.name.trim() : ''
    const matching = protocols.filter((protocol) => {
      const rel = String(protocol?.path ?? '')
      return name === rel || name.includes(rel) || name.includes(path.posix.basename(rel))
    })
    if (matching.length === 0) {
      findings.push({
        skill: 'runtime-evidence', validator: 'protocol', code: 'test_without_protocol',
        detail: `tests[${index}] ${name || '(ohne Namen)'} behauptet passed ohne echtes Protokoll.`,
      })
      continue
    }
    const last = matching[matching.length - 1]
    if (last.ok !== true) {
      findings.push({
        skill: 'runtime-evidence', validator: 'protocol', code: 'protocol_contradicts_claim',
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
