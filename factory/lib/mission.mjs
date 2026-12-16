// Autonome Mission: Der Orchestrator ist Lead Developer, der Nutzer ist CEO.
// Die Phasen sind deterministisch; jede Phase ist ein eigener Orchestrator-Job,
// der wiederum nur delegiert. Der Heartbeat schiebt die Mission weiter, sobald
// der komplette Job-Baum einer Phase terminal ist.
//
// Dieses Modul besitzt nur den Lebenszyklus (starten, umsteuern, fortsetzen).
// Die Bausteine liegen daneben und werden hier re-exportiert, damit jeder
// bestehende Import unveraendert weiterlaeuft:
//   mission/stages.mjs    Stufendefinitionen, Prompt, Stufenzeilen, Auszuege
//   mission/gate.mjs      Baumzustand, Stufen-Gate, Evidenz-Wurzel
//   mission/report.mjs    Berichte, Leser, Stall-Watchdog
//   mission/schedule.mjs  eine Stufe einordnen
//   mission/markers.mjs   CAS-Marker (complete, blocked)
//   mission/advance.mjs   Heartbeat, Neuplanung, Release-Intents
//   mission/lock.mjs      das gemeinsame Lock-Singleton
import { findRowStoreId, get, mapStores, run, storeIdList, tx, withWorkspace } from './db.mjs'
import { workspaceOfSession } from './session/store-resolve.mjs'
import { config, nowIso, newId } from './store.mjs'
import { assertSessionActive } from './session-repo.mjs'
import { trace } from './trace.mjs'
import { armSessionRelease } from './release-service.mjs'
import { isTerminalState } from './domain/hierarchy.mjs'
import { badRequest } from './domain/errors.mjs'
import { assertCatalogApproved } from './intake/question-catalog.mjs'
import {
  approveBattle, enqueueTeamMeeting, planBattlePins, releaseBattleJobs, reopenBattle, vetoBattle,
} from './mission/battle.mjs'
import { getBattle, saveBattle } from './mission/battle-store.mjs'
import {
  claimCatalogStart, loadCatalog, markCatalogMission, releaseCatalogClaim,
} from './intake/catalog-store.mjs'
import { MISSION_STAGES, stageDefinition } from './mission/stages.mjs'
import { getMission, reportStage } from './mission/report.mjs'
import { assertStageOrderable, enqueueStage } from './mission/schedule.mjs'
import { blockMission } from './mission/markers.mjs'
import { withMissionLock } from './mission/lock.mjs'
import { recordRevision } from './mission/plan.mjs'
import { buildPreflight } from './mission/preflight.mjs'
import { applyPreflight, listRights, refreshRightsPrompt, workspaceWritableFor } from './mission/rights.mjs'
import { impactFor } from './inbox.mjs'
import { classifyMissionShape } from './intake/classify.mjs'
import { applyMissionBaseline, boundRepoId } from './mission/baseline.mjs'

export { MISSION_STAGES } from './mission/stages.mjs'
export { stageGate, treeState, evidenceRoot } from './mission/gate.mjs'
export { missionFromRows, missionContextForJob } from './mission/report.mjs'
import {
  getMission as getMissionInStore, missionsList as missionsListInStore, missionSummary as missionSummaryInStore,
  reportStage as reportStageInStore, reportProgress as reportProgressInStore, reportStall as reportStallInStore,
} from './mission/report.mjs'
import { completeMission as completeMissionInStore, blockMission as blockMissionInStore } from './mission/markers.mjs'
import { advanceMissions as advanceMissionsInStore } from './mission/advance.mjs'

// Jede Mission lebt im Store ihrer Session. Die Fassade loest den Store ueber
// die Mission selbst auf und laeuft dann in dessen Kontext weiter —
// Aufrufer (Routen, Heartbeat, Turn) bleiben unveraendert, und Forum,
// Jobs und Arbeitsbaum einer Mission bleiben in einer Datei beisammen.
function withMissionStore(ref, fn) {
  const id = typeof ref === 'string' ? ref : ref?.id
  const ws = id ? findRowStoreId('missions', 'id', id) : null
  return ws === null ? fn() : withWorkspace(ws, fn)
}

function withBattleStore(battleId, fn) {
  const ws = findRowStoreId('battles', 'id', battleId)
  return ws === null ? fn() : withWorkspace(ws, fn)
}

function wrappedGetMission(id) {
  return withMissionStore(id, () => getMissionInStore(id))
}

export { wrappedGetMission as getMission }

