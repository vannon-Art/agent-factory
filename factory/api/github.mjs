// GitHub-Anbindung und Branch-Pipeline: echte Kommandos (git, gh) im
// Workspace-Ordner, keine Shell, keine ungeprueften Argumente. Jede Antwort
// nennt nur, was ein Kommando wirklich geliefert hat; fehlt ein Werkzeug,
// steht das als ehrlicher Befund da statt als erfundenes "verbunden".
import { spawn, spawnSync } from 'node:child_process'

export const BRANCH_NAME_MAX = 80
export const COMMIT_MESSAGE_MAX = 200
export const FACTORY_BRANCH_PREFIX = 'factory/'
const DEFAULT_TIMEOUT_MS = 20000
const BRANCH_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$/

export function defaultRun({ command, args, cwd, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  const result = spawnSync(command, args, {
    cwd, timeout: timeoutMs, encoding: 'utf8', shell: false, windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const missing = result.error?.code === 'ENOENT'
  return {
    status: missing ? 127 : (typeof result.status === 'number' ? result.status : 1),
    stdout: String(result.stdout ?? ''),
    stderr: String(result.stderr ?? ''),
    missing,
    timedOut: result.error?.code === 'ETIMEDOUT',
  }
}

export function defaultSpawn({ command, args, cwd }) {
  const child = spawn(command, args, { cwd, detached: true, stdio: 'ignore', shell: false, windowsHide: true })
  if (child && typeof child.on === 'function') child.on('error', () => {})
  if (child && typeof child.unref === 'function') child.unref()
  return { started: true }
}

// Branch-Namen strict: kein Leerzeichen, kein "..", kein fuehrendes "-",
// keine Steuerzeichen, damit kein Argument zu einem Schalter wird.
export function branchNameError(name) {
  const clean = typeof name === 'string' ? name.trim() : ''
  if (!clean) return 'Branch-Name fehlt.'
  if (clean.length > BRANCH_NAME_MAX) return `Branch-Name ist zu lang (max. ${BRANCH_NAME_MAX} Zeichen).`
  if (!BRANCH_RE.test(clean) || clean.includes('..') || clean.includes('//')) {
    return 'Branch-Name ungueltig: erlaubt sind Buchstaben, Zahlen, ".", "_", "-" und "/" (nicht am Anfang).'
  }
  return ''
}

// Wegwerf-Branch der Factory: eigener Name, damit ohne Eingabe niemals main
// oder der Arbeitsbranch des Nutzers beschrieben wird. Frei waehlbar bleibt frei.
export function factoryBranchName({ workspaceId = '', now = Date.now() } = {}) {
  const slug = String(workspaceId || 'werkstatt').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'werkstatt'
  const when = new Date(Number.isFinite(now) ? now : Date.now()).toISOString()
  const stamp = `${when.slice(0, 10).replace(/-/g, '')}-${when.slice(11, 16).replace(':', '')}`
  return `${FACTORY_BRANCH_PREFIX}${slug}-${stamp}`
}

export function commitMessageError(message) {
  const clean = typeof message === 'string' ? message.trim() : ''
  if (!clean) return 'Commit-Nachricht fehlt.'
  if (clean.length > COMMIT_MESSAGE_MAX) return `Commit-Nachricht ist zu lang (max. ${COMMIT_MESSAGE_MAX} Zeichen).`
  if (/[\r\n]/.test(clean)) return 'Commit-Nachricht bleibt in einer Zeile.'
  return ''
}

// Entfernte URL: https, ssh oder git-Form. Nur Host, Owner und Repo, nie
// Zugangsdaten oder Query-Teile.
export function parseRemoteUrl(url) {
  const raw = typeof url === 'string' ? url.trim() : ''
  if (!raw) return null
  let host = ''
  let pathname = ''
  const ssh = raw.match(/^(?:ssh:\/\/)?git@([^:/]+)[:/](.+)$/i)
  if (ssh) {
    host = ssh[1].toLowerCase()
    pathname = ssh[2]
  } else {
    try {
      const parsed = new URL(raw)
      host = parsed.hostname.toLowerCase()
      pathname = parsed.pathname.replace(/^\//, '')
    } catch {
      return null
    }
  }
  const parts = pathname.replace(/\/+$/, '').split('/').filter(Boolean)
  if (parts.length < 2) return null
  const repo = parts[parts.length - 1].replace(/\.git$/i, '')
  const owner = parts[parts.length - 2]
  if (!owner || !repo) return null
  return { host, owner, repo }
}

// Oeffentliche Remote-Sicht: nie Zugangsdaten, Query oder Fragment. Die
// ssh-Form (git@host:owner/repo) bleibt lesbar, sonst zaehlen Schema, Host
// und Pfad. Unbekannte Formen (z. B. lokale Host-Pfade) ergeben null.
export function sanitizeRemoteUrl(raw) {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (!text) return null
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    try {
      const parsed = new URL(text)
      if (!parsed.hostname) return null
      return `${parsed.protocol}//${parsed.hostname}${parsed.pathname}`.replace(/\/+$/, '')
    } catch {
      return null
    }
  }
  const scp = text.match(/^([^@/\s]+)@([^:/\s]+):(.+)$/)
  // Nur der uebliche git-Benutzer bleibt sichtbar; ein Token als Benutzername
  // (ghp_...@host:owner/repo) faellt weg.
  if (scp) return `${scp[1] === 'git' ? 'git@' : ''}${scp[2]}:${scp[3]}`
  return null
}

// Fehlerausgaben von git oder gh koennen Remote-URLs mit Token oder bekannte
// GitHub-Token tragen; die oeffentliche Antwort bekommt nur die Wade davon.
// Entfernt URL- und SCP-Zugangsdaten, Query/Fragment einer URL und bekannte
// Token-Praefixe.
export function redactCredentials(text) {
  return String(text ?? '')
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^/\s@]+@/gi, '$1')
    .replace(/\b[^\s/:@]+@([A-Za-z0-9.-]+:)/g, '$1')
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/[^\s"'<>?#]+)[?#][^\s"'<>]*/gi, '$1')
    .replace(/\b(token|access_token|api_key|key|secret|password)=[^\s&"']+/gi, '$1=[redigiert]')
    .replace(/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g, '[redigiert]')
}

// gh auth status schreibt je nach Version auf stdout oder stderr; geprueft
// wird beides zusammen mit dem Exit-Code.
export function parseGhAuthStatus({ status = 1, stdout = '', stderr = '' } = {}) {
  const text = `${stdout}\n${stderr}`
  const loggedIn = status === 0 && /Logged in to [^ ]+ (?:account )?\S+/i.test(text)
  const user = (text.match(/Logged in to [^ ]+ (?:account )?(\S+)/i) || [])[1] || null
  const scopesLine = (text.match(/Token scopes:\s*(.+)/i) || [])[1] || ''
  const scopes = scopesLine.split(',').map((entry) => entry.replace(/['"]/g, '').trim()).filter(Boolean)
  return { authenticated: loggedIn, user: loggedIn ? user : null, scopes }
}

export function isGithubHost(host) {
  const value = typeof host === 'string' ? host.toLowerCase() : ''
  return value === 'github.com' || value === 'www.github.com' || value.endsWith('.github.com')
}

export function gitStatus({ root, workspaceId = '', run = defaultRun } = {}) {
  const result = {
    workspace: workspaceId,
    git: { available: false, repository: false, branch: null, remote: null, remoteHost: null, dirty: null },
    gh: { installed: false, authenticated: false, user: null, scopes: [] },
    github: null,
  }
  const inside = run({ command: 'git', args: ['rev-parse', '--is-inside-work-tree'], cwd: root })
  if (inside.missing) return result
  result.git.available = true
  if (inside.status !== 0 || inside.stdout.trim() !== 'true') return result
  result.git.repository = true
  const branch = run({ command: 'git', args: ['rev-parse', '--abbrev-ref', 'HEAD'], cwd: root })
  if (branch.status === 0 && branch.stdout.trim()) {
    const name = branch.stdout.trim()
    result.git.branch = name === 'HEAD' ? null : name
  }
  const remote = run({ command: 'git', args: ['remote', 'get-url', 'origin'], cwd: root })
  if (remote.status === 0 && remote.stdout.trim()) {
    const parsed = parseRemoteUrl(remote.stdout)
    result.git.remote = sanitizeRemoteUrl(remote.stdout)
    result.git.remoteHost = parsed ? parsed.host : null
    if (parsed) result.githubRepo = { owner: parsed.owner, repo: parsed.repo, host: parsed.host }
  }
  const porcelain = run({ command: 'git', args: ['status', '--porcelain'], cwd: root })
  if (porcelain.status === 0) result.git.dirty = porcelain.stdout.split('\n').some((line) => line.trim().length > 0)
  const ghVersion = run({ command: 'gh', args: ['--version'], cwd: root })
  result.gh.installed = ghVersion.status === 0 && !ghVersion.missing
  if (result.gh.installed) {
    const auth = run({ command: 'gh', args: ['auth', 'status'], cwd: root })
    const parsedAuth = parseGhAuthStatus(auth)
    result.gh.authenticated = parsedAuth.authenticated
    result.gh.user = parsedAuth.user
    result.gh.scopes = parsedAuth.scopes
  }
  const repo = result.githubRepo || null
  if (repo) delete result.githubRepo
  if (repo && repo.host && isGithubHost(repo.host)) {
    result.github = {
      connected: Boolean(result.gh.authenticated),
      owner: repo.owner, repo: repo.repo, host: repo.host,
      reason: result.gh.authenticated ? null : 'gh_not_authenticated',
    }
  }
  return result
}

// OAuth-Verbindung ueber gh: gh fuehrt den Web-/Device-Flow selbst durch
// (GitHub-OAuth), der Daemon startet ihn nur und meldet den Status danach
// ehrlich ueber GET. Ohne gh gibt es keine Verbindung.
export function startGithubConnect({ root, run = defaultRun, spawnFn = defaultSpawn } = {}) {
  const version = run({ command: 'gh', args: ['--version'], cwd: root })
  if (version.missing || version.status !== 0) return { ok: false, code: 'gh_missing' }
  spawnFn({ command: 'gh', args: ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web', '--skip-ssh-key'], cwd: root })
  return { ok: true, started: true, hint: 'Der Browser oeffnet GitHub; danach Status neu pruefen.' }
}

function step(id, label, ok, detail = '') {
  return { id, label, ok: Boolean(ok), detail: String(detail ?? '').replace(/\s+/g, ' ').trim().slice(0, 240) }
}

function outputOf(result) {
  const raw = [result?.stderr, result?.stdout].filter((entry) => typeof entry === 'string' && entry.trim()).join(' ').trim()
  return redactCredentials(raw)
}

// Branch-Pipeline mit Preflight: erst Lage pruefen (Repo, Remote, Auth), dann
// Branch anlegen/wechseln, Aenderungen committen, Branch pushen. Jeder Schritt
// ist ehrlich ok oder rot; nach einem roten Schritt laeuft nichts weiter.
// Oeffentliche Sicht ohne Host-Pfade: Workspace-Pfade werden aus allen
// Textfeldern der Antwort gewaschen, egal was ein Schritt meldet.
export function withoutHostPaths(value, root) {
  const marker = 'im Workspace'
  if (typeof value === 'string') return root ? value.split(root).join(marker) : value
  if (Array.isArray(value)) return value.map((entry) => withoutHostPaths(entry, root))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, withoutHostPaths(entry, root)]))
  }
  return value
}

export function runBranchPipeline({ root, branch, message, workspaceId = '', now = Date.now, run = defaultRun } = {}) {
  const steps = []
  const branchError = String(branch ?? '').trim() ? branchNameError(branch) : ''
  const messageError = commitMessageError(message)
  const inside = run({ command: 'git', args: ['rev-parse', '--is-inside-work-tree'], cwd: root })
  if (inside.missing) {
    steps.push(step('repo', 'Repository pruefen', false, 'git ist nicht installiert'))
    return { ok: false, branch: null, steps }
  }
  if (inside.status !== 0 || inside.stdout.trim() !== 'true') {
    steps.push(step('repo', 'Repository pruefen', false, outputOf(inside) || 'kein Git-Repository im Workspace'))
    return { ok: false, branch: null, steps }
  }
  // Ehrlich, aber ohne Host-Pfade: die oeffentliche Sicht nennt den Ort nie.
  steps.push(step('repo', 'Repository pruefen', true, 'Repository gefunden'))
  const remote = run({ command: 'git', args: ['remote', 'get-url', 'origin'], cwd: root })
  const parsed = remote.status === 0 ? parseRemoteUrl(remote.stdout) : null
  if (!parsed) {
    steps.push(step('remote', 'Remote pruefen', false, 'kein origin-Remote'))
    return { ok: false, branch: null, steps }
  }
  const githubHost = isGithubHost(parsed.host)
  steps.push(step('remote', 'Remote pruefen', true, `${parsed.host}/${parsed.owner}/${parsed.repo}`))
  const ghVersion = run({ command: 'gh', args: ['--version'], cwd: root })
  const ghInstalled = ghVersion.status === 0 && !ghVersion.missing
  let authenticated = false
  if (ghInstalled) {
    const auth = run({ command: 'gh', args: ['auth', 'status'], cwd: root })
    authenticated = parseGhAuthStatus(auth).authenticated
  }
  steps.push(step('auth', 'GitHub-Verbindung pruefen', authenticated,
    authenticated ? 'gh ist angemeldet' : (ghInstalled ? 'gh ist nicht angemeldet' : 'gh ist nicht installiert')))
  if (!authenticated && githubHost) return { ok: false, branch: null, steps }
  if (branchError) {
    steps.push(step('branch', 'Branch anlegen oder wechseln', false, branchError))
    return { ok: false, branch: null, steps }
  }
  // Leerer Name: Wegwerf-Branch der Factory statt main oder Arbeitsbranch.
  const wanted = String(branch ?? '').trim() || factoryBranchName({ workspaceId, now })
  const exists = run({ command: 'git', args: ['rev-parse', '--verify', '--quiet', `refs/heads/${wanted}`], cwd: root })
  const switched = exists.status === 0
    ? run({ command: 'git', args: ['switch', wanted], cwd: root })
    : run({ command: 'git', args: ['switch', '-c', wanted], cwd: root })
  if (switched.status !== 0) {
    steps.push(step('branch', 'Branch anlegen oder wechseln', false, outputOf(switched) || 'Wechsel fehlgeschlagen'))
    return { ok: false, branch: null, steps }
  }
  steps.push(step('branch', 'Branch anlegen oder wechseln', true, switched ? wanted : ''))
  if (messageError) {
    steps.push(step('commit', 'Aenderungen committen', false, messageError))
    return { ok: false, branch: wanted, steps }
  }
  const status = run({ command: 'git', args: ['status', '--porcelain'], cwd: root })
  const dirty = status.status === 0 && status.stdout.split('\n').some((line) => line.trim().length > 0)
  if (dirty) {
    const added = run({ command: 'git', args: ['add', '-A'], cwd: root })
    if (added.status !== 0) {
      steps.push(step('commit', 'Aenderungen committen', false, outputOf(added) || 'git add fehlgeschlagen'))
      return { ok: false, branch: wanted, steps }
    }
    const committed = run({ command: 'git', args: ['commit', '-m', String(message).trim()], cwd: root })
    if (committed.status !== 0) {
      steps.push(step('commit', 'Aenderungen committen', false, outputOf(committed) || 'git commit fehlgeschlagen'))
      return { ok: false, branch: wanted, steps }
    }
    steps.push(step('commit', 'Aenderungen committen', true, String(message).trim()))
  } else {
    steps.push(step('commit', 'Aenderungen committen', true, 'keine Aenderungen im Workspace'))
  }
  const pushed = run({ command: 'git', args: ['push', '-u', 'origin', wanted], cwd: root })
  steps.push(step('push', 'Branch zu origin pushen', pushed.status === 0, pushed.status === 0 ? `origin/${wanted}` : (outputOf(pushed) || 'git push fehlgeschlagen')))
  return { ok: steps.every((entry) => entry.ok), branch: wanted, steps }
}
