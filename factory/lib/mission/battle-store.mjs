// Persistenz und Ausfuehrung des optionalen Team-Meetings. Das Battle selbst
// bleibt das validierte JSON aus `battle.mjs`; hier liegen nur Adresse, Job,
// Status und der Missionsbezug. Ein Neustart darf eine Freigabe nicht verlieren.
import { get, run } from '../db.mjs'
import { newId, nowIso } from '../store.mjs'
import { badRequest } from '../domain/errors.mjs'
import { BATTLE_OF, buildTeamMeetingJob, parseBattle, planBattlePins, validateBattle } from './battle.mjs'
import { disputeCatalog, runBattleFloor } from './battle-floor.mjs'
import { enqueueStage } from './schedule.mjs'
import { reportStage } from './report.mjs'
import { blockMission } from './markers.mjs'
import { withMissionLock } from './lock.mjs'

function invalid(battle) {
  const check = validateBattle(battle)
  return Object.assign(
    new Error(`Battle ungueltig: ${check.errors[0] || 'unbekannt'}`),
    { code: 'battle_invalid', feld: 'battle' },
  )
}

export function saveBattle(battle, { jobId = null, sessionId = null } = {}) {
  const check = validateBattle(battle)
  if (!check.ok) throw invalid(battle)
  const at = nowIso()
  run(
    `INSERT INTO battles(id, mission_id, session_id, catalog_id, job_id, status, battle_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       mission_id = excluded.mission_id,
       session_id = COALESCE(excluded.session_id, battles.session_id),
       catalog_id = excluded.catalog_id,
       job_id = COALESCE(excluded.job_id, battles.job_id),
       status = excluded.status,
       battle_json = excluded.battle_json,
       updated_at = excluded.updated_at`,
    battle.id,
    battle.missionId || null,
    sessionId || null,
    battle.catalogId,
    jobId || null,
    battle.status,
    JSON.stringify(battle),
    at,
    at,
  )
  return battle
}

export function getBattle(id) {
  const row = get('SELECT * FROM battles WHERE id = ?', String(id || ''))
  if (!row) return null
  return parseBattle(row.battle_json)
}

export function battleForMission(missionId) {
  const row = get(
    'SELECT battle_json FROM battles WHERE mission_id = ? ORDER BY created_at DESC LIMIT 1',
    String(missionId || ''),
  )
  if (!row) return null
  return parseBattle(row.battle_json)
}

function missionIdOf(job) {
  return job?.missionId || job?.mission_id || null
}

function sessionIdOf(job) {
  return job?.sessionId || job?.session_id || null
}

// Ein abgestimmtes Battle ist die Freigabe. Kein Mensch, kein Klick: die
// Mission geht auf die abgebrochene oder naechste Stufe weiter. Der einzige
// verbliebene Blockpfad ist `markAwaiting` fuer ein erschoepftes Battle.
async function releaseApproved(floor, job) {
  const battle = floor.battle
  const missionId = battle.missionId
  if (!missionId) return null
  const resumeStage = String(battle.catalog?.dispute?.resumeStage || '').trim() || 'plan'
  return withMissionLock(async () => {
    const mission = get('SELECT * FROM missions WHERE id = ?', missionId)
    if (!mission) return null
    const at = nowIso()
    run("UPDATE missions SET state = 'running', stall_at = NULL, updated_at = ? WHERE id = ?", at, missionId)
    run(
      `UPDATE mission_stages SET state = 'complete', job_id = COALESCE(job_id, ?), error = NULL, updated_at = ?
       WHERE mission_id = ? AND stage = 'team-meeting'`,
      job?.id || null, at, missionId,
    )
    const fresh = get('SELECT * FROM missions WHERE id = ?', missionId)
    const started = await enqueueStage(fresh, resumeStage, null, { retryNote: `Battle ${battle.id}: ${floor.summary}` })
    await reportStage(
      missionId,
      'team-meeting',
      `Battle ${battle.id} abgestimmt ohne Nutzer-Freigabe: ${floor.summary}. Weiter mit Stufe ${resumeStage}.`,
      'runtime',
      job?.id || null,
    )
    return started
  })
}

