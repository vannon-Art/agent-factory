// API-Adapter der UI: eine Stelle fuer Pfade, Token-Header und Fehlercodes.
// Fehler kommen als Error mit .code aus der API-Antwort (nie als Prosa-Raten).
import { withWorkspaceQuery } from './workspaces.mjs'

export function createApiClient({ fetchImpl, baseUrl = '', token = '' } = {}) {
  const doFetch = fetchImpl === undefined
    ? (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null)
    : fetchImpl
  if (typeof doFetch !== 'function') throw new Error('fetch fehlt: kein fetchImpl und kein globales fetch')
  const base = String(baseUrl || '').replace(/\/+$/, '')
  const authToken = String(token || '')

  async function request(path, { method = 'GET', body } = {}) {
    const headers = { accept: 'application/json' }
    if (body !== undefined) headers['content-type'] = 'application/json'
    if (authToken) headers.authorization = `Bearer ${authToken}`
    const init = { method, headers }
    if (body !== undefined) init.body = JSON.stringify(body)
    const response = await doFetch(`${base}${path}`, init)
    const text = typeof response.text === 'function' ? await response.text() : ''
    let data = null
    if (text) {
      try {
        data = JSON.parse(text)
      } catch {
        data = null
      }
    }
    if (!response.ok) {
      const error = new Error(data && typeof data.error === 'string' ? data.error : `HTTP ${response.status}`)
      error.code = data && typeof data.code === 'string' ? data.code : `http_${response.status}`
      error.status = response.status
      throw error
    }
    if (data === null) {
      const error = new Error('Antwort ist kein gueltiges JSON')
      error.code = 'invalid_response'
      error.status = response.status
      throw error
    }
    return data
  }

  const cleanWorkspace = (workspace) => (typeof workspace === 'string' ? workspace.trim() : '')
  const invalidResponse = (message, status) => {
    const error = new Error(message)
    error.code = 'invalid_response'
    error.status = status
    throw error
  }
  const requireThread = (out, status) => {
    const id = typeof out?.thread?.id === 'string' ? out.thread.id.trim() : ''
    if (!id) invalidResponse('Antwort ohne Thread-ID', status)
    return out
  }

  return {
    getSnapshot: (workspace) => request(withWorkspaceQuery('/api/snapshot', workspace)),
    createJob: ({ role, goal, stage, workspace } = {}) => {
      const body = { role, goal }
      if (stage) body.stage = stage
      const ws = cleanWorkspace(workspace)
      if (ws) body.workspace = ws
      return request('/api/jobs', { method: 'POST', body })
    },
    applyDeliverable: (id, workspace) => request(withWorkspaceQuery(`/api/deliverables/${encodeURIComponent(id)}/apply`, workspace), { method: 'POST' }),
    getEvents: (after = 0, workspace) => request(withWorkspaceQuery(`/api/events?after=${encodeURIComponent(after)}`, workspace)),
    getEvolution: (workspace) => request(withWorkspaceQuery('/api/evolution', workspace)),
    getPool: (workspace) => request(withWorkspaceQuery('/api/pool', workspace)),
    getHub: (workspace) => request(withWorkspaceQuery('/api/hub', workspace)),
    unlockHubUpgrade: ({ upgradeId, workspace } = {}) => {
      const body = { upgradeId }
      const ws = cleanWorkspace(workspace)
      if (ws) body.workspace = ws
      return request('/api/hub/unlock', { method: 'POST', body })
    },
    setEvolutionModel: ({ providerId, model, workspace } = {}) => {
      const body = { providerId, model }
      const ws = cleanWorkspace(workspace)
      if (ws) body.workspace = ws
      return request('/api/evolution/model', { method: 'PUT', body })
    },
    getEffort: (workspace) => request(withWorkspaceQuery('/api/effort', workspace)),
    getGraph: (workspace) => request(withWorkspaceQuery('/api/graph', workspace)),
    setEffort: ({ mode, workspace } = {}) => {
      const body = { mode }
      const ws = cleanWorkspace(workspace)
      if (ws) body.workspace = ws
      return request('/api/effort', { method: 'PUT', body })
    },
    listWorkspaces: () => request('/api/workspaces'),
    createWorkspace: async ({ name } = {}) => {
      const out = await request('/api/workspaces', { method: 'POST', body: { name } })
      const id = typeof out?.workspace?.id === 'string' ? out.workspace.id.trim() : ''
      if (!id) invalidResponse('Antwort ohne Workspace-ID', 201)
      return out
    },
    deleteWorkspace: (id) => request(`/api/workspaces/${encodeURIComponent(String(id))}`, { method: 'DELETE' }),
    openWorkspace: (id) => request(`/api/workspaces/${encodeURIComponent(String(id))}/open`, { method: 'POST' }),
    archiveThread: (id, archived = true, workspace) => {
      const body = { archived: archived !== false }
      const ws = cleanWorkspace(workspace)
      if (ws) body.workspace = ws
      return request(`/api/threads/${encodeURIComponent(String(id))}/archive`, { method: 'POST', body })
    },
    getGithub: (id) => request(`/api/workspaces/${encodeURIComponent(String(id))}/github`),
    connectGithub: (id) => request(`/api/workspaces/${encodeURIComponent(String(id))}/github`, { method: 'POST' }),
    runBranchPipeline: (id, { branch, message } = {}) => request(`/api/workspaces/${encodeURIComponent(String(id))}/branch-pipeline`, { method: 'POST', body: { branch, message } }),
    createMission: async (input) => {
      const goal = typeof input === 'string' ? input : input?.goal
      const body = { goal }
      const ws = cleanWorkspace(typeof input === 'object' && input ? input.workspace : undefined)
      if (ws) body.workspace = ws
      const out = await request('/api/missions', { method: 'POST', body })
      const id = typeof out?.mission?.id === 'string' ? out.mission.id.trim() : ''
      if (!id) {
        const error = new Error('Antwort ohne Mission-ID')
        error.code = 'invalid_response'
        error.status = 201
        throw error
      }
      return out
    },
    listThreads: async (workspace) => {
      const out = await request(withWorkspaceQuery('/api/threads', workspace))
      if (!Array.isArray(out?.threads)) invalidResponse('Antwort ohne Thread-Liste', 200)
      return out
    },
    getThread: async (id, workspace) => {
      const out = await request(withWorkspaceQuery(`/api/threads/${encodeURIComponent(id)}`, workspace))
      return requireThread(out, 200)
    },
    createThread: async ({ title, role, workspace } = {}) => {
      const body = { role }
      const cleanTitle = typeof title === 'string' ? title.trim() : ''
      if (cleanTitle) body.title = cleanTitle
      const ws = cleanWorkspace(workspace)
      if (ws) body.workspace = ws
      const out = await request('/api/threads', { method: 'POST', body })
      return requireThread(out, 201)
    },
    postMessage: async (threadId, { text, workspace } = {}) => {
      const body = { text }
      const ws = cleanWorkspace(workspace)
      if (ws) body.workspace = ws
      const out = await request(`/api/threads/${encodeURIComponent(threadId)}/messages`, { method: 'POST', body })
      return requireThread(out, 201)
    },
  }
}
