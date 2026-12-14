// Agenten-, Rollen-, Board-, Identitaets- und Intake-Routen: alles, was den
// Schwarm und seine Betriebsdaten beschreibt. liefert `true` bei Antwort.
import { json, bodyOf } from '../../lib/http.mjs'
import {
  agentsList, boardPost, commentOnThread, closeThread, setRoleMode, spawnAgent, retireAgent,
  rolesList, registerRole, removeRole, boardState, readThread, fetchThread, scheduleSkillOutjob,
} from '../../lib/orchestrator.mjs'
import { trace } from '../../lib/trace.mjs'
import { assertSessionActive } from '../../lib/session-repo.mjs'
import { classifyLane, runIntake } from '../../lib/intake.mjs'
import {
  addCatalogQuestion, answerCatalogQuestion, approveCatalogById, catalogView,
  editCatalogQuestion, loadCatalog, proposeCatalogQuestions, setCatalogQuestionStatus,
} from '../../lib/intake/catalog-store.mjs'
import { startMissionFromCatalog } from '../../lib/mission.mjs'
import { agentProgression } from '../../lib/progression.mjs'
import { fuseAgentSkills, setAgentAutoFuse } from '../../lib/skills.mjs'
import {
  compressPool, identitiesList, identityFor, identityPool, runIdentityOutjob, seedIdentities, updateIdentity,
} from '../../lib/identities.mjs'
import { requireSameOrigin } from '../shared.mjs'

