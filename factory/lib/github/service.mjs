// Verbundene Repositories und ihre Worktrees. Klone liegen unter dem
// Datenverzeichnis, nie im Projekt; jeder git-Aufruf ist ein execFile ohne
// Shell, mit festem Zeitbudget und deaktiviertem Terminal-Prompt.
import path from 'node:path'
import { existsSync } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import {
  connectionToken, findRepo, listRepos, repoById, repoPaths, saveRepo,
  checkBranch, checkFullName, repoSlug, worktreeSlug, assertInside, REPOS_ROOT,
} from './store.mjs'
import { createPullRequest as githubCreatePullRequest, listPulls, repoInfo } from './api.mjs'
import { badRequest, conflict } from '../domain/errors.mjs'
import { git, gitAuthArgs } from './git.mjs'
import { ensureFactoryBranch } from './push.mjs'

// Fabrik-Zweig und Push-Ziel liegen in `push.mjs`; hier bleiben sie sichtbar,
// weil jeder bestehende Import aus `service.mjs` weiterlaeuft.
export { ensureFactoryBranch, pushTargetFor, pushRepoBranch } from './push.mjs'

// Die Auth-Argumente kommen aus git.mjs: Clone, Fetch und Push desselben
// Konnektors muessen dieselbe Header-Form nutzen, sonst haengt ein privates
// Repo nach dem erfolgreichen Clone an Umgebungs-Credentials fest.

async function isGitRepo(dir) {
  if (!existsSync(dir)) return false
  const probe = await git(['rev-parse', '--git-dir'], dir, { allowFailure: true, timeoutMs: 10000 })
  return probe.ok
}

// Nur HTTPS ist ein GitHub-Remote. Ein `file://`- oder `git://`-Ziel kaeme
// sonst aus einer API-Antwort und liesse den Daemon lokale Pfade klonen; der
// Test darf das ausdruecklich, weil er genau das pruefen will.
function cloneTarget(raw, allowFileUrls) {
  let url
  try { url = new URL(String(raw || '')) } catch { throw conflict('GitHub lieferte keine gueltige Clone-URL') }
  if (url.protocol === 'https:') return url.toString()
  if (allowFileUrls && url.protocol === 'file:') return url.toString()
  throw conflict(`Clone-URL mit Protokoll ${url.protocol} wird nicht akzeptiert`)
}

export async function connectRepo(fullName, { fetchImpl, root, token, allowFileUrls = false } = {}) {
  const name = checkFullName(fullName)
  const auth = token || connectionToken()
  if (!auth) throw conflict('GitHub ist nicht verbunden')
  const existing = findRepo(name)
  // Eine DB-Zeile ohne Klon ist keine Verbindung. Sonst zeigt die UI ein
  // Repository, dessen Worktrees dauerhaft mit "not a git repository" sterben.
  if (existing && await isGitRepo(existing.local_path)) {
    // Trotzdem nachfragen: ein Reconnect kann einen neuen Default-Branch
    // mitbringen, und die Anzeige soll nicht den alten nennen.
    const info = await repoInfo(existing.full_name, { token: auth, fetchImpl })
    const repo = saveRepo({ fullName: existing.full_name, defaultBranch: info.defaultBranch, localPath: existing.local_path })
    const workBranch = await ensureFactoryBranch(
      repo.local_path, { defaultBranch: repo.default_branch })
    return { ...repo, workBranch, existing: true }
  }
  const info = await repoInfo(name, { token: auth, fetchImpl })
  const base = root ? path.join(root, 'repos') : REPOS_ROOT
  const localPath = existing?.local_path || path.join(base, repoSlug(name))
  if (existsSync(localPath)) {
    // Ein fremdes Verzeichnis wird nicht geloescht, auch nicht "nur schnell".
    // Wer hier etwas anderes abgelegt hat, bekommt die Entscheidung zurueck.
    throw conflict(`Zielverzeichnis existiert und ist kein Git-Repository: ${localPath}`)
  }
  await mkdir(base, { recursive: true })
  const url = cloneTarget(info.cloneUrl || `https://github.com/${name}.git`, allowFileUrls)
  // Erst in einen eigenen Staging-Ordner klonen, dann atomar umbenennen: zwei
  // gleichzeitige Connects sehen sonst beide "frei" und einer stirbt mitten
  // im Klon mit einer rohen git-Meldung.
  const staging = `${localPath}.clone-${process.pid}`
  await rm(staging, { recursive: true, force: true })
  await git([...gitAuthArgs(auth), 'clone', '--quiet', url, staging], base, { timeoutMs: 180000 })
  try {
    await rename(staging, localPath)
  } catch (error) {
    await rm(staging, { recursive: true, force: true })
    throw conflict(`Zielverzeichnis wurde waehrend des Klons belegt: ${localPath} (${error.code || 'rename'})`)
  }
  const repo = saveRepo({ fullName: name, defaultBranch: info.defaultBranch, localPath })
  // Der Klon ist der Arbeitsbaum der Fabrik. Er steht sofort auf dem
  // Fabrik-Zweig, damit kein spaeterer Push versehentlich den Basisbranch
  // trifft.
  const workBranch = await ensureFactoryBranch(
    repo.local_path, { defaultBranch: repo.default_branch })
  return { ...repo, workBranch, existing: false }
}

