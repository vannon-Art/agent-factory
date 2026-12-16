// GitHub-REST-API: nur die Aufrufe, die der Konnektor braucht. Der Token wird
// pro Aufruf hereingereicht; dieses Modul merkt sich keinen Zustand.
import { conflict, notFound } from '../domain/errors.mjs'

const API = 'https://api.github.com'
const HEADERS = {
  accept: 'application/vnd.github+json',
  'user-agent': 'agent-factory',
  'x-github-api-version': '2022-11-28',
}

const upstreamError = (status, what, response = null) => {
  if (status === 401) return Object.assign(new Error('GitHub-Token ungueltig oder abgelaufen'), { code: 'github_unauthorized' })
  if (status === 403 || status === 429) {
    const resetRaw = response?.headers?.get?.('x-ratelimit-reset')
    const resetAt = resetRaw ? new Date(Number(resetRaw) * 1000) : null
    const hint = resetAt && Number.isFinite(resetAt.getTime())
      ? ` — Kontingent erschöpft, Reset um ${resetAt.toISOString().slice(11, 16)} UTC (ohne Token gilt das geteilte IP-Kontingent)`
      : ' (Kontingent oder Rechte — ohne Token gilt das geteilte IP-Kontingent)'
    return Object.assign(new Error(`GitHub verweigert ${what}: Rate-Limit erreicht${hint}`), { code: 'github_rate_limited', resetAt: resetAt ? resetAt.toISOString() : null })
  }
  if (status === 404) return notFound(`GitHub kennt ${what} nicht`)
  return Object.assign(new Error(`GitHub ${what}: HTTP ${status}`), { code: 'github_error' })
}

