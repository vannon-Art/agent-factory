// Arbeitsfluss-Routen: Jobs, Missions, Releases, Session-Detail und Patches.
// Jeder Handler liefert `true`, wenn er geantwortet hat.
import path from 'node:path'
import { existsSync } from 'node:fs'
import { ROOT, config } from '../../lib/store.mjs'
import { json, bodyOf } from '../../lib/http.mjs'
import {
  enqueue, enqueueBatch, job, releaseJob, messageJob, cancelJob, setJobPriority, setJobTask,
} from '../../lib/orchestrator.mjs'
import { trace } from '../../lib/trace.mjs'
import { lastRunForJob } from '../../lib/last-run.mjs'
import {
  ARCHIVE_RETENTION_DAYS, archiveSession, assertSessionActive, closeSession, deleteSession, getSession,
  listSessionMessages, restoreSession, sessionDigest,
} from '../../lib/session-repo.mjs'
import {
  startMission, missionsList, getMission, updateMissionScope, resumeMission,
  approveBattleForMission, vetoBattleForMission, reopenBattleForMission, retryTeamMeeting,
} from '../../lib/mission.mjs'
import { battleForMission, getBattle } from '../../lib/mission/battle-store.mjs'
import { sessionReportHtml } from '../../lib/context-compression.mjs'
import { startSwarm } from '../../lib/swarm-service.mjs'
import { activeProvider, modelIsValid, pooledModelProviders } from '../../lib/providers.mjs'
import { badRequest as bad } from '../../lib/domain/errors.mjs'
import { jobShapeProblem } from '../../lib/domain/job-input.mjs'
import {
  approveRelease, getRelease, listReleases, prepareMissionRelease, prepareSessionRelease,
  releaseApiConfig, saveReleaseConfig, setReleaseTone,
} from '../../lib/release-service.mjs'
import {
  applyBundle, configuredPatchRoot, listJournals, loadBundles, planBundle,
} from '../../lib/patcher.mjs'
import { clampCount } from '../../shared/domain.mjs'
import {
  decideContractRequest, decidePermission, listContractRequests, listGrants, listPermissions,
} from '../../lib/factory-tool.mjs'
import { reasoningStats } from '../../lib/reasoning.mjs'
import { listEscalations, resolveEscalation } from '../../lib/escalations.mjs'
import { requireSameOrigin } from '../shared.mjs'

// Job-Eingaben werden geprueft, bevor sie in die Queue gehen. Ohne diese
// Pruefung landet ein 5-MB-Task oder ein Array als context erst in der
// Job-Zeile und stirbt spaeter am INSERT oder im Router. Grenzen bewusst
// grosszuegig: 100k Zeichen Task und 20k Zeichen context reichen fuer jeden
// echten Auftrag und halten die DB-Zeile im Rahmen.
// Die Form-Regeln liegen in domain/job-input.mjs: dieselben Caps gelten an der
// HTTP-Tuer und fuer interne enqueue-Aufrufer (Mission/Manager/Schwarm).
export function jobInputProblem(body, checkSession = assertSessionActive) {
  const shape = jobShapeProblem(body)
  if (shape) return shape
  const sessionId = body.sessionId ?? body.session_id ?? null
  if (sessionId !== null) {
    if (typeof sessionId !== 'string' || !sessionId.trim()) {
      return { feld: 'sessionId', text: 'sessionId ist leer' }
    }
    try {
      checkSession(sessionId, {
        missingCode: 'not_found',
        missingMessage: 'Session unbekannt',
        inactiveCode: 'bad_request',
        closedMessage: 'Session ist geschlossen',
        archivedMessage: 'Session ist geschlossen',
      })
    } catch (error) {
      if (!error.sessionGuard) throw error
      // Geschlossene Session war schon vorher ein 400; der Feldtext bleibt
      // unveraendert, nur der fehlende Fall traegt einen expliziten Code.
      return { feld: 'sessionId', text: error.message, ...(error.code === 'not_found' ? { code: 'not_found' } : {}) }
    }
  }
  return null
}

