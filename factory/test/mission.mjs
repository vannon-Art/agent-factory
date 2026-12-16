import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
// Unter Windows liefert `new URL(...).pathname` einen Pfad mit fuehrendem
// Slash und Prozent-Escapes; `path.resolve` macht daraus C:\C:\.... Der Test
// startete deshalb nie und der Mission-Fall war nur "nicht belegt".
import { fileURLToPath } from 'node:url'

const dir = mkdtempSync(path.join(os.tmpdir(), 'factory-mission-'))
// Das Release-Gate liest den echten Arbeitsbaum. Auf einem sauberen Checkout
// ist der Diff leer — der Test war nur gruen, solange uncommittete Aenderungen
// herumlagen. Er erzeugt seine Evidenz jetzt selbst.
const evidenceFile = path.join(path.dirname(fileURLToPath(import.meta.url)), `.release-evidence-${process.pid}.txt`)
process.env.FACTORY_DB = path.join(dir, 'mission.db')
process.env.FACTORY_WORKERS = '0'
// Das Gate prueft Evidenz gegen den Arbeitsbaum der Session. Ohne Workspace
// gibt es keinen Root und damit keine Abnahme; der Test bindet deshalb einen
// echten, schreibbaren Workspace auf das Repo statt die Regel zu umgehen.
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
process.env.FACTORY_WORKSPACES = `missiontest=${repoRoot}|rw`
// Ein Zip-Baum hat kein `.git`. Der Release-Pfad liest den echten Zustand:
// ohne Repo blockt das Gate, ohne Remote schliesst es lokal ab, mit Remote
// wartet die Mission auf die Freigabe. Der Test erwartet genau diese Lage,
// statt eine Historie anzunehmen, die im ausgelieferten Baum nicht existiert.
const topLevel = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: repoRoot, encoding: 'utf8' })
const topPath = topLevel.status === 0 ? realpathSync.native(String(topLevel.stdout).trim()) : ''
const gitWorkspace = Boolean(topPath) && topPath === realpathSync.native(repoRoot)
const remoteProbe = gitWorkspace
  ? spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: repoRoot, encoding: 'utf8' })
  : null
const gitRemote = Boolean(remoteProbe && remoteProbe.status === 0 && String(remoteProbe.stdout || '').trim())
const gitLabel = !gitWorkspace ? 'kein .git' : gitRemote ? 'Repo mit Remote' : 'Repo ohne Remote'
const releaseExpectation = !gitWorkspace
  ? { mission: 'blocked', push: 'blocked', release: 'blocked' }
  : gitRemote
    ? { mission: 'awaiting_release', push: 'awaiting_release', release: 'ready' }
    : { mission: 'complete', push: 'complete', release: 'complete' }

const { init, shutdown } = await import('../lib/orchestrator.mjs')
const { createSession, closeSession } = await import('../lib/session-repo.mjs')
const { startMission, advanceMissions, getMission, MISSION_STAGES, resumeMission, updateMissionScope } = await import('../lib/mission.mjs')
const { all, enterWorkspaceStore, get, run, withGlobal } = await import('../lib/db.mjs')
const { statusFor } = await import('../lib/http.mjs')
const { escalate } = await import('../lib/escalations.mjs')
const { escalationProblem } = await import('../lib/domain/escalation.mjs')
const { jobDetail } = await import('../lib/orchestrator/api.mjs')
const { status } = await import('../lib/orchestrator.mjs')
const { getRelease } = await import('../lib/release-service.mjs')
const { resumeNote, buildHandoff, renderHandoff, HANDOFF_VERSION } = await import('../lib/orchestrator/manager.mjs')
const { promptFor, stageDefinition } = await import('../lib/mission/stages.mjs')
const { enqueueStage } = await import('../lib/mission/schedule.mjs')
const { routeUserPromptParts } = await import('../lib/board-context.mjs')
const { config } = await import('../lib/store.mjs')

