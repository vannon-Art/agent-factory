// Contract-API: Orchestrator-Snapshots lesen und anpassen. Die Dateien liegen
// im Workspace unter .factory/contracts/; Antworten tragen nie Host-Pfade oder
// Keys. Fehler sind ehrlich 400/404/405/422, nichts wird still ergaenzt.
import { HttpError, readJsonBody, requireMethod, sendJson } from './http.mjs'
import { decodeSegment, runtimeErrorToHttp } from './route-helpers.mjs'
import { parseBodyWorkspace, workspaceParam } from './workspaces.mjs'

const PATCH_FIELDS = new Set(['title', 'summary', 'scope', 'acceptance', 'workspace'])

function contractErrorToHttp(error) {
  const code = String(error?.code || '')
  if (code === 'contract_snapshot_missing') return new HttpError(404, 'Contract-Snapshot nicht gefunden', code)
  if (code === 'contract_snapshot_invalid') return new HttpError(422, String(error?.message || 'Contract ungueltig'), code)
  if (code === 'bad_request') return new HttpError(400, String(error?.message || 'bad_request'), code)
  return runtimeErrorToHttp(error)
}

function parseAdaptInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'JSON-Objekt erwartet', 'bad_request')
  }
  for (const key of Object.keys(body)) {
    if (!PATCH_FIELDS.has(key)) throw new HttpError(400, `unbekanntes Feld: ${key}`, 'bad_request')
  }
  const patch = {}
  for (const field of ['title', 'summary', 'scope', 'acceptance']) {
    if (body[field] === undefined) continue
    if (typeof body[field] !== 'string') throw new HttpError(422, `${field} muss ein Text sein`, 'bad_request')
    patch[field] = body[field].trim()
  }
  if (Object.keys(patch).length === 0) throw new HttpError(400, 'mindestens ein Feld zum Anpassen fehlt', 'bad_request')
  return { patch, workspace: parseBodyWorkspace(body.workspace) }
}

export async function handleContracts({ req, res, url, runtime, ctxFor, rawId }) {
  const queryWs = workspaceParam(url)
  if (rawId === undefined) {
    requireMethod(req, ['GET'])
    const ctx = ctxFor(queryWs)
    let contracts
    try {
      contracts = runtime.listContractSnapshots({ workspace: ctx.id })
    } catch (error) {
      throw contractErrorToHttp(error)
    }
    sendJson(res, 200, { contracts: Array.isArray(contracts) ? contracts : [] })
    return
  }
  const id = decodeSegment(rawId)
  const method = requireMethod(req, ['GET', 'PUT'])
  if (method === 'GET') {
    const ctx = ctxFor(queryWs)
    try {
      const contract = runtime.getContractSnapshot({ workspace: ctx.id, id })
      sendJson(res, 200, { contract })
    } catch (error) {
      throw contractErrorToHttp(error)
    }
    return
  }
  const input = parseAdaptInput(await readJsonBody(req))
  const target = ctxFor(input.workspace ?? queryWs)
  try {
    const contract = runtime.adaptContractSnapshot({ workspace: target.id, id, patch: input.patch })
    sendJson(res, 200, { contract })
  } catch (error) {
    throw contractErrorToHttp(error)
  }
}
