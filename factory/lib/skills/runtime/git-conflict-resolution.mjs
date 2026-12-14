// Skill `git-conflict-resolution` als Skript: beide Seiten und die Basis
// lesen, Format von Semantik trennen, Datenverlust ist Stufe 5 statt Rate.
import { result, violation } from './_shared.mjs'

export const meta = {
  id: 'git-conflict-resolution',
  file: 'factory/skill/git-conflict-resolution.md',
  purpose: 'Konfliktaufloesung mit beiden Seiten, Basis, Test und Eskalationsstufe.',
  roles: ['git-conflict-thinker', 'git-integrator'],
}

const KINDS = ['formatting', 'format', 'semantic', 'semantisch']
const SILENT = /^(ours|theirs|unser|ihr|beide)$/i

export function run(input = {}) {
  const out = []
  const conflicts = Array.isArray(input.conflicts) ? input.conflicts : null
  if (!conflicts) {
    return result('git-conflict-resolution', { status: 'blocked', conflicts: [] },
      [violation('git-conflict-resolution', 'conflicts', 'conflicts fehlt')])
  }
  const resolved = []
  for (const [index, conflict] of conflicts.entries()) {
    const where = String(conflict?.path || `conflicts[${index}]`)
    if (!String(conflict?.path || '').trim()) out.push(violation('git-conflict-resolution', 'path', where))
    if (!String(conflict?.ours || '').trim() || !String(conflict?.theirs || '').trim()) {
      out.push(violation('git-conflict-resolution', 'sides', `${where}: beide Seiten lesen`))
    }
    if (!String(conflict?.base || '').trim()) out.push(violation('git-conflict-resolution', 'base', `${where}: Basis fehlt`))
    if (!KINDS.includes(String(conflict?.kind || '').toLowerCase())) {
      out.push(violation('git-conflict-resolution', 'kind', `${where}: ${conflict?.kind || '(leer)'}`))
    }
    const resolution = String(conflict?.resolution || '').trim()
    if (!resolution) out.push(violation('git-conflict-resolution', 'resolution', where))
    else if (SILENT.test(resolution)) {
      out.push(violation('git-conflict-resolution', 'silent_overwrite', `${where}: ${resolution}`))
    }
    if (!String(conflict?.test || '').trim()) {
      out.push(violation('git-conflict-resolution', 'test', `${where}: kein Nachweis`))
    }
    const level = Number(conflict?.escalationLevel)
    if (conflict?.dataDeletion === true && level !== 5) {
      out.push(violation('git-conflict-resolution', 'data_deletion', `${where}: Datenverlust ohne Stufe 5`))
    }
    if (conflict?.directionUnclear === true && level !== 5) {
      out.push(violation('git-conflict-resolution', 'unclear_direction', `${where}: unklare Richtung ohne Stufe 5`))
    }
    if (Number.isInteger(level) && (level < 1 || level > 5)) {
      out.push(violation('git-conflict-resolution', 'level', `${where}: ${level}`))
    }
    resolved.push({ path: conflict.path || null, kind: conflict.kind || null, level: Number.isInteger(level) ? level : null })
  }
  return result('git-conflict-resolution', { status: out.length ? 'partial' : 'complete', conflicts: resolved }, out)
}