// Erschoepft ist kein normaler Ausgang: er heisst, dass auch die letzte
// Besetzung keinen neuen Beleg geliefert hat. Nur hier bleibt ein Lauf stehen.
async function markAwaiting(battle, job, floor = null) {
  const missionId = battle.missionId
  if (!missionId) return
  // Der Missionszustand hat einen Besitzer. Battle-Update und Stufenbericht
  // laufen durch denselben Lock wie Start, Resume und Advance.
  await withMissionLock(async () => {
    const at = nowIso()
    const stage = 'team-meeting'
    run(
      `UPDATE missions SET state = 'blocked', stage = ?, stage_index = 0, stall_at = NULL, updated_at = ? WHERE id = ?`,
      stage, at, missionId,
    )
    run(
      `UPDATE mission_stages SET state = 'awaiting_approval', job_id = COALESCE(job_id, ?), error = NULL, updated_at = ?
       WHERE mission_id = ? AND stage = ?`,
      job.id, at, missionId, stage,
    )
    // `exhausted` und `escalated` sind beide kein Ergebnis: der Lauf steht und
    // wartet auf einen Menschen. Der Bericht nennt beim Escalate den Grund mit
    // Zeitstempel und Rundenzahl, damit der Fall im Board lesbar ist.
    const escalated = floor?.outcome === 'escalated'
    await reportStage(
      missionId,
      stage,
      escalated
        ? `Battle ${battle.id} eskaliert (Notbremse): ${floor?.reason || 'Grenze erreicht'} — Runde ${floor?.rounds || 0}, ${floor?.at || at}. ${floor?.summary || ''}`
        : `Battle ${battle.id} erschoepft: ${floor?.summary || 'kein Ergebnis'} nach ${floor?.rounds || 0} Runde(n). ${battle.answers.length} Antworten, ${battle.vote.ballots.length} Stimmen. Kein Weiterkommen ohne neue Besetzung.`,
      'runtime',
      job.id,
    )
  })
}

// Der Fehler kann im Executor selbst oder davor entstehen (Import, Trace,
// Testnaht). Beide Wege muessen dieselbe Endlage schreiben; sonst bleibt die
// Stage nach einem Job-Fehler auf `running` — genau der 13:05-Zombie.
// Die Operation ist idempotent: ein zweiter Aufruf meldet den Fehler nicht
// erneut und ueberschreibt keine bereits getroffene Entscheidung.
async function markFailed(missionId, job, error) {
  return markFailedInner(missionId, job, error)
}

async function markFailedInner(missionId, job, error) {
  if (!missionId) return false
  return withMissionLock(async () => {
    const stage = get(
      "SELECT state FROM mission_stages WHERE mission_id = ? AND stage = 'team-meeting'",
      missionId,
    )
    // awaiting_approval, approved, complete und vetoed sind Entscheidungen.
    // Ein spaeter Fehler darf sie nicht nachtraeglich zu failed machen.
    if (!stage || !['starting', 'running', 'failed'].includes(stage.state)) return false
    const at = nowIso()
    const text = String(error?.message || error || 'unbekannter Fehler').slice(0, 500)
    run(
      `UPDATE missions SET state = 'blocked', stage = 'team-meeting', stage_index = 0, stall_at = NULL, updated_at = ? WHERE id = ?`,
      at, missionId,
    )
    if (stage.state === 'failed') return true
    const changed = run(
      `UPDATE mission_stages SET state = 'failed', job_id = COALESCE(job_id, ?), error = ?, updated_at = ?
       WHERE mission_id = ? AND stage = 'team-meeting' AND state IN ('starting', 'running')`,
      job?.id || null, text, at, missionId,
    )
    if (!changed.changes) return false
    await reportStage(missionId, 'team-meeting', `Team-Meeting fehlgeschlagen: ${text}`, 'runtime', job?.id || null)
    return true
  })
}

/**
 * Fuehrt den Job `team_meeting` aus: Kontext lesen, Antworten und Stimmen
 * aller Panel-Sitze holen, Battle validieren und persistieren. Der Job endet
 * danach; die Mission bleibt bis zur Battle-Entscheidung blockiert. Kein
 * normaler Denker-Prompt, kein Agent-Contract.
 */
// Oeffentliche Naht fuer den Job-Handler: ein Fehler vor dem Executor muss
// dieselbe Endlage schreiben wie ein Fehler im Executor.
export async function failTeamMeetingStage(missionId, job, error) {
  return markFailed(missionId, job, error)
}

/**
 * Der Weg aus dem Block: ein Lauf, der eine Loesung nicht einordnen kann,
 * startet zwingend ein Battle mit dem Streitfall. Das ist der Ersatz fuer
 * `blockMission` an allen Stellen, an denen die Einordnung fehlt — nicht der
 * einzige, aber der Standard.
 *
 * `resumeStage` ist die Stufe, die nach dem Schiedsspruch weiterlaeuft. Ohne
 * Angabe die aktuelle Stufe der Mission.
 */
