// Evolution-API: sichtbarer, von der Projektarbeit getrennter Zustand der
// Routine plus Modellwahl. Antworten tragen nur Metadaten, nie Keys.
import { HttpError, readJsonBody, requireMethod, sendJson } from './http.mjs'
import { runtimeErrorToHttp } from './route-helpers.mjs'
import { parseBodyWorkspace, workspaceParam } from './workspaces.mjs'

function evolutionError(error) {
  if (error?.code === 'evolution_disabled') {
    return new HttpError(409, String(error.message || 'Evolution-Routine ist nicht aktiv'), 'evolution_disabled')
  }
  return runtimeErrorToHttp(error)
}

export async function handleEvolution({ req, res, url, runtime, ctxFor, id, sub }) {
  if (id === undefined) {
    requireMethod(req, ['GET'])
    const ctx = ctxFor(workspaceParam(url))
    const snapshot = typeof runtime.evolutionSnapshot === 'function'
      ? runtime.evolutionSnapshot({ workspace: ctx.id })
      : null
    if (!snapshot) throw new HttpError(409, 'Evolution-Routine ist nicht aktiv', 'evolution_disabled')
    sendJson(res, 200, { evolution: snapshot })
    return
  }
  if (id === 'model' && sub === undefined) {
    requireMethod(req, ['PUT'])
    const body = await readJsonBody(req)
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new HttpError(400, 'JSON-Objekt erwartet', 'bad_request')
    }
    for (const key of Object.keys(body)) {
      if (key !== 'providerId' && key !== 'model' && key !== 'workspace') {
        throw new HttpError(400, `unbekanntes Feld: ${key}`, 'bad_request')
      }
    }
    const providerId = typeof body.providerId === 'string' ? body.providerId.trim() : ''
    const model = typeof body.model === 'string' ? body.model.trim() : ''
    if (!providerId) throw new HttpError(400, 'providerId fehlt', 'bad_request')
    if (!model) throw new HttpError(400, 'model fehlt', 'bad_request')
    const bodyWs = parseBodyWorkspace(body.workspace)
    const ctx = ctxFor(bodyWs ?? workspaceParam(url))
    let config
    try {
      config = runtime.setEvolutionModel({ providerId, model, workspace: ctx.id })
    } catch (error) {
      throw evolutionError(error)
    }
    sendJson(res, 200, { config })
    return
  }
  throw new HttpError(404, 'nicht gefunden', 'not_found')
}
