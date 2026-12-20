// Effort-API: Laufdauer-Einstellung (auto/quick/balanced/thorough) lesen und
// setzen. Persistiert im Workspace-Store; Antworten tragen nie Keys.
import { HttpError, readJsonBody, requireMethod, sendJson } from './http.mjs'
import { runtimeErrorToHttp } from './route-helpers.mjs'
import { parseBodyWorkspace, workspaceParam } from './workspaces.mjs'

function effortSnapshot(runtime, input) {
  try {
    return runtime.effortConfig(input)
  } catch (error) {
    throw runtimeErrorToHttp(error)
  }
}

export async function handleEffort({ req, res, url, runtime, ctxFor, id, sub }) {
  if (id !== undefined || sub !== undefined) {
    throw new HttpError(404, 'nicht gefunden', 'not_found')
  }
  const method = requireMethod(req, ['GET', 'PUT'])
  if (method === 'GET') {
    const ctx = ctxFor(workspaceParam(url))
    sendJson(res, 200, { effort: effortSnapshot(runtime, { workspace: ctx.id }) })
    return
  }
  const body = await readJsonBody(req)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'JSON-Objekt erwartet', 'bad_request')
  }
  for (const key of Object.keys(body)) {
    if (key !== 'mode' && key !== 'workspace') {
      throw new HttpError(400, `unbekanntes Feld: ${key}`, 'bad_request')
    }
  }
  const mode = typeof body.mode === 'string' ? body.mode.trim() : ''
  if (!mode) throw new HttpError(400, 'mode fehlt', 'bad_request')
  let bodyWs
  try {
    bodyWs = parseBodyWorkspace(body.workspace)
  } catch (error) {
    throw runtimeErrorToHttp(error)
  }
  const ctx = ctxFor(bodyWs ?? workspaceParam(url))
  let effort
  try {
    effort = runtime.setEffortMode({ mode, workspace: ctx.id })
  } catch (error) {
    throw runtimeErrorToHttp(error)
  }
  sendJson(res, 200, { effort })
}