export async function escalateMissionToBattle({
  missionId, problem, findings = [], resumeStage = null, deps = {}, acceptance = '',
} = {}) {
  const mission = get('SELECT * FROM missions WHERE id = ?', String(missionId || ''))
  if (!mission) throw badRequest('Mission fuer Battle unbekannt')
  const catalog = disputeCatalog({ problem, findings, missionId: mission.id })
  catalog.dispute.resumeStage = String(resumeStage || mission.stage || 'plan')
  const planBattlePinsFn = deps.planBattlePins || planBattlePins
  const planned = await planBattlePinsFn({ catalog, config: deps.config, deps })
  const job = buildTeamMeetingJob({
    catalog,
    pins: planned.pins,
    missionId: mission.id,
    // Die Queue bindet jeden Missionsjob an die aktuelle Revision. Ohne sie
    // scheitert die Eskalation mit "Mission-Revision fehlt", nachdem die
    // Mission schon auf `team-meeting` steht.
    revision: mission.revision,
    sessionId: mission.session_id,
    workspace: mission.workspace || '',
    acceptance: acceptance || `Battle-Abnahme fuer: ${String(problem).slice(0, 300)}`,
  })
  // Die Job-ID steht VOR dem Einordnen in der Stufenzeile. Ohne sie sieht
  // der Advance-Heartbeat eine Team-Meeting-Stufe ohne Job, versucht den
  // Vorlauf ueber enqueueStage einzuordnen und blockt die Mission mit
  // "Altbestand ohne Job-ID". Der Team-Meeting-Job ist kein Legacy-Kandidat
  // (Rolle thinker, nicht orchestrator), also muss die Bindung hier entstehen.
  job.id = job.id || newId('job')
  const at = nowIso()
  run(
    "UPDATE missions SET state = 'running', stage = 'team-meeting', stage_index = 0, stall_at = NULL, updated_at = ? WHERE id = ?",
    at, mission.id,
  )
  // `mission_stages` hat keinen `id`-Schluessel; der Primaerschluessel ist
  // (mission_id, stage). Ein `SELECT id` scheiterte hier, nachdem die Mission
  // schon auf `team-meeting` stand — die Eskalation verpuffte und der Job
  // blieb ein Fehlschlag, obwohl ein Panel aufstellbar war.
  const stageRow = get(
    "SELECT 1 AS x FROM mission_stages WHERE mission_id = ? AND stage = 'team-meeting'",
    mission.id,
  )
  if (stageRow) {
    run(
      "UPDATE mission_stages SET state = 'starting', job_id = ?, error = NULL, updated_at = ? WHERE mission_id = ? AND stage = 'team-meeting'",
      job.id, at, mission.id,
    )
  } else {
    run(
      "INSERT INTO mission_stages(mission_id, stage, state, job_id, updated_at) VALUES (?, 'team-meeting', 'starting', ?, ?)",
      mission.id, job.id, at,
    )
  }
  const enqueueBatchFn = deps.enqueue || (await import('../job-queue.mjs')).enqueueBatch
  const stored = await enqueueBatchFn([job])
  run(
    "UPDATE mission_stages SET state = 'running', job_id = COALESCE(job_id, ?), updated_at = ? WHERE mission_id = ? AND stage = 'team-meeting'",
    stored?.[0]?.id || job.id, nowIso(), mission.id,
  )
  await reportStage(
    mission.id,
    'team-meeting',
    `Einordnung offen: ${String(problem).slice(0, 300)}. Battle ${catalog.id} mit ${planned.pins.length} Pruefern gestartet; Weiterarbeit nach Stufe ${catalog.dispute.resumeStage}.`,
    'runtime',
    stored?.[0]?.id || null,
  )
  return { catalog, pins: planned.pins, job: stored?.[0] || null }
}

/**
 * Eskalieren oder — wenn nicht einmal ein Panel aufstellbar ist — blocken.
 * Der zweite Fall ist "gar nichts mehr geht": ohne Modelle gibt es keine
 * Stimme, die entscheiden koennte. Er blockt sichtbar, statt den Advance zu
 * zerreissen.
 */