// Keine Host-Pfade in der API: die UI braucht den Namen, nicht das
// Dateisystem. Worktree-Pfade sind die Ausnahme, weil sie die ID zum
// Entfernen sind — sie liegen aber immer unter dem Datenverzeichnis.
export async function syncRepo(id) {
  const repo = repoById(id)
  await git([...gitAuthArgs(connectionToken()), 'fetch', '--prune', 'origin'], repo.local_path, { timeoutMs: 120000 })
  return { repoId: repo.id, fullName: repo.full_name, syncedAt: new Date().toISOString() }
}

async function currentWorktrees(repo) {
  const result = await git(['worktree', 'list', '--porcelain'], repo.local_path, { allowFailure: true, timeoutMs: 10000 })
  if (!result.ok) return new Map()
  const map = new Map()
  for (const entry of parseWorktrees(result.stdout)) {
    if (entry.branch && !map.has(entry.branch)) map.set(entry.branch, entry)
  }
  return map
}

// Ohne Verbindung wird ein oeffentliches Repo direkt geklont; privat schlaes
// der Klon mit klarem Auth-Fehler fehl, statt "nicht verbunden" zu behaupten.
export async function ensureRepoByName(fullName, { root, allowFileUrls = false } = {}) {
  const name = checkFullName(fullName)
  const existing = findRepo(name)
  if (existing && await isGitRepo(existing.local_path)) return existing
  const token = connectionToken()
  if (token) return connectRepo(name, { root, token, allowFileUrls })
  const base = root ? path.join(root, 'repos') : REPOS_ROOT
  const localPath = existing?.local_path || path.join(base, repoSlug(name))
  if (existsSync(localPath)) {
    if (await isGitRepo(localPath)) {
      const branch = await git(['rev-parse', '--abbrev-ref', 'HEAD'], localPath, { allowFailure: true, timeoutMs: 10000 })
      const clean = branch.ok && branch.stdout ? branch.stdout : 'main'
      const repo = saveRepo({ fullName: name, defaultBranch: clean, localPath })
      const workBranch = await ensureFactoryBranch(repo.local_path, { defaultBranch: repo.default_branch })
      return { ...repo, workBranch, existing: true }
    }
    throw conflict(`Zielverzeichnis existiert und ist kein Git-Repository: ${localPath}`)
  }
  await mkdir(base, { recursive: true })
  const staging = `${localPath}.clone-${process.pid}`
  await rm(staging, { recursive: true, force: true })
  try {
    await git(['clone', '--quiet', `https://github.com/${name}.git`, staging], base, { timeoutMs: 180000 })
    await rename(staging, localPath)
  } catch (error) {
    await rm(staging, { recursive: true, force: true })
    const detail = String(error?.stderr || error?.message || error).slice(0, 400)
    const message = `Repository konnte nicht geklont werden: ${name} (${detail})${token ? '' : ' Bei privaten Repos ist eine GitHub-Verbindung oder ein Token erforderlich.'}`
    // Ein Git-404 ist ein Eingabefehler am Repo-Feld (unbekanntes Repo),
    // kein Konflikt im Systemzustand: Die Aufrufer (Job-Enqueue) melden
    // genau das als bad_request mit feld=repo. Netz- und Auth-Fehler
    // bleiben ehrlich conflict.
    if (/not found/i.test(detail)) throw Object.assign(badRequest(message), { feld: 'repo' })
    throw conflict(message)
  }
  const branch = await git(['rev-parse', '--abbrev-ref', 'HEAD'], localPath, { allowFailure: true, timeoutMs: 10000 })
  const defaultBranch = branch.ok && branch.stdout ? branch.stdout : 'main'
  const repo = saveRepo({ fullName: name, defaultBranch, localPath })
  const workBranch = await ensureFactoryBranch(repo.local_path, { defaultBranch: repo.default_branch })
  return { ...repo, workBranch, existing: false }
}

