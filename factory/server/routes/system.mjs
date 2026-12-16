// System- und Konfigurationsrouten: Gesundheitsbild, Laufzeitstatus, Routing,
// Capabilities, Sessions, Progression, Trace/Events sowie Provider- und
// Modellpflege. Alle Handler liefern `true`, wenn sie geantwortet haben.
import { PORT, dbLabel, requireSameOrigin } from '../shared.mjs'
import { json, bodyOf } from '../../lib/http.mjs'
import { badRequest } from '../../lib/domain/errors.mjs'
import { runsList, status, boardState, rolesList } from '../../lib/orchestrator.mjs'
import { stream, tail, trace } from '../../lib/trace.mjs'
import { routingSnapshot } from '../../lib/router.mjs'
import { envSource } from '../../lib/env.mjs'
import { activeProviderId, providerStatus } from '../../lib/providers.mjs'
import { modelScores, poolView } from '../../lib/model-router.mjs'
import { createSession, getSession, listSessions } from '../../lib/session-repo.mjs'
import { capabilitySnapshot, refreshCapabilityMetadata } from '../../lib/capability-store.mjs'
import { configView } from '../../lib/config-view.mjs'
import { browseWorkspaceDirectories, listWorkspaces, registerWorkspace, removeWorkspace } from '../../lib/workspaces.mjs'
import {
  addKey, deleteKey, fetchProviderModels, removeKeyAt, removeProviderModel, saveKey, saveProviderModel, setProvider, setRouteStrategy, testProviderKey,
} from '../../lib/provider-settings.mjs'
import { progressionSnapshot, mintCoins, coinView } from '../../lib/progression.mjs'
import { gachaView, pullGacha } from '../../lib/gacha.mjs'
import { runSkillBlueprint, resumeSkillRun, getSkillRun, listSkillRuns } from '../../lib/skills/runtime/blueprint.mjs'
import { getOrBuildProfile, createTestPlan, getTestPlan, listTestPlans, runTestPlan } from '../../lib/project-intelligence/index.mjs'
import { listPatterns, precalibrateProject, createSkillset, recordPatternEvent, verifyPattern, HABIT_CONSENT_WARNING } from '../../lib/habit-patterns.mjs'
import { atomizeProject, getAtomizeRun } from '../../lib/atomizer.mjs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
import { recentSkillActivations } from '../../lib/skills.mjs'
import { guildSnapshot, setGuildSelection } from '../../lib/guild.mjs'
import { relationSnapshot } from '../../lib/relation.mjs'
import { compressionReport } from '../../lib/context-compression.mjs'
import { clampCount } from '../../shared/domain.mjs'
import { isDebugEnabled, buildDebugReport } from '../../lib/debug-status.mjs'

