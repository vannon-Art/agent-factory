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

  return {
    getSnapshot: (workspace) => request(withWorkspaceQuery('/api/snapshot', workspace)),
    createJob: ({ role, goal, stage, workspace } = {}) => {
      const body = { role, goal }
      if (stage) body.stage = stage
      const ws = cleanWorkspace(workspace)
      if (ws) body.workspace = ws
      return request('/api/jobs', { method: 'POST', body })
    },
    applyDeliverable: (id) => request(`/api/deliverables/${encodeURIComponent(id)}/apply`, { method: 'POST' }),
    getEvents: (after = 0, workspace) => request(withWorkspaceQuery(`/api/events?after=${encodeURIComponent(after)}`, workspace)),
    listWorkspaces: () => request('/api/workspaces'),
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
  }
}
