// Wiederaufnahme nach einem Neustart. Erwartungen stehen VOR dem Lauf:
// running ohne Prozess wird derselbe Job wieder eingeordnet (nicht neu
// erfunden), waiting ohne Kind ebenso, unlesbarer Zustand wird blockiert,
// hoechstens N Versuche, eine Sperre in der Datenbank, und jede Aktion ist im
// Ledger `recoveries` gezaehlt. Der letzte Fall startet einen zweiten Prozess
// auf derselben Datei: ein echter Datenbank-Neustart, kein zweiter Import.
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRunner } from './harness.mjs'
import { removeTree } from './lib/tmp-cleanup.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.restart-resume-test')
await removeTree(TMP)
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.FACTORY_WORKERS = '0'

const { ok, done } = createRunner()
const at = new Date().toISOString()

function insertJob(run, id, fields = {}) {
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, approvals, started_at, provider, model, workspace, mission_id, revision, contract, parent_id, cancel_requested, exit, error, result_preview, session_id, replaces_job_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    fields.role || 'editor',
    fields.task || `Auftrag ${id}`,
    fields.state || 'running',
    at,
    fields.approvals || '[]',
    fields.started_at || null,
    fields.provider || null,
    fields.model || null,
    fields.workspace || null,
    fields.mission_id || null,
    fields.revision ?? null,
    fields.contract || null,
    fields.parent_id || null,
    fields.cancel_requested ?? 0,
    fields.exit ?? null,
    fields.error || null,
    fields.result_preview || null,
    fields.session_id || null,
    fields.replaces_job_id || null,
  )
}

const job = (get, id) => get('SELECT * FROM jobs WHERE id = ?', id)
const ledger = (all, id, action) => all(
  'SELECT * FROM recoveries WHERE kind = ? AND ref_id = ? AND action LIKE ?',
  'restart_resume', id, action,
)