export function missionsList(limit = 30) {
  const merged = []
  for (const { value } of mapStores(() => missionsListInStore(limit))) merged.push(...value)
  merged.sort((a, b) => String(b.createdAt || b.updatedAt || '').localeCompare(String(a.createdAt || a.updatedAt || '')))
  return merged.slice(0, Math.max(1, Math.min(100, Number(limit) || 30)))
}

export function missionSummary(sessionId = '') {
  const scope = String(sessionId || '').trim()
  if (scope) {
    const ws = workspaceOfSession(scope)
    return withWorkspace(ws === null ? '' : ws, () => missionSummaryInStore(scope))
  }
  const parts = mapStores(() => missionSummaryInStore('')).map((hit) => hit.value)
  const sum = (key) => parts.reduce((acc, part) => acc + Number(part?.[key] || 0), 0)
  const current = parts.map((part) => part?.current).filter(Boolean)
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0] || null
  return { running: sum('running'), blocked: sum('blocked'), complete: sum('complete'), current }
}

function wrappedReportStage(...args) {
  return withMissionStore(args[0], () => reportStageInStore(...args))
}

export { wrappedReportStage as reportStage }

export function reportProgress(...args) {
  return withMissionStore(args[0], () => reportProgressInStore(...args))
}

export function reportStall(...args) {
  return withMissionStore(args[0], () => reportStallInStore(...args))
}

export function completeMission(...args) {
  return withMissionStore(args[0], () => completeMissionInStore(...args))
}

function wrappedBlockMission(...args) {
  return withMissionStore(args[0], () => blockMissionInStore(...args))
}

export { wrappedBlockMission as blockMission }

export async function advanceMissions(...args) {
  const results = []
  for (const storeId of storeIdList()) {
    results.push(await withWorkspace(storeId, () => advanceMissionsInStore(...args)))
  }
  if (results.length && results.every((r) => Array.isArray(r))) return results.flat()
  if (results.length && results.every((r) => typeof r === 'number')) return results.reduce((a, b) => a + b, 0)
  return results.filter((r) => r !== undefined && r !== null).at(-1) ?? null
}

// Scope-Neuausrichtung: Revision erhoehen, Arbeit unter der alten Revision
// verwerfen, Stufe unter der neuen Revision neu einordnen — keine Nachricht.
export function updateMissionScope(id, input = {}) {
  return withMissionStore(id, () => updateMissionScopeInStore(id, input))
}

