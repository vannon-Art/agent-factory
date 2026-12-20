// Hub-API: Snapshot der Gilde und Freischalten von Upgrades. Antworten tragen
// nur echte Hub-Daten; Fehler mappen auf klare Codes.
import { HttpError, readJsonBody, requireMethod, sendJson } from './http.mjs'
import { runtimeErrorToHttp } from './route-helpers.mjs'
import { parseBodyWorkspace, workspaceParam } from './workspaces.mjs'

const HUB_DISABLED = 'Hub ist ohne aktive Evolution-Routine nicht aktiv'

function hubError(error) {
  if (error?.code === 'hub_disabled') return new HttpError(409, String(error.message || HUB_DISABLED), 'hub_disabled')
  if (error?.code === 'hub_upgrade_locked') {
    return new HttpError(409, String(error.message || 'Voraussetzung fehlt'), 'hub_upgrade_locked')
  }
  if (error?.code === 'hub_upgrade_unknown') {
    return new HttpError(404, String(error.message || 'Hub-Upgrade unbekannt'), 'hub_upgrade_unknown')
  }
  return runtimeErrorToHttp(error)
}

export async function handleHub({ req, res, url, runtime, ctxFor, id } = {}) {
  if (id === undefined) {
    requireMethod(req, ['GET'])
    const ctx = ctxFor(workspaceParam(url))
    const snapshot = typeof runtime.hubSnapshot === 'function' ? runtime.hubSnapshot({ workspace: ctx.id }) : null
    if (!snapshot) throw new HttpError(409, HUB_DISABLED, 'hub_disabled')
    sendJson(res, 200, { hub: snapshot })
    return
  }
  if (id === 'unlock') {
    requireMethod(req, ['POST'])
    const body = await readJsonBody(req)
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new HttpError(400, 'JSON-Objekt erwartet', 'bad_request')
    }
    for (const key of Object.keys(body)) {
      if (key !== 'upgradeId' && key !== 'workspace') {
        throw new HttpError(400, `unbekanntes Feld: ${key}`, 'bad_request')
      }
    }
    const upgradeId = typeof body.upgradeId === 'string' ? body.upgradeId.trim() : ''
    if (!upgradeId) throw new HttpError(400, 'upgradeId fehlt', 'bad_request')
    const bodyWs = parseBodyWorkspace(body.workspace)
    const ctx = ctxFor(bodyWs ?? workspaceParam(url))
    let snapshot
    try {
      snapshot = runtime.unlockHubUpgrade({ upgradeId, workspace: ctx.id })
    } catch (error) {
      throw hubError(error)
    }
    sendJson(res, 200, { hub: snapshot, unlockedId: upgradeId })
    return
  }
  throw new HttpError(404, 'nicht gefunden', 'not_found')
}