// Read-only overview. A GET must not fetch, rebase or write: the sync route is
// the only place that touches the remote. The table shows local and remote
// branches because a branch that only exists on GitHub is still integration
// material.
export async function branchOverview(id, { token = connectionToken(), fetchImpl } = {}) {
  const repo = repoById(id)
  const baseBranch = repo.default_branch
  const baseRef = `origin/${baseBranch}`
  const resolved = await git(['rev-parse', '--verify', `refs/remotes/${baseRef}`], repo.local_path, { allowFailure: true, timeoutMs: 10000 })
  if (!resolved.ok) {
    throw conflict(`Baseline ${baseRef} fehlt. Zuerst synchronisieren.`)
  }
  const refs = await git([
    'for-each-ref', '--format=%(refname:short)%09%(objectname:short)%09%(upstream:short)',
    'refs/heads', 'refs/remotes/origin',
  ], repo.local_path, { timeoutMs: 20000 })
  const branches = new Map()
  for (const line of refs.stdout.split(/\r?\n/)) {
    const [name, head, upstream] = line.split('\t')
    if (!name || name.endsWith('/HEAD') || name === 'origin') continue
    const remote = name.startsWith('origin/')
    const branch = remote ? name.slice('origin/'.length) : name
    if (!branch) continue
    const entry = branches.get(branch) || { name: branch, head: '', hasLocal: false, hasRemote: false, upstream: '' }
    if (remote) entry.hasRemote = true
    else entry.hasLocal = true
    entry.head = head || entry.head
    entry.upstream = upstream || entry.upstream
    branches.set(branch, entry)
  }
  const worktrees = await currentWorktrees(repo)
  let pulls = []
  if (token) {
    // All states: a merged PR is still the history of a branch. The table
    // prefers the open PR, but must not offer a second PR for a merged head.
    try { pulls = await listPulls(repo.full_name, { token, fetchImpl, state: 'all' }) } catch { pulls = [] }
  }
  const pullByHead = new Map()
  for (const pull of pulls) {
    const known = pullByHead.get(pull.head)
    if (!known || (pull.state === 'open' && known.state !== 'open')) pullByHead.set(pull.head, pull)
  }
  const rows = []
  for (const entry of [...branches.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 100)) {
    const ref = entry.hasLocal ? entry.name : `origin/${entry.name}`
    const range = `${baseRef}...${ref}`
    const counts = await git(['rev-list', '--left-right', '--count', range], repo.local_path, { allowFailure: true, timeoutMs: 20000 })
    const [behindRaw, aheadRaw] = counts.ok ? counts.stdout.split(/\s+/).map((value) => Number(value) || 0) : [0, 0]
    const changed = await git(['diff', '--name-only', range], repo.local_path, { allowFailure: true, timeoutMs: 20000 })
    const deleted = await git(['diff', '--diff-filter=D', '--name-only', range], repo.local_path, { allowFailure: true, timeoutMs: 20000 })
    const last = await git(['log', '-1', '--format=%h%x09%s', ref], repo.local_path, { allowFailure: true, timeoutMs: 10000 })
    const changedFiles = changed.ok ? changed.stdout.split(/\r?\n/).filter(Boolean).length : 0
    const deletedFiles = deleted.ok ? deleted.stdout.split(/\r?\n/).filter(Boolean).length : 0
    const isBase = entry.name === baseBranch
    const conflictCheck = isBase ? { ok: true, conflict: false } : await git(
      ['merge-tree', '--write-tree', '--no-messages', baseRef, ref],
      repo.local_path,
      { allowFailure: true, timeoutMs: 30000 },
    )
    // A command that does not know merge-tree is not a conflict. A non-zero
    // merge-tree is a conflict; that is the exit contract. Do not turn a
    // missing git feature into a fake conflict.
    const conflictKnown = isBase || !/unknown option|usage:/i.test(conflictCheck.stderr || '')
    const hasConflict = conflictKnown && !isBase && !conflictCheck.ok
    const pull = pullByHead.get(entry.name) || null
    rows.push({
      name: entry.name,
      head: entry.head,
      hasLocal: entry.hasLocal,
      hasRemote: entry.hasRemote,
      isBase,
      ahead: isBase ? 0 : aheadRaw,
      behind: isBase ? 0 : behindRaw,
      changedFiles: isBase ? 0 : changedFiles,
      deletedFiles: isBase ? 0 : deletedFiles,
      conflict: hasConflict,
      conflictKnown,
      riskLevel: isBase ? 0 : deletedFiles > 0 ? 4 : hasConflict ? 2 : aheadRaw > 0 ? 3 : 1,
      action: isBase ? 'base' : aheadRaw > 0 ? 'qa' : 'skip',
      lastCommit: last.ok ? last.stdout : '',
      pull,
      worktree: worktrees.get(entry.name) ? { path: worktrees.get(entry.name).path, primary: worktrees.get(entry.name).primary } : null,
    })
  }
  return {
    repoId: repo.id,
    fullName: repo.full_name,
    baseBranch,
    maxParallel: 3,
    branches: rows,
    pulls: pulls.slice(0, 100),
    truncated: branches.size > 100,
  }
}