export async function escalateOrBlock(missionId, options = {}) {
  try {
    return await escalateMissionToBattle({ missionId, ...options })
  } catch (error) {
    const fresh = get('SELECT * FROM missions WHERE id = ?', String(missionId || ''))
    const stage = String(options.resumeStage || fresh?.stage || 'plan')
    if (fresh) {
      // Der urspruengliche Grund bleibt im Blocktext: ein Block ohne Ursache
      // ist nicht diagnostizierbar. Der Zusatz nennt, warum kein Panel half.
      const cause = String(options.problem || '').trim()
      const message = `${cause ? `${cause} — ` : ''}Battle nicht aufstellbar (${error.message}); mehr geht nicht.`
      await blockMission(fresh, stage, message)
    }
    const { trace } = await import('../trace.mjs')
    await trace('battle.escalation_unavailable', { missionId: missionId || null, fehler: error.message })
    return { blocked: true, reason: error.message }
  }
}

/**
 * Eskalation aus einem laufenden Job. Ohne Mission gibt es keinen Streit, den
 * ein Panel entscheiden koennte — dann bleibt es beim alten Pfad. Ein Fehler
 * hier ist sichtbar, aber er darf den Abschluss des Jobs nicht verhindern.
 */
export async function escalateJobToBattle(job, { problem, findings = [], resumeStage = null, deps = {} } = {}) {
  const missionId = missionIdOf(job)
  if (!missionId) return null
  try {
    return await escalateMissionToBattle({ missionId, problem, findings, resumeStage, deps })
  } catch (error) {
    const { trace } = await import('../trace.mjs')
    await trace('battle.escalate_error', { jobId: job.id, missionId, fehler: error.message })
    return null
  }
}

export async function executeTeamMeetingJob(job, deps = {}) {
  const missionId = missionIdOf(job)
  try {
    let payload = null
    try {
      payload = JSON.parse(String(job?.context || '{}'))?.battle || null
    } catch {
      throw badRequest('Team-Meeting-Kontext ist kein gueltiges JSON')
    }
    if (!payload?.catalog) throw badRequest('Team-Meeting ohne Fragenkatalog')
    if (!Array.isArray(payload.pins) || payload.pins.length !== BATTLE_OF) {
      throw badRequest(`Team-Meeting braucht genau ${BATTLE_OF} Pins`)
    }
    // Der Ablauf ist verpflichtend und nicht abschaltbar: das Battle laeuft
    // Runden, bis ein Ergebnis steht. `deps.runBattle` ersetzt nur den
    // Modellaufruf einer Runde, nie die Abstimmung selbst.
    const floorFn = deps.runBattleFloor || runBattleFloor
    const floor = await floorFn({
      catalog: payload.catalog,
      missionId,
      pins: payload.pins,
      deps: {
        ...deps,
        jobId: job.id,
        sessionId: sessionIdOf(job),
      },
      // Die Notbremse ist einstellbar; ohne Angabe gelten die Defaults aus
      // `battle-floor.mjs` (20 Minuten Wanduhr, 16 Runden ohne Freigabe).
      limits: deps.battleLimits || {},
    })
    saveBattle(floor.battle, { jobId: job.id, sessionId: sessionIdOf(job) })
    if (floor.outcome === 'approved') {
      const released = await releaseApproved(floor, job)
      return { battle: floor.battle, floor, released, answerCalls: floor.rounds, voteCalls: floor.rounds }
    }
    await markAwaiting(floor.battle, job, floor)
    return { battle: floor.battle, floor, released: null, answerCalls: floor.rounds, voteCalls: floor.rounds }
  } catch (error) {
    await markFailed(missionId, job, error)
    throw error
  }
}

// Test- und Betriebsnaht fuer den Worker. Der Standard ist die echte
// Ausfuehrung; ein Test kann nur den Battle-Aufruf ersetzen, nicht die
// Persistenz- und Missionsschritte ueberspringen.
let battleExecutor = executeTeamMeetingJob

export function configureBattleExecutor(fn) {
  battleExecutor = typeof fn === 'function' ? fn : executeTeamMeetingJob
}

export async function executeConfiguredBattleJob(job, deps = {}) {
  try {
    return await battleExecutor(job, deps)
  } catch (error) {
    // Diese Naht umschliesst auch einen Test- oder Importfehler, der den
    // inneren catch von executeTeamMeetingJob nie erreicht. Die Stage darf
    // nach einem Job-Fehler nicht auf running stehen bleiben.
    await markFailed(missionIdOf(job), job, error)
    throw error
  }
}
