// Fabrik-Zweig und Push-Ziel: ein Auftrag, ein Zweig, ein Ziel.
//
// Der Klon liegt in der Fabrik, und der einzige Push-Pfad fuehrt auf
// `Factory-Branch`, solange der Benutzer nichts anderes vorgibt. Ein Push auf
// den Basisbranch ist damit eine ausdrueckliche Entscheidung, kein Versehen.
import { conflict } from '../domain/errors.mjs'
import { FACTORY_BRANCH, checkBranch, connectionToken, pushTarget, repoById } from './store.mjs'
import { git, gitAuthArgs } from './git.mjs'

// Existiert der Zweig schon, wird er ausgecheckt und per `--ff-only` auf den
// Remote-Stand gebracht — ohne lokale Arbeit zu werfen. Ein divergierender
// lokaler Stand bleibt stehen und wird als `localAhead` benannt.
export async function ensureFactoryBranch(localPath, { defaultBranch = 'main' } = {}) {
  await git([...gitAuthArgs(connectionToken()), 'fetch', '--prune', 'origin'], localPath, { allowFailure: true, timeoutMs: 120000 })
  const remote = await git(['rev-parse', '--verify', `refs/remotes/origin/${FACTORY_BRANCH}`], localPath, { allowFailure: true, timeoutMs: 10000 })
  const local = await git(['rev-parse', '--verify', `refs/heads/${FACTORY_BRANCH}`], localPath, { allowFailure: true, timeoutMs: 10000 })
  let created = false
  let updated = false
  let localAhead = false
  let checkoutFailed = ''
  if (remote.ok) {
    if (local.ok) {
      const switched = await git(['checkout', FACTORY_BRANCH], localPath, { allowFailure: true, timeoutMs: 30000 })
      if (!switched.ok) checkoutFailed = switched.stderr || 'checkout fehlgeschlagen'
      else {
        const merge = await git(['merge', '--ff-only', `origin/${FACTORY_BRANCH}`], localPath, { allowFailure: true, timeoutMs: 60000 })
        if (merge.ok) updated = true
        else localAhead = true
      }
    } else {
      const switched = await git(['checkout', '-b', FACTORY_BRANCH, '--track', `origin/${FACTORY_BRANCH}`], localPath, { allowFailure: true, timeoutMs: 30000 })
      if (!switched.ok) checkoutFailed = switched.stderr || 'checkout fehlgeschlagen'
      else created = true
    }
  } else if (local.ok) {
    const switched = await git(['checkout', FACTORY_BRANCH], localPath, { allowFailure: true, timeoutMs: 30000 })
    if (!switched.ok) checkoutFailed = switched.stderr || 'checkout fehlgeschlagen'
    // Kein Remote-Zweig, aber lokaler Stand: nichts zu holen, nichts zu werfen.
    const ahead = await git(['rev-list', '--count', `origin/${defaultBranch}..${FACTORY_BRANCH}`], localPath, { allowFailure: true, timeoutMs: 10000 })
    localAhead = ahead.ok && Number(ahead.stdout) > 0
  } else {
    const base = await git(['rev-parse', '--verify', `refs/remotes/origin/${defaultBranch}`], localPath, { allowFailure: true, timeoutMs: 10000 })
    const start = base.ok ? `origin/${defaultBranch}` : defaultBranch
    const switched = await git(['checkout', '-b', FACTORY_BRANCH, start], localPath, { allowFailure: true, timeoutMs: 30000 })
    if (!switched.ok) checkoutFailed = switched.stderr || 'checkout fehlgeschlagen'
    else created = true
  }
  const head = await git(['rev-parse', '--abbrev-ref', 'HEAD'], localPath, { allowFailure: true, timeoutMs: 10000 })
  return {
    branch: FACTORY_BRANCH,
    head: head.stdout || '',
    created,
    updated,
    localAhead,
    remoteExists: remote.ok,
    ...(checkoutFailed ? { reason: checkoutFailed.slice(0, 300) } : {}),
  }
}

// Push-Ziel des Repositories: der Fabrik-Zweig, ausser der Benutzer hat ein
// anderes Ziel ausdruecklich gesetzt.
export function pushTargetFor(id, { branch = '', explicit = false } = {}) {
  const repo = repoById(id)
  const target = pushTarget(repo.id)
  const wanted = String(branch || '').trim()
  if (!wanted) return { repoId: repo.id, branch: target, explicit: false, defaultBranch: repo.default_branch }
  const clean = checkBranch(wanted)
  if (clean === target) return { repoId: repo.id, branch: clean, explicit: false, defaultBranch: repo.default_branch }
  if (explicit !== true) {
    throw Object.assign(
      conflict(`Push auf ${clean} ist gesperrt: Ziel ist ${target}. Ein anderes Ziel muss ausdruecklich gesetzt werden.`),
      { code: clean === repo.default_branch ? 'push_target_main' : 'push_target_foreign' },
    )
  }
  return { repoId: repo.id, branch: clean, explicit: true, defaultBranch: repo.default_branch }
}

// Ein Push aus dem Fabrik-Klon geht nur auf das gesetzte Ziel. Getrennt von der
// Git-QA-Pipeline: die pusht eigene `factory/integration/<branch>`-Refs.
export async function pushRepoBranch(id, { branch = '', explicit = false, confirm = false } = {}) {
  const repo = repoById(id)
  if (confirm !== true) throw conflict('Push muss ausdruecklich bestaetigt werden')
  const target = pushTargetFor(repo.id, { branch, explicit })
  const pushed = await git([...gitAuthArgs(connectionToken()), 'push', '--porcelain', 'origin', `${target.branch}:${target.branch}`], repo.local_path, { timeoutMs: 120000 })
  return { repoId: repo.id, branch: target.branch, explicit: target.explicit, output: pushed.stdout }
}