export async function systemRoutes({ req, res, url, route }) {
  if (route === '/api/health') {
    json(res, 200, {
      ok: true,
      pid: process.pid,
      port: PORT,
      db: dbLabel(),
      source: process.env.FACTORY_RUN_SOURCE || 'host',
    })
    return true
  }

  if (route === '/api/runs' && req.method === 'GET') {
    json(res, 200, { runs: runsList(Number(url.searchParams.get('limit') || 20)) })
    return true
  }

  if (route === '/api/status' && req.method === 'GET') {
    const sessionId = String(url.searchParams.get('sessionId') || '').trim()
    if (sessionId && !getSession(sessionId)) {
      throw Object.assign(new Error('Session unbekannt'), { code: 'not_found', feld: 'sessionId' })
    }
    json(res, 200, status(sessionId))
    return true
  }

  if (route === '/api/workspaces' && req.method === 'GET') {
    const workspaces = listWorkspaces()
    json(res, 200, {
      workspaces,
      configured: workspaces.length > 0,
      // Leere Konfiguration ist kein stilles Nichts: ein fester, host-pfadfreier
      // Grund macht den Zustand fuer UI und Tests eindeutig.
      ...(workspaces.length === 0 ? { reasonCode: 'keine_konfiguration' } : {}),
      defaultRoot: '/project',
    })
    return true
  }

  if (route === '/api/routing' && req.method === 'GET') {
    json(res, 200, await routingSnapshot())
    return true
  }

  if (route === '/api/model-scores' && req.method === 'GET') {
    json(res, 200, { scores: modelScores(url.searchParams.get('scope') || null) })
    return true
  }

  if (route === '/api/capabilities/refresh' && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    const providerId = String(body.provider || activeProviderId())
    // Ein Provider ohne Netz ist kein interner Fehler. Die Route uebersetzt den
    // typisierten Fehler in einen definierten Status mit lesbarer Meldung;
    // ein nacktes 500 "fetch failed" sagt dem Client nichts und verdeckt, dass
    // die Anfrage selbst in Ordnung war. Unbekannte Fehler bleiben 500.
    const STATUS = {
      'capabilities.unreachable': 502,
      provider_error: 502,
      no_key: 409,
      not_found: 404,
      bad_request: 400,
    }
    try {
      const result = await refreshCapabilityMetadata(providerId)
      await trace('capabilities.refresh', { provider: providerId, updated: result.updated.length, skipped: result.skipped.length })
      json(res, 200, result)
    } catch (error) {
      const code = String(error?.code || '')
      const status = STATUS[code]
      if (!status) throw error
      await trace('capabilities.refresh_failed', { provider: providerId, code, grund: String(error.message || '').slice(0, 200) })
      json(res, status, { error: String(error.message || code), code, provider: providerId })
    }
    return true
  }

  if (route === '/api/capabilities' && req.method === 'GET') {
    json(res, 200, {
      capabilities: capabilitySnapshot({
        provider: url.searchParams.get('provider') || '',
        model: url.searchParams.get('model') || '',
      }),
      // Facts and learned scores stay separate on purpose; this endpoint must
      // never turn a capability into a quality claim.
      scoresTable: 'model_scores',
    })
    return true
  }

  if (route === '/api/sessions' && req.method === 'GET') {
    json(res, 200, { sessions: listSessions() })
    return true
  }

  if (route === '/api/sessions' && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 201, createSession(await bodyOf(req)))
    return true
  }

  // Gilde: eine Lese-Schnittstelle fuer das UI-Panel. Sie synchronisiert den
  // Modellpool und liefert nur abgeleitete Fakten, keine Key-Werte. `role` und
  // `taskDomain` gewichten die Rangfolge fuer eine konkrete Aufgabe.
  if (route === '/api/guild' && req.method === 'GET') {
    json(res, 200, guildSnapshot({
      role: url.searchParams.get('role') || '',
      taskDomain: url.searchParams.get('taskDomain') || '',
    }))
    return true
  }

  // Handwahl: Pin fuer eine Rolle setzen oder loesen. Die Automatik bleibt der
  // Default; ein Pin verkleinert den Pool nicht.
  if (route === '/api/guild/select' && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    const selection = setGuildSelection({ role: body.role, identityId: body.identityId ?? null })
    // Eine Handwahl aendert die Persona kuenftiger Jobs; ohne Trace ist sie
    // spaeter nicht mehr belegbar.
    await trace('guild.select', { role: selection.role, identityId: selection.identityId, mode: selection.mode })
    json(res, 200, selection)
    return true
  }

  // Belegte Beziehungen, Fokus und Rivalitaet einer Persona (read-only).
  if (route === '/api/relation' && req.method === 'GET') {
    const actorId = String(url.searchParams.get('actorId') || '').trim()
    // Ein fehlender Pflichtparameter ist kein leerer Datensatz. Sonst sieht ein
    // Tippfehler wie 'keine Evidenz' aus.
    if (!actorId) throw Object.assign(new Error('actorId fehlt'), { code: 'bad_request', feld: 'actorId' })
    json(res, 200, relationSnapshot(actorId))
    return true
  }

  // XP/Level stammen aus terminalen DB-/Trace-Fakten, nicht aus UI-Polls.
  if (route === '/api/progression' && req.method === 'GET') {
    json(res, 200, progressionSnapshot())
    return true
  }

  // Agent Coins: Stand aus dem eigenen Ledger (Minting aus echten XP,
  // idempotent je Rollen-Zielstand). Minten ist Teil des Lesens, damit
  // der Stand nie hinter den XP zurueckbleibt.
  if (route === '/api/coins' && req.method === 'GET') {
    mintCoins()
    json(res, 200, coinView(clampCount(url.searchParams.get('limit'), 20, 1, 100)))
    return true
  }

  if (route === '/api/gacha' && req.method === 'GET') {
    json(res, 200, gachaView(clampCount(url.searchParams.get('limit'), 20, 1, 100)))
    return true
  }

  if (route === '/api/gacha/pull' && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    const result = pullGacha({ requestId: body?.requestId })
    json(res, result.duplicate ? 200 : 201, result)
    return true
  }

  if (route === '/api/skills/runs' && req.method === 'GET') {
    json(res, 200, { runs: listSkillRuns(clampCount(url.searchParams.get('limit'), 20, 1, 100)) })
    return true
  }

  if (route === '/api/skills/runs' && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    const result = await runSkillBlueprint(body?.blueprint, body?.input || {}, { runId: body?.runId, budget: body?.budget })
    json(res, result.status === 'invalid_blueprint' ? 400 : result.deduped ? 200 : 201, result)
    return true
  }

  const skillRunRoute = route.match(/^\/api\/skills\/runs\/([^/]+)(?:\/(resume))?$/)
  if (skillRunRoute && req.method === 'GET' && !skillRunRoute[2]) {
    const found = getSkillRun(decodeURIComponent(skillRunRoute[1]))
    if (!found) throw Object.assign(new Error('Skill-Lauf unbekannt'), { code: 'not_found' })
    json(res, 200, found)
    return true
  }
  if (skillRunRoute && req.method === 'POST' && skillRunRoute[2] === 'resume') {
    requireSameOrigin(req)
    const result = await resumeSkillRun(decodeURIComponent(skillRunRoute[1]))
    if (!result) throw Object.assign(new Error('Skill-Lauf unbekannt'), { code: 'not_found' })
    json(res, 200, result)
    return true
  }

  if (route === '/api/projects/profile' && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    json(res, 200, getOrBuildProfile(body?.root || REPO_ROOT, { rebuild: true }))
    return true
  }

  if (route === '/api/projects/profile' && req.method === 'GET') {
    json(res, 200, getOrBuildProfile(url.searchParams.get('root') || REPO_ROOT))
    return true
  }

  if (route === '/api/projects/test-plan' && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    json(res, 201, createTestPlan(body?.root || REPO_ROOT, body?.changedFiles))
    return true
  }

  if (route === '/api/projects/test-plans' && req.method === 'GET') {
    json(res, 200, { plans: listTestPlans(clampCount(url.searchParams.get('limit'), 20, 1, 100)) })
    return true
  }

  const testPlanRoute = route.match(/^\/api\/projects\/test-plans\/([^/]+)(?:\/(run))?$/)
  if (testPlanRoute && req.method === 'GET' && !testPlanRoute[2]) {
    const found = getTestPlan(decodeURIComponent(testPlanRoute[1]))
    if (!found) throw Object.assign(new Error('Testplan unbekannt'), { code: 'not_found' })
    json(res, 200, found)
    return true
  }
  if (testPlanRoute && req.method === 'POST' && testPlanRoute[2] === 'run') {
    requireSameOrigin(req)
    const result = await runTestPlan(decodeURIComponent(testPlanRoute[1]))
    if (!result) throw Object.assign(new Error('Testplan unbekannt'), { code: 'not_found' })
    json(res, 201, result)
    return true
  }

  if (route === '/api/habits' && req.method === 'GET') {
    json(res, 200, {
      patterns: listPatterns(url.searchParams.get('root') || REPO_ROOT, clampCount(url.searchParams.get('limit'), 100, 1, 200)),
      warning: HABIT_CONSENT_WARNING,
    })
    return true
  }

  if (route === '/api/habits/precalibrate' && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    json(res, 201, precalibrateProject(body?.root || REPO_ROOT, { scope: body?.scope || 'fast' }))
    return true
  }

  if (route === '/api/habits/skillset' && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    json(res, 201, createSkillset({ root: body?.root || REPO_ROOT, scope: body?.scope || 'fast', consent: body?.consent === true }))
    return true
  }

  const habitRoute = route.match(/^\/api\/habits\/([^/]+)\/(event|verify)$/)
  if (habitRoute && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    if (habitRoute[2] === 'event') {
      const result = recordPatternEvent(decodeURIComponent(habitRoute[1]), {
        kind: body?.kind || 'occurrence', via: body?.via || 'external',
        taskId: body?.taskId || null, sessionId: body?.sessionId || null,
      })
      if (!result) throw Object.assign(new Error('Arbeitsmuster unbekannt'), { code: 'not_found' })
      json(res, 200, result)
      return true
    }
    const verified = verifyPattern(decodeURIComponent(habitRoute[1]), { note: body?.note || '' })
    if (!verified) throw Object.assign(new Error('Arbeitsmuster unbekannt'), { code: 'not_found' })
    json(res, 200, verified)
    return true
  }

  if (route === '/api/atomize' && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    json(res, 201, atomizeProject({ root: body?.root || REPO_ROOT, goal: body?.goal || '', changedFiles: body?.changedFiles ?? null, terms: body?.terms || [] }))
    return true
  }

  const atomizeRoute = route.match(/^\/api\/atomize\/([^/]+)$/)
  if (atomizeRoute && req.method === 'GET') {
    const found = getAtomizeRun(decodeURIComponent(atomizeRoute[1]))
    if (!found) throw Object.assign(new Error('Atomize-Lauf unbekannt'), { code: 'not_found' })
    json(res, 200, found)
    return true
  }

  if (route === '/api/skills/activations' && req.method === 'GET') {
    json(res, 200, {
      activations: recentSkillActivations(clampCount(url.searchParams.get('limit'), 30, 1, 100), {
        jobId: url.searchParams.get('jobId') || null,
        agentId: url.searchParams.get('agentId') || null,
      }),
    })
    return true
  }

  if (route === '/api/trace' && req.method === 'GET') {
    const since = Math.max(0, Number(url.searchParams.get('since') || 0) || 0)
    json(res, 200, { events: await tail(Number(url.searchParams.get('limit') || 100), since) })
    return true
  }

  // Zwischenbericht an genau der Kompression, nicht am Job-Ende. Die
  // Buchhaltung bleibt die eine Quelle; die UI rendert daraus den Aushang.
  const compressionRoute = route.match(/^\/api\/compressions\/([^/]+)$/)
  if (compressionRoute && req.method === 'GET') {
    const found = compressionReport(decodeURIComponent(compressionRoute[1]))
    if (!found) throw Object.assign(new Error('Kompression unbekannt'), { code: 'not_found', feld: 'compressionId' })
    json(res, 200, found)
    return true
  }

  if (route === '/api/events' && req.method === 'GET') {
    const headerSince = Number(req.headers['last-event-id'] || 0) || 0
    const querySince = Number(url.searchParams.get('since') || 0) || 0
    stream(res, { since: Math.max(0, headerSince, querySince) })
    return true
  }

  if (route === '/api/config' && req.method === 'GET') {
    json(res, 200, configView())
    return true
  }

  if (route === '/api/providers' && req.method === 'GET') {
    json(res, 200, {
      active: activeProviderId(),
      source: envSource('FACTORY_PROVIDER'),
      providers: providerStatus(),
    })
    return true
  }

  if (route === '/api/config/provider' && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, await setProvider(await bodyOf(req)))
    return true
  }

  if (route === '/api/config/key' && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, await saveKey(await bodyOf(req)))
    return true
  }

  // Einzelne Keys: der Massen-Endpunkt bleibt fuer Kompatibilitaet, diese
  // beiden Routen sind die Chip-Bedienung der UI (ein Key pro Feld).
  if (route === '/api/config/key/add' && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, await addKey(await bodyOf(req)))
    return true
  }

  if (route === '/api/config/key/remove' && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, await removeKeyAt(await bodyOf(req)))
    return true
  }

  const dropKey = route.match(/^\/api\/config\/key\/([^/]+)$/)
  if (dropKey && req.method === 'DELETE') {
    requireSameOrigin(req)
    json(res, 200, await deleteKey(decodeURIComponent(dropKey[1])))
    return true
  }

  if (route === '/api/config/test' && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, await testProviderKey(() => bodyOf(req)))
    return true
  }

  // Der Modell-Pool: echte /models-Abfrage plus manuelle Pflege. Die statische
  // Registry bleibt Default, diese Routen schreiben ausschliesslich das Overlay.
  if (route === '/api/config/models/fetch' && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, await fetchProviderModels(await bodyOf(req)))
    return true
  }

  if (route === '/api/config/models' && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, await saveProviderModel(await bodyOf(req)))
    return true
  }

  if (route === '/api/config/models/remove' && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, await removeProviderModel(await bodyOf(req)))
    return true
  }

  // Workspace-Registry: die UI darf einen Ordner auswaehlen, aber nur nach
  // ausdruecklicher Bestaetigung registrieren. Der Server validiert Pfad,
  // Verzeichnis, Wurzel und Schreibmodus selbst; der Browser liefert nie einen
  // Workspace-Root an die Listen-API zurueck.
  if (route === '/api/workspaces/browse' && req.method === 'GET') {
    // Der Ordnerbaum liefert absolute Host-Pfade. Die gleiche Origin-Pruefung
    // wie fuer Mutationen ist deshalb Pflicht, nicht nur Komfort.
    requireSameOrigin(req)
    json(res, 200, await browseWorkspaceDirectories(url.searchParams.get('path') || ''))
    return true
  }

  if (route === '/api/workspaces' && req.method === 'POST') {
    requireSameOrigin(req)
    const workspace = registerWorkspace(await bodyOf(req))
    await trace('workspace.register', { id: workspace.id, readOnly: workspace.readOnly })
    json(res, 201, { workspace })
    return true
  }

  const workspaceDrop = route.match(/^\/api\/workspaces\/([^/]+)$/)
  if (workspaceDrop && req.method === 'DELETE') {
    requireSameOrigin(req)
    // Ohne Bestaetigung im Request passiert nichts; der Dialog allein ist
    // Dekoration.
    if (url.searchParams.get('confirm') !== '1') {
      throw badRequest('Loeschen braucht eine Bestaetigung im Request (confirm=1)')
    }
    // `tree=delete` loescht auf ausdrueckliche Wahl im Dialog auch den
    // Ordner. Ohne den Parameter bleibt der Ordner unberuehrt (Bestand).
    const removed = removeWorkspace(decodeURIComponent(workspaceDrop[1]), {
      deleteTree: url.searchParams.get('tree') === 'delete',
    })
    await trace('workspace.remove', { id: removed.id, treeDeleted: removed.treeDeleted === true })
    json(res, 200, removed)
    return true
  }

  // Router-Strategie: spread (Pool aller Provider) oder pinned (FACTORY_MODEL).
  // Hier am Ende, damit die Zeilenanker der bestehenden Routen in
  // docs/ARCHITEKTUR.md nicht umziehen: eine neue Route ist kein Umzug.
  if (route === '/api/config/strategy' && req.method === 'POST') {
    requireSameOrigin(req)
    json(res, 200, await setRouteStrategy(await bodyOf(req)))
    return true
  }

  // Der provideruebergreifende Pool als eine Liste. Die Konfiguration zeigt
  // immer nur den aktiven Provider; ohne diese Sicht ist "spread" nicht
  // nachpruefbar, sondern nur behauptet.
  if (route === '/api/pool' && req.method === 'GET') {
    json(res, 200, poolView())
    return true
  }

  // Forum-Chronik der Figuren: neueste zuerst, gedeckelt, mit Cursor. Die
  // Route steht wie die anderen Neuzugaenge am Ende, damit die Zeilenanker der
  // bestehenden Routen in docs/ARCHITEKTUR.md nicht umziehen. Der Import ist
  // lazy: die Datei wird nur geladen, wenn jemand liest.
  if (route === '/api/forum' && req.method === 'GET') {
    const { forumChronology } = await import('../../lib/forum/scribe.mjs')
    json(res, 200, forumChronology({
      limit: url.searchParams.get('limit'),
      cursor: url.searchParams.get('cursor'),
      actorId: url.searchParams.get('actorId') || null,
    }))
    return true
  }

  if (route === '/api/snapshot' && req.method === 'GET') {
    const sessionId = String(url.searchParams.get('sessionId') || '').trim()
    if (sessionId && !getSession(sessionId)) {
      throw Object.assign(new Error('Session unbekannt'), { code: 'not_found', feld: 'sessionId' })
    }
    json(res, 200, {
      status: status(sessionId),
      routing: await routingSnapshot(),
      board: boardState(sessionId),
      roles: rolesList(),
      sessions: listSessions(),
      workspaces: listWorkspaces(),
      progression: progressionSnapshot(),
      guild: guildSnapshot({
        role: url.searchParams.get('role') || '',
        taskDomain: url.searchParams.get('taskDomain') || '',
      }),
    })
    return true
  }

  // Developer-Debug: die gebuendelte Lage der Maschine, nur auf ausdrueckliche
  // Developer-Option (FACTORY_DEBUG=1). Ohne Option faellt die Route zum 404
  // durch — unsichtbar statt verlockend; die Auth-Wand in server.mjs (/api/*)
  // gilt davor unveraendert. Der Bericht selbst kennt keine Werte.
  if (route === '/api/debug' && req.method === 'GET') {
    if (!isDebugEnabled()) return false
    json(res, 200, buildDebugReport({
      providers: providerStatus(),
      counts: { sessions: listSessions().length },
    }))
    return true
  }

  return false
}
