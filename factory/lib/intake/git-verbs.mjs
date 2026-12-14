// Eine Wahrheit fuer Git-Verben: Klassifikation und Runtime-Probe lesen
// dieselbe Liste. Ohne diese Datei driften "lesend" und "erlaubt" auseinander.
export const GIT_READ = Object.freeze([
  'status', 'log', 'diff', 'show', 'rev-parse', 'ls-files', 'blame',
  'describe', 'shortlog', 'whatchanged', 'grep',
])

// Diese Verben sind nur ohne Ziel lesend: `branch` listet, `branch -D main`
// loescht. `tag`/`remote` haben dieselbe Kante.
export const GIT_CONDITIONAL = Object.freeze(['branch', 'tag', 'remote'])

export function isGitReadVerb(sub) {
  return GIT_READ.includes(String(sub || '').toLowerCase())
}

export function isGitConditionalVerb(sub) {
  return GIT_CONDITIONAL.includes(String(sub || '').toLowerCase())
}
