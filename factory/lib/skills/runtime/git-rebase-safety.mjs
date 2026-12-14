// Skill `git-rebase-safety` als Skript: Rebase nur im Wegwerf-Worktree,
// Push nur als neuer factory/integration-Ref mit --force-with-lease.
import { result, violation } from './_shared.mjs'

export const meta = {
  id: 'git-rebase-safety',
  file: 'factory/skill/git-rebase-safety.md',
  purpose: 'Rebase im Wegwerf-Worktree, abgesicherter Push, keine main-Aenderung.',
  roles: ['git-rebaser', 'git-integrator'],
}

const ACTIONS = ['rebase', 'abort', 'none']
const PUSH_REF = /^factory\/integration\/[\w./-]+$/

export function run(input = {}) {
  const out = []
  const action = String(input.action || 'none')
  if (!ACTIONS.includes(action)) out.push(violation('git-rebase-safety', 'action', action))
  const checkedOut = String(input.checkedOutBranch || '').trim()
  if (action === 'rebase') {
    const worktree = String(input.worktree || '')
    if (!worktree.trim()) out.push(violation('git-rebase-safety', 'worktree', 'Rebase ohne Worktree'))
    if (checkedOut && (worktree === checkedOut || String(input.worktreeBranch || '') === checkedOut)) {
      out.push(violation('git-rebase-safety', 'user_branch', `Rebase auf ${checkedOut}`))
    }
    if (!String(input.base || '').trim()) {
      out.push(violation('git-rebase-safety', 'base', 'Basis fehlt oder ist veraltet'))
    }
  }
  const pushRef = String(input.pushRef || '').trim()
  if (pushRef) {
    if (!PUSH_REF.test(pushRef)) out.push(violation('git-rebase-safety', 'push_ref', pushRef))
    if (input.forceWithLease !== true) {
      out.push(violation('git-rebase-safety', 'force_with_lease', 'Push ohne --force-with-lease'))
    }
  }
  if (input.pushMain === true || pushRef === 'main' || pushRef === 'refs/heads/main') {
    out.push(violation('git-rebase-safety', 'push_main', 'Push auf main'))
  }
  if (input.deleteBranch) out.push(violation('git-rebase-safety', 'delete_branch', 'Branch loeschen'))
  if (input.forcePushUserBranch) {
    out.push(violation('git-rebase-safety', 'force_user_branch', 'Force-Push auf Nutzerbranch'))
  }
  if (Array.isArray(input.conflicts) && input.conflicts.length && action === 'rebase') {
    out.push(violation('git-rebase-safety', 'conflict_abort', 'Konflikt im Rebase: --abort statt weiter'))
  }
  return result('git-rebase-safety', { status: out.length ? 'partial' : 'complete', action }, out)
}
