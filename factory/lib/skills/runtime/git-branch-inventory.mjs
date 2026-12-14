// Skill `git-branch-inventory` als Skript: Branch-Beweise fuer die
// Integrationsplanung. Ein Konflikt existiert nur bei merge-tree != 0, und kein
// Branch ist "sauber", weil der Diff klein aussieht.
import { result, violation } from './_shared.mjs'

export const meta = {
  id: 'git-branch-inventory',
  file: 'factory/skill/git-branch-inventory.md',
  purpose: 'Read-only Branch-Stand: base, ahead/behind, Dateien, Konfliktbeweis.',
  roles: ['git-scout', 'git-integrator'],
}

export function run(input = {}) {
  const out = []
  const branches = Array.isArray(input.branches) ? input.branches : null
  if (!branches) {
    return result('git-branch-inventory', { status: 'blocked', branches: [] },
      [violation('git-branch-inventory', 'branches', 'branches fehlt')])
  }
  const inventory = []
  for (const [index, branch] of branches.entries()) {
    const name = String(branch?.name || '')
    const where = name || `branches[${index}]`
    if (!name.trim()) {
      out.push(violation('git-branch-inventory', 'name', where))
      continue
    }
    if (!String(branch?.base || '').trim()) out.push(violation('git-branch-inventory', 'base', where))
    // Existiert nur auf origin: kein last_commit aus der lokalen Kopie erfinden.
    if (!branch?.remote_only && !String(branch?.last_commit || '').trim()) {
      out.push(violation('git-branch-inventory', 'last_commit', where))
    }
    if (branch?.conflict === true && Number(branch?.mergeTreeExit) === 0) {
      out.push(violation('git-branch-inventory', 'conflict_without_tree', where))
    }
    if (branch?.clean === true && Number(branch?.mergeTreeExit) !== 0) {
      out.push(violation('git-branch-inventory', 'clean_with_conflict', where))
    }
    for (const field of ['ahead', 'behind']) {
      if (branch?.[field] !== undefined && (!Number.isInteger(Number(branch[field])) || Number(branch[field]) < 0)) {
        out.push(violation('git-branch-inventory', field, `${where}: ${branch[field]}`))
      }
    }
    inventory.push({
      name,
      base: branch.base || null,
      ahead: Number(branch.ahead) || 0,
      behind: Number(branch.behind) || 0,
      changed: Array.isArray(branch.changed) ? branch.changed : [],
      deleted: Array.isArray(branch.deleted) ? branch.deleted : [],
      conflict: branch.conflict === true || (branch.mergeTreeExit !== undefined && Number(branch.mergeTreeExit) !== 0),
    })
  }
  for (const [index, claim] of (Array.isArray(input.claims) ? input.claims : []).entries()) {
    const text = String(claim || '')
    const covered = inventory.some((branch) => branch.name && text.includes(branch.name))
    const referenced = /[\w./-]+\.\w+(?::\d+)?/.test(text)
    if (!covered && !referenced) {
      out.push(violation('git-branch-inventory', 'claim_evidence', `claim ${index + 1}: ${text || '(leer)'}`))
    }
  }
  return result('git-branch-inventory', { status: out.length ? 'partial' : 'complete', branches: inventory }, out)
}