export async function githubRequest(pathname, { token, allowAnonymous = false, method = 'GET', body, fetchImpl = globalThis.fetch, timeoutMs = 20000 } = {}) {
  // Discovery darf oeffentliche Repos ohne Token lesen. Schreibende Aufrufe
  // bleiben tokenpflichtig; `allowAnonymous` ist bewusst ein eigener Schalter.
  if (!token && !allowAnonymous) throw conflict('GitHub ist nicht verbunden')
  let response
  try {
    response = await fetchImpl(`${API}${pathname}`, {
      method,
      headers: {
        ...HEADERS,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    throw Object.assign(new Error(`GitHub nicht erreichbar: ${error?.message || error}`), { code: 'github_error' })
  }
  if (!response.ok) throw upstreamError(response.status, pathname, response)
  if (response.status === 204) return null
  return response.json()
}

export async function whoami({ token, fetchImpl } = {}) {
  const user = await githubRequest('/user', { token, fetchImpl })
  return { login: String(user?.login || '') }
}

export async function repoInfo(fullName, { token, fetchImpl } = {}) {
  const repo = await githubRequest(`/repos/${fullName}`, { token, fetchImpl })
  return {
    fullName: String(repo?.full_name || fullName),
    defaultBranch: String(repo?.default_branch || 'main'),
    private: Boolean(repo?.private),
    cloneUrl: String(repo?.clone_url || ''),
    htmlUrl: String(repo?.html_url || ''),
    description: repo?.description ? String(repo.description) : null,
  }
}

// Eine Seite reicht fuer die UI nicht: 100 Repos sind schnell erreicht. Fuenf
// Seiten sind die Obergrenze; wer mehr hat, sucht im Browser.
function cleanPull(pull) {
  return {
    number: Number(pull?.number) || 0,
    title: String(pull?.title || ''),
    state: String(pull?.state || ''),
    merged: Boolean(pull?.merged_at),
    draft: Boolean(pull?.draft),
    htmlUrl: String(pull?.html_url || ''),
    head: String(pull?.head?.ref || ''),
    base: String(pull?.base?.ref || ''),
    updatedAt: pull?.updated_at ? String(pull.updated_at) : null,
  }
}

// Open PRs are the remote truth for the branch table. One page is enough for
// this UI; the cap is explicit so nobody mistakes a truncated list for all PRs.
export async function listPulls(fullName, { token, state = 'open', fetchImpl, pages = 2 } = {}) {
  const out = []
  const safeState = ['open', 'closed', 'all'].includes(String(state)) ? String(state) : 'open'
  for (let page = 1; page <= pages; page += 1) {
    const batch = await githubRequest(`/repos/${fullName}/pulls?state=${safeState}&per_page=100&page=${page}`, { token, fetchImpl })
    if (!Array.isArray(batch) || !batch.length) break
    out.push(...batch.map(cleanPull))
    if (batch.length < 100) break
  }
  return out.slice(0, 200)
}

function cleanIssue(issue) {
  return {
    number: Number(issue?.number) || 0,
    title: String(issue?.title || ''),
    state: String(issue?.state || ''),
    body: String(issue?.body || '').slice(0, 12000),
    labels: Array.isArray(issue?.labels)
      ? issue.labels.map((label) => (typeof label === 'string' ? label : String(label?.name || ''))).filter(Boolean).slice(0, 20)
      : [],
    htmlUrl: String(issue?.html_url || ''),
    comments: Number(issue?.comments) || 0,
    createdAt: issue?.created_at ? String(issue.created_at) : null,
    updatedAt: issue?.updated_at ? String(issue.updated_at) : null,
    pullRequest: Boolean(issue?.pull_request),
  }
}

// Discovery liest Issues aus dem verbundenen Repo. `query` nutzt die
// GitHub-Suche (repo:owner/name is:issue ...), ohne Query die neuesten Issues.
// Pull Requests sind keine Issues und werden immer herausgefiltert.
export async function listIssues(fullName, { token, state = 'open', labels = '', query = '', limit = 20, fetchImpl } = {}) {
  const safeState = ['open', 'closed', 'all'].includes(String(state)) ? String(state) : 'open'
  const cap = Math.max(1, Math.min(50, Number(limit) || 20))
  const text = String(query || '').trim()
  if (text) {
    const parts = [`repo:${fullName}`, 'is:issue']
    if (safeState === 'open') parts.push('is:open')
    else if (safeState === 'closed') parts.push('is:closed')
    if (labels) parts.push(`label:${String(labels).trim()}`)
    parts.push(text)
    const batch = await githubRequest(`/search/issues?q=${encodeURIComponent(parts.join(' '))}&per_page=${cap}`, {
      token, allowAnonymous: true, fetchImpl,
    })
    return (Array.isArray(batch?.items) ? batch.items : []).filter((issue) => !issue.pull_request).slice(0, cap).map(cleanIssue)
  }
  const params = new URLSearchParams({ state: safeState, per_page: String(cap), sort: 'updated', direction: 'desc' })
  if (labels) params.set('labels', String(labels))
  const batch = await githubRequest(`/repos/${fullName}/issues?${params.toString()}`, { token, allowAnonymous: true, fetchImpl })
  return (Array.isArray(batch) ? batch : []).filter((issue) => !issue.pull_request).slice(0, cap).map(cleanIssue)
}

export async function getIssue(fullName, number, { token, fetchImpl } = {}) {
  const n = Number(number)
  if (!Number.isInteger(n) || n <= 0) throw conflict('Issue-Nummer ungueltig')
  const issue = await githubRequest(`/repos/${fullName}/issues/${n}`, { token, allowAnonymous: true, fetchImpl })
  if (issue?.pull_request) throw conflict(`#${n} ist ein Pull Request, kein Issue`)
  return cleanIssue(issue)
}

export async function createPullRequest(fullName, { token, head, base, title, body = '', draft = false, fetchImpl } = {}) {
  const pull = await githubRequest(`/repos/${fullName}/pulls`, {
    token,
    fetchImpl,
    method: 'POST',
    body: {
      title: String(title || '').trim(),
      head: String(head || '').trim(),
      base: String(base || '').trim(),
      body: String(body || ''),
      draft: Boolean(draft),
    },
  })
  return cleanPull(pull)
}

export async function listRepos({ token, fetchImpl, pages = 5 } = {}) {
  const out = []
  let truncated = false
  for (let page = 1; page <= pages; page += 1) {
    const batch = await githubRequest(`/user/repos?per_page=100&sort=updated&page=${page}`, { token, fetchImpl })
    if (!Array.isArray(batch) || !batch.length) break
    for (const repo of batch) {
      out.push({
        fullName: String(repo.full_name),
        private: Boolean(repo.private),
        defaultBranch: String(repo.default_branch || 'main'),
        htmlUrl: String(repo.html_url || ''),
        description: repo.description ? String(repo.description) : null,
        updatedAt: repo.updated_at ? String(repo.updated_at) : null,
      })
    }
    if (batch.length < 100) break
    // Fuenf volle Seiten koennen mehr sein; das gehoert gesagt, nicht gekappt.
    if (page === pages) truncated = true
  }
  return { repos: out, truncated }
}