// Patch-Schnittstelle: der Root kommt ausschliesslich aus der Prozessumgebung.
// Ein Pfad im Request waere eine Einladung, fremde Checkouts zu beschreiben.
function patchRoot() {
  const info = configuredPatchRoot()
  if (!info.configured || info.reasonCode) {
    throw Object.assign(
      new Error(`Patch-Root nicht nutzbar: ${info.reasonCode || 'keine_konfiguration'}`),
      { code: 'patch_disabled' },
    )
  }
  return info.root
}

function patchBundleDir(root) {
  return path.join(root || ROOT, 'factory', 'patches')
}

function patchCatalogue(root) {
  const dir = patchBundleDir(root)
  // Ein fehlendes Bundle-Verzeichnis ist ein leerer Katalog, kein Daemon-Tod.
  // Ein kaputtes Bundle ist dagegen ein Fehler: als "nichts da" verkauft,
  // versteckt der Endpunkt den defekten Stand.
  if (!existsSync(dir)) return []
  return loadBundles(dir).map((bundle) => ({
    id: bundle.id,
    title: bundle.title,
    reason: bundle.reason,
    files: bundle.files.map((file) => file.path),
  }))
}

function findPatchBundle(root, id) {
  const wanted = String(id || '').trim()
  if (!wanted) throw bad('id fehlt')
  const bundle = loadBundles(patchBundleDir(root)).find((entry) => entry.id === wanted)
  if (!bundle) throw Object.assign(new Error(`Patch unbekannt: ${wanted}`), { code: 'not_found' })
  return bundle
}

