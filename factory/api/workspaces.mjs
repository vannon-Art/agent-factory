// Workspace-API: Registry-Routen, Workspace-Auswahl und Fehlerabbildung.
// Keine Host-Pfade in Antworten; jede Route arbeitet mit echtem Store/Log.
import { HttpError, readJsonBody, requireMethod, sendJson } from './http.mjs'
import { openInExplorer } from './explorer.mjs'
import { defaultRun, defaultSpawn, gitStatus, startGithubConnect, runBranchPipeline, withoutHostPaths } from './github.mjs'

const ERROR_STATUS = Object.freeze({
  bad_request: 400,
  workspace_path_invalid: 400,
  workspace_path_protected: 400,
  confirm_writable_required: 400,
  workspace_env_invalid: 400,
  unknown_workspace: 400,
  workspace_exists: 409,
  workspace_path_duplicate: 409,
  workspace_nested: 409,
  workspace_limit: 409,
  workspace_protected: 409,
  workspace_busy: 409,
  workspace_read_only: 409,
  workspace_unavailable: 409,
  workspace_missing: 404,
})

const DEFAULT_VIEW = Object.freeze([
  { id: 'default', label: 'Default', readOnly: false, available: true, source: 'default', managed: false },
])

export function workspaceErrorToHttp(error) {
  const code = typeof error?.code === 'string' ? error.code : ''
  if (!Object.prototype.hasOwnProperty.call(ERROR_STATUS, code)) return null
  return new HttpError(ERROR_STATUS[code], String(error?.message || code), code)
}

function routerOf(runtime) {
  const candidate = runtime?.workspaces
  if (candidate && typeof candidate.context === 'function') return candidate
  const fallback = runtime?.router
  if (fallback && typeof fallback.context === 'function') return fallback
  return null
}

export function hasWorkspaceRouter(runtime) {
  return Boolean(routerOf(runtime))
}

function cleanWorkspaceValue(value, { allowUndefined = true } = {}) {
  if (value === undefined && allowUndefined) return undefined
  if (typeof value !== 'string' || !value.trim()) {
    throw new HttpError(400, 'workspace muss ein nicht-leerer Text sein', 'bad_request')
  }
  return value.trim()
}

export function parseBodyWorkspace(value) {
  return cleanWorkspaceValue(value)
}

export function workspaceParam(url) {
  const raw = url.searchParams.get('workspace')
  if (raw === null) return undefined
  return cleanWorkspaceValue(raw, { allowUndefined: false })
}

export function resolveWorkspaceContext(runtime, workspaceId) {
  const router = routerOf(runtime)
  const id = cleanWorkspaceValue(workspaceId)
  if (!router) {
    if (id === undefined || id === 'default') {
      return { id: 'default', store: runtime.store, eventLog: runtime.eventLog, readOnly: false }
    }
    throw new HttpError(400, `Workspace unbekannt: ${id}`, 'unknown_workspace')
  }
  try {
    return router.context(id ?? 'default')
  } catch (error) {
    throw workspaceErrorToHttp(error) || error
  }
}

// Ergaenzt Jobs/Missionen im Router-Modus um ihre Workspace-ID; Einzel-Store-
// Antworten bleiben unveraendert.
export function tagWorkspace(items, workspaceId, multi) {
  if (!multi) return items
  if (Array.isArray(items)) {
    return items.map((item) => (
      item && typeof item === 'object' && !Array.isArray(item) ? { ...item, workspace: workspaceId } : item
    ))
  }
  if (items && typeof items === 'object' && !Array.isArray(items)) return { ...items, workspace: workspaceId }
  return items
}

export function parseWorkspaceInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'JSON-Objekt erwartet', 'bad_request')
  }
  const allowed = new Set(['name', 'path', 'readOnly', 'confirmWritable'])
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) throw new HttpError(400, `unbekanntes Feld: ${key}`, 'bad_request')
  }
  if (typeof body.name !== 'string' || !body.name.trim()) throw new HttpError(400, 'name fehlt', 'bad_request')
  if (body.path !== undefined && (typeof body.path !== 'string' || !body.path.trim())) {
    throw new HttpError(400, 'path fehlt', 'bad_request')
  }
  if (body.readOnly !== undefined && typeof body.readOnly !== 'boolean') {
    throw new HttpError(400, 'readOnly muss boolesch sein', 'bad_request')
  }
  if (body.confirmWritable !== undefined && typeof body.confirmWritable !== 'boolean') {
    throw new HttpError(400, 'confirmWritable muss boolesch sein', 'bad_request')
  }
  // Ohne path legt die Factory einen verwalteten Workspace unter .factory/workspaces an.
  const input = { name: body.name.trim() }
  if (body.path !== undefined) input.path = body.path.trim()
  if (body.readOnly !== undefined) input.readOnly = body.readOnly
  if (body.confirmWritable !== undefined) input.confirmWritable = body.confirmWritable
  return input
}

