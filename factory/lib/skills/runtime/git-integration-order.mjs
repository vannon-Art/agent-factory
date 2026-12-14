// Skill `git-integration-order` als Skript: eine Welle hat hoechstens drei
// Branches, saubere zuerst, Stufe 4 nie automatisch, Stufe 5 blockt.
import { result, violation } from './_shared.mjs'

export const meta = {
  id: 'git-integration-order',
  file: 'factory/skill/git-integration-order.md',
  purpose: 'Reihenfolge und Wellen fuer die Integration, mit Stufen und Review.',
  roles: ['git-integrator', 'git-scout'],
}

export const MAX_WAVE = 3

export function run(input = {}) {
  const out = []
  const waves = Array.isArray(input.waves) ? input.waves : null
  if (!waves) {
    return result('git-integration-order', { status: 'blocked', waves: [] },
      [violation('git-integration-order', 'waves', 'waves fehlt')])
  }
  const level = Number(input.level)
  const normalized = []
  for (const [index, wave] of waves.entries()) {
    const where = `welle ${index + 1}`
    const branches = Array.isArray(wave?.branches) ? wave.branches : null
    if (!branches) { out.push(violation('git-integration-order', 'branches', where)); continue }
    if (branches.length > MAX_WAVE) {
      out.push(violation('git-integration-order', 'wave_size', `${where}: ${branches.length} Branches`))
    }
    const names = branches.map((branch) => String(branch?.name || '').trim())
    for (const [position, name] of names.entries()) {
      if (!name) out.push(violation('git-integration-order', 'branch_name', `${where}[${position}]`))
    }
    // Saubere Branches zuerst; Konflikte und Loeschungen danach.
    let seenDirty = false
    for (const branch of branches) {
      const dirty = branch?.conflict === true || (Array.isArray(branch?.deleted) && branch.deleted.length > 0)
      if (dirty) seenDirty = true
      else if (seenDirty) {
        out.push(violation('git-integration-order', 'order', `${where}: sauberer Branch nach konfliktbehaftetem (${branch?.name || '(leer)'})`))
      }
    }
    normalized.push({ branches: names, size: names.length })
  }
  if (Number.isInteger(level)) {
    if (level === 3 && input.modelReview !== true) {
      out.push(violation('git-integration-order', 'review_missing', 'Stufe 3 (Push + PR) ohne Model-Review'))
    }
    if (level >= 4 && input.automatic === true) {
      out.push(violation('git-integration-order', 'level4_automatic', `Stufe ${level} darf nicht automatisch laufen`))
    }
    if (level === 5 && input.teamAsked !== true) {
      out.push(violation('git-integration-order', 'level5_without_team', 'Stufe 5 ohne Team-Eskalation'))
    }
  }
  if (input.mergesToMain === true) {
    out.push(violation('git-integration-order', 'merges_main', 'Pipeline merged nach main'))
  }
  const blocked = Number.isInteger(level) && level >= 5 && input.teamAsked !== true
  return result('git-integration-order', {
    status: blocked ? 'blocked' : out.length ? 'partial' : 'complete',
    waves: normalized,
    level: Number.isInteger(level) ? level : null,
  }, out)
}