export async function agentRoutes({ req, res, url, route }) {
  if (route === '/api/agents' && req.method === 'GET') {
    json(res, 200, await agentsList())
    return true
  }

  if (route === '/api/agents' && req.method === 'POST') {
    json(res, 201, await spawnAgent(await bodyOf(req)))
    return true
  }

  const retire = route.match(/^\/api\/agents\/([^/]+)\/retire$/)
  if (retire && req.method === 'POST') {
    json(res, 200, await retireAgent(decodeURIComponent(retire[1])))
    return true
  }

  if (route === '/api/roles' && req.method === 'GET') {
    json(res, 200, await rolesList())
    return true
  }

  // Rollen-Swap: der Agent erscheint im Schwarm, sobald er eingewechselt wird.
  if (route === '/api/roles' && req.method === 'POST') {
    json(res, 201, await registerRole(await bodyOf(req)))
    return true
  }

  const dropRole = route.match(/^\/api\/roles\/([^/]+)$/)
  if (dropRole && req.method === 'DELETE') {
    json(res, 200, await removeRole(decodeURIComponent(dropRole[1])))
    return true
  }

  if (route === '/api/board' && req.method === 'GET') {
    json(res, 200, boardState(url.searchParams.get('sessionId') || null))
    return true
  }

  if (route === '/api/board' && req.method === 'POST') {
    json(res, 201, await boardPost(await bodyOf(req)))
    return true
  }

  const comment = route.match(/^\/api\/board\/([^/]+)\/comments$/)
  if (comment && req.method === 'POST') {
    const body = await bodyOf(req)
    json(res, 201, await commentOnThread(comment[1], body.author || 'agent', body.body))
    return true
  }

  const fetchRoute = route.match(/^\/api\/board\/([^/]+)\/fetch$/)
  if (fetchRoute && req.method === 'POST') {
    const body = await bodyOf(req)
    if (!body.role) throw Object.assign(new Error('role ist Pflicht'), { code: 'bad_request' })
    json(res, 200, await fetchThread(fetchRoute[1], body.role))
    return true
  }

  const read = route.match(/^\/api\/board\/([^/]+)\/read$/)
  if (read && req.method === 'POST') {
    const body = await bodyOf(req)
    if (!body.role) throw Object.assign(new Error('role ist Pflicht'), { code: 'bad_request' })
    json(res, 200, await readThread(read[1], body.role))
    return true
  }

  const close = route.match(/^\/api\/board\/([^/]+)\/close$/)
  if (close && req.method === 'POST') {
    json(res, 200, await closeThread(close[1]))
    return true
  }

  const mode = route.match(/^\/api\/roles\/([^/]+)\/mode$/)
  if (mode && req.method === 'POST') {
    const body = await bodyOf(req)
    json(res, 200, await setRoleMode(mode[1], body.mode))
    return true
  }

  // Identitaeten: Name, Ton und Pool sind Betriebsdaten; die Buehne liest sie
  // im selben Poll wie Progression. Der Outjob ist ein einzelner Lauf, kein
  // Dauerlaeufer — derselbe Deckel (POOL_CAP) gilt davor und danach.
  if (route === '/api/identities' && req.method === 'GET') {
    seedIdentities()
    json(res, 200, { identities: identitiesList(), cap: 100 })
    return true
  }

  const identityPoolMatch = route.match(/^\/api\/identities\/([^/]+)\/pool$/)
  if (identityPoolMatch && req.method === 'GET') {
    const role = decodeURIComponent(identityPoolMatch[1])
    json(res, 200, { identity: identityFor(role), lines: identityPool(role) })
    return true
  }

  if (route === '/api/identities/compress' && req.method === 'POST') {
    const body = await bodyOf(req)
    json(res, 200, compressPool(body.role || null))
    return true
  }

  if (route === '/api/identities/outjob' && req.method === 'POST') {
    const body = await bodyOf(req)
    json(res, 200, await runIdentityOutjob(body.role))
    return true
  }

  if (route === '/api/identities/update' && req.method === 'POST') {
    const body = await bodyOf(req)
    try {
      json(res, 200, { identity: updateIdentity(body.role, body) })
    } catch (error) {
      // Name und Ton sind Cast-Felder. Ein Umbenennen waere eine zweite Wahrheit
      // ueber dieselbe Person; die Route sagt das, statt still zu ignorieren.
      json(res, Number(error?.status) || 409, { error: error?.message || 'Identitaet gesperrt', code: error?.code || 'cast_locked' })
    }
    return true
  }

  const agentProgressionSuffix = '/progression'
  const agentProgressionPrefix = '/api/agents/'
  const agentProgressionId = route.startsWith(agentProgressionPrefix) && route.endsWith(agentProgressionSuffix)
    ? route.slice(agentProgressionPrefix.length, -agentProgressionSuffix.length)
    : ''
  if (agentProgressionId && !agentProgressionId.includes('/') && req.method === 'GET') {
    json(res, 200, agentProgression(decodeURIComponent(agentProgressionId)))
    return true
  }

  const agentFuseMatch = route.match(/^\/api\/agents\/([^/]+)\/skills\/fuse$/)
  if (agentFuseMatch && req.method === 'POST') {
    const agentId = decodeURIComponent(agentFuseMatch[1])
    const body = await bodyOf(req)
    const result = fuseAgentSkills(agentId, {
      skillIds: Array.isArray(body.skillIds) ? body.skillIds : null,
      trigger: 'manual',
    })
    await trace('skill.fused', {
      agentId,
      role: result.skill?.role || null,
      skillName: result.skill?.name || null,
      level: result.skill?.level || 1,
      fusedNames: result.fusedNames || [],
      source: 'manual',
      summary: result.summary,
    })
    json(res, 200, result)
    return true
  }

  const agentAutoFuseMatch = route.match(/^\/api\/agents\/([^/]+)\/skills\/auto-fuse$/)
  if (agentAutoFuseMatch && req.method === 'POST') {
    const agentId = decodeURIComponent(agentAutoFuseMatch[1])
    const body = await bodyOf(req)
    const result = setAgentAutoFuse(agentId, Boolean(body.autoFuse ?? body.enabled))
    await trace('skill.prefs', { agentId, autoFuse: result.autoFuse })
    json(res, 200, result)
    return true
  }

  // Ein Eingang fuer alle drei Lines. Die Antwort sagt, welche lief und warum;
  // der Client muss keine Line raten, kann sie aber mit `mode` erzwingen.
  if (route === '/api/intake/preview' && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, classifyLane(await bodyOf(req)))
    return true
  }

  if (route === '/api/intake' && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    const sessionId = body.sessionId ?? body.session_id ?? null
    if (sessionId !== null) {
      if (typeof sessionId !== 'string' || !sessionId.trim()) {
        // Leere Eingabe ist ein Formatfehler, keine fehlende Ressource.
        throw Object.assign(new Error('sessionId ist leer'), { code: 'bad_request', feld: 'sessionId' })
      }
      try {
        assertSessionActive(sessionId, {
          missingCode: 'not_found',
          missingMessage: 'Session unbekannt',
          inactiveCode: 'bad_request',
          closedMessage: 'Session ist geschlossen',
          archivedMessage: 'Session ist geschlossen',
        })
      } catch (error) {
        if (error.sessionGuard) error.feld = 'sessionId'
        throw error
      }
    }
    // Der Vertrag akzeptiert beide Schreibweisen; die Laufzeit bekommt genau
    // eine, sonst landet ein snake_case-Auftrag in der falschen Session.
    const result = await runIntake({ ...body, sessionId: sessionId === null ? null : String(sessionId) })
    json(res, result.lane === 'chat' ? 200 : 202, result)
    return true
  }

  // Der Katalog ist die Freigabe vor dem Battle-Pfad. Ein Entwurf kann
  // beantwortet werden; erst `approve` startet die Mission und den Battle-Job.
  const catalogMatch = route.match(/^\/api\/catalogs\/([^/]+)$/)
  if (catalogMatch && req.method === 'GET') {
    const stored = loadCatalog(decodeURIComponent(catalogMatch[1]))
    if (!stored) throw Object.assign(new Error('Fragenkatalog unbekannt'), { code: 'not_found', feld: 'catalogId' })
    json(res, 200, catalogView(stored))
    return true
  }

  const catalogAnswer = route.match(/^\/api\/catalogs\/([^/]+)\/answer$/)
  if (catalogAnswer && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    const stored = answerCatalogQuestion(
      decodeURIComponent(catalogAnswer[1]),
      body.questionId ?? body.question_id,
      body.optionIds ?? body.option_ids,
    )
    json(res, 200, catalogView(stored))
    return true
  }

  const catalogApprove = route.match(/^\/api\/catalogs\/([^/]+)\/approve$/)
  if (catalogApprove && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    const id = decodeURIComponent(catalogApprove[1])
    const approved = approveCatalogById(id, body)
    const started = await startMissionFromCatalog(id)
    json(res, 201, { ...started, catalog: catalogView(approved) })
    return true
  }

  // Katalog-Bearbeitung: Frage hinzufuegen, editieren, ablehnen/wieder oeffnen.
  // Jeder Schritt ist ein eigener Eingriff in den Entwurf und wird im
  // Katalog selbst vermerkt (`edits`).
  const catalogAddQuestion = route.match(/^\/api\/catalogs\/([^/]+)\/questions$/)
  if (catalogAddQuestion && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    const saved = addCatalogQuestion(decodeURIComponent(catalogAddQuestion[1]), body)
    json(res, 201, catalogView(saved))
    return true
  }

  const catalogEditQuestion = route.match(/^\/api\/catalogs\/([^/]+)\/questions\/([^/]+)$/)
  if (catalogEditQuestion && req.method === 'PATCH') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    const saved = editCatalogQuestion(
      decodeURIComponent(catalogEditQuestion[1]),
      decodeURIComponent(catalogEditQuestion[2]),
      body,
    )
    json(res, 200, catalogView(saved))
    return true
  }

  const catalogQuestionStatus = route.match(/^\/api\/catalogs\/([^/]+)\/questions\/([^/]+)\/status$/)
  if (catalogQuestionStatus && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    const status = body.status ?? (body.rejected === true ? 'rejected' : undefined)
    const saved = setCatalogQuestionStatus(
      decodeURIComponent(catalogQuestionStatus[1]),
      decodeURIComponent(catalogQuestionStatus[2]),
      status,
    )
    json(res, 200, catalogView(saved))
    return true
  }

  const catalogPropose = route.match(/^\/api\/catalogs\/([^/]+)\/propose$/)
  if (catalogPropose && req.method === 'POST') {
    requireSameOrigin(req)
    const result = await proposeCatalogQuestions(decodeURIComponent(catalogPropose[1]))
    json(res, 200, {
      ...catalogView(result.stored),
      added: result.added,
      merged: result.merged,
      rejected: result.rejected,
      model: result.model,
      provider: result.provider,
    })
    return true
  }

  const skillOutjobMatch = route.match(/^\/api\/jobs\/([^/]+)\/skill-outjob$/)
  if (skillOutjobMatch && req.method === 'POST') {
    const jobId = decodeURIComponent(skillOutjobMatch[1])
    const body = await bodyOf(req)
    json(res, 202, await scheduleSkillOutjob(jobId, { force: body.force === true }))
    return true
  }

  return false
}
