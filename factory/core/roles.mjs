// Eine Rollen-Wahrheit fuer Whitelist-Pruefungen: Phase 2, gelernte Guards und
// Delegationen nutzen dieselbe Liste. Systemrollen bleiben fuer bestehende
// Missionsstufen und Kontextsammler zugelassen, sind aber keine Whitelist-Rollen.
export const ROLE_WHITELIST = Object.freeze([
  'orchestrator', 'editor', 'crosscheck', 'evil-twin', 'gate',
  'test-agent', 'harden', 'basher', 'preflight', 'runner',
])

export const RUNTIME_SYSTEM_ROLES = Object.freeze([
  'art-director', 'atomizer', 'code-researcher', 'code-searcher', 'compress',
  'department-manager', 'distill', 'export-mapper', 'file-picker', 'function-mapper',
  'git-conflict-thinker', 'git-integrator', 'git-rebaser', 'git-scout', 'harvest',
  'kontext', 'main', 'post-commit', 'publish', 'reason', 'red-team',
  'static-analyst', 'synthesize', 'team-lead', 'thinker',
])

const WHITELIST = new Set(ROLE_WHITELIST)
const RUNTIME = new Set([...ROLE_WHITELIST, ...RUNTIME_SYSTEM_ROLES])

export function isWhitelistedRole(role) {
  return typeof role === 'string' && WHITELIST.has(role.trim().toLowerCase())
}

export function isKnownRuntimeRole(role) {
  return typeof role === 'string' && RUNTIME.has(role.trim().toLowerCase())
}

export function roleWhitelistProblem(role, { allowWildcard = false } = {}) {
  const value = typeof role === 'string' ? role.trim().toLowerCase() : ''
  if (allowWildcard && value === '*') return null
  if (!value) return { code: 'role_invalid', field: 'role', message: 'Rolle fehlt.' }
  if (!WHITELIST.has(value)) {
    return { code: 'role_invalid', field: 'role', message: `Rolle nicht in der Whitelist: ${value}` }
  }
  return null
}