try {
  const { all, get, run } = await import('../lib/db.mjs')
  const { acquireResumeLock, releaseResumeLock, resumeAfterRestart } = await import('../lib/orchestrator/restart.mjs')

  // 1. Abbruch zwischen Setup und Exchange: geclaimt, kein Provider-Aufruf.
  insertJob(run, 'job-setup', { task: 'Setup-Phase', approvals: '["edit"]' })
  const first = await resumeAfterRestart({ owner: 'test-setup' })
  const setup = job(get, 'job-setup')
  ok(
    'resume.setup_phase',
    setup?.state === 'queued' && setup?.id === 'job-setup' && setup?.approvals === '["edit"]' && setup?.workspace === null,
    JSON.stringify({ state: setup?.state, approvals: setup?.approvals, resumed: first.resumed.length }),
  )
  ok('resume.setup_ledger', ledger(all, 'job-setup', 'resume:setup').length === 1, `${ledger(all, 'job-setup', 'resume:setup').length} Zeilen`)
  ok('resume.setup_attempt', first.resumed.some((entry) => entry.jobId === 'job-setup' && entry.attempt === 1))

  // 2. Abbruch mitten im Exchange: Startzeit gesetzt. Derselbe Job, kein zweiter.
  insertJob(run, 'job-exchange', { task: 'Exchange-Phase', started_at: at, provider: 'nvidia', model: 'x' })
  const second = await resumeAfterRestart({ owner: 'test-exchange' })
  ok(
    'resume.exchange_phase',
    job(get, 'job-exchange')?.state === 'queued' && ledger(all, 'job-exchange', 'resume:exchange').length === 1,
    JSON.stringify({ state: job(get, 'job-exchange')?.state, count: second.resumed.length }),
  )
  ok(
    'resume.single_intent',
    Number(get(`SELECT COUNT(*) AS n FROM jobs WHERE task = 'Exchange-Phase'`)?.n || 0) === 1,
    'kein zweiter Job derselben Absicht',
  )

  // 3. Waiting ohne lebendes Kind wird fortgesetzt, die Wartemarke bleibt.
  insertJob(run, 'job-wait-ok', { state: 'waiting', task: 'Warten ohne Kind' })
  run('INSERT INTO job_waits(job_id, rounds, waiting_at, updated_at) VALUES (?, 2, ?, ?)', 'job-wait-ok', at, at)
  await resumeAfterRestart({ owner: 'test-wait-ok' })
  ok(
    'resume.waiting_requeued',
    job(get, 'job-wait-ok')?.state === 'queued' && Boolean(get('SELECT job_id FROM job_waits WHERE job_id = ?', 'job-wait-ok')),
    JSON.stringify({ state: job(get, 'job-wait-ok')?.state, wait: Boolean(get('SELECT job_id FROM job_waits WHERE job_id = ?', 'job-wait-ok')) }),
  )

  // 4. Waiting ohne Wartemarke ist nicht deutbar: blocken, nicht raten.
  insertJob(run, 'job-wait-broken', { state: 'waiting', task: 'Warten ohne Marke' })
  await resumeAfterRestart({ owner: 'test-wait-broken' })
  const broken = job(get, 'job-wait-broken')
  ok(
    'resume.waiting_without_row_blocked',
    broken?.state === 'blocked' && Number(broken?.exit) === 92 && /waiting_without_wait_row/.test(String(broken?.error)),
    `${broken?.state}/${broken?.exit}/${String(broken?.error).slice(0, 60)}`,
  )

  // 5. Limit: drei Wiederaufnahmen im Ledger, der vierte Versuch blockt.
  insertJob(run, 'job-limit', { task: 'Limit' })
  for (let index = 0; index < 3; index += 1) {
    run(
      'INSERT INTO recoveries(id, kind, ref_id, cause, action, result, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      `recovery-limit-${index}`, 'restart_resume', 'job-limit', 'Neustart', 'resume:setup', `Versuch ${index + 1}`, at,
    )
  }
  await resumeAfterRestart({ owner: 'test-limit' })
  const limited = job(get, 'job-limit')
  ok(
    'resume.limit_blocked',
    limited?.state === 'blocked' && Number(limited?.exit) === 92 && /resume_limit_reached/.test(String(limited?.error)),
    `${limited?.state}/${limited?.exit}/${String(limited?.error).slice(0, 60)}`,
  )

  // 6. Fail-closed: kaputte Freigaben, fehlender Workspace, alte Revision.
  insertJob(run, 'job-approvals', { task: 'Kaputte Freigaben', approvals: '{"nicht":"array"' })
  insertJob(run, 'job-workspace', { task: 'Fehlender Workspace', workspace: 'gibt-es-nicht' })
  run(
    `INSERT INTO missions(id, session_id, goal, state, stage, stage_index, revision, created_at, updated_at)
     VALUES ('mission-rev', 'session-x', 'Revision', 'running', 'plan', 0, 2, ?, ?)`,
    at, at,
  )
  insertJob(run, 'job-revision', { task: 'Alte Revision', mission_id: 'mission-rev', revision: 1 })
  await resumeAfterRestart({ owner: 'test-fail-closed' })
  ok('resume.approvals_unreadable', /approvals_unreadable/.test(String(job(get, 'job-approvals')?.error)), String(job(get, 'job-approvals')?.error))
  ok('resume.workspace_missing', /workspace_missing/.test(String(job(get, 'job-workspace')?.error)), String(job(get, 'job-workspace')?.error))
  ok('resume.stale_revision', /stale_revision/.test(String(job(get, 'job-revision')?.error)), String(job(get, 'job-revision')?.error))

  // 7. Mission: eine Stufe ohne Job ist nicht deutbar, die Mission blockt.
  run(
    `INSERT INTO missions(id, session_id, goal, state, stage, stage_index, revision, created_at, updated_at)
     VALUES ('mission-stage', 'session-x', 'Stufe ohne Job', 'running', 'plan', 0, 1, ?, ?)`,
    at, at,
  )
  run(
    `INSERT INTO mission_stages(mission_id, stage, state, job_id, updated_at)
     VALUES ('mission-stage', 'plan', 'starting', NULL, ?)`,
    at,
  )
  await resumeAfterRestart({ owner: 'test-mission' })
  const mission = get('SELECT state FROM missions WHERE id = ?', 'mission-stage')
  const missionStage = get(`SELECT state, error FROM mission_stages WHERE mission_id = 'mission-stage' AND stage = 'plan'`)
  ok(
    'resume.mission_stage_without_job',
    mission?.state === 'blocked' && missionStage?.state === 'blocked' && /stage_without_job/.test(String(missionStage?.error)),
    `${mission?.state}/${missionStage?.state}/${String(missionStage?.error).slice(0, 60)}`,
  )

  // 8. Sperre: ein zweiter Lauf wird abgewiesen, ohne etwas zu veraendern.
  insertJob(run, 'job-lock', { task: 'Sperre' })
  ok('resume.lock_acquired', acquireResumeLock('halter-a') === 'halter-a')
  const lockedRun = await resumeAfterRestart({ owner: 'halter-b' })
  ok(
    'resume.lock_blocks_second_run',
    lockedRun.locked === true && job(get, 'job-lock')?.state === 'running' && ledger(all, 'job-lock', 'resume%').length === 0,
    JSON.stringify({ locked: lockedRun.locked, state: job(get, 'job-lock')?.state }),
  )
  ok('resume.lock_released_only_by_owner', releaseResumeLock('halter-b') === false && releaseResumeLock('halter-a') === true)
  const afterRelease = await resumeAfterRestart({ owner: 'halter-b' })
  ok(
    'resume.lock_then_resume',
    afterRelease.locked === false && job(get, 'job-lock')?.state === 'queued',
    JSON.stringify({ locked: afterRelease.locked, state: job(get, 'job-lock')?.state }),
  )

  // 9. Datenbank-Neustart: ein eigener Prozess oeffnet dieselbe Datei.
  insertJob(run, 'job-db-restart', { task: 'Datenbank-Neustart' })
  const script = path.join(TMP, 'restart-child.mjs')
  await writeFile(script, [
    `const { resumeAfterRestart } = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'factory/lib/orchestrator/restart.mjs')).href)})`,
    `const out = await resumeAfterRestart({ owner: 'child-process' })`,
    'process.stdout.write(JSON.stringify({ locked: out.locked, resumed: out.resumed.length }))',
  ].join('\n'), 'utf8')
  const child = spawnSync(process.execPath, [script], {
    cwd: ROOT,
    env: { ...process.env, FACTORY_DATA_DIR: TMP, FACTORY_DB: path.join(TMP, 'factory.db'), FACTORY_WORKERS: '0' },
    encoding: 'utf8',
    timeout: 60000,
  })
  const childOut = String(child.stdout || '').trim()
  ok(
    'resume.after_db_restart',
    child.status === 0 && /"locked":false/.test(childOut) && job(get, 'job-db-restart')?.state === 'queued',
    `exit=${child.status} out=${childOut.slice(0, 120)}${child.stderr ? ` err=${String(child.stderr).slice(0, 120)}` : ''}`,
  )

  // 10. Das Ledger zaehlt die Wiederaufnahmen, nicht nur das Log.
  const counted = Number(get('SELECT COUNT(*) AS n FROM recoveries WHERE kind = ?', 'restart_resume')?.n || 0)
  const resumed = all(`SELECT ref_id FROM recoveries WHERE kind = 'restart_resume' AND action LIKE 'resume%'`)
  ok(
    'resume.ledger_rows',
    counted >= resumed.length && counted > 0,
    `${counted} Ledger-Zeilen, ${resumed.length} Wiederaufnahmen`,
  )

  // 11. Autonome Fortsetzung offener 96-Bloecke (Respawn-Kette).
  const storeMod = await import('../lib/store.mjs')
  const prevAutoRepair = storeMod.config.autoRepair
  storeMod.config.autoRepair = true
  try {
    const { queueOpenContinuation, sweepOpenContinuations } = await import('../lib/self-repair.mjs')
    insertJob(run, 'job-open-1', { role: 'editor', state: 'blocked', exit: 96, approvals: '["edit"]', mission_id: 'm-open', result_preview: 'Befund steht, Patch fehlt.', task: 'Fix ms#284' })
    const created = await queueOpenContinuation('job-open-1')
    const contId = created?.id || created?.job?.id || null
    const contRow = contId ? job(get, contId) : null
    ok(
      'continuation.spawned',
      Boolean(contId) && contRow?.replaces_job_id === 'job-open-1' && !contRow?.parent_id,
      contId || 'none',
    )
    const again = await queueOpenContinuation('job-open-1')
    ok('continuation.deduped', again?.deduped === true && again?.id === contId, again?.id || 'none')
    insertJob(run, 'job-open-2', { state: 'blocked', exit: 96, replaces_job_id: 'job-open-1', approvals: '["edit"]' })
    insertJob(run, 'job-open-3', { state: 'blocked', exit: 96, replaces_job_id: 'job-open-2', approvals: '["edit"]' })
    insertJob(run, 'job-open-4', { state: 'blocked', exit: 96, replaces_job_id: 'job-open-3', approvals: '["edit"]' })
    const limited = await queueOpenContinuation('job-open-4')
    ok('continuation.depth_limit', limited === null, String(limited?.id || 'null'))
    insertJob(run, 'job-open-5', { state: 'blocked', exit: 96, approvals: '["edit"]' })
    const swept = await sweepOpenContinuations({ limit: 10 })
    const sweptRow = get(`SELECT id FROM jobs WHERE replaces_job_id = 'job-open-5'`)
    ok('continuation.sweep_spawns', swept.queued >= 1 && Boolean(sweptRow), `queued=${swept.queued} row=${sweptRow?.id || 'none'}`)
    // Verhungern darf der Sweep nicht: drei aeltere, nicht spawnbare Jobs
    // (cancel_requested) vor einem spawnbaren duerfen ihn nicht aussperren,
    // auch nicht bei limit=1. Frueher schnitt der Sweep die Kandidatenliste
    // vor jeder Entscheidung auf limit ab — dieselben drei Pending-Jobs
    // verbrauchten jeden Durchlauf, neuere offene Arbeit kam nie dran.
    run(`UPDATE jobs SET state = 'complete', exit = 0 WHERE id IN ('job-open-1','job-open-2','job-open-3','job-open-4','job-open-5')`)
    insertJob(run, 'job-starve-1', { state: 'blocked', exit: 96, cancel_requested: 1, approvals: '["edit"]' })
    insertJob(run, 'job-starve-2', { state: 'blocked', exit: 96, cancel_requested: 1, approvals: '["edit"]' })
    insertJob(run, 'job-starve-3', { state: 'blocked', exit: 96, cancel_requested: 1, approvals: '["edit"]' })
    insertJob(run, 'job-starve-9', { state: 'blocked', exit: 96, approvals: '["edit"]', task: 'Spawnbar nach den Cancel-Jobs' })
    const sweptStarved = await sweepOpenContinuations({ limit: 1 })
    const starvedRow = get(`SELECT id FROM jobs WHERE replaces_job_id = 'job-starve-9'`)
    ok('continuation.sweep_no_starvation', sweptStarved.queued >= 1 && Boolean(starvedRow),
      `queued=${sweptStarved.queued} row=${starvedRow?.id || 'none'}`)
    // Erledigt ist erledigt: Hat ein Vorgaenger eine abgeschlossene
    // Fortsetzung, spawnt der Sweep nicht immer wieder neu. Sonst dreht
    // sich die Kette endlos, weil der Vorgaenger fuer immer blocked/96
    // bleibt, obwohl seine Arbeit laengst fertig ist.
    insertJob(run, 'job-done-chain-1', { state: 'blocked', exit: 96, approvals: '["edit"]' })
    insertJob(run, 'job-done-chain-2', { state: 'complete', exit: 0, replaces_job_id: 'job-done-chain-1', approvals: '["edit"]' })
    const resolved = await queueOpenContinuation('job-done-chain-1')
    ok('continuation.completed_successor_resolves', resolved === null, String(resolved?.id || 'null'))
    // Sweep-Takt: Dieselbe ausstehende Freigabe traegt nur einmal je
    // Prozess einen Trace, nicht alle 30 s einen neuen (live gesehen:
    // Phantom-Zeilen in der Debug-Uebersicht).
    const { bus } = await import('../lib/trace.mjs')
    const pendingSeen = []
    const onEv = (e) => { if (e?.type === 'continuation.approval_pending' && (e?.data?.jobId || e?.jobId) === 'job-pending-trace-1') pendingSeen.push(e) }
    bus.on('event', onEv)
    storeMod.config.autoRepair = false
    insertJob(run, 'job-pending-trace-1', { state: 'blocked', exit: 96, approvals: '[]' })
    const pendingRow = job(get, 'job-pending-trace-1')
    const pendingFirst = await queueOpenContinuation('job-pending-trace-1')
    await queueOpenContinuation('job-pending-trace-1')
    bus.off('event', onEv)
    storeMod.config.autoRepair = true
    ok('continuation.approval_pending_once', pendingSeen.length === 1, `seen=${pendingSeen.length} row=${pendingRow?.state}/${pendingRow?.exit} first=${pendingFirst?.id || 'null'}`)
    insertJob(run, 'job-done-1', { state: 'complete', exit: 0 })
    const none = await queueOpenContinuation('job-done-1')
    ok('continuation.ignores_terminal_done', none === null, String(none?.id || 'null'))
    // Vertragsfehler (95) mit benanntem contract_error setzt fort;
    // ein Koerperfehler (97) ohne Contract-Befund bleibt unangetastet.
    insertJob(run, 'job-fail-95', { state: 'complete_with_errors', exit: 95, error: 'x', approvals: '["edit"]', task: 'Fix mit Patch', result_preview: 'Patch geschrieben, Contract kaputt.' })
    run(`UPDATE jobs SET contract_error = ? WHERE id = 'job-fail-95'`, 'Bad escaped character in CONTRACT')
    const cont95 = await queueOpenContinuation('job-fail-95')
    ok('continuation.contract95_spawned', Boolean(cont95?.id), cont95?.id || 'none')
    // complete_with_errors/96 ist offene Arbeit wie blocked/96 (Exit 96
    // ist per Vertrag "offen, nicht gescheitert"): Die Fortsetzung muss
    // auch sie aufgreifen, sonst stirbt der Patch-Plan im Board.
    insertJob(run, 'job-cwe96-1', { state: 'complete_with_errors', exit: 96, approvals: '["edit"]', contract: '{"summary":"Patch fehlt.","board":{"openTasks":["src/index.ts Regex aendern"]}}' })
    const cwe = await queueOpenContinuation('job-cwe96-1')
    ok('continuation.complete_with_errors96_spawned', Boolean(cwe?.id), cwe?.id || 'none')
    insertJob(run, 'job-fail-97', { state: 'failed', exit: 97, approvals: '["edit"]' })
    const none97 = await queueOpenContinuation('job-fail-97')
    ok('continuation.ignores_body_error', none97 === null, String(none97?.id || 'null'))
    // Gescheiterter Nachfolger (Provider down, Exit 3): Der Vorgaenger
    // bleibt blocked/96 mit Tiefe 0, kein aktiver und kein erfolgreicher
    // Nachfolger — ohne die Zaehlung der Fehlversuche spawnt der Sweep
    // alle 30 s einen neuen Geschwister-Job, endlos. Nach drei
    // Fehlversuchen muss Schluss sein.
    insertJob(run, 'job-loop-1', { state: 'blocked', exit: 96, approvals: '["edit"]', task: 'Loop-Probe' })
    let loopSpawned = 0
    for (let round = 0; round < 6; round += 1) {
      const createdLoop = await queueOpenContinuation('job-loop-1')
      if (!createdLoop?.id || createdLoop.deduped) break
      loopSpawned += 1
      run(`UPDATE jobs SET state = 'failed', exit = 3, error = 'provider down' WHERE id = ?`, createdLoop.id)
    }
    const loopSiblings = Number(get(`SELECT COUNT(*) AS n FROM jobs WHERE replaces_job_id = 'job-loop-1'`)?.n || 0)
    ok('continuation.failed_successor_capped', loopSpawned === 3 && loopSiblings === 3, `spawned=${loopSpawned} siblings=${loopSiblings}`)
  } finally {
    storeMod.config.autoRepair = prevAutoRepair
  }
} catch (error) {
  ok('resume.crash', false, String(error?.stack || error).slice(0, 400))
}

process.exit(done('restart-resume') ? 0 : 1)