export async function createPullRequest(id, { head, base, title, body = '', draft = false, token = connectionToken(), fetchImpl } = {}) {
  const repo = repoById(id)
  const headBranch = checkBranch(head)
  const baseBranch = checkBranch(base || repo.default_branch)
  const cleanTitle = String(title || '').trim()
  if (!cleanTitle || cleanTitle.length > 200) throw conflict('PR-Titel: 1-200 Zeichen')
  if (!token) throw conflict('GitHub ist nicht verbunden')
  return githubCreatePullRequest(repo.full_name, {
    token, head: headBranch, base: baseBranch, title: cleanTitle,
    body: String(body || '').slice(0, 60000), draft, fetchImpl,
  })
}

export function connectedRepos() {
  return listRepos().map((repo) => ({
    id: repo.id,
    fullName: repo.full_name,
    defaultBranch: repo.default_branch,
    factoryTrusted: Number(repo.factory_trusted || 0) === 1,
    connectedAt: repo.connected_at,
  }))
}

function parseWorktrees(text) {
  const out = []
  let current = null
  for (const line of String(text || '').split(/\r?\n/)) {
    if (line.startsWith('worktree ')) {
      if (current) out.push(current)
      current = { path: line.slice('worktree '.length), head: null, branch: null, detached: false, bare: false }
      continue
    }
    if (!current) continue
    if (line.startsWith('HEAD ')) current.head = line.slice(5)
    else if (line.startsWith('branch ')) current.branch = line.slice(7).replace(/^refs\/heads\//, '')
    else if (line === 'detached') current.detached = true
    else if (line === 'bare') current.bare = true
  }
  if (current) out.push(current)
  return out
}

export async function listWorktrees(id, { root } = {}) {
  const repo = repoById(id)
  const worktreesRoot = repoPaths(repo, root).worktrees
  const result = await git(['worktree', 'list', '--porcelain'], repo.local_path)
  return parseWorktrees(result.stdout).map((item) => ({
    ...item,
    primary: path.resolve(item.path) === path.resolve(repo.local_path),
    managed: path.resolve(item.path).startsWith(worktreesRoot + path.sep),
  }))
}

export async function addWorktree(id, branch, { create = true, root } = {}) {
  const repo = repoById(id)
  const name = checkBranch(branch)
  const worktreesRoot = repoPaths(repo, root).worktrees
  const target = assertInside(path.dirname(worktreesRoot), path.join(worktreesRoot, worktreeSlug(name)))
  if (existsSync(target)) throw conflict(`Worktree-Verzeichnis existiert bereits: ${target}`)
  await mkdir(path.dirname(target), { recursive: true })
  if (create) {
    const ref = await git(['rev-parse', '--verify', `refs/heads/${name}`], repo.local_path, { allowFailure: true, timeoutMs: 15000 })
    if (ref.ok) throw conflict(`Branch existiert bereits: ${name}`)
    await git(['worktree', 'add', '-b', name, target], repo.local_path)
  } else {
    await git(['worktree', 'add', target, name], repo.local_path)
  }
  return { branch: name, path: target, created: create }
}

export async function removeWorktree(id, target, { root } = {}) {
  const repo = repoById(id)
  // Derselbe Wurzelpfad wie beim Anlegen: `root/worktrees/<repo-sluq>`, nicht
  // das gemeinsame Elternverzeichnis. Sonst duerfte der Client einen Worktree
  // eines anderen Repos zum Entfernen adressieren.
  const worktreesRoot = repoPaths(repo, root).worktrees
  const resolved = assertInside(worktreesRoot, path.resolve(target || ''))
  if (path.resolve(resolved) === path.resolve(repo.local_path)) throw conflict('Der Haupt-Klon ist kein entfernbarer Worktree')
  await git(['worktree', 'remove', '--force', resolved], repo.local_path)
  return { removed: resolved }
}

// `?remove=1` raeumt beide Verzeichnisse: ein geloeschter Klon ohne seine
// Worktrees hinterlaesst Leichen, die niemand mehr zuordnen kann.
export async function removeRepoFiles(repo, { root } = {}) {
  const worktreesRoot = repoPaths(repo, root).worktrees
  await rm(repo.local_path, { recursive: true, force: true })
  await rm(worktreesRoot, { recursive: true, force: true })
  return { clone: repo.local_path, worktrees: worktreesRoot }
}
