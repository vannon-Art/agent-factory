// Der Kanal, der den 1h-Run stumm gemacht hat: eine Nachricht muss einen
// wartenden Manager erreichen, ein Abbruch muss kaskadieren, und eine
// blockierte Mission muss unter neuem Scope fortsetzbar sein. Ohne diesen Test
// haengt die teuerste neue Zeile allein an einer manuellen Probe.
import path from 'node:path'
import { mkdir } from 'node:fs/promises'
import { removeTree } from './lib/tmp-cleanup.mjs'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.idle-channel-test')
await removeTree(TMP)
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.FACTORY_WORKERS = '0'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}
const rejects = async (name, fn, needle) => {
  try {
    await fn()
    ok(name, false, 'kein Fehler')
  } catch (error) {
    ok(name, String(error.message).includes(needle), error.message)
  }
}

try {
  const { init, shutdown, messageJob, cancelJob, wakesManager, inboxRows, inboxNote } = await import('../lib/orchestrator.mjs')
  await init()
  const { createSession } = await import('../lib/session-repo.mjs')
  const { startMission, updateMissionScope, resumeMission, reportProgress, advanceMissions, getMission } = await import('../lib/mission.mjs')
  const { all, get, run } = await import('../lib/db.mjs')

  const session = createSession({ name: 'Idle-Kanal', project: 'factory' })
  const at = new Date().toISOString()
  const insertJob = (id, role, state, parentId = null) => run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id, parent_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    id, role, `Kanal-Test ${id}`, state, at, session.id, parentId,
  )

  // 1. Wartender Manager ohne Kinder: Nachricht weckt ihn.
  insertJob('job-wait', 'orchestrator', 'waiting')
  run('INSERT INTO job_waits(job_id, rounds, waiting_at, updated_at) VALUES (?, 1, ?, ?)', 'job-wait', at, at)
  const woken = await messageJob('job-wait', { body: 'Nur den Kanal bauen.' })
  ok('channel.wake', woken.woken === true && get('SELECT state FROM jobs WHERE id = ?', 'job-wait').state === 'queued', JSON.stringify(woken))
  const stored = get(`SELECT COUNT(*) AS n FROM job_inbox WHERE job_id = ? AND consumed_at IS NULL`, 'job-wait')
  ok('channel.stored', Number(stored.n) === 1, String(stored.n))

  // 2. Wartender Manager mit aktivem Kind: Nachricht haelt, kein Wake.
  insertJob('job-wait2', 'orchestrator', 'waiting')
  run('INSERT INTO job_waits(job_id, rounds, waiting_at, updated_at) VALUES (?, 1, ?, ?)', 'job-wait2', at, at)
  insertJob('job-child2', 'department-manager', 'running', 'job-wait2')
  insertJob('job-grandchild2', 'team-lead', 'queued', 'job-child2')
  const held = await messageJob('job-wait2', { body: 'Scope enger.' })
  ok(
    'channel.hold_with_active_child',
    held.woken === false && get('SELECT state FROM jobs WHERE id = ?', 'job-wait2').state === 'waiting',
    JSON.stringify(held),
  )
  ok(
    'channel.hold_stored',
    Number(get(`SELECT COUNT(*) AS n FROM job_inbox WHERE job_id = ? AND consumed_at IS NULL`, 'job-wait2').n) === 1,
  )

  // 3. Abbruch kaskadiert: laufendes Kind bekommt Flag, wartendes wird terminal.
  const cancelled = await cancelJob('job-wait2', { reason: 'Kanal-Test' })
  ok('cancel.parent', cancelled.state === 'cancelled' && cancelled.exit === 98, `${cancelled.state}/${cancelled.exit}`)
  const child = get('SELECT state, cancel_requested FROM jobs WHERE id = ?', 'job-child2')
  ok('cancel.running_child_flag', Number(child.cancel_requested) === 1, JSON.stringify(child))
  const grandchild = get('SELECT state FROM jobs WHERE id = ?', 'job-grandchild2')
  ok('cancel.queued_child', grandchild.state === 'cancelled', String(grandchild.state))

  // 4. Genau einmal zugestellt: was die Assembly liest, sperrt der Schritt-Hook.
  insertJob('job-dup', 'orchestrator', 'waiting')
  run('INSERT INTO job_waits(job_id, rounds, waiting_at, updated_at) VALUES (?, 1, ?, ?)', 'job-dup', at, at)
  await messageJob('job-dup', { body: 'genau einmal' })
  const pending = inboxRows('job-dup')
  const deliveredByAssembly = new Set(pending.map((row) => row.id))
  const secondDelivery = inboxNote('job-dup', deliveredByAssembly)
  ok('inbox.single_delivery', pending.length === 1 && secondDelivery === null, `${pending.length} offen, hook=${secondDelivery === null ? 'null' : 'Text'}`)
  const laterDelivery = inboxNote('job-dup')
  ok('inbox.later_delivery', Boolean(laterDelivery) && laterDelivery.includes('genau einmal'))
  ok('inbox.consumed', inboxRows('job-dup').length === 0)

  // 4b. Ein abgebrochener Manager darf keine neuen Kinder mehr erzeugen: sonst
  //     ueberlebt alte Arbeit den Scope-Wechsel.
  insertJob('job-cancelled-parent', 'team-lead', 'running')
  run(`UPDATE jobs SET cancel_requested = 1 WHERE id = 'job-cancelled-parent'`)
  const { dispatchJobs } = await import('../lib/dispatch.mjs')
  await rejects('cancel.no_dispatch_after_cancel', () => dispatchJobs(
    { jobId: 'job-cancelled-parent', sessionId: session.id, role: 'team-lead' },
    { jobs: [{ role: 'editor', task: 'darf nicht entstehen', acceptance: 'Kein Kind nach Abbruch.' }] },
  ), 'abgebrochen')
  ok(
    'cancel.no_orphan_child',
    Number(get(`SELECT COUNT(*) AS n FROM jobs WHERE parent_id = 'job-cancelled-parent'`).n) === 0,
  )

  // 5. Terminaler Job nimmt keine Nachricht mehr an.
  await rejects('channel.terminal_rejected', () => messageJob('job-wait2', { body: 'zu spaet' }), 'terminal')

  // 4b. Adressierung: Mensch weckt, Agent nur wenn adressiert.
  const { boardPostIn } = await import('../lib/board-repo.mjs')
  const childThread = await boardPostIn(
    { author: 'team-lead', role: 'team-lead', title: 'Kind-Thread', body: 'Arbeit laeuft', mentions: [] },
    async () => null,
  )
  ok(
    'wake.human_in_child_thread',
    wakesManager({ type: 'board.comment', data: JSON.stringify({ threadId: childThread.id, author: 'agent' }) }) === true,
  )
  ok(
    'wake.agent_self_talk_ignored',
    wakesManager({ type: 'board.comment', data: JSON.stringify({ threadId: childThread.id, author: 'team-lead', automatisch: true }) }) === false,
  )
  const addressedThread = await boardPostIn(
    { author: 'team-lead', role: 'team-lead', title: 'Adressiert', body: 'brauche Entscheidung', mentions: ['orchestrator'] },
    async () => null,
  )
  ok(
    'wake.agent_when_addressed',
    wakesManager({ type: 'board.comment', data: JSON.stringify({ threadId: addressedThread.id, author: 'team-lead' }) }) === true,
  )
  ok(
    'wake.delivered_role',
    wakesManager({ type: 'board.delivered', data: JSON.stringify({ role: 'orchestrator' }) }) === true,
  )

  // 5. Scope-Revision einer laufenden Mission: Revision, Bericht, Inbox.
  const started = await startMission({ goal: 'Scope-Revision pruefen', sessionId: session.id })
  const missionId = started.mission.id
  const revised = await updateMissionScope(missionId, {
    scope: 'Nur den Idle-Kanal',
    acceptance: 'Nachricht erreicht den wartenden Job',
    note: 'bitte enger schneiden',
  })
  ok('scope.revision', revised.revision === 2 && revised.scope === 'Nur den Idle-Kanal', `rev=${revised.revision}`)
  ok(
    'scope.report',
    revised.reports.some((report) => String(report.body).includes('enger schneiden')),
    String(revised.reports.length),
  )
  // Eine Nachricht waere keine Umsteuerung: die Stufe unter der alten Revision
  // wird abgebrochen und neu eingeordnet.
  ok(
    'scope.umgesteuert',
    get('SELECT state FROM jobs WHERE id = ?', started.job.id).state === 'cancelled' && revised.replanPending === true,
    `${get('SELECT state FROM jobs WHERE id = ?', started.job.id).state}/pending=${revised.replanPending}`,
  )

  // 6. Bericht ohne Mission: ein Thread pro Rolle, nicht pro Bericht.
  insertJob('job-plain', 'team-lead', 'running')
  await reportProgress({ role: 'team-lead', jobId: 'job-plain' }, { body: 'erster Zwischenstand' })
  await reportProgress({ role: 'team-lead', jobId: 'job-plain' }, { body: 'zweiter Zwischenstand' })
  const threads = all(`SELECT id FROM threads WHERE title = 'Zwischenbericht team-lead'`)
  const comments = threads.length
    ? Number(get(`SELECT COUNT(*) AS n FROM comments WHERE thread_id = ?`, threads[0].id).n)
    : 0
  ok('report.thread_reuse', threads.length === 1 && comments === 2, `${threads.length} Thread(s)/${comments} Kommentar(e)`)

  // 8. Scope-Aenderung steuert um: alte Arbeit wird verworfen, die Stufe unter
  //    der neuen Revision neu eingeordnet — nicht nur eine Nachricht.
  const replanRun = await startMission({ goal: 'Scope-Replan', sessionId: session.id })
  const replanId = replanRun.mission.id
  const oldStageJob = replanRun.job.id
  insertJob('scope-child-running', 'team-lead', 'running', oldStageJob)
  insertJob('scope-child-waiting', 'team-lead', 'waiting', oldStageJob)
  const revisedRun = await updateMissionScope(replanId, {
    scope: 'Nur noch der Kanal',
    acceptance: 'Nachricht erreicht den wartenden Job',
    note: 'alter Plan ist hinfaellig',
  })
  ok('replan.revision', revisedRun.revision === 2, `rev=${revisedRun.revision}`)
  ok('replan.pending', revisedRun.replanPending === true && revisedRun.state === 'running', `${revisedRun.state}/pending=${revisedRun.replanPending}`)
  ok('replan.stage_cancelled', get('SELECT state FROM jobs WHERE id = ?', oldStageJob).state === 'cancelled')
  const oldRunningChild = get('SELECT state, cancel_requested FROM jobs WHERE id = ?', 'scope-child-running')
  ok('replan.running_child_flagged', Number(oldRunningChild.cancel_requested) === 1, JSON.stringify(oldRunningChild))
  ok('replan.waiting_child_cancelled', get('SELECT state FROM jobs WHERE id = ?', 'scope-child-waiting').state === 'cancelled')
  // Die Neuplanung greift, sobald der alte Stufenjob terminal ist.
  await advanceMissions()
  const planned = getMission(replanId)
  ok(
    'replan.enqueued',
    planned.replanPending === false && planned.stages[0].jobId && planned.stages[0].jobId !== oldStageJob,
    `${planned.stages[0].jobId}/${oldStageJob}`,
  )
  const newStageTask = String(get('SELECT task FROM jobs WHERE id = ?', planned.stages[0].jobId)?.task || '')
  ok('replan.prompt_new_revision', newStageTask.includes('SCOPE (Revision 2)'), 'Revision 2 im Prompt')
  ok(
    'replan.prompt_new_scope',
    newStageTask.includes('Nur noch der Kanal') && newStageTask.includes('Nachricht erreicht den wartenden Job'),
    'neuer Scope und Abnahme stehen im Prompt',
  )

  // 8b. Laufender Stufenjob: die Neuplanung wartet auf sein Ende, statt einen
  //     zweiten Orchestrator-Job parallel zu starten.
  const waitRun = await startMission({ goal: 'Wartepfad', sessionId: session.id })
  const waitId = waitRun.mission.id
  run(`UPDATE jobs SET state = 'running' WHERE id = ?`, waitRun.job.id)
  const waitRevised = await updateMissionScope(waitId, { note: 'warte auf Abbruch' })
  ok(
    'replan.waits_for_running_stage',
    waitRevised.replanPending === true &&
      Number(get('SELECT cancel_requested FROM jobs WHERE id = ?', waitRun.job.id).cancel_requested) === 1,
    `pending=${waitRevised.replanPending}`,
  )
  await advanceMissions()
  const stillWaiting = getMission(waitId)
  ok(
    'replan.no_parallel_stage',
    stillWaiting.replanPending === true && stillWaiting.stages[0].jobId === waitRun.job.id,
    `${stillWaiting.stages[0].jobId}`,
  )
  run(`UPDATE jobs SET state = 'cancelled', exit = 98 WHERE id = ?`, waitRun.job.id)
  await advanceMissions()
  const waitDone = getMission(waitId)
  ok(
    'replan.after_stage_end',
    waitDone.replanPending === false && waitDone.stages[0].jobId !== waitRun.job.id,
    `${waitDone.stages[0].jobId}`,
  )

  // 8c. Zweiter PATCH waehrend die Neuplanung aussteht: Revision zaehlt weiter,
  //     es bleibt bei genau einer ausstehenden Neuplanung.
  const twiceRun = await startMission({ goal: 'Zweimal', sessionId: session.id })
  const twiceId = twiceRun.mission.id
  run(`UPDATE jobs SET state = 'running' WHERE id = ?`, twiceRun.job.id)
  await updateMissionScope(twiceId, { note: 'erstes' })
  const secondPatch = await updateMissionScope(twiceId, { note: 'zweites' })
  ok('replan.double_patch_revision', secondPatch.revision === 3, `rev=${secondPatch.revision}`)
  ok('replan.double_patch_single_pending', secondPatch.replanPending === true)

  // 8d. Der Index ist keine Adresse mehr: eine verdrehte stage_index-Zahl bei
  //     gueltiger persistierter Stufe darf die Neuplanung nicht mehr blocken.
  //     (Vorher war genau das ein Block — der Index hat adressiert.)
  run(`UPDATE jobs SET state = 'cancelled', exit = 98 WHERE id = ?`, twiceRun.job.id)
  run(`UPDATE missions SET replan_pending = 1, stage_index = 99 WHERE id = ?`, twiceId)
  await advanceMissions()
  const staleIndex = getMission(twiceId)
  const staleStage = get('SELECT * FROM mission_stages WHERE mission_id = ? AND stage = ?', twiceId, staleIndex.stage)
  ok(
    'replan.stale_index_ignored',
    staleIndex.state === 'running' && staleIndex.replanPending === false &&
      Boolean(staleStage?.job_id) && staleStage.job_id !== twiceRun.job.id,
    `${staleIndex.state}/pending=${staleIndex.replanPending}/neu=${String(staleStage?.job_id || '').slice(-6)}`,
  )

  // 9. Dieselbe Umsteuerung aus einem blockierten Zustand: sofort, ohne Warten.
  const blockedRun = await startMission({ goal: 'Blockiert', sessionId: session.id })
  const blockedId = blockedRun.mission.id
  run(`UPDATE jobs SET state = 'blocked', exit = 3 WHERE id = ?`, blockedRun.job.id)
  run(`UPDATE missions SET state = 'blocked' WHERE id = ?`, blockedId)
  const revived = await updateMissionScope(blockedId, { scope: 'enger', note: 'aus blocked heraus' })
  ok(
    'replan.from_blocked',
    revived.state === 'running' && revived.replanPending === false && revived.revision === 2,
    `${revived.state}/rev=${revived.revision}`,
  )
  ok(
    'replan.from_blocked_job',
    Boolean(revived.stages[0].jobId) && revived.stages[0].jobId !== blockedRun.job.id,
    String(revived.stages[0].jobId),
  )

  // 10. Aus blocked mit noch lebendem Stufenjob: derselbe Weg, kein Sonderfall.
  const blockedLive = await startMission({ goal: 'Blockiert mit lebendem Job', sessionId: session.id })
  const blockedLiveId = blockedLive.mission.id
  run(`UPDATE missions SET state = 'blocked' WHERE id = ?`, blockedLiveId)
  const revivedLive = await updateMissionScope(blockedLiveId, { note: 'aus blocked, Job lebt noch' })
  ok(
    'replan.blocked_live_state',
    revivedLive.state === 'running' && revivedLive.replanPending === true,
    `${revivedLive.state}/pending=${revivedLive.replanPending}`,
  )
  ok(
    'replan.blocked_live_cancelled',
    get('SELECT state FROM jobs WHERE id = ?', blockedLive.job.id).state === 'cancelled',
  )
  await advanceMissions()
  const revivedLiveDone = getMission(blockedLiveId)
  ok(
    'replan.blocked_live_enqueued',
    revivedLiveDone.replanPending === false && revivedLiveDone.stages[0].jobId !== blockedLive.job.id,
    String(revivedLiveDone.stages[0].jobId),
  )

  // 11. Resume verlangt einen terminalen Stufenjob.
  const resumeRun = await startMission({ goal: 'Resume-Guard', sessionId: session.id })
  const resumeId = resumeRun.mission.id
  run(`UPDATE missions SET state = 'blocked' WHERE id = ?`, resumeId)
  await rejects('resume.refuses_live_stage', () => resumeMission(resumeId, { note: 'zu frueh' }), 'erst abbrechen')
  run(`UPDATE jobs SET state = 'blocked', exit = 3 WHERE id = ?`, resumeRun.job.id)
  const resumed = await resumeMission(resumeId, { note: 'weiter mit dem neuen Scope' })
  ok(
    'resume.running',
    resumed.mission.state === 'running' && resumed.mission.stage === 'plan',
    `${resumed.mission.state}/${resumed.mission.stage}`,
  )
  ok('resume.job', resumed.job.role === 'orchestrator' && resumed.mission.stages[0].jobId === resumed.job.id)
  // Ein Besitzer fuer das Flag: wer die Stufe einordnet, loescht es.
  ok('resume.clears_replan', resumed.mission.replanPending === false)

  await shutdown()
} catch (error) {
  failed += 1
  console.error('FAIL  idle-channel.abort —', error.message)
  console.error(error.stack?.split('\n').slice(0, 6).join('\n'))
}

await removeTree(TMP)
console.log(failed === 0 ? '\nIdle-Kanal-Pruefungen gruen' : `\n${failed} Idle-Kanal-Pruefung(en) rot`)
process.exitCode = failed ? 1 : 0
