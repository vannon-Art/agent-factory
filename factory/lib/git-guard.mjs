// Lesende Git-Befehle erlaubt, schreibende gesperrt. Statische Pruefung wie
// der ganze Shell-Guard: kein Container, keine Semantik-Garantie — die
// Schreibgrenze bleibt, dass .git selbst ein geschuetzter Pfad ist und
// Veroeffentlichung nur ueber den Release-Service laeuft.
const GIT_READ_ONLY = new Set([
  'status', 'log', 'diff', 'show', 'blame', 'grep', 'ls-files', 'rev-parse',
  'describe', 'shortlog', 'whatchanged', 'cat-file', 'ls-tree', 'name-rev',
  'var', 'count-objects', 'help',
])
const GIT_VALUE_FLAGS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--super-prefix'])

export function gitReadOnlyAllowed(words, index) {
  const args = words.slice(index + 1)
  let sub = ''
  let rest = []
  for (let i = 0; i < args.length; i += 1) {
    if (GIT_VALUE_FLAGS.has(args[i])) { i += 1; continue }
    if (args[i].startsWith('-')) continue
    sub = args[i]
    rest = args.slice(i + 1)
    break
  }
  if (!sub) return true
  if (rest.some((arg) => arg.startsWith('--output') || arg.startsWith('--ext-diff')
    || arg.startsWith('--textconv') || arg === '--open-files-in-pager')) return false
  if (sub === 'branch' || sub === 'remote') return rest.every((arg) => arg.startsWith('-'))
  if (sub === 'tag') return rest.some((arg) => arg === '-l' || arg === '--list')
  if (sub === 'worktree') return !rest.length || rest[0] === 'list'
  if (sub === 'submodule') return rest[0] === 'status'
  if (sub === 'stash') return rest[0] === 'list' || rest[0] === 'show'
  return GIT_READ_ONLY.has(sub)
}
