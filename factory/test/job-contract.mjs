// Job-Vertrag (B2.3/B2.5): Missionsbindung, Stale-Stop und die Null-Kind-Regel.
//
// Der Test faehrt eine echte temporaere SQLite-Datei und ruft dieselben
// Funktionen, die der Daemon benutzt: `enqueue` (Tuer + Hintertuer),
// `jobRunnableProblem` (Pump) und `treeState` (Gate). Kein Netz, kein Provider.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const dir = mkdtempSync(path.join(tmpdir(), 'factory-jobcontract-'))
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_DB = path.join(dir, 'test.db')
process.env.FACTORY_WORKERS = '0'

const { run, get, closeDb } = await import('../lib/db.mjs')
const { enqueue } = await import('../lib/job-queue.mjs')
const { jobRunnableProblem, setJobTask } = await import('../lib/orchestrator.mjs')
const { statusFor } = await import('../lib/orchestrator/status.mjs')
const { treeState } = await import('../lib/mission/gate.mjs')

const results = []
const check = (name, faults, detail = '') => results.push({ name, ok: faults.length === 0, faults, detail })
const at = '2026-12-06T00:00:00Z'

function addMission(id, revision = 1, acceptance = 'abnahme-der-mission') {
  run(
    `INSERT INTO missions(id, session_id, goal, state, stage, stage_index, scope, acceptance, revision, created_at, updated_at)
     VALUES (?, 'session-jc', 'Ziel', 'running', 'plan', 0, 'scope-der-mission', ?, ?, ?, ?)`,
    id, acceptance, revision, at, at,
  )
}