const results = []
const contractFor = (role = 'orchestrator') => JSON.stringify({
  role,
  status: 'complete',
  summary: 'Missionstest-Abnahme',
  evidence: ['factory/test/mission.mjs:1'],
  scope: 'Nur der Missionstest.',
  acceptance: 'Stufe ist mit Evidenz abgenommen.',
})
const ok = (name, condition, detail = '') => {
  results.push({ name, ok: Boolean(condition) })
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`)
}

try {
  await init()
  // Erst nach dem Boot: die Mission lebt im Workspace-Store `missiontest` —
  // alle Fixture-Zugriffe (Jobs, Missionen, Eskalationen) laufen ab hier in
  // diesem Kontext. Globale Bestaende (Releases, Forum, Events) werden unten
  // explizit global gelesen.
  enterWorkspaceStore('missiontest')
  const sessionFor = (name) => createSession({ name, project: 'factory', workspace: 'missiontest' })
  const session = sessionFor('Missionstest')
  const started = await startMission({ goal: 'Baue eine kleine, getestete Funktion.', sessionId: session.id })
  ok('mission.start', started.mission.state === 'running' && started.mission.stage === 'plan', `${started.mission.stage}/${started.mission.stages.length}`)
  ok('mission.prompt', started.job.task.includes('Lead Developer') && started.job.task.includes('STUFE 1/7') && started.job.task.includes('CEO-ZIEL'), started.job.task.slice(0, 80).replace(/\n/g, ' '))
  ok('mission.stages', started.mission.stages.length === MISSION_STAGES.length, String(started.mission.stages.length))
  // Ein unbekannter Datensatz ist kein Serverfehler. `missionFromRows` wertete
  // `stageRows(row.id)` als Vorgabewert aus, bevor der Null-Check lief;
  // `GET /api/missions/<unbekannt>` endete deshalb als 500 mit
  // "Cannot read properties of null (reading 'id')".
  ok('mission.unknown_id_is_null', getMission('mission-gibt-es-nicht') === null, String(getMission('mission-gibt-es-nicht')))
  ok(
    'mission.unknown_id_maps_404',
    statusFor(Object.assign(new Error('Mission unbekannt'), { code: 'not_found' })) === 404,
    String(statusFor(Object.assign(new Error('Mission unbekannt'), { code: 'not_found' }))),
  )

  // Phase 2: Die Abnahme muss im Prompt stehen. Vorher lag sie nur in der
  // Spalte und jedes Review urteilte gegen nichts.
  const stepPrompt = promptFor(
    { id: 'mission-step', goal: 'Ziel mit Plan', scope: 'Enger Scope', acceptance: 'Mission-Abnahme', work_shape: 'standard' },
    0, [],
    { id: 'implement:api', title: 'API bauen', purpose: 'Endpunkt liefern', expected_result: 'GET /x liefert 200', acceptance: 'Test deckt 200 und 404' },
  )
  ok('mission.step_prompt',
    stepPrompt.includes('PLAN-SCHRITT: API bauen') && stepPrompt.includes('ERWARTETES ERGEBNIS: GET /x liefert 200'),
    stepPrompt.split('\n').find((line) => line.startsWith('PLAN-SCHRITT')) || 'fehlt')
  ok('mission.step_acceptance_wins',
    stepPrompt.includes('ABNAHME: Test deckt 200 und 404') && !stepPrompt.includes('Mission-Abnahme'),
    'Schritt schlaegt Mission, keine Dublette')
  const fallbackPrompt = promptFor({ id: 'mission-fallback', goal: 'Ziel', acceptance: 'Mission-Abnahme' }, 0, [])
  ok('mission.acceptance_fallback', fallbackPrompt.includes('ABNAHME: Mission-Abnahme'), 'Mission als Fallback')
  const leanPrompt = promptFor({ id: 'mission-lean', goal: 'Ziel' }, 0, [])
  ok('mission.no_empty_acceptance', !leanPrompt.includes('ABNAHME:'), 'kein leerer Block')
  const workerParts = routeUserPromptParts({ task: 'Baue X', acceptance: 'Die Antwort nennt Datei und Zeile.', role: 'editor' }).join('\n\n')
  ok('mission.worker_prompt_acceptance',
    workerParts.includes('ABNAHME:\nDie Antwort nennt Datei und Zeile.'),
    'Abnahme im Worker-Prompt')
  const workerLean = routeUserPromptParts({ task: 'Baue X', role: 'editor' }).join('\n\n')
  ok('mission.worker_prompt_no_empty', !workerLean.includes('ABNAHME:'), 'ohne Abnahme unveraendert')

  let current = started.job
  // Ein noch laufendes Kind darf die Stufe nicht weiterziehen.
  run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, contractFor(), new Date().toISOString(), current.id)
  const childId = 'job-mission-active-child'
  run(`INSERT INTO jobs(id, role, task, state, created_at, parent_id, session_id, contract)
       SELECT ?, role, 'laufendes Kind', 'running', created_at, id, session_id, contract FROM jobs WHERE id = ?`, childId, current.id)
  await advanceMissions()
  const waiting = getMission(started.mission.id)
  ok('mission.wait_for_child', waiting.stage === 'plan' && waiting.stages[0].state === 'running', waiting.stage)
  run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, contractFor(), new Date().toISOString(), childId)
  run(`UPDATE jobs SET result_preview = ? WHERE id = ?`, 'PLAN-CHILD-OUTPUT', childId)
  await advanceMissions()
  const afterChild = getMission(started.mission.id)
  ok('mission.child_done_advances', afterChild.stage === 'plan-review', afterChild.stage)
  const handoffJob = get('SELECT task FROM jobs WHERE id = ?', afterChild.stages[1].jobId)
  ok('mission.stage_handoff', String(handoffJob?.task || '').includes('PLAN-CHILD-OUTPUT'), (handoffJob?.task || '').includes('PLAN-CHILD-OUTPUT') ? 'Kind-Ergebnis im Prompt' : 'fehlt')
  // Scope und Abnahme muessen den 8000-Zeichen-Bericht ueberleben: vor dem
  // Bericht stehen, nicht dahinter.
  const resume = resumeNote(2, 'B'.repeat(9000), { goal: 'ZIEL-X', scope: 'SCOPE-X', acceptance: 'ABNAHME-X', revision: 3 })
  ok('mission.resume_scope_before_report',
    resume.includes('SCOPE-X') && resume.includes('ABNAHME-X')
      && resume.indexOf('SCOPE-X') < resume.indexOf('B'.repeat(100)),
    `scope@${resume.indexOf('SCOPE-X')} report@${resume.indexOf('B'.repeat(100))}`)

  current = get('SELECT * FROM jobs WHERE id = ?', afterChild.stages[1].jobId)
  for (let i = 1; i < MISSION_STAGES.length - 2; i++) {
    run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, contractFor(), new Date().toISOString(), current.id)
    await advanceMissions()
    const mission = getMission(started.mission.id)
    const nextStage = mission.stages[i + 1]
    ok(`mission.advance_${i + 1}`, mission.stage === nextStage.stage && nextStage.state === 'running' && nextStage.jobId, `${mission.stage}/${nextStage.state}`)
    current = get('SELECT * FROM jobs WHERE id = ?', nextStage.jobId)
  }

  // Letzte Fachstufe (final-gate) abschliessen; die Push-Stufe wird jetzt ein
  // persistentes Release-Gate mit Diff und Evidenz statt eines Modelljobs.
  writeFileSync(evidenceFile, 'Release-Evidenz fuer den Missionstest.\n')
  run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, contractFor(), new Date().toISOString(), current.id)
  await advanceMissions()
  const awaiting = getMission(started.mission.id)
  const push = awaiting.stages.find((stage) => stage.stage === 'push')
  const release = withGlobal(() => get('SELECT * FROM releases WHERE mission_id = ? ORDER BY created_at DESC LIMIT 1', started.mission.id))
  ok('mission.release_ready',
    awaiting.state === releaseExpectation.mission && push?.state === releaseExpectation.push && release?.state === releaseExpectation.release,
    `${awaiting.state}/${push?.state}/${release?.state} (${gitLabel})`)
  ok('mission.release_evidence',
    gitWorkspace
      ? String(release?.evidence || '').includes('Fertig:') && String(release?.diff || '').length > 0
      : /Kein Git-Repository/.test(String(release?.error || '')),
    gitWorkspace ? String(release?.evidence || '').slice(0, 90) : String(release?.error || ''))
  rmSync(evidenceFile, { force: true })
  ok('mission.no_fake_push', !get(`SELECT id FROM jobs WHERE role = 'publish' AND created_at >= ?`, started.mission.createdAt), 'kein publish-Job')

  // Session waehrend einer laufenden Mission schliessen: die naechste Stufe darf
  // nicht als unbehandelter Fehler haengen bleiben.
  const secondSession = sessionFor('Mission Session zu')
  const second = await startMission({ goal: 'Zweite Mission.', sessionId: secondSession.id })
  run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, contractFor(), new Date().toISOString(), second.job.id)
  await closeSession(secondSession.id)
  await advanceMissions()
  const closedMission = getMission(second.mission.id)
  ok('mission.session_closed_blocks', closedMission.state === 'blocked', `${closedMission.state}/${closedMission.stages[1]?.state}`)

  // Stufen-Wiederholung (Audit): ein Fehlversuch startet die Stufe neu statt
  // sofort zu blockieren. Dieser Helfer faehrt dieselbe Fehlerform auf jedem
  // Retry-Job, bis die Versuche erschoepft sind und die Mission blockiert.
  const exhaustStageRetries = async (missionId, failJob) => {
    for (let round = 0; round < 4; round += 1) {
      const missionNow = getMission(missionId)
      if (missionNow.state === 'blocked') return missionNow
      const stage = missionNow.stages.find((row) => row.jobId && (row.state === 'running' || row.state === 'starting'))
      if (!stage) return missionNow
      const jobRow = get('SELECT * FROM jobs WHERE id = ?', stage.jobId)
      if (!jobRow) return missionNow
      await failJob(round, jobRow)
      await advanceMissions()
    }
    return getMission(missionId)
  }

  const thirdSession = sessionFor('Mission Kindfehler')
  const third = await startMission({ goal: 'Dritte Mission.', sessionId: thirdSession.id })
  run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, contractFor(), new Date().toISOString(), third.job.id)
  run(`INSERT INTO jobs(id, role, task, state, exit, created_at, parent_id, session_id, finished_at)
       SELECT ?, role, 'Kindfehler', 'complete', 95, created_at, id, session_id, created_at FROM jobs WHERE id = ?`, 'job-mission-failed-child', third.job.id)
  await advanceMissions()
  const failedMission = getMission(third.mission.id)
  ok('mission.child_failure_retries', failedMission.state === 'running' && failedMission.stages[0].jobId !== third.job.id, `${failedMission.state}/${failedMission.stages[0].jobId}`)
  const exhaustedChild = await exhaustStageRetries(third.mission.id, async (round, jobRow) => {
    run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, contractFor(), new Date().toISOString(), jobRow.id)
    run(`INSERT INTO jobs(id, role, task, state, exit, created_at, parent_id, session_id, finished_at)
         SELECT ?, role, 'Kindfehler', 'complete', 95, created_at, id, session_id, created_at FROM jobs WHERE id = ?`, `job-mission-failed-child-r${round}`, jobRow.id)
  })
  ok('mission.child_failure_blocks', exhaustedChild.state === 'blocked' && /Baumfehler/.test(exhaustedChild.stages[0].error || ''), `${exhaustedChild.state}/${exhaustedChild.stages[0].error}`)

  const fourthSession = sessionFor('Mission ohne Gate')
  const fourth = await startMission({ goal: 'Vierte Mission.', sessionId: fourthSession.id })
  run(`UPDATE jobs SET state = 'complete', exit = 0 WHERE id = ?`, fourth.job.id)
  await advanceMissions()
  const gateMission = getMission(fourth.mission.id)
  ok('mission.contract_gate_retries', gateMission.state === 'running' && gateMission.stages[0].jobId !== fourth.job.id, `${gateMission.state}/${gateMission.stages[0].jobId}`)
  const exhaustedGate = await exhaustStageRetries(fourth.mission.id, async (round, jobRow) => {
    run(`UPDATE jobs SET state = 'complete', exit = 0, finished_at = ? WHERE id = ?`, new Date().toISOString(), jobRow.id)
  })
  ok('mission.contract_gate', exhaustedGate.state === 'blocked' && /Contract fehlt/.test(exhaustedGate.stages[0].error || ''), `${exhaustedGate.state}/${exhaustedGate.stages[0].error}`)

  const wrongSession = sessionFor('Mission falsche Rolle')
  const wrong = await startMission({ goal: 'Fuenfte Mission.', sessionId: wrongSession.id })
  run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, contractFor('thinker'), new Date().toISOString(), wrong.job.id)
  await advanceMissions()
  const wrongMission = getMission(wrong.mission.id)
  ok('mission.role_gate_retries', wrongMission.state === 'running' && wrongMission.stages[0].jobId !== wrong.job.id, `${wrongMission.state}/${wrongMission.stages[0].jobId}`)
  const exhaustedRole = await exhaustStageRetries(wrong.mission.id, async (round, jobRow) => {
    run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, contractFor('thinker'), new Date().toISOString(), jobRow.id)
  })
  ok('mission.role_gate', exhaustedRole.state === 'blocked' && /Contract-Rolle/.test(exhaustedRole.stages[0].error || ''), `${exhaustedRole.state}/${exhaustedRole.stages[0].error}`)

  // Ab hier ungebundene Sessions: ihr Store ist der globale. Fixture-SQL
  // folgt dem Kontext, also ehrlich zurueckschalten.
  enterWorkspaceStore('')
  const blockedSession = createSession({ name: 'Mission blockiertes Kind', project: 'factory' })
  const sixth = await startMission({ goal: 'Sechste Mission.', sessionId: blockedSession.id })
  run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, contractFor(), new Date().toISOString(), sixth.job.id)
  run(`INSERT INTO jobs(id, role, task, state, exit, created_at, parent_id, session_id)
       VALUES ('job-mission-blocked-child', 'thinker', 'blockiertes Kind', 'blocked', NULL, ?, ?, ?)`, new Date().toISOString(), sixth.job.id, blockedSession.id)
  await advanceMissions()
  const firstBlockedTry = getMission(sixth.mission.id)
  ok('mission.blocked_child_retries', firstBlockedTry.state === 'running' && firstBlockedTry.stages[0].jobId !== sixth.job.id, `${firstBlockedTry.state}/${firstBlockedTry.stages[0].jobId}`)
  const blockedChildMission = await exhaustStageRetries(sixth.mission.id, async (round, jobRow) => {
    run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, contractFor(), new Date().toISOString(), jobRow.id)
    run(`INSERT INTO jobs(id, role, task, state, exit, created_at, parent_id, session_id)
         VALUES (?, 'thinker', 'blockiertes Kind', 'blocked', NULL, ?, ?, ?)`, `job-mission-blocked-child-r${round}`, new Date().toISOString(), jobRow.id, blockedSession.id)
  })
  ok('mission.blocked_child_blocks', blockedChildMission.state === 'blocked' && /Baumfehler/.test(blockedChildMission.stages[0].error || ''), `${blockedChildMission.state}/${blockedChildMission.stages[0].error}`)

  // Ein reparierter Fehlversuch: derselbe Parent, dieselbe Rolle, spaeterer
  // erfolgreicher Job. Der alte Fehler bleibt sichtbar, blockiert die Mission
  // aber nicht mehr.
  const repairSession = createSession({ name: 'Mission Reparatur', project: 'factory' })
  const repaired = await startMission({ goal: 'Siebte Mission mit Reparatur.', sessionId: repairSession.id })
  run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, contractFor(), new Date().toISOString(), repaired.job.id)
  run(`INSERT INTO jobs(id, role, task, state, exit, created_at, parent_id, session_id)
       VALUES ('job-mission-repair-old', 'department-manager', 'alter Fehlversuch', 'blocked', NULL, ?, ?, ?)`, new Date().toISOString(), repaired.job.id, repairSession.id)
  run(`INSERT INTO jobs(id, role, task, state, exit, created_at, parent_id, session_id)
       VALUES ('job-mission-repair-old-child', 'team-lead', 'Kind des Fehlversuchs', 'failed', 1, ?, 'job-mission-repair-old', ?)`, new Date().toISOString(), repairSession.id)
  run(`INSERT INTO jobs(id, role, task, state, exit, contract, replaces_job_id, created_at, parent_id, session_id)
       VALUES ('job-mission-repair-new', 'department-manager', 'Reparatur', 'complete', 0, ?, 'job-mission-repair-old', ?, ?, ?)`, contractFor('department-manager'), new Date().toISOString(), repaired.job.id, repairSession.id)
  await advanceMissions()
  const repairedMission = getMission(repaired.mission.id)
  ok('mission.repair_advances', repairedMission.stage === 'plan-review' && repairedMission.state !== 'blocked', `${repairedMission.state}/${repairedMission.stage}`)

  // Ein normaler Entwickler-Contract braucht laut Schema kein scope/acceptance.
  const devSession = createSession({ name: 'Mission Entwickler-Contract', project: 'factory' })
  const seventh = await startMission({ goal: 'Siebte Mission.', sessionId: devSession.id })
  run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, contractFor(), new Date().toISOString(), seventh.job.id)
  const devContract = JSON.stringify({ role: 'code-researcher', status: 'complete', summary: 'Datei gelesen.', evidence: [], board: { state: 'idle', summary: 'ok', openTasks: [], knownIssues: [], checked: ['orchestrator'], handoff: 'keine' } })
  run(`INSERT INTO jobs(id, role, task, state, exit, contract, created_at, parent_id, session_id)
       VALUES ('job-mission-dev-child', 'code-researcher', 'Entwickler', 'complete', 0, ?, ?, ?, ?)`, devContract, new Date().toISOString(), seventh.job.id, devSession.id)
  await advanceMissions()
  const devMission = getMission(seventh.mission.id)
  ok('mission.child_role_gate', devMission.stage === 'plan-review', `${devMission.state}/${devMission.stage}/${devMission.stages[0].error}`)

  // --- B4.1: Ein Block ist eine Eskalation, kein Logeintrag ---------------
  const blockedStage = blockedChildMission.stages[0].stage
  const esc = get(`SELECT * FROM escalations WHERE mission_id = ? AND state = 'open'`, sixth.mission.id)
  ok('escalation.block_open', Boolean(esc), esc ? `${esc.cause}/${esc.severity}` : 'kein Fall')
  ok('escalation.owner_action',
    esc?.owner === 'orchestrator' && String(esc?.next_action || '').trim().length > 0,
    `${esc?.owner}/${esc?.next_action}`)
  ok('escalation.evidence_stage',
    String(esc?.evidence || '').includes(blockedStage),
    String(esc?.evidence || '').slice(0, 80))
  // Mehrere Missionen blocken in derselben Stufe — der Titel allein ist kein
  // Beleg. Der Thread muss zu **dieser** Mission gehoeren.
  const boardCount = Number(withGlobal(() => get(
    `SELECT COUNT(*) AS n FROM comments c JOIN threads t ON t.id = c.thread_id
      WHERE t.title = ? AND c.body LIKE '%' || ? || '%'`,
    `Mission blockiert: ${blockedStage}`,
    sixth.mission.id,
  ))?.n || 0)
  ok('escalation.board_entry', boardCount === 1, `Threads=${boardCount}`)
  ok('escalation.cause_stage',
    String(esc?.cause || '') === `mission_blocked:${blockedStage}`,
    String(esc?.cause || ''))
  const again = escalate({ missionId: sixth.mission.id, cause: `mission_blocked:${blockedStage}`, evidence: 'replay', owner: 'orchestrator', nextAction: 'egal' })
  const openCount = Number(get(`SELECT COUNT(*) AS n FROM escalations WHERE mission_id = ? AND state = 'open'`, sixth.mission.id)?.n || 0)
  ok('escalation.idempotent', again.created === false && openCount === 1, `created=${again.created}/offen=${openCount}`)
  // B3: Der Schreiber dedupliziert auch ohne Mission ueber die Job-ID. Der
  // frueher doppelte SELECT im Orchestrator ist entfallen.
  const jobOnly = {
    jobId: 'job-escalation-idempotent',
    cause: 'job_only_case',
    evidence: '{"job":"job-escalation-idempotent"}',
    owner: 'orchestrator',
    nextAction: 'Job pruefen',
  }
  const jobFirst = escalate(jobOnly)
  const jobSecond = escalate({ ...jobOnly, nextAction: 'andere Formulierung' })
  const jobOpen = Number(get(
    `SELECT COUNT(*) AS n FROM escalations WHERE job_id = ? AND cause = ? AND state = 'open'`,
    jobOnly.jobId,
    jobOnly.cause,
  )?.n || 0)
  ok('escalation.idempotent_job',
    jobFirst.created === true && jobSecond.created === false &&
    jobFirst.escalation.id === jobSecond.escalation.id && jobOpen === 1,
    `created=${jobFirst.created}/${jobSecond.created} offen=${jobOpen}`)

  // Ein leerer Auftrag ist kein Fall. Der Schreiber validiert vor dem INSERT;
  // der Test prueft die Ablehnung und die unveraenderte Zeilenzahl.
  const beforeInvalid = Number(get(`SELECT COUNT(*) AS n FROM escalations`)?.n || 0)
  let invalidAction = null
  try {
    escalate({ jobId: 'job-invalid-action', cause: 'invalid_action', evidence: 'e', owner: 'orchestrator', next_action: '   ' })
  } catch (error) {
    invalidAction = error
  }
  const afterInvalid = Number(get(`SELECT COUNT(*) AS n FROM escalations`)?.n || 0)
  ok('escalation.rejects_empty_action',
    invalidAction?.code === 'escalation_invalid' && invalidAction.feld === 'next_action' &&
    afterInvalid === beforeInvalid,
    `${invalidAction?.code || 'kein Fehler'}/${invalidAction?.feld || '-'} rows=${beforeInvalid}->${afterInvalid}`)

  // Keine Zeile ohne Traeger. Geprueft wird der persistierte Bestand, nicht
  // nur der Validator.
  const emptyCases = Number(get(
    `SELECT COUNT(*) AS n FROM escalations WHERE TRIM(owner) = '' OR TRIM(next_action) = ''`,
  )?.n || 0)
  ok('escalation.no_empty_owner_action', emptyCases === 0, `leere Faelle=${emptyCases}`)

  // Der einzige INSERT liegt im Schreiber. Ein zweiter Schreibpfad wuerde
  // hier sofort auffallen.
  const libFiles = []
  const walkLib = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walkLib(full)
      else if (entry.name.endsWith('.mjs')) libFiles.push(full)
    }
  }
  walkLib(path.join(repoRoot, 'factory', 'lib'))
  const insertFiles = libFiles.filter((file) => readFileSync(file, 'utf8').includes('INSERT INTO escalations'))
  ok('escalation.single_writer',
    insertFiles.length === 1 && insertFiles[0].endsWith(path.join('lib', 'escalations.mjs')),
    insertFiles.map((file) => path.relative(repoRoot, file)).join(', ') || 'kein INSERT')

  // Der alte Name darf nicht als zweiter Pfad stehen bleiben.
  const legacyFiles = libFiles.filter((file) => readFileSync(file, 'utf8').includes('raiseEscalation'))
  ok('escalation.no_legacy_writer', legacyFiles.length === 0,
    legacyFiles.map((file) => path.relative(repoRoot, file)).join(', ') || 'kein Altname')
  // Nach `resume` und erneutem Block in einer anderen Stage ist das ein neuer
  // Fall, kein Duplikat: die Stage steht in der Ursache.
  const nextStage = escalate({
    missionId: sixth.mission.id,
    cause: `mission_blocked:${blockedStage}-naechste`,
    evidence: JSON.stringify({ stage: `${blockedStage}-naechste` }),
    owner: 'orchestrator',
    nextAction: 'naechste Stufe pruefen',
  })
  const openAfterSecondStage = Number(get(`SELECT COUNT(*) AS n FROM escalations WHERE mission_id = ? AND state = 'open'`, sixth.mission.id)?.n || 0)
  ok('escalation.per_stage_case', nextStage.created === true && openAfterSecondStage === 2, `created=${nextStage.created}/offen=${openAfterSecondStage}`)
  ok('escalation.requires_owner',
    escalationProblem({ cause: 'x', evidence: 'e', owner: '', nextAction: 'y' }) === 'owner' &&
      escalationProblem({ cause: 'x', evidence: 'e', owner: 'o', nextAction: ' ' }) === 'next_action' &&
      escalationProblem({ cause: 'x', owner: 'o', nextAction: 'y' }) === 'evidence',
    'evidence/owner/next_action')
  // Leser: der Fall steht in der Akte (Job) und im Status (Mission). Der
  // Status zeigt die zuletzt aktualisierte Mission — dafuer muss die sechste
  // der aktuelle Stand sein, nicht die zuletzt angelegte Testmission.
  run('UPDATE missions SET updated_at = ? WHERE id = ?', new Date().toISOString(), sixth.mission.id)
  const detail = jobDetail(blockedChildMission.stages[0].jobId)
  const shown = status()?.missions?.current?.escalation
  ok('escalation.readers',
    detail?.escalation?.owner === 'orchestrator' && shown?.owner === 'orchestrator',
    `${detail?.escalation?.owner}/${shown?.owner}`)
  // Strukturierter Handoff: der Envelope traegt die Daten, der Text ist nur
  // seine Darstellung. Der Test arbeitet ohne DB auf rekonstruierten Zeilen.
  const handoffRows = [
    { id: 'kid-1', role: 'editor', state: 'done', status: 'complete', exit: 0,
      contract: JSON.stringify({ version: 2, summary: 'fertig', evidence: ['a.mjs:1'] }), result_preview: 'x'.repeat(2000) },
    { id: 'kid-2', role: 'test-agent', state: 'failed', status: 'failed', exit: 3,
      contract: JSON.stringify({ version: 1, summary: 'kaputt', evidence: [] }), result_preview: 'kurz' },
  ]
  const handoff = buildHandoff('parent-1', handoffRows, 8000)
  ok('handoff.envelope', handoff.version === HANDOFF_VERSION && handoff.parentId === 'parent-1' && handoff.entries.length === 2, `v=${handoff.version} entries=${handoff.entries.length}`)
  const first = handoff.entries[0]
  ok('handoff.fields', first.jobId === 'kid-1' && first.role === 'editor' && first.status === 'complete' && first.exit === 0 && first.contractVersion === 2 && first.resultRef === 'job:kid-1' && first.evidence[0] === 'a.mjs:1', JSON.stringify({ ...first, result: undefined }))
  ok('handoff.clipped', first.clipped === true && handoff.entries[1].clipped === false, `${first.clipped}/${handoff.entries[1].clipped}`)
  const tight = buildHandoff('parent-1', handoffRows, 200)
  ok('handoff.omitted', tight.entries.length === 1 && tight.entries[0].jobId === 'kid-2' && tight.omitted.length === 1 && renderHandoff(tight).includes('NICHT IM PROMPT'), `entries=${tight.entries.length}/omitted=${tight.omitted.length}`)
  const rendered = renderHandoff(handoff)
  ok('handoff.render', rendered.includes('[editor] kid-1') && rendered.includes('[test-agent] kid-2') && rendered.includes('exit 3'), rendered.slice(0, 80))
  ok('handoff.empty', renderHandoff(buildHandoff('leer', [])) === '- keine terminalen Kind-Jobs', 'leer')
  // Phase 3: Falsifizierung vor der Abnahme. Ein blockierender Plan-Review
  // haelt den Plan auf und schickt die offenen Punkte in eine neue Planrunde.
  enterWorkspaceStore('missiontest')
  const falsSession = sessionFor('Falsifizierung')
  const fals = await startMission({ goal: 'Mission mit blockiertem Plan.', sessionId: falsSession.id })
  run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, contractFor(), new Date().toISOString(), fals.job.id)
  await advanceMissions()
  let falsNow = getMission(fals.mission.id)
  ok('falsification.review_reached', falsNow.stage === 'plan-review', falsNow.stage)
  const reviewStage = falsNow.stages.find((stage) => stage.stage === 'plan-review')
  const blockingContract = JSON.stringify({
    role: 'orchestrator',
    status: 'complete',
    summary: 'Plan nicht dispatchfaehig',
    evidence: ['factory/test/mission.mjs:1'],
    scope: 'Nur der Falsifizierungstest.',
    acceptance: 'Der Plan ist gegen die Vision geprueft.',
    verdict: 'block',
    findings: [{
      id: 'f1',
      severity: 'high',
      problem: 'Schritt 2 hat keine Abnahme',
      required_correction: 'Schritt 2 braucht ein pruefbares Kriterium',
    }],
  })
  run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, blockingContract, new Date().toISOString(), reviewStage.jobId)
  await advanceMissions()
  falsNow = getMission(fals.mission.id)
  const falsRow = get('SELECT replan_pending FROM missions WHERE id = ?', fals.mission.id)
  const falsTrace = withGlobal(() => get("SELECT COUNT(*) AS n FROM events WHERE type = 'mission.falsification_block'"))
  const planRow = get("SELECT state FROM mission_stages WHERE mission_id = ? AND stage = 'plan'", fals.mission.id)
  // Der Plan wurde nicht angenommen (keine mission_steps) und die Mission steht
  // wieder in der Planung: genau eine Runde, kein Dispatch gegen den Plan.
  const falsSteps = get('SELECT COUNT(*) AS n FROM mission_steps WHERE mission_id = ?', fals.mission.id)
  ok('falsification.block_holds_plan',
    falsNow.stage === 'plan' && falsNow.state === 'running' && Number(falsRow?.replan_pending) === 1 &&
      Number(falsTrace?.n) === 1 && Number(falsSteps?.n) === 0 && planRow?.state !== 'complete',
    `${falsNow.stage}/${falsNow.state}/${falsRow?.replan_pending}/${falsTrace?.n}/${planRow?.state}/steps=${falsSteps?.n}`)
  const planMissing = withGlobal(() => get("SELECT COUNT(*) AS n FROM events WHERE type = 'mission.plan_missing' AND json_extract(data, '$.missionId') = ?", fals.mission.id))
  ok('falsification.plan_missing_traced', Number(planMissing?.n) >= 1, String(planMissing?.n))

  // Ein echter Kind-Baum statt eines handgeschriebenen Stufen-Contracts: das
  // Urteil steht im `evil-twin`-Kind, nicht im Stufenjob. Vorher las der Replan
  // nur den Stufenjob; das Gate zaehlte das Kind, der Replan nicht, und die
  // Mission blockte ohne zweite Planrunde.
  const treeSession = sessionFor('Falsifizierung im Kindbaum')
  const treeStart = await startMission({ goal: 'Mission mit Urteil im Kindbaum.', sessionId: treeSession.id })
  const planOf = (stepId) => ({
    steps: [{
      id: stepId,
      title: `Schritt ${stepId}`,
      purpose: 'Ein Schritt, der pruefbar ist.',
      depends_on: [],
      expected_result: 'Eine Datei mit Test.',
      acceptance: 'Der Test deckt die Datei ab.',
    }],
  })
  const planContract = (plan) => JSON.stringify({
    role: 'orchestrator',
    status: 'complete',
    summary: 'Plan geliefert',
    evidence: ['factory/test/mission.mjs:1'],
    scope: 'Nur der Kindbaum-Test.',
    acceptance: 'Der Plan ist maschinenlesbar und falsifizierbar.',
    plan,
  })
  const stamp = () => new Date().toISOString()
  run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`,
    planContract(planOf('implement:r1')), stamp(), treeStart.job.id)
  await advanceMissions()
  const treeReview = getMission(treeStart.mission.id).stages.find((stage) => stage.stage === 'plan-review')
  // Die Pruefstufe selbst endet neutral; das Urteil kommt aus dem Kind.
  run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`,
    contractFor(), stamp(), treeReview.jobId)
  // Orchestrator -> Abteilungsmanager -> evil-twin, alle drei in der DB.
  run(`INSERT INTO jobs(id, role, task, state, exit, contract, created_at, parent_id, session_id, finished_at)
       VALUES ('job-tree-manager', 'department-manager', 'Planpruefung delegieren', 'complete', 0, ?, ?, ?, ?, ?)`,
    JSON.stringify({ role: 'department-manager', status: 'complete', summary: 'an evil-twin delegiert', evidence: [], scope: 'Planpruefung', acceptance: 'evil-twin hat geurteilt' }),
    stamp(), treeReview.jobId, treeSession.id, stamp())
  run(`INSERT INTO jobs(id, role, task, state, exit, contract, created_at, parent_id, session_id, finished_at)
       VALUES ('job-tree-twin', 'evil-twin', 'Plan falsifizieren', 'complete', 0, ?, ?, 'job-tree-manager', ?, ?)`,
    JSON.stringify({
      role: 'evil-twin',
      status: 'complete',
      summary: 'Plan blockiert',
      evidence: [],
      verdict: 'block',
      findings: [{ id: 'k1', severity: 'high', problem: 'Schritt r1 nennt keine Abhaengigkeit', required_correction: 'Abhaengigkeit oder Begruendung nennen' }],
    }),
    stamp(), treeSession.id, stamp())
  await advanceMissions()
  const afterTree = getMission(treeStart.mission.id)
  const treeFlag = get('SELECT replan_pending, state FROM missions WHERE id = ?', treeStart.mission.id)
  const treeSteps = get('SELECT COUNT(*) AS n FROM mission_steps WHERE mission_id = ?', treeStart.mission.id)
  const treeBlocked = withGlobal(() => get(
    "SELECT COUNT(*) AS n FROM events WHERE type = 'mission.blocked' AND json_extract(data, '$.missionId') = ?",
    treeStart.mission.id,
  ))
  ok('falsification.child_tree_replans',
    afterTree.stage === 'plan' && afterTree.state === 'running' && Number(treeFlag?.replan_pending) === 1 &&
      Number(treeSteps?.n) === 0 && Number(treeBlocked?.n) === 0,
    `${afterTree.stage}/${afterTree.state}/replan=${treeFlag?.replan_pending}/steps=${treeSteps?.n}/blocked=${treeBlocked?.n}`)
  // Runde 2: der neue Plan liegt im Contract des neuen Plan-Jobs, das Gate ist
  // gruen, und erst danach steht er in `mission_steps`.
  await advanceMissions()
  const round2 = getMission(treeStart.mission.id).stages.find((stage) => stage.stage === 'plan')
  run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`,
    planContract(planOf('implement:r2')), stamp(), round2.jobId)
  await advanceMissions()
  const review2 = getMission(treeStart.mission.id).stages.find((stage) => stage.stage === 'plan-review')
  const review2Task = String(get('SELECT task FROM jobs WHERE id = ?', review2.jobId)?.task || '')
  ok('falsification.review_reads_plan_from_contract',
    review2Task.includes('MASCHINENLESBARER PLAN') && review2Task.includes('implement:r2'),
    review2Task.includes('MASCHINENLESBARER PLAN') ? 'Plan im Prompt' : 'Plan fehlt im Prompt')
  const noPlanPrompt = promptFor({ id: 'mission-noplan', goal: 'Ziel' }, 1, [], null, { plan: null })
  ok('falsification.missing_plan_is_finding',
    noPlanPrompt.includes('MASCHINENLESBARER PLAN: keiner') && /kein Block/.test(noPlanPrompt),
    'fehlender Plan ist ein Befund, kein Block')
  run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`,
    contractFor(), stamp(), review2.jobId)
  await advanceMissions()
  const adopted = all('SELECT id FROM mission_steps WHERE mission_id = ? ORDER BY ordinal ASC', treeStart.mission.id)
  ok('falsification.second_plan_adopted',
    adopted.length === 1 && String(adopted[0].id).endsWith('implement:r2'),
    adopted.map((row) => row.id).join(', ') || 'kein Plan')

  // Der Schalter schaltet das Gate ab, ohne dass Code neu geschrieben wird.
  config.planFalsification = false
  try {
    const offSession = sessionFor('Falsifizierung aus')
    const off = await startMission({ goal: 'Mission ohne Falsifizierungs-Gate.', sessionId: offSession.id })
    run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, contractFor(), new Date().toISOString(), off.job.id)
    await advanceMissions()
    const offReview = getMission(off.mission.id).stages.find((stage) => stage.stage === 'plan-review')
    run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, blockingContract, new Date().toISOString(), offReview.jobId)
    await advanceMissions()
    const offRetry = getMission(off.mission.id)
    ok('falsification.switch_off_retries_first', offRetry.state === 'running' && offRetry.stage === 'plan-review', `${offRetry.stage}/${offRetry.state}`)
    const offNow = await exhaustStageRetries(off.mission.id, async (round, jobRow) => {
      run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, blockingContract, stamp(), jobRow.id)
    })
    // Ohne Schalter gibt es keine zweite Planungsrunde: der blockierende Review
    // bleibt ein Stufenfehler (Phase-2-Gate) und die Mission stoppt sichtbar —
    // nach den Stufen-Wiederholungen, nicht beim ersten Fehlversuch.
    // Der Schalter schaltet die Schleife ab, nicht die Wahrheit ueber `block`.
    const offRow = get('SELECT replan_pending FROM missions WHERE id = ?', off.mission.id)
    ok('falsification.switch_off_no_replan',
      offNow.stage === 'plan-review' && offNow.state === 'blocked' && Number(offRow?.replan_pending) === 0,
      `${offNow.stage}/${offNow.state}/${offRow?.replan_pending}`)
  } finally {
    config.planFalsification = true
  }
  // Plan aus dem Kind-Ergebnis (zweiter Zug): der Manager-Contract traegt
  // keinen Plan, das Kind schon — die Runtime leitet ihn ab, statt beides
  // in einem Zug zu verlangen.
  const derivedSession = sessionFor('Plan aus Kind')
  const derived = await startMission({ goal: 'Mission mit abgeleitetem Plan.', sessionId: derivedSession.id })
  // planContract traegt role 'orchestrator' (Manager-Vertrag); im Kindbaum
  // muss die Rolle zum Job passen, sonst zaehlt der Baum Gate-Fehler.
  const childPlanContract = JSON.stringify({ ...JSON.parse(planContract(planOf('implement:kind'))), role: 'department-manager' })
  run(`INSERT INTO jobs(id, role, task, state, exit, contract, created_at, parent_id, session_id, finished_at)
       VALUES ('job-plan-derived-child', 'department-manager', 'Planung', 'complete', 0, ?, ?, ?, ?, ?)`,
    childPlanContract, stamp(), derived.job.id, derivedSession.id, stamp())
  run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`,
    contractFor(), stamp(), derived.job.id)
  await advanceMissions()
  const derivedNow = getMission(derived.mission.id)
  const derivedSteps = all('SELECT id FROM mission_steps WHERE mission_id = ? ORDER BY ordinal ASC', derived.mission.id)
  ok('plan.derived_from_child',
    derivedNow.stage === 'plan-review' && derivedSteps.length === 1 && String(derivedSteps[0].id).endsWith('implement:kind'),
    `${derivedNow.stage}/${derivedSteps.map((s) => s.id).join(',')}`)

  // Blockierter Contract ohne Plan, Kind mit Plan: abgeleitet statt erneut
  // gefordert (das Dice-Muster aus den Laeufen oben).
  const blockedPlanSession = sessionFor('Plan trotz Blockade')
  const blockedPlan = await startMission({ goal: 'Mission mit blockiertem Plan-Contract.', sessionId: blockedPlanSession.id })
  run(`INSERT INTO jobs(id, role, task, state, exit, contract, created_at, parent_id, session_id, finished_at)
       VALUES ('job-plan-blocked-child', 'department-manager', 'Planung', 'complete', 0, ?, ?, ?, ?, ?)`,
    childPlanContract, stamp(), blockedPlan.job.id, blockedPlanSession.id, stamp())
  const blockedContract = JSON.stringify({ ...JSON.parse(contractFor()), status: 'blocked' })
  run(`UPDATE jobs SET state = 'blocked', exit = 96, contract = ?, finished_at = ? WHERE id = ?`,
    blockedContract, stamp(), blockedPlan.job.id)
  await advanceMissions()
  const blockedNow = getMission(blockedPlan.mission.id)
  const blockedSteps = all('SELECT id FROM mission_steps WHERE mission_id = ? ORDER BY ordinal ASC', blockedPlan.mission.id)
  ok('plan.derived_despite_blocked_contract',
    blockedNow.stage === 'plan-review' && blockedSteps.length === 1 && String(blockedSteps[0].id).endsWith('implement:kind'),
    `${blockedNow.stage}/${blockedNow.state}/${blockedSteps.map((s) => s.id).join(',')}`)

  // Weder Manager- noch Kind-Plan, Contract blockiert: der mechanische
  // Split rettet die Stufe (nur im Rettungspfad, nicht im Normalfluss).
  const mechSession = sessionFor('Plan aus Mechanik')
  const mech = await startMission({ goal: 'Baue eine API mit Login und eine Seite mit Liste auf.', sessionId: mechSession.id })
  run(`INSERT INTO jobs(id, role, task, state, exit, contract, created_at, parent_id, session_id, finished_at)
       VALUES ('job-mech-child', 'department-manager', 'Planung', 'complete', 0, ?, ?, ?, ?, ?)`,
    contractFor('department-manager'), stamp(), mech.job.id, mechSession.id, stamp())
  run(`UPDATE jobs SET state = 'blocked', exit = 96, contract = ?, finished_at = ? WHERE id = ?`,
    blockedContract, stamp(), mech.job.id)
  await advanceMissions()
  const mechNow = getMission(mech.mission.id)
  const mechSteps = all('SELECT id FROM mission_steps WHERE mission_id = ? ORDER BY ordinal ASC', mech.mission.id)
  ok('plan.derived_from_mechanical', mechNow.stage === 'plan-review' && mechSteps.length >= 1,
    `${mechNow.stage}/steps=${mechSteps.length}`)

  // Entschaerft: delegiert und Baum sauber, aber weder Kind-Plan noch
  // mechanischer Split (vages Ziel) — die feste Folge traegt die Stufe,
  // kein Retry, keine Blockade.
  const carriedSession = sessionFor('Plan getragen')
  const carried = await startMission({ goal: 'Verbessere es.', sessionId: carriedSession.id })
  run(`INSERT INTO jobs(id, role, task, state, exit, contract, created_at, parent_id, session_id, finished_at)
       VALUES ('job-carried-child', 'department-manager', 'Planung', 'complete', 0, ?, ?, ?, ?, ?)`,
    contractFor('department-manager'), stamp(), carried.job.id, carriedSession.id, stamp())
  run(`UPDATE jobs SET state = 'blocked', exit = 96, contract = ?, finished_at = ? WHERE id = ?`,
    blockedContract, stamp(), carried.job.id)
  await advanceMissions()
  const carriedNow = getMission(carried.mission.id)
  ok('plan.carried_without_plan_source',
    carriedNow.stage === 'plan-review' && carriedNow.state === 'running',
    `${carriedNow.stage}/${carriedNow.state}`)

  // Stufen-Wahrheit: `startMission({ battle: true })` schreibt
  // `missions.stage = 'team-meeting'`, und `MISSION_STAGES` kennt die ID nicht.
  // Ein Battle, der am Meeting haengt, war damit "Stufe unbekannt" — ein 400
  // fuer einen Zustand, den die Runtime selbst erzeugt.
  const prelude = stageDefinition('team-meeting')
  ok('mission.prelude_known', prelude?.prelude === true && prelude?.index === -1 && prelude?.gate !== true,
    `prelude=${prelude?.prelude} index=${prelude?.index}`)
  ok('mission.prelude_keeps_mandatory_indexes',
    MISSION_STAGES.length === 7 && stageDefinition('push')?.index === 6 && stageDefinition('plan')?.index === 0,
    `${MISSION_STAGES.length} Pflichtstufen, push=6`)
  ok('mission.prelude_unknown_still_unknown', stageDefinition('gibt-es-nicht') === null && stageDefinition('') === null,
    'unbekannt bleibt unbekannt')

  // Die Zeilen, die ein Battle-Start schreibt: state blocked, Stufe
  // team-meeting, Stufenzeile wartet auf Nutzer-Freigabe.
  const battleAt = new Date().toISOString()
  const battleMissionId = 'mission-battle-prelude'
  run(`INSERT INTO missions(id, session_id, goal, scope, acceptance, work_shape, revision, state, stage, stage_index, created_at, updated_at)
       VALUES (?, ?, 'Battle-Vorlauf', 'Battle-Vorlauf', 'Freigabe durch den Nutzer', 'standard', 1, 'blocked', 'team-meeting', 0, ?, ?)`,
    battleMissionId, session.id, battleAt, battleAt)
  for (const entry of MISSION_STAGES) {
    run("INSERT INTO mission_stages(mission_id, stage, state, updated_at) VALUES (?, ?, 'pending', ?)", battleMissionId, entry.id, battleAt)
  }
  run("INSERT INTO mission_stages(mission_id, stage, state, updated_at) VALUES (?, 'team-meeting', 'awaiting_approval', ?)", battleMissionId, battleAt)

  // Schreiben vor Pruefen: die Einordnung scheitert mit einem eigenen Grund und
  // die Mission bleibt unberuehrt — kein neuer Job, keine neue Revision.
  let preludeError = null
  try {
    await enqueueStage(get('SELECT * FROM missions WHERE id = ?', battleMissionId), 'team-meeting')
  } catch (error) { preludeError = error }
  const afterEnqueue = get('SELECT revision, state, stage FROM missions WHERE id = ?', battleMissionId)
  ok('mission.prelude_not_a_stage_job',
    preludeError?.code === 'stage_prelude' && /Vorlauf/.test(String(preludeError?.message || '')),
    `${preludeError?.code || 'kein Fehler'}: ${String(preludeError?.message || '').slice(0, 70)}`)
  ok('mission.prelude_enqueue_writes_nothing',
    Number(afterEnqueue?.revision) === 1 && afterEnqueue?.state === 'blocked' && afterEnqueue?.stage === 'team-meeting'
      && Number(get('SELECT COUNT(*) AS n FROM jobs WHERE mission_id = ?', battleMissionId)?.n || 0) === 0,
    `${afterEnqueue?.state}/${afterEnqueue?.stage}/rev=${afterEnqueue?.revision}`)

  // Ein Scope-PATCH auf ein Battle hat einen definierten Ausgang: keine halbe
  // Revision, kein Rechteblock, kein Stufenbericht fuer eine Stufe, die gar
  // nicht eingeordnet werden kann.
  let scopeError = null
  try {
    await updateMissionScope(battleMissionId, { scope: 'Neuer Scope fuer den Battle.' })
  } catch (error) { scopeError = error }
  const afterScope = get('SELECT revision, scope FROM missions WHERE id = ?', battleMissionId)
  ok('mission.prelude_scope_rejected_before_write',
    Number(afterScope?.revision) === 1 && afterScope?.scope === 'Battle-Vorlauf'
      && Number(get('SELECT COUNT(*) AS n FROM mission_revisions WHERE mission_id = ?', battleMissionId)?.n || 0) === 0,
    `rev=${afterScope?.revision} grund=${scopeError?.code || 'kein Fehler'}`)

  // Resume ordnet den Vorlauf ueber den Battle-Pfad ein, statt "Stufe
  // unbekannt" zu werfen.
  let resumeError = null
  try {
    await resumeMission(battleMissionId)
  } catch (error) { resumeError = error }
  ok('mission.prelude_resume_uses_battle_path',
    Boolean(resumeError) && !/Stufe unbekannt/.test(String(resumeError?.message || '')),
    `${resumeError?.code || 'kein Fehler'}: ${String(resumeError?.message || '').slice(0, 70)}`)
} finally {
  await shutdown()
  rmSync(evidenceFile, { force: true })
  rmSync(dir, { recursive: true, force: true })
}

const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} Missionspruefungen gruen`)
process.exit(failed ? 1 : 0)