function updateMissionScopeInStore(id, input = {}) {
  return withMissionLock(() => updateMissionScopeInner(id, input))
}
async function updateMissionScopeInner(id, input = {}) {
  const mission = getMission(id)
  if (!mission) throw Object.assign(new Error('Mission unbekannt'), { code: 'not_found' })
  assertSessionActive(mission.sessionId, {
    missingCode: 'session_closed',
    missingMessage: 'Session ist nicht aktiv; Scope bleibt unveraendert',
    closedMessage: 'Session ist nicht aktiv; Scope bleibt unveraendert',
    archivedMessage: 'Session ist nicht aktiv; Scope bleibt unveraendert',
  })
  if (!['running', 'blocked'].includes(mission.state)) {
    throw Object.assign(new Error(`Mission ist ${mission.state}; Scope nur waehrend running oder blocked aenderbar`), { code: 'bad_request' })
  }
  const raw = get('SELECT * FROM missions WHERE id = ?', id)
  const currentStageId = raw?.stage || mission.stage
  assertStageOrderable(raw || mission, currentStageId)
  const scope = input.scope === undefined ? mission.scope : String(input.scope || '').trim().slice(0, 8000)
  const acceptance = input.acceptance === undefined ? mission.acceptance : String(input.acceptance || '').trim().slice(0, 8000)
  const note = String(input.note || '').trim()
  const at = nowIso()
  // Revision in der Datenbank zaehlen, nicht im Speicher: zwei PATCHes duerfen
  // nicht dieselbe Revision schreiben.
  // Eine neue Revision ist ein neuer Auftrag: die alte Arbeitsform darf nicht
  // als Etikett auf einem groesseren Scope weiterleben.
  run(
    'UPDATE missions SET scope = ?, acceptance = ?, work_shape = ?, revision = revision + 1, updated_at = ? WHERE id = ?',
    scope, acceptance, classifyMissionShape(scope), at, id,
  )
  const revision = Number(get('SELECT revision FROM missions WHERE id = ?', id)?.revision) || 1
  // Eine Revision ist eine Zeile in der Historie, nicht nur ein Zaehler: der
  // alte Plan bleibt unter seiner Revision lesbar.
  recordRevision(id, { revision, scope, acceptance, author: 'user' })
  // Neue Revision, neue Rechtepruefung: der Preflight wird nachgezogen, bevor
  // die naechste Stufe eingeordnet wird. Erteilte Freigaben bleiben bestehen.
  applyPreflight({
    missionId: id,
    sessionId: mission.sessionId,
    preflight: buildPreflight({
      goal: mission.goal,
      scope,
      role: 'orchestrator',
      approvals: [],
      catalog: null,
      prior: listRights({ missionId: id }), workspaceWritable: workspaceWritableFor(mission.sessionId),
    }),
  })
  refreshRightsPrompt(id)
  // Impact vor dem Umbau festhalten: betroffen ist, was unter der alten
  // Revision arbeitet. Die Liste bleibt sichtbar, auch wenn der aktive Job
  // gleich abgebrochen wird — veraltete Ergebnisse werden markiert, nicht
  // geloescht.
  const impact = impactFor({ missionId: id, revision, kind: 'scope' })
  // Die Stufe wird ueber die persistierte ID adressiert, nicht ueber den Index:
  // nach einem Replan mit anderer Zeilenzahl zeigt der Index auf einen fremden
  // Job, die Stage-ID nicht.
  const current = get('SELECT * FROM mission_stages WHERE mission_id = ? AND stage = ?', id, currentStageId)
  const activeJob = current?.job_id ? get('SELECT id, state FROM jobs WHERE id = ?', current.job_id) : null
  await reportStage(id, current?.stage || currentStageId, note || `Scope auf Revision ${revision} gesetzt.`, 'user', current?.job_id || null)
  let replan = 'enqueued'
  if (activeJob && !isTerminalState(activeJob.state)) {
    const { cancelJob } = await import('./orchestrator.mjs')
    await cancelJob(activeJob.id, { reason: `Scope-Revision ${revision}: Arbeit unter alter Revision verworfen` })
    // Auch aus blocked: der Abbruch laeuft asynchron (ein laufender
    // Provider-Call wird nicht abgeschnitten), die Neuplanung muss aber von
    // advanceMissions eingesammelt werden — und das liest nur running.
    run(`UPDATE missions SET replan_pending = 1, state = 'running', stall_at = NULL, updated_at = ? WHERE id = ?`, at, id)
    replan = 'pending'
  } else {
    // Kein aktiver Job (blockiert, terminal oder noch gar nicht gestartet):
    // sofort neu einordnen. enqueueStage loescht replan_pending mit.
    // Nach einer Revision ist die alte Schritt-ID keine gueltige Adresse mehr;
    // null heisst "Stufe ohne Schrittbezug", nicht "alter Schritt unter neuer
    // Revision".
    await enqueueStage(raw, currentStageId, null)
  }
  await trace('mission.revised', {
    missionId: id,
    revision,
    scopeBytes: scope.length,
    acceptanceBytes: acceptance.length,
    replan,
    verworfen: activeJob?.id || null,
    betroffen: impact.affected,
    kriterium: impact.criterion,
  })
  return getMission(id)
}
// Neue Mission: Planen, nicht selbst implementieren. Der erste Job gehört dem
// persistenten Orchestrator; die weiteren Stufen startet der Heartbeat.
// Die Abnahme steht im freigegebenen Katalog als Pflichtfrage. Sie ist damit
// kein Prosa-Fallback, sondern die Entscheidung des Nutzers. Ohne sie darf ein
// Battle nicht starten; der Job wuerde sonst ohne pruefbares Kriterium laufen.
export function acceptanceFromCatalog(catalog) {
  const question = (catalog?.questions || []).find((entry) => entry?.key === 'acceptance')
  const ids = Array.isArray(question?.answer) ? question.answer : []
  const labels = ids
    .map((id) => question.options?.find((option) => option.id === id)?.label)
    .filter(Boolean)
  return labels.length ? `Abnahme: ${labels.join('; ')}.` : ''
}
export async function startMission(input = {}) {
  const ws = workspaceOfSession(input?.sessionId)
  return withWorkspace(ws === null ? '' : ws, () => startMissionInStore(input))
}