export async function handleWorkspaces(req, res, { runtime, id, sub, openFolder = openInExplorer, github = null } = {}) {
  const router = routerOf(runtime)
  const githubApi = {
    status: github?.status || ((input) => gitStatus(input)),
    connect: github?.connect || ((input) => startGithubConnect(input)),
    pipeline: github?.pipeline || ((input) => runBranchPipeline(input)),
    run: github?.run || defaultRun,
    spawnFn: github?.spawnFn || defaultSpawn,
  }
  if (sub === 'github' || sub === 'branch-pipeline') {
    const registry = router && router.registry
    if (!registry || typeof registry.get !== 'function') {
      throw new HttpError(400, 'Workspaces nicht verfuegbar', 'workspaces_unavailable')
    }
    const entry = registry.get(id)
    if (!entry) throw new HttpError(404, 'Workspace fehlt', 'workspace_missing')
    if (sub === 'github') {
      const method = requireMethod(req, ['GET', 'POST'])
      if (method === 'GET') {
        sendJson(res, 200, githubApi.status({ root: entry.root, workspaceId: entry.id, run: githubApi.run }))
        return
      }
      const result = githubApi.connect({ root: entry.root, run: githubApi.run, spawnFn: githubApi.spawnFn })
      if (!result?.ok) throw new HttpError(409, 'GitHub-Verbindung nicht moeglich', String(result?.code || 'gh_missing'))
      sendJson(res, 200, result)
      return
    }
    requireMethod(req, ['POST'])
    if (entry.readOnly) throw new HttpError(409, 'Workspace ist schreibgeschuetzt', 'workspace_read_only')
    const rawBody = await readJsonBody(req)
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      throw new HttpError(400, 'JSON-Objekt erwartet', 'bad_request')
    }
    for (const key of Object.keys(rawBody)) {
      if (key !== 'branch' && key !== 'message') throw new HttpError(400, `unbekanntes Feld: ${key}`, 'bad_request')
    }
    if (typeof rawBody.branch !== 'string' || typeof rawBody.message !== 'string') {
      throw new HttpError(400, 'branch und message muessen Texte sein', 'bad_request')
    }
    const result = githubApi.pipeline({
      root: entry.root, branch: rawBody.branch, message: rawBody.message, workspaceId: entry.id, run: githubApi.run,
    })
    sendJson(res, 200, { workspace: entry.id, ...withoutHostPaths(result, entry.root) })
    return
  }
  if (sub !== undefined) {
    if (sub !== 'open') throw new HttpError(404, 'nicht gefunden', 'not_found')
    requireMethod(req, ['POST'])
    const registry = router && router.registry
    if (!registry || typeof registry.get !== 'function') {
      throw new HttpError(400, 'Workspaces nicht verfuegbar', 'workspaces_unavailable')
    }
    const entry = registry.get(id)
    if (!entry) throw new HttpError(404, 'Workspace fehlt', 'workspace_missing')
    const opened = openFolder(entry.root)
    if (!opened?.ok) {
      if (opened?.code === 'workspace_unavailable') {
        throw new HttpError(409, 'Workspace-Ordner ist nicht verfuegbar', 'workspace_unavailable')
      }
      throw new HttpError(500, 'Dateimanager konnte nicht geoeffnet werden', 'explorer_failed')
    }
    sendJson(res, 200, { opened: true, id: entry.id })
    return
  }
  if (id === undefined) {
    const method = requireMethod(req, ['GET', 'POST'])
    if (method === 'GET') {
      const workspaces = router ? router.list() : DEFAULT_VIEW.map((entry) => ({ ...entry }))
      sendJson(res, 200, { workspaces })
      return
    }
    if (!router || typeof router.register !== 'function') {
      throw new HttpError(400, 'Workspaces nicht verfuegbar', 'workspaces_unavailable')
    }
    const input = parseWorkspaceInput(await readJsonBody(req))
    try {
      const workspace = router.register(input)
      sendJson(res, 201, { workspace })
    } catch (error) {
      throw workspaceErrorToHttp(error) || error
    }
    return
  }
  requireMethod(req, ['DELETE'])
  if (!router || typeof router.remove !== 'function') {
    throw new HttpError(400, 'Workspaces nicht verfuegbar', 'workspaces_unavailable')
  }
  try {
    router.remove(id)
    sendJson(res, 200, { removed: true, id })
  } catch (error) {
    throw workspaceErrorToHttp(error) || error
  }
}
