// Mechanische Rollen- und JSON-Wirkung der Phase-2-Bausteine: Sobald einer der
// gelernten Guards ausgewaehlt ist, gilt die Rollen-Whitelist fuer die Antwort
// und ein fehlender JSON-Vertrag wird vor jedem Folge-Call abgelehnt.
import { isWhitelistedRole, roleWhitelistProblem } from '../core/roles.mjs'

export const GUARD_SKILL_IDS = Object.freeze([
  'learned-output-guard', 'hub-repair-delegation', 'learned-output-contract',
])

const GUARDS = new Set(GUARD_SKILL_IDS)

export function selectedGuardInfo(selected = []) {
  const ids = (Array.isArray(selected) ? selected : [])
    .map((skill) => (typeof skill === 'string' ? skill : skill?.id))
    .filter((id) => GUARDS.has(id))
  return {
    ids,
    roleWhitelist: ids.length > 0,
    jsonConstraint: ids.length > 0,
  }
}

export function contractRoleProblem(contract, { jobRole = '', selected = [] } = {}) {
  const guard = selectedGuardInfo(selected)
  if (!guard.roleWhitelist) return null
  if (contract && typeof contract === 'object' && isWhitelistedRole(contract.role)) return null
  const raw = contract && typeof contract === 'object' ? contract.role : undefined
  return {
    code: 'role_invalid',
    expectedRole: String(jobRole || 'unbekannt'),
    actualRole: typeof raw === 'string' && raw.trim() ? raw.trim() : JSON.stringify(raw ?? null),
    problem: roleWhitelistProblem(raw) || { message: 'Rolle nicht in der Whitelist.' },
  }
}

export function jobRoleProblem(role) {
  const problem = roleWhitelistProblem(role, { allowWildcard: false })
  if (!problem) return null
  return { code: 'role_invalid', expectedRole: 'whitelist', actualRole: String(role ?? ''), problem }
}