async function startMissionInStore({
  goal, sessionId, catalog = null, battle = false, pins = null, missionId = null, acceptance = '', deps = {},
} = {}) {
  const text = String(goal || '').trim()
  if (!text) throw Object.assign(new Error('Ziel fehlt'), { code: 'invalid_mission' })
  // 'archived' ist keine Arbeitsfreigabe. Der Guard sitzt vor dem Insert;
  // sonst entsteht eine blockierte Mission ohne Job.
  const session = assertSessionActive(sessionId, {
    missingMessage: 'Mission braucht eine aktive Session',
    closedMessage: 'Session ist geschlossen',
    archivedMessage: 'Session ist archiviert',
  })
  armSessionRelease(session.id)
  if (battle) {
    if (!catalog) throw badRequest('Battle braucht einen freigegebenen Fragenkatalog')
    if (catalog.lane !== 'mission') throw badRequest('Battle braucht einen Missionskatalog')
    assertCatalogApproved(catalog)
  }
  const missionAcceptance = String(acceptance || acceptanceFromCatalog(catalog) || '').trim()
  if (battle && !missionAcceptance) {
    throw badRequest('Battle braucht eine Abnahme aus dem freigegebenen Katalog')
  }
  const pinPlan = battle
    ? (pins ? { pins } : await (deps.planBattlePins || planBattlePins)({
        catalog,
        config: deps.config || config,
        deps,
      }))
    : null
  const battlePins = pinPlan?.pins || null
  const at = nowIso()
  const mission = {
    // Der Katalogstart claimt die ID vor dem Insert. So kann ein zweiter
    // Aufruf keine zweite Mission fuer denselben Katalog anlegen.
    id: missionId || newId('mission'),
    session_id: session.id,
    goal: text.slice(0, 12000),
    // Der Scope ist ein eigenes, versioniertes Feld. Ein eingefrorener
    // Goal-String liess sich weder anzeigen noch umsteuern.
    scope: String(goal || text).slice(0, 8000),
    acceptance: missionAcceptance,
    // Der Auftrag bestimmt die Form. Der Plan entscheidet weiterhin, welche
    // Stufen wirklich Arbeit haben; diese Marke macht die Proportionalitaet
    // sichtbar und geht in jeden Stufenprompt.
    work_shape: classifyMissionShape(text),
    revision: 1,
    // Ein Battle ist ein Vorlauf, keine Stufe der Sieben-Stufen-Folge: die
    // Mission wartet blockiert, bis die Nutzer-Freigabe den Plan-Job einordnet.
    state: battle ? 'blocked' : 'running',
    stage: battle ? 'team-meeting' : MISSION_STAGES[0].id,
    stage_index: 0,
    repo_id: boundRepoId(session),
    created_at: at,
    updated_at: at,
  }
  tx(() => {
    run(`INSERT INTO missions(id, session_id, goal, scope, acceptance, work_shape, revision, state, stage, stage_index, repo_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      mission.id, mission.session_id, mission.goal, mission.scope, mission.acceptance, mission.work_shape, mission.revision,
      mission.state, mission.stage, mission.stage_index, mission.repo_id, mission.created_at, mission.updated_at)
    for (const stage of MISSION_STAGES) {
      run(`INSERT INTO mission_stages(mission_id, stage, state, updated_at) VALUES (?, ?, 'pending', ?)`,
        mission.id, stage.id, at)
    }
    if (battle) {
      run(`INSERT INTO mission_stages(mission_id, stage, state, updated_at) VALUES (?, 'team-meeting', 'starting', ?)`,
        mission.id, at)
    }
  })
  // Rechte-Preflight: vor der ersten Stufe steht fest, welche Werkzeuge in
  // welchen Pfaden gelten. Deterministisch, ohne Modell; was fehlt, ist genau
  // eine Frage — und bis zur Antwort im Lauf nicht verfuegbar.
  applyPreflight({
    missionId: mission.id,
    sessionId: session.id,
    preflight: buildPreflight({
      goal: mission.goal,
      scope: mission.scope,
      role: 'orchestrator',
      approvals: [],
      catalog,
      prior: [], workspaceWritable: workspaceWritableFor(session.id),
    }),
  })
  // Vor der ersten Phase steht die Basis fest: Commit, Zeitpunkt und Repo.
  await applyMissionBaseline(mission)
  if (battle) {
    try {
      // Vor dem Enqueue auf running: der Pump kann den Job sofort starten und
      // scheitern lassen. Ein spaeteres "running" wuerde den failed-Marker
      // ueberschreiben — der Zombie: Job failed, Stage running.
      run(
        `UPDATE mission_stages SET state = 'running', updated_at = ? WHERE mission_id = ? AND stage = 'team-meeting' AND state = 'starting'`,
        nowIso(), mission.id,
      )
      const job = await (deps.enqueueTeamMeeting || enqueueTeamMeeting)({
        catalog,
        pins: battlePins,
        missionId: mission.id,
        revision: 1,
        sessionId: session.id,
        workspace: session.workspace || '',
        parentId: null,
        acceptance: mission.acceptance || missionAcceptance,
        config: deps.config || config,
        deps,
      })
      if (!job) throw new Error('Team-Meeting wurde nicht eingeordnet')
      const linked = run(
        `UPDATE mission_stages SET job_id = ?, updated_at = ? WHERE mission_id = ? AND stage = 'team-meeting' AND state = 'running'`,
        job.id, nowIso(), mission.id,
      )
      if (linked.changes) {
        await reportStage(mission.id, 'team-meeting', `Team-Meeting ${job.id} eingeordnet; fuenf Modelle gepinnt.`, 'runtime', job.id)
      }
      return { mission: getMission(mission.id), job }
    } catch (error) {
      const failedAt = nowIso()
      const textError = String(error?.message || error).slice(0, 500)
      run(`UPDATE missions SET state = 'blocked', stage = 'team-meeting', updated_at = ? WHERE id = ?`, failedAt, mission.id)
      run(
        `UPDATE mission_stages SET state = 'failed', error = ?, updated_at = ? WHERE mission_id = ? AND stage = 'team-meeting'`,
        textError, failedAt, mission.id,
      )
      await reportStage(mission.id, 'team-meeting', `Start fehlgeschlagen: ${textError}`, 'runtime', null)
      // Der Katalog soll auch einen fehlgeschlagenen Start verfolgen koennen.
      // Sonst legt ein Retry eine zweite Mission fuer denselben Katalog an.
      error.missionId = mission.id
      error.catalogId = catalog?.id || null
      throw error
    }
  }
  try {
    // Der Prompt liest den Preflight aus der Zeile; der In-Memory-Datensatz von
    // eben kennt ihn noch nicht.
    const fresh = get('SELECT * FROM missions WHERE id = ?', mission.id) || mission
    // Der Lock haelt den Heartbeat-Advance aus der Luecke zwischen
    // Stufenzeile (job_id gesetzt) und Job-Insert: sonst sieht der Advance
    // einen verlorenen Job und ordnet die Stufe doppelt ein.
    return await withMissionLock(() => enqueueStage(fresh, MISSION_STAGES[0].id))
  } catch (error) {
    // enqueueStage bumpt den Stand, bevor es einreiht. Der Marker braucht den
    // aktuellen Stand, sonst greift sein CAS nicht und die Mission bleibt
    // 'starting' ohne Job bis zum naechsten Heartbeat.
    const fresh = get('SELECT * FROM missions WHERE id = ?', mission.id) || mission
    await blockMission(fresh, MISSION_STAGES[0].id, `Start fehlgeschlagen: ${error.message}`)
    throw error
  }
}
// Der freigegebene Katalog ist der Startpunkt des Battle-Pfads. Die Mission
// entsteht erst hier, nicht beim Intake; ein Entwurf kann deshalb keinen Job
// ausloesen. Derselbe Katalog startet hoechstens eine Mission.
export async function startMissionFromCatalog(catalogId, { deps = {} } = {}) {
  return withMissionLock(() => startMissionFromCatalogInner(catalogId, { deps }))
}

async function startMissionFromCatalogInner(catalogId, { deps }) {
  const stored = loadCatalog(catalogId)
  if (!stored) throw Object.assign(new Error('Fragenkatalog unbekannt'), { code: 'not_found', feld: 'catalogId' })
  const existingFor = (missionId) => {
    const mission = getMission(missionId)
    if (!mission) return null
    const job = get(
      "SELECT * FROM jobs WHERE mission_id = ? AND job_kind = 'team_meeting' ORDER BY created_at DESC LIMIT 1",
      missionId,
    ) || null
    return { mission, job, catalog: stored.catalog, existing: true }
  }
  const begin = async (missionId) => {
    let started
    try {
      started = await startMission({
        goal: stored.goal,
        sessionId: stored.sessionId,
        catalog: stored.catalog,
        battle: true,
        missionId,
        acceptance: acceptanceFromCatalog(stored.catalog),
        deps,
      })
    } catch (error) {
      if (error.missionId) markCatalogMission(catalogId, error.missionId)
      else releaseCatalogClaim(catalogId, missionId)
      throw error
    }
    markCatalogMission(catalogId, started.mission.id)
    return { ...started, catalog: stored.catalog }
  }
  if (stored.missionId) {
    const existing = existingFor(stored.missionId)
    if (existing) return existing
    // Ein Claim ohne Mission ist ein abgebrochener Start, kein Freibrief fuer
    // eine zweite Mission. Dieselbe ID wird weiterverwendet; der Insert ist
    // damit idempotent gegen den abgebrochenen Versuch.
    return begin(stored.missionId)
  }
  if (stored.catalog.lane !== 'mission') throw badRequest('Nur ein Missionskatalog kann starten')
  assertCatalogApproved(stored.catalog)
  const missionId = newId('mission')
  const claim = claimCatalogStart(catalogId, missionId)
  if (!claim.claimed) {
    const current = claim.stored || loadCatalog(catalogId)
    if (current?.missionId) {
      const existing = existingFor(current.missionId)
      if (existing) return existing
    }
    throw Object.assign(new Error('Katalogstart laeuft bereits'), { code: 'conflict' })
  }
  return begin(missionId)
}

// Freigabe eines gespeicherten Battles. Erst `releaseBattleJobs` darf den
// Plan-Job einordnen; ein Veto oder eine fehlende Freigabe ruft die Queue nie.
export async function approveBattleForMission(battleId, options = {}, deps = {}) {
  return withBattleStore(battleId, () => approveBattleForMissionInStore(battleId, options, deps))
}

async function approveBattleForMissionInStore(battleId, options = {}, deps = {}) {
  return withMissionLock(() => approveBattleForMissionInner(battleId, options, deps))
}

async function approveBattleForMissionInner(battleId, options, deps) {
  const stored = getBattle(battleId)
  if (!stored) throw Object.assign(new Error('Battle unbekannt'), { code: 'not_found', feld: 'battleId' })
  if (!stored.missionId) throw badRequest('Battle hat keine Mission')
  const approved = approveBattle(stored, options)
  saveBattle(approved)
  const mission = get('SELECT * FROM missions WHERE id = ?', approved.missionId)
  if (!mission) throw Object.assign(new Error('Mission unbekannt'), { code: 'not_found', feld: 'missionId' })
  const plan = get("SELECT job_id FROM mission_stages WHERE mission_id = ? AND stage = 'plan'", approved.missionId)
  if (plan?.job_id) {
    return {
      battle: approved,
      mission: getMission(approved.missionId),
      job: get('SELECT * FROM jobs WHERE id = ?', plan.job_id) || null,
      existing: true,
    }
  }
  if (mission.state !== 'blocked' || mission.stage !== 'team-meeting') {
    return { battle: approved, mission: getMission(approved.missionId), job: null }
  }
  const result = await releaseBattleJobs(approved, async () => {
    const started = await (deps.enqueueStage || enqueueStage)(mission, 'plan')
    run(
      "UPDATE mission_stages SET state = 'complete', updated_at = ? WHERE mission_id = ? AND stage = 'team-meeting'",
      nowIso(), approved.missionId,
    )
    return { battle: approved, ...started }
  })
  await trace('battle.approved', {
    battleId,
    missionId: approved.missionId,
    jobId: result?.job?.id || null,
  })
  // Die Stage wurde nach `enqueueStage` auf complete gesetzt. Der von dort
  // zurueckgegebene Mission-Snapshot ist davor entstanden; die Antwort muss
  // den tatsaechlichen DB-Stand tragen, nicht den alten `awaiting_approval`.
  return { ...result, mission: getMission(approved.missionId) }
}

// Ein Veto bleibt ein Veto: kein Plan-Job, keine stille Freigabe. Die Mission
// bleibt blockiert, bis der Nutzer sie neu oeffnet und erneut entscheidet.
export async function vetoBattleForMission(battleId, options = {}) {
  return withBattleStore(battleId, () => vetoBattleForMissionInStore(battleId, options))
}

async function vetoBattleForMissionInStore(battleId, options = {}) {
  return withMissionLock(() => vetoBattleForMissionInner(battleId, options))
}

async function vetoBattleForMissionInner(battleId, options) {
  const stored = getBattle(battleId)
  if (!stored) throw Object.assign(new Error('Battle unbekannt'), { code: 'not_found', feld: 'battleId' })
  if (stored.missionId) {
    const mission = get('SELECT state, stage FROM missions WHERE id = ?', stored.missionId)
    const plan = get("SELECT job_id FROM mission_stages WHERE mission_id = ? AND stage = 'plan'", stored.missionId)
    if (plan?.job_id || mission?.state !== 'blocked' || mission?.stage !== 'team-meeting') {
      throw badRequest('Battle ist bereits freigegeben; Veto ist zu spaet')
    }
  }
  const vetoed = vetoBattle(stored, options)
  saveBattle(vetoed)
  if (vetoed.missionId) {
    const at = nowIso()
    run(
      "UPDATE missions SET state = 'blocked', stage = 'team-meeting', stage_index = 0, updated_at = ? WHERE id = ?",
      at, vetoed.missionId,
    )
    run(
      "UPDATE mission_stages SET state = 'vetoed', updated_at = ? WHERE mission_id = ? AND stage = 'team-meeting'",
      at, vetoed.missionId,
    )
    await reportStage(vetoed.missionId, 'team-meeting', `Nutzer-Veto: ${options.note || 'ohne Notiz'}`, 'user', null)
  }
  return { battle: vetoed, mission: vetoed.missionId ? getMission(vetoed.missionId) : null }
}

// Eine Entscheidung zuruecknehmen: der Job bleibt zu, die Mission wartet.
export async function reopenBattleForMission(battleId) {
  return withBattleStore(battleId, () => reopenBattleForMissionInStore(battleId))
}

async function reopenBattleForMissionInStore(battleId) {
  return withMissionLock(() => reopenBattleForMissionInner(battleId))
}

async function reopenBattleForMissionInner(battleId) {
  const stored = getBattle(battleId)
  if (!stored) throw Object.assign(new Error('Battle unbekannt'), { code: 'not_found', feld: 'battleId' })
  if (stored.missionId) {
    const mission = get('SELECT state, stage FROM missions WHERE id = ?', stored.missionId)
    const plan = get("SELECT job_id FROM mission_stages WHERE mission_id = ? AND stage = 'plan'", stored.missionId)
    if (plan?.job_id || mission?.state !== 'blocked' || mission?.stage !== 'team-meeting') {
      throw badRequest('Battle ist bereits freigegeben; Wiedereroeffnen ist zu spaet')
    }
  }
  const reopened = reopenBattle(stored)
  saveBattle(reopened)
  if (reopened.missionId) {
    const at = nowIso()
    run(
      "UPDATE missions SET state = 'blocked', stage = 'team-meeting', stage_index = 0, updated_at = ? WHERE id = ?",
      at, reopened.missionId,
    )
    run(
      "UPDATE mission_stages SET state = 'awaiting_approval', updated_at = ? WHERE mission_id = ? AND stage = 'team-meeting'",
      at, reopened.missionId,
    )
    await reportStage(reopened.missionId, 'team-meeting', 'Battle wieder geoeffnet; wartet auf Nutzer-Freigabe.', 'user', null)
  }
  return { battle: reopened, mission: reopened.missionId ? getMission(reopened.missionId) : null }
}

// Ein fehlgeschlagenes Team-Meeting ist kein Endzustand. Der Kontext des
// letzten Jobs traegt Katalog und Pins; ein neuer Job laeuft durch denselben
// Worker-Pfad. Die Mission bleibt blockiert, bis das Battle freigegeben ist.
export async function retryTeamMeeting(missionId, options = {}) {
  return withMissionStore(missionId, () => retryTeamMeetingInStore(missionId, options))
}

async function retryTeamMeetingInStore(missionId, { deps = {} } = {}) {
  return withMissionLock(() => retryTeamMeetingInner(missionId, deps))
}

async function retryTeamMeetingInner(missionId, deps) {
  const mission = get('SELECT * FROM missions WHERE id = ?', missionId)
  if (!mission) throw Object.assign(new Error('Mission unbekannt'), { code: 'not_found', feld: 'missionId' })
  if (mission.state !== 'blocked' || mission.stage !== 'team-meeting') {
    throw badRequest('Mission wartet nicht auf ein Team-Meeting')
  }
  const stage = get(
    "SELECT * FROM mission_stages WHERE mission_id = ? AND stage = 'team-meeting'",
    missionId,
  )
  if (!stage || stage.state !== 'failed') throw badRequest('Kein fehlgeschlagenes Team-Meeting')
  const failed = get(
    "SELECT * FROM jobs WHERE mission_id = ? AND job_kind = 'team_meeting' ORDER BY created_at DESC LIMIT 1",
    missionId,
  )
  if (!failed) throw badRequest('Kein Team-Meeting-Job zum Wiederholen')
  let payload = null
  try {
    payload = JSON.parse(String(failed.context || '{}'))?.battle || null
  } catch {
    throw badRequest('Kontext des fehlgeschlagenen Team-Meetings ist kein JSON')
  }
  if (!payload?.catalog || !Array.isArray(payload.pins)) {
    throw badRequest('Kontext ohne Katalog oder Pins')
  }
  run(
    "UPDATE mission_stages SET state = 'running', error = NULL, updated_at = ? WHERE mission_id = ? AND stage = 'team-meeting' AND state = 'failed'",
    nowIso(), missionId,
  )
  let job = null
  try {
    job = await (deps.enqueueTeamMeeting || enqueueTeamMeeting)({
      catalog: payload.catalog,
      pins: payload.pins,
      missionId,
      revision: Number(mission.revision) || 1,
      sessionId: mission.session_id,
      workspace: '',
      parentId: null,
      acceptance: mission.acceptance || acceptanceFromCatalog(payload.catalog),
      config: deps.config || config,
      deps,
    })
  } catch (error) {
    run(
      "UPDATE mission_stages SET state = 'failed', error = ?, updated_at = ? WHERE mission_id = ? AND stage = 'team-meeting' AND state = 'running'",
      String(error?.message || error).slice(0, 500), nowIso(), missionId,
    )
    throw error
  }
  const linked = run(
    "UPDATE mission_stages SET job_id = ?, error = NULL, updated_at = ? WHERE mission_id = ? AND stage = 'team-meeting' AND state = 'running'",
    job.id, nowIso(), missionId,
  )
  if (linked.changes) {
    await reportStage(missionId, 'team-meeting', `Team-Meeting ${job.id} erneut eingeordnet.`, 'runtime', job.id)
  }
  return { mission: getMission(missionId), job }
}

// Ein blockierter Lauf ist kein Endzustand. Resume reiht dieselbe Stufe mit
// dem aktuell gueltigen Scope erneut ein, statt eine neue Mission zu verlangen.
export function resumeMission(id, input = {}) {
  return withMissionStore(id, () => resumeMissionInStore(id, input))
}

function resumeMissionInStore(id, input = {}) {
  return withMissionLock(() => resumeMissionInner(id, input))
}

async function resumeMissionInner(id, input = {}) {
  const row = get('SELECT * FROM missions WHERE id = ?', String(id || ''))
  if (!row) throw Object.assign(new Error('Mission unbekannt'), { code: 'not_found' })
  assertSessionActive(row.session_id, {
    missingCode: 'session_closed',
    missingMessage: 'Session ist nicht aktiv; Mission bleibt blockiert',
    closedMessage: 'Session ist nicht aktiv; Mission bleibt blockiert',
    archivedMessage: 'Session ist nicht aktiv; Mission bleibt blockiert',
  })
  if (row.state !== 'blocked') {
    throw Object.assign(new Error(`Mission ist ${row.state}; resume nur aus blocked`), { code: 'bad_request' })
  }
  const stage = stageDefinition(row.stage)
  if (!stage) throw Object.assign(new Error('Stufe unbekannt'), { code: 'bad_request' })
  if (stage.prelude) return retryTeamMeetingInner(id, {}) // Vorlauf: Battle-Pfad
  // Sonst laufen zwei Stufenjobs mit demselben Scope um die Wette.
  const stageRow = get('SELECT job_id FROM mission_stages WHERE mission_id = ? AND stage = ?', row.id, stage.id)
  if (stageRow?.job_id) {
    const previousJob = get('SELECT state FROM jobs WHERE id = ?', stageRow.job_id)
    if (previousJob && !isTerminalState(previousJob.state)) {
      throw Object.assign(
        new Error(`Stufenjob ${stageRow.job_id} ist ${previousJob.state}; erst abbrechen, dann resume`),
        { code: 'job_terminal' },
      )
    }
  }
  const at = nowIso()
  tx(() => {
    run(
      `UPDATE mission_stages SET state = 'pending', job_id = NULL, error = NULL, report = '', started_at = NULL, updated_at = ? WHERE mission_id = ? AND stage = ?`,
      at, row.id, stage.id,
    )
    run(`UPDATE missions SET state = 'running', stall_at = NULL, updated_at = ? WHERE id = ?`, at, row.id)
  })
  const note = String(input.note || '').trim()
  if (note) await reportStage(row.id, stage.id, note, 'user', null)
  // Eine neue Runde ist ein neuer Auftrag: die Rechte werden nachgezogen, ohne
  // eine erteilte Freigabe still zu loeschen (granted bleibt granted).
  applyPreflight({
    missionId: row.id,
    sessionId: row.session_id,
    preflight: buildPreflight({
      goal: row.goal,
      scope: row.scope || row.goal,
      role: 'orchestrator',
      approvals: [],
      catalog: null,
      prior: listRights({ missionId: row.id }), workspaceWritable: workspaceWritableFor(row.session_id),
    }),
  })
  refreshRightsPrompt(row.id)
  const fresh = get('SELECT * FROM missions WHERE id = ?', row.id) || row
  const { mission, job } = await enqueueStage(fresh, stage.id, row.stage_step_id || null)
  await trace('mission.resumed', { missionId: row.id, stage: stage.id, jobId: job.id, note: note ? note.slice(0, 200) : null })
  return { mission, job }
}
