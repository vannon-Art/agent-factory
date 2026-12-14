// GitHub-REST-API: nur die Aufrufe, die der Konnektor braucht. Der Token wird
// pro Aufruf hereingereicht; dieses Modul merkt sich keinen Zustand.
import { conflict, notFound } from '../domain/errors.mjs'

const API = 'https://api.github.com'
const HEADERS = {
  accept: 'application/vnd.github+json',
  'user-agent': 'agent-factory',
  'x-github-api-version': '2022-11-28',
}

const upstreamError = (status, what) => {
  if (status === 401) return Object.assign(new Error('GitHub-Token ungueltig oder abgelaufen'), { code: 'github_unauthorized' })
  if (status === 403 || status === 429) return Object.assign(new Error(`GitHub verweigert ${what} (Rate-Limit oder Rechte)`), { code: 'github_rate_limited' })
  if (status === 404) return notFound(`GitHub kennt ${what} nicht`)
  return Object.assign(new Error(`GitHub ${what}: HTTP ${status}`), { code: 'github_error' })
}

export async function githubRequest(pathname, { token, method = 'GET', body, fetchImpl = globalThis.fetch, timeoutMs = 20000 } = {}) {
  if (!token) throw conflict('GitHub ist nicht verbunden')
  let response
  try {
    response = await fetchImpl(`${API}${pathname}`, {
      method,
      headers: {
        ...HEADERS,
        authorization: `Bearer ${token}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    throw Object.assign(new Error(`GitHub nicht erreichbar: ${error?.message || error}`), { code: 'github_error' })
  }
  if (!response.ok) throw upstreamError(response.status, pathname)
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