function addJob(id, role, { parent = null, state = 'queued', exit = 0, contract = null, missionId = null, revision = null } = {}) {
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, exit, parent_id, contract, mission_id, revision)
     VALUES (?, ?, 'task', ?, ?, ?, ?, ?, ?, ?)`,
    id, role, state, at, exit, parent, contract, missionId, revision,
  )
}

const contractFor = (role, extra = {}) => JSON.stringify({
  role,
  status: 'complete',
  summary: 'fertig',
  evidence: [],
  board: { state: 'done', summary: 'ok', openTasks: [], knownIssues: [], checked: [], handoff: '' },
  scope: 'scope',
  acceptance: 'abnahme',
  ...extra,
})

async function rejected(promise) {
  try {
    await promise
    return null
  } catch (error) {
    return error
  }
}

// --- 1. Missionsjob ohne Revision wird abgewiesen -------------------------
addMission('mission-1', 1)
{
  const error = await rejected(enqueue({ role: 'orchestrator', task: 'Stufe ohne Revision', missionId: 'mission-1' }))
  check('mission.revision_missing', [
    ...(error ? [] : ['Job ohne Revision wurde eingereiht']),
    ...(error?.code === 'bad_request' ? [] : [`code=${error?.code}`]),
    ...(error?.feld === 'revision' ? [] : [`feld=${error?.feld}`]),
    ...(Number(get('SELECT COUNT(*) AS n FROM jobs').n) === 0 ? [] : ['trotz Ablehnung wurde eine Zeile geschrieben']),
  ])
}

// --- 2. Veraltete Revision wird abgewiesen (nicht erst im Worker) ---------
addMission('mission-2', 2)
{
  const error = await rejected(enqueue({ role: 'orchestrator', task: 'alte Revision', missionId: 'mission-2', revision: 1, acceptance: 'abnahme-der-mission' }))
  check('mission.stale_rejected', [
    ...(error ? [] : ['veralteter Job wurde eingereiht']),
    ...(error?.code === 'stale_revision' ? [] : [`code=${error?.code}`]),
    ...(Number(get('SELECT COUNT(*) AS n FROM jobs WHERE mission_id = ?', 'mission-2').n) === 0 ? [] : ['veralteter Job liegt in der DB']),
  ])
}

// --- 3. Aktuelle Revision bindet Mission, Revision und Abnahme -------------
{
  const job = await enqueue({
    role: 'orchestrator',
    task: 'Stufe 1 unter Revision 2',
    missionId: 'mission-2',
    revision: 2,
    acceptance: 'abnahme-der-mission',
  })
  const row = get('SELECT mission_id, revision, acceptance, state FROM jobs WHERE id = ?', job.id)
  check('mission.bound', [
    ...(row?.mission_id === 'mission-2' ? [] : [`mission_id=${row?.mission_id}`]),
    ...(Number(row?.revision) === 2 ? [] : [`revision=${row?.revision}`]),
    ...(row?.acceptance === 'abnahme-der-mission' ? [] : [`acceptance=${row?.acceptance}`]),
    ...(row?.state === 'queued' ? [] : [`state=${row?.state}`]),
  ])
}

// --- 4. Delegierender Stufenjob ohne Abnahme wird abgewiesen --------------
{
  const error = await rejected(enqueue({ role: 'orchestrator', task: 'ohne Abnahme', missionId: 'mission-2', revision: 2 }))
  check('mission.acceptance_required', [
    ...(error ? [] : ['Manager-Job ohne acceptance wurde eingereiht']),
    ...(error?.feld === 'acceptance' ? [] : [`feld=${error?.feld}`]),
  ])
}

// --- 5. Jobs ohne Mission bleiben unberuehrt ------------------------------
{
  const job = await enqueue({ role: 'editor', task: 'normaler Job ohne Mission' })
  const row = get('SELECT mission_id FROM jobs WHERE id = ?', job.id)
  check('mission.absent_ok', row?.mission_id === null ? [] : [`mission_id=${row?.mission_id}`])
}

// --- 6. Pump-Regel: veraltete Mission und toter Parent --------------------
{
  addMission('mission-3', 3)
  addJob('job-stale', 'orchestrator', { missionId: 'mission-3', revision: 2 })
  check('pump.stale_revision', jobRunnableProblem(get('SELECT * FROM jobs WHERE id = ?', 'job-stale')) === 'stale_revision'
    ? [] : [`problem=${jobRunnableProblem(get('SELECT * FROM jobs WHERE id = ?', 'job-stale'))}`])

  addJob('job-parent-failed', 'department-manager', { state: 'failed', exit: 1 })
  addJob('job-orphan', 'editor', { parent: 'job-parent-failed' })
  check('pump.parent_terminal', jobRunnableProblem(get('SELECT * FROM jobs WHERE id = ?', 'job-orphan')) === 'parent_terminal'
    ? [] : [`problem=${jobRunnableProblem(get('SELECT * FROM jobs WHERE id = ?', 'job-orphan'))}`])

  addMission('mission-4', 1)
  addJob('job-fresh', 'orchestrator', { missionId: 'mission-4', revision: 1 })
  check('pump.healthy', jobRunnableProblem(get('SELECT * FROM jobs WHERE id = ?', 'job-fresh')) === null
    ? [] : [`problem=${jobRunnableProblem(get('SELECT * FROM jobs WHERE id = ?', 'job-fresh'))}`])
}

// --- 6. Dispatch-Handoffs sind idempotent (B2.4) ---------------------------
run(
  `INSERT INTO sessions(id, name, project, state, budget_bytes, created_at, updated_at)
   VALUES ('session-dispatch', 'Dispatch', '', 'active', 64000, ?, ?)`,
  at, at,
)
run(
  `INSERT INTO jobs(id, role, task, state, created_at, session_id)
   VALUES ('job-dispatch-parent', 'department-manager', 'Eltern', 'running', ?, 'session-dispatch')`,
  at,
)
{
  const { dispatchJobs } = await import('../lib/dispatch.mjs')
  const context = { jobId: 'job-dispatch-parent', sessionId: 'session-dispatch', role: 'department-manager' }
  const first = await dispatchJobs(context, { role: 'team-lead', task: 'Datei A anpassen', acceptance: 'Datei A ist angepasst, wenn der Test gruen ist.' })
  const replay = await dispatchJobs(context, { role: 'team-lead', task: 'Datei A anpassen', acceptance: 'Datei A ist angepasst, wenn der Test gruen ist.' })
  const childCount = Number(get("SELECT COUNT(*) AS n FROM jobs WHERE parent_id = 'job-dispatch-parent'").n)
  const row = get('SELECT dedupe_key FROM jobs WHERE id = ?', first.id)
  check('dispatch.replay_same_child', [
    ...(first.id && replay.id === first.id ? [] : [`ids ${first.id} / ${replay.id}`]),
    ...(replay.deduped === true ? [] : ['Replay nicht als deduped markiert']),
    ...(childCount === 1 ? [] : [`Kinder=${childCount}`]),
    ...(String(row?.dedupe_key || '').startsWith('dispatch:') ? [] : [`dedupe_key=${row?.dedupe_key}`]),
  ])

  const other = await dispatchJobs(context, { role: 'team-lead', task: 'Datei B anpassen', acceptance: 'Datei B ist angepasst, wenn der Test gruen ist.' })
  const after = Number(get("SELECT COUNT(*) AS n FROM jobs WHERE parent_id = 'job-dispatch-parent'").n)
  check('dispatch.different_task_new_child', [
    ...(other.id !== first.id ? [] : ['neue Aufgabe lieferte dasselbe Kind']),
    ...(after === 2 ? [] : [`Kinder=${after}`]),
  ])

  // Gleicher Task-Text, anderer Kontext ⇒ anderes Kind. Der Kontext ist
  // Teil der Handoff-Identitaet, nicht Dekoration.
  const otherContext = await dispatchJobs(context, {
    role: 'team-lead',
    task: 'Datei A anpassen',
    acceptance: 'Zweiter Abschnitt ist abgenommen, wenn der Test gruen ist.',
    context: 'Datei A, zweiter Abschnitt',
  })
  const withContext = Number(get("SELECT COUNT(*) AS n FROM jobs WHERE parent_id = 'job-dispatch-parent'").n)
  check('dispatch.context_is_identity', [
    ...(otherContext.id !== first.id ? [] : ['anderer Kontext lieferte dasselbe Kind']),
    ...(withContext === 3 ? [] : [`Kinder=${withContext}`]),
  ])

  // Reparatur: gleiche Aufgabe, aber `replaces_job_id` ⇒ neues Kind, kein Dedupe.
  run("UPDATE jobs SET state = 'failed', exit = 1 WHERE id = ?", first.id)
  const repair = await dispatchJobs(context, {
    role: 'team-lead',
    task: 'Datei A anpassen',
    acceptance: 'Reparatur ist abgenommen, wenn der Job terminal gruen ist.',
    replaces_job_id: first.id,
  })
  const withRepair = Number(get("SELECT COUNT(*) AS n FROM jobs WHERE parent_id = 'job-dispatch-parent'").n)
  check('dispatch.repair_new_child', [
    ...(repair.id !== first.id ? [] : ['Reparatur lieferte das alte Kind']),
    ...(repair.deduped === true ? ['Reparatur wurde als deduped markiert'] : []),
    ...(withRepair === 4 ? [] : [`Kinder=${withRepair}`]),
  ])

  // Ein Batch, zwei Eintraege, gleicher Task-Text, verschiedener Kontext: der
  // lokale Dedupe-Schluessel legte sie frueher zusammen, obwohl der persistente
  // Schluessel den Kontext kennt. Zwei Dateien sind zwei Handoffs.
  const beforeBatch = Number(get("SELECT COUNT(*) AS n FROM jobs WHERE parent_id = 'job-dispatch-parent'").n)
  const batch = await dispatchJobs(context, {
    jobs: [
      { role: 'team-lead', task: 'Datei C anpassen', acceptance: 'Oberer Abschnitt ist abgenommen.', context: 'Datei C, oben' },
      { role: 'team-lead', task: 'Datei C anpassen', acceptance: 'Unterer Abschnitt ist abgenommen.', context: 'Datei C, unten' },
    ],
  })
  const afterBatch = Number(get("SELECT COUNT(*) AS n FROM jobs WHERE parent_id = 'job-dispatch-parent'").n)
  check('dispatch.batch_context_is_identity', [
    ...(batch.jobs?.length === 2 ? [] : [`jobs=${batch.jobs?.length}`]),
    ...(new Set((batch.jobs || []).map((job) => job.id)).size === 2 ? [] : ['Batch lieferte dieselbe ID zweimal']),
    ...(afterBatch === beforeBatch + 2 ? [] : [`Kinder ${beforeBatch} → ${afterBatch}`]),
  ])

  let unique = null
  try {
    run(
      `INSERT INTO jobs(id, role, task, state, created_at, dedupe_key)
       VALUES ('job-dupe-probe', 'editor', 'x', 'queued', ?, ?)`,
      at, row.dedupe_key,
    )
  } catch (error) {
    unique = error
  }
  check('dispatch.unique_index', unique ? [] : ['zweiter Job mit gleichem dedupe_key wurde akzeptiert'])

  // Kein zweiter Kind-Pfad: ein direkter Insert mit parentId wird abgewiesen.
  const directChild = await rejected(enqueue({
    role: 'editor', task: 'Kind ohne Dispatch', sessionId: 'session-dispatch', parentId: 'job-dispatch-parent',
  }))
  check('dispatch.single_child_path', [
    ...(directChild ? [] : ['direkter Kind-Job wurde eingereiht']),
    ...(directChild?.feld === 'parentId' ? [] : [`feld=${directChild?.feld}`]),
    ...(/nur ueber dispatchJobs/.test(String(directChild?.message || '')) ? [] : [`message=${directChild?.message}`]),
  ])

  // Replay ueber drei Ebenen: jede Ebene liefert beim zweiten Aufruf dasselbe
  // Kind, und jede Ebene hat genau ein Kind in der DB.
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id)
     VALUES ('job-replay-root', 'orchestrator', 'Replay-Wurzel', 'running', ?, 'session-dispatch')`,
    at,
  )
  const replay1 = await dispatchJobs(
    { role: 'orchestrator', jobId: 'job-replay-root', sessionId: 'session-dispatch' },
    { role: 'department-manager', task: 'Replay eins', acceptance: 'Ebene eins ist abgenommen.' },
  )
  const replay1b = await dispatchJobs(
    { role: 'orchestrator', jobId: 'job-replay-root', sessionId: 'session-dispatch' },
    { role: 'department-manager', task: 'Replay eins', acceptance: 'Ebene eins ist abgenommen.' },
  )
  const replay2 = await dispatchJobs(
    { role: 'department-manager', jobId: replay1.id, sessionId: 'session-dispatch' },
    { role: 'team-lead', task: 'Replay zwei', acceptance: 'Ebene zwei ist abgenommen.' },
  )
  const replay2b = await dispatchJobs(
    { role: 'department-manager', jobId: replay1.id, sessionId: 'session-dispatch' },
    { role: 'team-lead', task: 'Replay zwei', acceptance: 'Ebene zwei ist abgenommen.' },
  )
  const replay3 = await dispatchJobs(
    { role: 'team-lead', jobId: replay2.id, sessionId: 'session-dispatch' },
    { role: 'editor', task: 'Replay drei', acceptance: 'Ebene drei ist abgenommen.' },
  )
  const replay3b = await dispatchJobs(
    { role: 'team-lead', jobId: replay2.id, sessionId: 'session-dispatch' },
    { role: 'editor', task: 'Replay drei', acceptance: 'Ebene drei ist abgenommen.' },
  )
  const childrenOf = (id) => Number(get('SELECT COUNT(*) AS n FROM jobs WHERE parent_id = ?', id).n)
  check('dispatch.replay_three_levels', [
    ...(replay1b.id === replay1.id && replay1b.deduped === true ? [] : ['Ebene 1 dedupe fehlt']),
    ...(replay2b.id === replay2.id && replay2b.deduped === true ? [] : ['Ebene 2 dedupe fehlt']),
    ...(replay3b.id === replay3.id && replay3b.deduped === true ? [] : ['Ebene 3 dedupe fehlt']),
    ...(childrenOf('job-replay-root') === 1 ? [] : [`Wurzel-Kinder=${childrenOf('job-replay-root')}`]),
    ...(childrenOf(replay1.id) === 1 ? [] : [`Ebene-1-Kinder=${childrenOf(replay1.id)}`]),
    ...(childrenOf(replay2.id) === 1 ? [] : [`Ebene-2-Kinder=${childrenOf(replay2.id)}`]),
  ])

  // Maximal 12 Kinder pro Parent, auch wenn der Batch selbst zwoelf ist.
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id)
     VALUES ('job-max-parent', 'department-manager', 'Max-Eltern', 'running', ?, 'session-dispatch')`,
    at,
  )
  const twelve = await dispatchJobs(
    { role: 'department-manager', jobId: 'job-max-parent', sessionId: 'session-dispatch' },
    { jobs: Array.from({ length: 12 }, (_, index) => ({
      role: 'team-lead', task: `Max ${index}`, acceptance: `Abnahme ${index}`,
    })) },
  )
  const overflow = await rejected(dispatchJobs(
    { role: 'department-manager', jobId: 'job-max-parent', sessionId: 'session-dispatch' },
    { role: 'team-lead', task: 'Max 13', acceptance: 'Abnahme 13' },
  ))
  check('dispatch.max_twelve', [
    ...(twelve.count === 12 && twelve.created === 12 ? [] : [`count=${twelve.count} created=${twelve.created}`]),
    ...(overflow && /maximal 12 Kinder/.test(String(overflow.message || '')) ? [] : [`overflow=${overflow?.message || 'kein Fehler'}`]),
    ...(Number(get("SELECT COUNT(*) AS n FROM jobs WHERE parent_id = 'job-max-parent'").n) === 12 ? [] : ['mehr als 12 Kinder in der DB']),
  ])

  // Ein blockierender Review ist complete, nicht failed. Die Reparatur laeuft
  // ueber dispatchJobs, erbt die Abnahme und wird beim zweiten Lauf dedupliziert.
  const { queueBlockedRepairs } = await import('../lib/self-repair.mjs')
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id)
     VALUES ('job-blocked-parent', 'team-lead', 'Blockiert-Eltern', 'running', ?, 'session-dispatch')`,
    at,
  )
  const blockedTarget = await dispatchJobs(
    { role: 'team-lead', jobId: 'job-blocked-parent', sessionId: 'session-dispatch' },
    { role: 'editor', task: 'Blockierte Arbeit', acceptance: 'Der Test ist gruen.' },
  )
  run(
    `UPDATE jobs SET state = 'complete', exit = 0, contract = ? WHERE id = ?`,
    JSON.stringify({
      role: 'editor', status: 'complete', summary: 'Test rot', verdict: 'block',
      findings: [{ id: 'F1', severity: 'major', problem: 'Test rot', required_correction: 'Test reparieren' }],
      evidence: [], board: { state: 'blocked', summary: 'rot', openTasks: [], knownIssues: [], checked: [], handoff: '' },
      scope: 'x', acceptance: 'Der Test ist gruen.',
    }),
    blockedTarget.id,
  )
  run("UPDATE jobs SET state = 'waiting' WHERE id = 'job-blocked-parent'")
  // Freigabe vor Automatik (Audit Weg 1/Weg 2): ohne Opt-in entsteht eine
  // Freigabe-Anfrage statt eines Reparaturjobs.
  const pendingRepair = await queueBlockedRepairs('job-blocked-parent', { source: 'test' })
  const pendingRow = get(`SELECT id, action, command FROM permission_requests WHERE action = 'repair' AND status = 'pending' ORDER BY created_at DESC LIMIT 1`)
  check('dispatch.blocked_repair_waits_for_approval', [
    ...(pendingRepair === null ? [] : ['Reparatur lief ohne Freigabe los']),
    ...(pendingRow?.action === 'repair' ? [] : ['keine Freigabe-Anfrage']),
    ...(String(pendingRow?.command || '').includes(blockedTarget.id) ? [] : [`command=${pendingRow?.command}`]),
    ...(Number(get('SELECT COUNT(*) AS n FROM jobs WHERE replaces_job_id = ?', blockedTarget.id).n) === 0 ? [] : ['Reparaturjob trotz Freigabe-Pflicht angelegt']),
  ])
  const { decidePermission } = await import('../lib/factory-tool.mjs')
  decidePermission(pendingRow.id, { decision: 'allow', scope: 'once' })
  let blockedRepair = null
  for (let i = 0; i < 40 && !blockedRepair; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 50))
    blockedRepair = get('SELECT id FROM jobs WHERE replaces_job_id = ? ORDER BY created_at DESC LIMIT 1', blockedTarget.id) || null
  }
  const blockedRepairAgain = await queueBlockedRepairs('job-blocked-parent', { source: 'test' })
  const blockedRepairRow = blockedRepair?.id
    ? get('SELECT parent_id, replaces_job_id, acceptance, dedupe_key, state FROM jobs WHERE id = ?', blockedRepair.id)
    : null
  check('dispatch.blocked_repair_via_dispatch', [
    ...(blockedRepair?.id ? [] : ['keine Reparatur angelegt']),
    ...(blockedRepairRow?.parent_id === 'job-blocked-parent' ? [] : [`parent=${blockedRepairRow?.parent_id}`]),
    ...(blockedRepairRow?.replaces_job_id === blockedTarget.id ? [] : [`ersetzt=${blockedRepairRow?.replaces_job_id}`]),
    ...(blockedRepairRow?.acceptance === 'Der Test ist gruen.' ? [] : [`acceptance=${blockedRepairRow?.acceptance}`]),
    ...(String(blockedRepairRow?.dedupe_key || '').startsWith('dispatch:') ? [] : [`dedupe_key=${blockedRepairRow?.dedupe_key}`]),
    ...(blockedRepairAgain === null ? [] : ['zweiter Lauf legte eine Reparatur an']),
    ...(Number(get('SELECT COUNT(*) AS n FROM jobs WHERE replaces_job_id = ?', blockedTarget.id).n) === 1 ? [] : ['mehr als eine Reparatur']),
  ])
  // Auto-Weg mit Opt-in: sofortige Reparatur ohne Freigabe-Frage.
  const { config } = await import('../lib/store.mjs')
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id)
     VALUES ('job-auto-parent', 'team-lead', 'Auto-Eltern', 'running', ?, 'session-dispatch')`,
    at,
  )
  const autoTarget = await dispatchJobs(
    { role: 'team-lead', jobId: 'job-auto-parent', sessionId: 'session-dispatch' },
    { role: 'editor', task: 'Auto-Arbeit', acceptance: 'Der Test ist gruen.' },
  )
  run(
    `UPDATE jobs SET state = 'complete', exit = 0, contract = ? WHERE id = ?`,
    JSON.stringify({
      role: 'editor', status: 'complete', summary: 'Test rot', verdict: 'block',
      findings: [{ id: 'F1', severity: 'major', problem: 'Test rot', required_correction: 'Test reparieren' }],
      evidence: [], board: { state: 'blocked', summary: 'rot', openTasks: [], knownIssues: [], checked: [], handoff: '' },
      scope: 'x', acceptance: 'Der Test ist gruen.',
    }),
    autoTarget.id,
  )
  run("UPDATE jobs SET state = 'waiting' WHERE id = 'job-auto-parent'")
  config.autoRepair = true
  try {
    const autoRepair = await queueBlockedRepairs('job-auto-parent', { source: 'test' })
    check('dispatch.blocked_repair_auto_with_optin', [
      ...(autoRepair?.id ? [] : ['keine Auto-Reparatur mit Opt-in']),
      ...(autoRepair?.replacesJobId === autoTarget.id ? [] : [`ersetzt=${autoRepair?.replacesJobId}`]),
      ...(Number(get(`SELECT COUNT(*) AS n FROM permission_requests WHERE action = 'repair' AND command LIKE ?`, `%${autoTarget.id}%`).n) === 0 ? [] : ['Auto-Weg erzeugte eine Freigabe-Anfrage']),
    ])
  } finally {
    config.autoRepair = false
  }
}

// --- 7. Null-Kind-Regel im Gate (nur echte Missionsbaeume) ----------------
addMission('mission-5', 1)
addJob('job-stage', 'orchestrator', { state: 'complete', missionId: 'mission-5', revision: 1, contract: contractFor('orchestrator') })
addJob('job-manager-empty', 'department-manager', { parent: 'job-stage', state: 'complete', missionId: 'mission-5', revision: 1, contract: contractFor('department-manager') })
{
  const tree = treeState('job-stage', 'plan')
  check('gate.manager_without_children', tree.gateFailed === 1 ? [] : [`gateFailed=${tree.gateFailed}`])
}

addJob('job-manager-with-team', 'department-manager', { parent: 'job-stage', state: 'complete', missionId: 'mission-5', revision: 1, contract: contractFor('department-manager') })
addJob('job-editor-leaf', 'editor', { parent: 'job-manager-with-team', state: 'complete', missionId: 'mission-5', revision: 1, contract: contractFor('editor') })
{
  // job-manager-empty bleibt im Baum und bleibt rot; der neue Zweig ist gruen.
  const tree = treeState('job-stage', 'plan')
  check('gate.manager_with_children', tree.gateFailed === 1 ? [] : [`gateFailed=${tree.gateFailed}`])
}

addMission('mission-6', 1)
addJob('job-stage-2', 'orchestrator', { state: 'complete', missionId: 'mission-6', revision: 1, contract: contractFor('orchestrator') })
addJob('job-editor-only', 'editor', { parent: 'job-stage-2', state: 'complete', missionId: 'mission-6', revision: 1, contract: contractFor('editor') })
{
  const tree = treeState('job-stage-2', 'plan')
  check('gate.leaf_without_children', tree.gateFailed === 0 ? [] : [`gateFailed=${tree.gateFailed}`])
}

addJob('job-stage-3', 'orchestrator', { state: 'complete', contract: contractFor('orchestrator') })
addJob('job-synthetic-manager', 'department-manager', { parent: 'job-stage-3', state: 'complete', contract: contractFor('department-manager') })
{
  const tree = treeState('job-stage-3', 'plan')
  check('gate.synthetic_fixture_unaffected', tree.gateFailed === 0 ? [] : [`gateFailed=${tree.gateFailed}`])
}

// --- P0-1: Die 90-Zeichen-Vorschau darf einen Auftrag nie ersetzen --------
// Die Status-Liste kuerzt `task` auf 90 Zeichen + Ellipse. Wer diese
// Vorschau zurueckschreibt, loescht den Rest des Auftrags. Erwartung:
// Das Backend weist exakt die Vorschau ab und laesst den Text intakt,
// ein voller Edit danach geht durch, und der Status meldet die
// Kuerzung ehrlich als Flag statt sie als Volltext zu verkaufen.
{
  const longTask = 'Pruefe die Datei ausfuehrlich und schildere jeden Fund mit Zeile und Begruendung. '.repeat(3)
  const job = await enqueue({ role: 'editor', task: longTask })
  const preview = longTask.slice(0, 90) + '…'
  let previewError = null
  try { setJobTask(job.id, preview) } catch (error) { previewError = error }
  check('task.preview_write_rejected',
    previewError?.code === 'bad_request' && previewError?.feld === 'task' ? [] : [`code=${previewError?.code} feld=${previewError?.feld}`])
  const afterPreview = get('SELECT task FROM jobs WHERE id = ?', job.id)?.task
  check('task.preview_write_left_text_intact', afterPreview === longTask ? [] : [`len=${String(afterPreview || '').length}`])
  const edited = longTask + ' Zusaetzlich: Randfall ausdruecklich nennen.'
  let editError = null
  try { setJobTask(job.id, edited) } catch (error) { editError = error }
  const afterEdit = get('SELECT task FROM jobs WHERE id = ?', job.id)?.task
  check('task.full_edit_saved', !editError && afterEdit === edited ? [] : [`err=${editError?.message || ''}`])
  const state = statusFor({ heartbeatAt: null, startedAt: null, runId: 'test', roleModes: {}, dynamicRoles: {} }, '')
  const entry = (state.jobs || []).find((candidate) => candidate.id === job.id)
  check('task.status_marks_truncated',
    entry?.taskTruncated === true && entry?.taskLength === edited.length && String(entry?.task || '').endsWith('…')
      ? [] : [`truncated=${entry?.taskTruncated} length=${entry?.taskLength}`])
}

// Job-Detail: Schritt-Zeitleiste aus Events + Diff gegen HEAD im gebundenen Arbeitsbaum.
{
  const { jobDetail } = await import('../lib/orchestrator/api/board.mjs')
  const { execFileSync } = await import('node:child_process')
  const { mkdtempSync, writeFileSync } = await import('node:fs')
  const repoDir = mkdtempSync(path.join(dir, 'diffrepo-'))
  const git = (...args) => execFileSync('git', ['-C', repoDir, ...args], { encoding: 'utf8' })
  git('init', '-q')
  git('config', 'user.email', 'test@local')
  git('config', 'user.name', 'Test')
  writeFileSync(path.join(repoDir, 'a.txt'), 'alt\n')
  git('add', '.')
  git('-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'start')
  writeFileSync(path.join(repoDir, 'a.txt'), 'neu\n')
  writeFileSync(path.join(repoDir, 'neu.txt'), 'frisch\n')
  run(
    `INSERT INTO github_repos (id, full_name, default_branch, local_path, connected_at)
     VALUES ('repo-diff-test', 'test/diffrepo', 'main', ?, ?)`,
    repoDir, at,
  )
  run(`INSERT INTO events (at, type, data) VALUES (?, 'tool.call', ?)`,
    at, JSON.stringify({ jobId: 'job-diff-1', werkzeug: 'write_file', ziel: 'a.txt', ok: true }))
  run(`INSERT INTO events (at, type, data) VALUES (?, 'tool.call', ?)`,
    at, JSON.stringify({ jobId: 'job-diff-1', werkzeug: 'shell', ziel: '', ok: true }))
  run(`INSERT INTO events (at, type, data) VALUES (?, 'tool.call', ?)`,
    at, JSON.stringify({ jobId: 'job-diff-1', werkzeug: 'list_dir', ziel: 'factory', ok: true }))
  run(`INSERT INTO events (at, type, data) VALUES (?, 'tool.call', ?)`,
    at, JSON.stringify({ jobId: 'job-diff-1', werkzeug: 'list_dir', ziel: 'factory', ok: true }))
  addJob('job-diff-1', 'editor', { state: 'complete', exit: 0 })
  run(`UPDATE jobs SET repo_id = 'repo-diff-test' WHERE id = 'job-diff-1'`)
  const detail = jobDetail('job-diff-1')
  check('detail.steps_from_events',
    Array.isArray(detail?.steps) && detail.steps.length === 3 && detail.steps[0].kind === 'Ändern' && detail.steps[0].ziel === 'a.txt' && detail.steps[1].kind === 'Shell' && detail.steps[2].kind === 'Lesen' && detail.steps[2].tool === 'list_dir' && detail.steps[2].count === 2
      ? [] : [JSON.stringify(detail?.steps || null)])
  check('detail.diff_against_head',
    detail?.diff?.stat?.includes('a.txt') && String(detail?.diff?.text || '').includes('+neu') && (detail?.diff?.untracked || []).some((n) => n.startsWith('neu.txt'))
      ? [] : [JSON.stringify(detail?.diff || null)])
  check('detail.attempts_present',
    detail?.attempts && detail.attempts.continuations === 0 && detail.attempts.replaces === null
      ? [] : [JSON.stringify(detail?.attempts || null)])
}

let failed = 0
for (const result of results) {
  if (result.ok) console.log(`PASS  ${result.name}${result.detail ? ` — ${result.detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${result.name}`)
    for (const fault of result.faults) console.log(`      ${fault}`)
  }
}
console.log(`\nJob-Vertrag: ${results.length - failed}/${results.length} PASS`)
closeDb()
// Testaufbau: Fehler absichtlich ignoriert
try { rmSync(dir, { recursive: true, force: true }) } catch {}
process.exit(failed === 0 ? 0 : 1)
