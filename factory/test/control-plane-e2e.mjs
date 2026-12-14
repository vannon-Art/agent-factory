// B9.1: ein Lauf ueber die Control Plane — Nutzereingabe, Replan, parallele
// Zweige, Eskalation, Recovery und verifizierter Abschluss. Kein Provider, kein
// Netz, kein zweiter Daemon: die echten Lifecycle-Funktionen auf einer eigenen
// Temp-DB. Was hier nicht laeuft, ist nicht belegt.
import path from 'node:path'
import { mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.control-plane-test')
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.FACTORY_WORKERS = '0'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}
const at = '2026-12-07T10:00:00.000Z'

try {
  const { closeDb, get, all, run } = await import('../lib/db.mjs')
  const { createSession } = await import('../lib/session-repo.mjs')
  const { startMission, updateMissionScope, advanceMissions, completeMission, stageGate } = await import('../lib/mission.mjs')
  const { messageJob } = await import('../lib/orchestrator/api.mjs')
  const { transition } = await import('../lib/domain/transitions.mjs')
  const { reconcile } = await import('../lib/orchestrator/recovery.mjs')
  const { escalate } = await import('../lib/escalations.mjs')

  const session = createSession({ name: 'Control-Plane-E2E', project: 'factory' })

  // 1. Nutzereingabe: klassifiziert, persistiert, ohne den Job zu parken.
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id)
     VALUES ('job-input', 'department-manager', 'Eingabe-Test', 'queued', ?, ?)`,
    at, session.id,
  )
  const inbox = await messageJob('job-input', { body: 'Bitte korrigiere den Pfad.', kind: 'correction', source: 'user' })
  const inboxRow = get('SELECT kind, body FROM job_inbox WHERE job_id = ?', 'job-input')
  ok('control-plane.input_classified',
    inboxRow?.kind === 'correction' && get('SELECT state FROM jobs WHERE id = ?', 'job-input')?.state === 'queued'
      && Boolean(get(`SELECT seq FROM events WHERE type = 'input.classified' LIMIT 1`)),
    `${inboxRow?.kind}/${get('SELECT state FROM jobs WHERE id = ?', 'job-input')?.state}`)
  const persistedInput = all('SELECT role, body FROM session_messages WHERE session_id = ? ORDER BY created_at ASC, rowid ASC', session.id)
    .find((row) => row.role === 'user' && row.body === 'Bitte korrigiere den Pfad.')
  ok('control-plane.input_persisted_in_session', Boolean(persistedInput), persistedInput?.body || 'fehlt')
  const parked = await messageJob('job-input', { body: 'Entscheidung: A oder B?', kind: 'decision', source: 'user' })
  ok('control-plane.input_parks_decision',
    parked.parked === true && get('SELECT state FROM jobs WHERE id = ?', 'job-input')?.state === 'waiting',
    `${parked.parked}/${get('SELECT state FROM jobs WHERE id = ?', 'job-input')?.state}`)

  // 2. Replan: Revision, Historie, Superseded-Marker, neue Stufe — kein Loeschen.
  const started = await startMission({ goal: 'Control-Plane-E2E-Ziel', sessionId: session.id })
  const missionId = started.mission ? started.mission.id : started.id
  const planJob = get('SELECT id, revision, state FROM jobs WHERE mission_id = ?', missionId)
  const replanned = await updateMissionScope(missionId, { scope: 'Neuer Scope', note: 'Richtung korrigiert' })
  // Der Replan laeuft ueber den echten Advance-Pfad, nicht ueber eine zweite
  // Einreihung im Test: erst der Heartbeat zieht die neue Revision.
  await advanceMissions()
  const missionAfter = get('SELECT revision, scope, state FROM missions WHERE id = ?', missionId)
  ok('control-plane.replan_revision',
    Number(missionAfter?.revision) === 2 && missionAfter?.scope === 'Neuer Scope'
      && Boolean(get('SELECT revision FROM mission_revisions WHERE mission_id = ? AND revision = 2', missionId)),
    `rev=${missionAfter?.revision}`)
  const oldJob = get('SELECT state, superseded_by FROM jobs WHERE id = ?', planJob.id)
  ok('control-plane.replan_superseded',
    Boolean(planJob.id) && oldJob?.superseded_by === 2 && oldJob?.state !== 'queued',
    `${oldJob?.state}/superseded_by=${oldJob?.superseded_by}`)
  const newJob = get('SELECT id, revision, state FROM jobs WHERE mission_id = ? AND revision = 2', missionId)
  ok('control-plane.replan_requeues_stage',
    Boolean(newJob?.id) && newJob?.state === 'queued' && Number(replanned?.revision) === 2,
    `${newJob?.state}/rev=${newJob?.revision}`)

  // 3. Parallele Zweige: ein Block auf A laesst B unberuehrt.
  run(`INSERT INTO jobs(id, role, task, state, created_at, workspace) VALUES ('branch-a', 'editor', 'A', 'queued', ?, ''), ('branch-b', 'editor', 'B', 'queued', ?, '')`, at, at)
  const blockedA = transition('branch-a', 'block', { exit: 92, error: 'Testblock', finished_at: at })
  ok('control-plane.branch_block_isolated',
    blockedA.changed && get('SELECT state FROM jobs WHERE id = ?', 'branch-a')?.state === 'blocked'
      && get('SELECT state FROM jobs WHERE id = ?', 'branch-b')?.state === 'queued',
    `A=${get('SELECT state FROM jobs WHERE id = ?', 'branch-a')?.state} B=${get('SELECT state FROM jobs WHERE id = ?', 'branch-b')?.state}`)

  // 4. Eskalation: Ursache, Evidenz, Owner, naechste Aktion — persistiert.
  const escalation = escalate({
    missionId,
    jobId: 'branch-a',
    cause: 'control_plane_e2e:blocked',
    evidence: JSON.stringify({ job: 'branch-a', exit: 92 }),
    owner: 'orchestrator',
    nextAction: 'Branch A pruefen und neu einreihen',
  })
  const caseRow = get('SELECT * FROM escalations WHERE id = ?', escalation.escalation?.id || escalation.id)
  ok('control-plane.escalation_owner',
    Boolean(caseRow) && caseRow.owner === 'orchestrator' && caseRow.next_action.length > 0
      && caseRow.cause === 'control_plane_e2e:blocked' && caseRow.state === 'open',
    `${caseRow?.owner}/${caseRow?.state}`)

  // 5. Recovery: verwaister Lauf wird requeued und protokolliert, der gesunde
  //    Nachbar behaelt Lease und Zustand.
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, lease_until) VALUES
     ('orphan', 'orchestrator', 'verwaist', 'running', ?, ?),
     ('healthy', 'orchestrator', 'gesund', 'running', ?, ?)`,
    at, Date.now() - 1000, at, Date.now() + 60000,
  )
  await reconcile()
  ok('control-plane.recovery_orphan',
    get('SELECT state FROM jobs WHERE id = ?', 'orphan')?.state === 'queued'
      && Boolean(get(`SELECT ref_id FROM recoveries WHERE ref_id = 'orphan' AND action = 'requeue'`))
      && get('SELECT state FROM jobs WHERE id = ?', 'healthy')?.state === 'running',
    `${get('SELECT state FROM jobs WHERE id = ?', 'orphan')?.state}/${get('SELECT state FROM jobs WHERE id = ?', 'healthy')?.state}`)

  // 6. Verifizierter Abschluss: das Gate verlangt Status, Rolle, Evidenz,
  //    Scope und Abnahme — "complete" allein reicht nicht.
  const finalJob = { role: 'crosscheck', contract: JSON.stringify({
    role: 'crosscheck',
    status: 'complete',
    summary: 'Endabnahme',
    evidence: [{ path: 'factory/config.json', line: 1, note: 'existiert' }],
    scope: 'Control-Plane-E2E',
    acceptance: 'Alle Checks gruen',
  }) }
  ok('control-plane.gate_accepts',
    stageGate(finalJob, 'final-gate', ROOT) === null, String(stageGate(finalJob, 'final-gate', ROOT)))
  const noAcceptance = { ...finalJob, contract: JSON.stringify({ ...JSON.parse(finalJob.contract), acceptance: '' }) }
  ok('control-plane.gate_requires_acceptance',
    /acceptance/.test(String(stageGate(noAcceptance, 'final-gate', ROOT))),
    String(stageGate(noAcceptance, 'final-gate', ROOT)))
  const fakeEvidence = { ...finalJob, contract: JSON.stringify({
    ...JSON.parse(finalJob.contract), evidence: [{ path: 'factory/gibtsnicht.mjs', line: 1, note: 'x' }],
  }) }
  ok('control-plane.gate_requires_evidence',
    Boolean(stageGate(fakeEvidence, 'final-gate', ROOT)),
    String(stageGate(fakeEvidence, 'final-gate', ROOT)))

  const fresh = get('SELECT * FROM missions WHERE id = ?', missionId)
  const completed = await completeMission(fresh, 'final-gate')
  ok('control-plane.complete_traced',
    completed && get('SELECT state FROM missions WHERE id = ?', missionId)?.state === 'complete'
      && Boolean(get(`SELECT seq FROM events WHERE type = 'mission.complete' LIMIT 1`)),
    `${get('SELECT state FROM missions WHERE id = ?', missionId)?.state}`)

  // 7. Keine zweite Queue: Arbeit liegt in `jobs`, nicht in einer Parallel-Tabelle.
  const queueTables = all(`SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '%queue%'`)
  ok('control-plane.single_queue', queueTables.length === 0, queueTables.map((row) => row.name).join(','))
} finally {
  // Testaufbau: Fehler absichtlich ignoriert
  try { (await import('../lib/db.mjs')).closeDb() } catch {}
  await rm(TMP, { recursive: true, force: true })
}

console.log(failed === 0 ? '\nControl-Plane-E2E gruen' : `\nControl-Plane-E2E: ${failed} rot`)
process.exit(failed === 0 ? 0 : 1)
