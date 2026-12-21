// GitHub-Panel-Helfer: Status ehrlich beschriften, Branch- und Commit-Eingaben
// pruefen und die Pipeline-Schritte lesbar machen. Kein DOM, keine erfundenen
// Zustaende; fehlende Werte heissen schlicht "unbekannt".
const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export const BRANCH_NAME_MAX = 80
export const COMMIT_MESSAGE_MAX = 200
export const FACTORY_BRANCH_PREFIX = 'factory/'

export function branchNameError(name) {
  const text = clean(name)
  if (!text) return 'Branch-Name fehlt.'
  if (text.length > BRANCH_NAME_MAX) return `Branch-Name ist zu lang (max. ${BRANCH_NAME_MAX} Zeichen).`
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$/.test(text) || text.includes('..') || text.includes('//')) {
    return 'Branch-Name ungueltig: erlaubt sind Buchstaben, Zahlen, ".", "_", "-" und "/".'
  }
  return ''
}

// Wegwerf-Branch der Factory (gleicher Name wie der Server): Standard, wenn
// der Nutzer keinen eigenen Branch eintraegt, damit main unberuehrt bleibt.
export function factoryBranchName({ workspaceId = '', now = Date.now() } = {}) {
  const slug = clean(workspaceId).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'werkstatt'
  const when = new Date(Number.isFinite(now) ? now : Date.now()).toISOString()
  const stamp = `${when.slice(0, 10).replace(/-/g, '')}-${when.slice(11, 16).replace(':', '')}`
  return `${FACTORY_BRANCH_PREFIX}${slug}-${stamp}`
}

export function commitMessageError(message) {
  const text = clean(message)
  if (!text) return 'Commit-Nachricht fehlt.'
  if (text.length > COMMIT_MESSAGE_MAX) return `Commit-Nachricht ist zu lang (max. ${COMMIT_MESSAGE_MAX} Zeichen).`
  if (/[\r\n]/.test(text)) return 'Commit-Nachricht bleibt in einer Zeile.'
  return ''
}

export function githubView(payload) {
  const source = isRecord(payload) ? payload : {}
  const git = isRecord(source.git) ? source.git : {}
  const gh = isRecord(source.gh) ? source.gh : {}
  const github = isRecord(source.github) ? source.github : null
  return {
    available: git.available === true,
    repository: git.repository === true,
    branch: clean(git.branch) || null,
    remote: clean(git.remote) || null,
    remoteHost: clean(git.remoteHost) || null,
    dirty: typeof git.dirty === 'boolean' ? git.dirty : null,
    ghInstalled: gh.installed === true,
    ghUser: clean(gh.user) || null,
    authenticated: gh.authenticated === true,
    connected: Boolean(github && github.connected === true),
    slug: github && clean(github.owner) && clean(github.repo) ? `${clean(github.owner)}/${clean(github.repo)}` : null,
    reason: github ? clean(github.reason) || null : null,
  }
}

export function githubStateLabel(view) {
  const state = isRecord(view) ? view : githubView(view)
  if (!state.available) return 'git ist nicht installiert oder nicht erreichbar.'
  if (!state.repository) return 'Kein Git-Repository in diesem Projekt.'
  if (!state.remote) return 'Kein origin-Remote eingerichtet.'
  if (!state.ghInstalled) return 'gh ist nicht installiert; eine GitHub-Verbindung braucht die CLI.'
  if (!state.authenticated) return 'gh ist nicht angemeldet. Mit GitHub verbinden startet die OAuth-Anmeldung.'
  if (!state.connected) return 'Angemeldet, aber der Remote zeigt nicht auf GitHub.'
  return `Mit GitHub verbunden: ${state.slug || 'Repo unbekannt'}.`
}

export function pipelineSummary(result) {
  const source = isRecord(result) ? result : {}
  const steps = Array.isArray(source.steps)
    ? source.steps
      .filter((entry) => isRecord(entry) && (clean(entry.id) || clean(entry.label)))
      .map((entry) => ({
        id: clean(entry.id) || 'schritt',
        label: clean(entry.label) || clean(entry.id),
        ok: entry.ok === true,
        detail: clean(entry.detail),
      }))
    : []
  const passed = steps.filter((entry) => entry.ok).length
  return {
    ok: source.ok === true,
    branch: clean(source.branch) || null,
    steps,
    passed,
    total: steps.length,
  }
}