export async function flowRoutes({ req, res, url, route }) {
  // Retention und Chatverlauf gehoeren vor den generischen Session-Anker:
  // `/api/sessions/retention` ist kein Session-Name und `/messages` ist kein
  // Session-Detail.
  if (route === '/api/sessions/retention' && req.method === 'GET') {
    json(res, 200, { retentionDays: ARCHIVE_RETENTION_DAYS })
    return true
  }

  if (route === '/api/permissions' && req.method === 'GET') {
    const sessionId = url.searchParams.get('sessionId') || ''
    json(res, 200, {
      pending: listPermissions({ sessionId, status: 'pending' }),
      grants: listGrants({ sessionId }),
    })
    return true
  }

  const permissionDecision = route.match(/^\/api\/permissions\/([^/]+)\/decision$/)
  if (permissionDecision && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, decidePermission(decodeURIComponent(permissionDecision[1]), await bodyOf(req)))
    return true
  }

  if (route === '/api/reasoning' && req.method === 'GET') {
    json(res, 200, {
      groups: reasoningStats({
        provider: url.searchParams.get('provider') || '',
        model: url.searchParams.get('model') || '',
        scope: url.searchParams.get('scope') || '',
      }),
      rule: 'Stufen werden aus terminalen Jobs verglichen; unter 3 Stichproben gilt die Heuristik.',
    })
    return true
  }

  if (route === '/api/contract-requests' && req.method === 'GET') {
    json(res, 200, {
      requests: listContractRequests({ sessionId: url.searchParams.get('sessionId') || '' }),
    })
    return true
  }

  const contractDecision = route.match(/^\/api\/contract-requests\/([^/]+)\/decision$/)
  if (contractDecision && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, await decideContractRequest(decodeURIComponent(contractDecision[1]), await bodyOf(req)))
    return true
  }

  const sessionRoute = route.match(/^\/api\/sessions\/([^/]+)$/)
  if (sessionRoute && req.method === 'GET') {
    const session = getSession(decodeURIComponent(sessionRoute[1]))
    if (!session) throw Object.assign(new Error('Session unbekannt'), { code: 'not_found', feld: 'sessionId' })
    json(res, 200, { session, digest: sessionDigest(session.id, config.optimization.context.sessionContextBytes) })
    return true
  }

  const closeSessionRoute = route.match(/^\/api\/sessions\/([^/]+)\/close$/)
  if (closeSessionRoute && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, closeSession(decodeURIComponent(closeSessionRoute[1])))
    return true
  }

  const archiveRoute = route.match(/^\/api\/sessions\/([^/]+)\/archive$/)
  if (archiveRoute && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, archiveSession(decodeURIComponent(archiveRoute[1])))
    return true
  }

  const restoreRoute = route.match(/^\/api\/sessions\/([^/]+)\/restore$/)
  if (restoreRoute && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, restoreSession(decodeURIComponent(restoreRoute[1])))
    return true
  }

  const deleteSessionRoute = route.match(/^\/api\/sessions\/([^/]+)$/)
  if (deleteSessionRoute && req.method === 'DELETE') {
    requireSameOrigin(req)
    // Der Dialog in der Oberflaeche ist keine Bestaetigung. Die Route verlangt
    // sie im Request; ohne `confirm=1` passiert nichts.
    if (url.searchParams.get('confirm') !== '1') {
      throw bad('Loeschen braucht eine Bestaetigung im Request (confirm=1)')
    }
    json(res, 200, deleteSession(decodeURIComponent(deleteSessionRoute[1])))
    return true
  }

  const messagesRoute = route.match(/^\/api\/sessions\/([^/]+)\/messages$/)
  if (messagesRoute && req.method === 'GET') {
    const id = decodeURIComponent(messagesRoute[1])
    if (!getSession(id)) throw Object.assign(new Error('Session unbekannt'), { code: 'not_found', feld: 'sessionId' })
    json(res, 200, {
      sessionId: id,
      retentionDays: ARCHIVE_RETENTION_DAYS,
      messages: listSessionMessages(id, clampCount(url.searchParams.get('limit'), 200, 1, 1000)),
    })
    return true
  }

  const reportRoute = route.match(/^\/api\/sessions\/([^/]+)\/report$/)
  if (reportRoute && req.method === 'GET') {
    const id = decodeURIComponent(reportRoute[1])
    const html = sessionReportHtml(id)
    if (!html) throw Object.assign(new Error('Session unbekannt'), { code: 'not_found', feld: 'sessionId' })
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(html)
    return true
  }

  const swarmRoute = route.match(/^\/api\/sessions\/([^/]+)\/swarm$/)
  if (swarmRoute && req.method === 'POST') {
    requireSameOrigin(req)
    const session = getSession(decodeURIComponent(swarmRoute[1]))
    json(res, 202, await startSwarm(() => bodyOf(req), session, { enqueue, enqueueBatch }))
    return true
  }

  if (route === '/api/jobs' && req.method === 'POST') {
    const body = await bodyOf(req)
    const problem = jobInputProblem(body)
    if (problem) {
      throw Object.assign(new Error(problem.text), { code: problem.code || 'bad_request', feld: problem.feld })
    }
    // Legacy-Systemjobs gehoeren dem Runtime-Dispatcher. Ein HTTP-Client darf
    // sie nicht anlegen, auch nicht mit gueltigem targetAgentKey.
    if (body.jobKind === 'legacy_system' || body.job_kind === 'legacy_system') {
      throw Object.assign(new Error('Legacy-Systemjobs sind nicht ueber die HTTP-Tuer erlaubt'), { code: 'bad_request', feld: 'jobKind' })
    }
    // Rollenpruefung liegt in `ensureKnownRoles` (Queue) und liefert dort
    // `feld: 'role'`. Eine zweite Liste in der Route waere eine zweite Wahrheit.

    if (body.sessionId === undefined && body.session_id !== undefined) body.sessionId = body.session_id
    if (body.context && typeof body.context === 'object') body.context = JSON.stringify(body.context)
    if (body.model) {
      const provider = activeProvider()
      const model = String(body.model)
      // Ein Pin gilt provideruebergreifend, wenn das Modell irgendwo im Pool
      // liegt. Die alte Pruefung kannte nur das Template des aktiven Providers
      // und wies `muse-ember-1.1:free` ab, obwohl es bei OpenRouter mit
      // Gewicht 1 im Pool stand — der Job kam so nie zum Router.
      if (!modelIsValid(provider, model) && !pooledModelProviders(model).length) {
        throw Object.assign(new Error(`Modell nicht im Template oder Pool: ${model}`), { code: 'bad_request', feld: 'model' })
      }
    }
    const created = await enqueue(body)
    json(res, 202, created)
    return true
  }

  // Der letzte Lauf zu einem Auftrag. Steht vor dem generischen Job-Anker,
  // sonst liest der den Pfad als Job-ID und antwortet mit 404.
  const lastRun = route.match(/^\/api\/jobs\/([^/]+)\/last-run$/)
  if (lastRun && req.method === 'GET') {
    const id = decodeURIComponent(lastRun[1])
    if (!job(id)) throw Object.assign(new Error('Job unbekannt'), { code: 'not_found', feld: 'jobId' })
    json(res, 200, lastRunForJob(id))
    return true
  }

  if (route.startsWith('/api/jobs/') && req.method === 'GET') {
    const found = job(route.slice('/api/jobs/'.length))
    if (found) json(res, 200, found)
    else throw Object.assign(new Error('Job unbekannt'), { code: 'not_found', feld: 'jobId' })
    return true
  }

  const release = route.match(/^\/api\/jobs\/([^/]+)\/release$/)
  if (release && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, await releaseJob(decodeURIComponent(release[1]), await bodyOf(req)))
    return true
  }

  // Prioritaet umstellen, solange der Job wartet (Audit).
  const jobPriority = route.match(/^\/api\/jobs\/([^/]+)$/)
  if (jobPriority && req.method === 'PATCH') {
    requireSameOrigin(req)
    const id = decodeURIComponent(jobPriority[1])
    const body = await bodyOf(req)
    // Beides in einem Pfad: eine Zeile, ein Endpunkt, ein Ziel. `task` ohne
    // `priority` ist eine Textaenderung, sonst beides zusammen.
    if (body.task !== undefined) {
      const changed = setJobTask(id, body.task)
      await trace('job.task_changed', { jobId: id, zeichen: String(changed.task).length, oldZeichen: String(changed.previous || '').length, state: changed.state })
      json(res, 200, changed)
      return true
    }
    const changed = setJobPriority(id, body.priority)
    await trace('job.priority_changed', { jobId: id, von: changed.previous, zu: changed.priority, state: changed.state })
    json(res, 200, changed)
    return true
  }

  // Der Nutzerkanal in einen laufenden oder wartenden Manager.
  const jobMessage = route.match(/^\/api\/jobs\/([^/]+)\/message$/)
  if (jobMessage && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 202, await messageJob(decodeURIComponent(jobMessage[1]), await bodyOf(req)))
    return true
  }

  const jobCancel = route.match(/^\/api\/jobs\/([^/]+)\/cancel$/)
  if (jobCancel && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, await cancelJob(decodeURIComponent(jobCancel[1]), await bodyOf(req)))
    return true
  }

  // Eskalationen sind Zustaende, keine Logzeilen: sie brauchen einen Lesepfad
  // und einen Schliesspfad. Bis hierher hatte `resolveEscalation` keinen
  // Aufrufer im Produktivcode und der Status zeigt nur die Zahl.
  if (route === '/api/escalations' && req.method === 'GET') {
    json(res, 200, {
      escalations: listEscalations({
        state: url.searchParams.get('state') || 'open',
        limit: clampCount(url.searchParams.get('limit'), 50, 1, 200),
      }),
    })
    return true
  }

  const escalationResolve = route.match(/^\/api\/escalations\/([^/]+)\/resolve$/)
  if (escalationResolve && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    const id = decodeURIComponent(escalationResolve[1])
    const result = resolveEscalation(id)
    if (!result.escalation) throw Object.assign(new Error('Eskalation unbekannt'), { code: 'not_found' })
    // Doppeltes Schliessen ist kein Fehler, sondern dieselbe Aussage. Der Trace
    // traegt `changed`, damit ein zweiter Aufruf nicht wie ein neuer Abschluss
    // aussieht.
    await trace('escalation.resolve', {
      escalationId: result.escalation.id,
      cause: result.escalation.cause,
      changed: result.changed,
      by: String(body.resolvedBy || 'operator').slice(0, 120),
    })
    json(res, 200, result)
    return true
  }

  if (route === '/api/missions' && req.method === 'GET') {
    json(res, 200, { missions: missionsList(clampCount(url.searchParams.get('limit'), 30, 1, 100)) })
    return true
  }

  if (route === '/api/missions' && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 201, await startMission(await bodyOf(req)))
    return true
  }

  const mission = route.match(/^\/api\/missions\/([^/]+)$/)
  if (mission && req.method === 'GET') {
    const found = getMission(decodeURIComponent(mission[1]))
    if (!found) throw Object.assign(new Error('Mission unbekannt'), { code: 'not_found' })
    json(res, 200, found)
    return true
  }

  // Das Battle ist der Vorlauf der Mission. Der Lesezugriff ist getrennt vom
  // Missionsdetail; die Entscheidung startet nur nach dem Gate den Plan-Job.
  const missionRetry = route.match(/^\/api\/missions\/([^/]+)\/team-meeting\/retry$/)
  if (missionRetry && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, await retryTeamMeeting(decodeURIComponent(missionRetry[1])))
    return true
  }

  const missionBattle = route.match(/^\/api\/missions\/([^/]+)\/battle$/)
  if (missionBattle && req.method === 'GET') {
    const found = battleForMission(decodeURIComponent(missionBattle[1]))
    if (!found) throw Object.assign(new Error('Mission hat kein Battle'), { code: 'not_found', feld: 'battleId' })
    json(res, 200, found)
    return true
  }

  const battleApprove = route.match(/^\/api\/battles\/([^/]+)\/approve$/)
  if (battleApprove && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, await approveBattleForMission(decodeURIComponent(battleApprove[1]), await bodyOf(req)))
    return true
  }

  const battleVeto = route.match(/^\/api\/battles\/([^/]+)\/veto$/)
  if (battleVeto && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, await vetoBattleForMission(decodeURIComponent(battleVeto[1]), await bodyOf(req)))
    return true
  }

  const battleReopen = route.match(/^\/api\/battles\/([^/]+)\/reopen$/)
  if (battleReopen && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, await reopenBattleForMission(decodeURIComponent(battleReopen[1])))
    return true
  }

  const battleDetail = route.match(/^\/api\/battles\/([^/]+)$/)
  if (battleDetail && req.method === 'GET') {
    const found = getBattle(decodeURIComponent(battleDetail[1]))
    if (!found) throw Object.assign(new Error('Battle unbekannt'), { code: 'not_found', feld: 'battleId' })
    json(res, 200, found)
    return true
  }

  // Scope-Neuausrichtung einer laufenden Mission. Der Manager bekommt sie als
  // Nachricht; die Revision bleibt historisch nachvollziehbar.
  if (mission && req.method === 'PATCH') {
    requireSameOrigin(req)
    json(res, 200, await updateMissionScope(decodeURIComponent(mission[1]), await bodyOf(req)))
    return true
  }

  // Ein blockierter Lauf ist kein Endzustand: dieselbe Stufe wird mit dem
  // aktuell gueltigen Scope erneut eingereiht.
  const missionResume = route.match(/^\/api\/missions\/([^/]+)\/resume$/)
  if (missionResume && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 202, await resumeMission(decodeURIComponent(missionResume[1]), await bodyOf(req)))
    return true
  }

  if (route === '/api/releases/config' && req.method === 'GET') {
    json(res, 200, releaseApiConfig())
    return true
  }

  if (route === '/api/releases/config' && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, await saveReleaseConfig(await bodyOf(req)))
    return true
  }

  if (route === '/api/releases' && req.method === 'GET') {
    json(res, 200, { releases: listReleases(clampCount(url.searchParams.get('limit'), 20, 1, 100), url.searchParams.get('state') || '') })
    return true
  }

  if (route === '/api/releases/prepare' && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    const scopeType = String(body.scopeType || 'session')
    const scopeId = String(body.scopeId || body.sessionId || body.missionId || '').trim()
    if (!scopeId) throw bad('scopeId fehlt')
    if (scopeType === 'mission') {
      const found = getMission(scopeId)
      if (!found) throw Object.assign(new Error('Mission unbekannt'), { code: 'not_found' })
      json(res, 200, await prepareMissionRelease(found))
      return true
    }
    if (scopeType !== 'session') throw bad('scopeType muss session oder mission sein')
    json(res, 200, await prepareSessionRelease(scopeId))
    return true
  }

  const releaseApprove = route.match(/^\/api\/releases\/([^/]+)\/approve$/)
  if (releaseApprove && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, await approveRelease(decodeURIComponent(releaseApprove[1]), await bodyOf(req)))
    return true
  }

  const releaseTone = route.match(/^\/api\/releases\/([^/]+)\/tone$/)
  if (releaseTone && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    json(res, 200, await setReleaseTone(decodeURIComponent(releaseTone[1]), body.tone))
    return true
  }

  const releaseDetail = route.match(/^\/api\/releases\/([^/]+)$/)
  if (releaseDetail && req.method === 'GET') {
    const found = getRelease(decodeURIComponent(releaseDetail[1]))
    if (!found) throw Object.assign(new Error('Release unbekannt'), { code: 'not_found' })
    json(res, 200, found)
    return true
  }

  // Atomare Patch-Schnittstelle. Ein Patch ist JSON, kein Skript: die API
  // fuehrt keinen Code aus, sie validiert Daten und schreibt Dateien mit
  // Backup, Journal und Rollback. Anwenden nur mit dem Fingerabdruck eines
  // vorher gelesenen Plans — kein Blind-Apply auf einen gepinnten Anker.
  if (route === '/api/patches' && req.method === 'GET') {
    const info = configuredPatchRoot()
    const usable = info.configured && !info.reasonCode
    const bundles = patchCatalogue(usable ? info.root : ROOT)
    const journals = usable
      ? listJournals(info.root).map(({ id, state, at }) => ({ id, state, at }))
      : []
    json(res, 200, {
      configured: usable,
      ...(usable ? {} : { reasonCode: info.configured ? info.reasonCode : 'keine_konfiguration' }),
      bundles,
      journals,
    })
    return true
  }

  if (route === '/api/patches/plan' && req.method === 'POST') {
    requireSameOrigin(req)
    const root = patchRoot()
    const body = await bodyOf(req)
    const bundle = findPatchBundle(root, body.id)
    const plan = planBundle(root, bundle)
    await trace('patch.plan', { id: bundle.id, status: plan.status, files: plan.files.length })
    json(res, 200, plan)
    return true
  }

  if (route === '/api/patches/apply' && req.method === 'POST') {
    requireSameOrigin(req)
    const root = patchRoot()
    const body = await bodyOf(req)
    const fingerprint = String(body.plan || '').trim()
    if (!fingerprint) {
      throw bad('plan fehlt: erst /api/patches/plan lesen, dann mit Fingerabdruck anwenden')
    }
    const bundle = findPatchBundle(root, body.id)
    try {
      const result = await applyBundle(root, bundle, { expectFingerprint: fingerprint })
      const journalId = result.journal ? path.basename(path.dirname(result.journal)) : null
      await trace('patch.apply', {
        id: result.id,
        status: result.status,
        written: result.written.length,
      })
      json(res, 200, {
        id: result.id,
        status: result.status,
        fingerprint: result.fingerprint,
        written: result.written,
        journalId,
        files: result.files,
      })
      return true
    } catch (error) {
      await trace('patch.refused', { id: bundle.id, code: error.code || 'error' })
      // Ein read-only Mount ist kein Serverfehler: der Operator hat ihn so
      // konfiguriert. Ehrlich als verweigerte Nutzung melden, nicht als 500.
      if (['EACCES', 'EPERM', 'EROFS', 'ENOSPC'].includes(error.code)) {
        throw Object.assign(new Error(`Patch-Root nicht beschreibbar: ${error.code}`), { code: 'patch_disabled' })
      }
      throw error
    }
  }

  return false
}
