// Reine HTTP-Helfer der Factory-API: Antwortformen, Eingabepruefung und
// Fehlerabbildung. Keine erfundenen Daten, keine stillen Defaults.
import { HttpError } from './http.mjs'
import { roleLevelForXp } from '../skills/progression.mjs'
import { workspaceErrorToHttp } from './workspaces.mjs'

export function withApplied(deliverable) {
  return {
    ...deliverable,
    applied: Boolean(deliverable.applied),
    appliedAt: deliverable.appliedAt ?? null,
    appliedTo: deliverable.appliedTo ?? null,
  }
}

export function deliverablesOf(jobs) {
  return jobs
    .filter((job) => job && job.deliverable)
    .map((job) => ({ ...withApplied(job.deliverable), jobId: job.id }))
}

export function agentsOf(rows) {
  const roles = new Map()
  for (const row of rows) {
    if (!roles.has(row.role)) roles.set(row.role, { role: row.role, xp: 0, skills: [] })
    const entry = roles.get(row.role)
    entry.xp += row.xp
    entry.skills.push({ skillId: row.skillId, xp: row.xp, level: row.level })
  }
  return [...roles.values()]
    .map((entry) => ({
      ...entry,
      level: roleLevelForXp(entry.xp),
      skills: entry.skills.sort((a, b) => (a.skillId < b.skillId ? -1 : a.skillId > b.skillId ? 1 : 0)),
    }))
    .sort((a, b) => (a.role < b.role ? -1 : a.role > b.role ? 1 : 0))
}

export function jobInput(body) {
  const role = typeof body.role === 'string' ? body.role.trim() : ''
  const goal = typeof body.goal === 'string' ? body.goal.trim() : ''
  if (!role) throw new HttpError(400, 'role fehlt', 'bad_request')
  if (!goal) throw new HttpError(400, 'goal fehlt', 'bad_request')
  const input = { role, goal }
  for (const field of ['missionId', 'stage']) {
    if (body[field] === undefined) continue
    if (typeof body[field] !== 'string' || !body[field].trim()) {
      throw new HttpError(400, `${field} muss ein nicht-leerer Text sein`, 'bad_request')
    }
    input[field] = body[field].trim()
  }
  return input
}

export function decodeSegment(raw) {
  try {
    return decodeURIComponent(raw)
  } catch {
    throw new HttpError(400, 'Pfad ungueltig', 'bad_request')
  }
}

export function runtimeErrorToHttp(error) {
  const workspaceError = workspaceErrorToHttp(error)
  if (workspaceError) return workspaceError
  const code = String(error?.code || '')
  if (code === 'unknown_role' || code === 'bad_request' || code === 'unknown_stage') {
    return new HttpError(400, String(error?.message || code), code)
  }
  return error
}
