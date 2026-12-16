// Hierarchie-Beweis: Der Orchestrator delegiert an Abteilungsmanager, diese an
// Teamleads, Teamleads an Entwickler/QA. Keine Rolle darf Ebenen ueberspringen.
import path from 'node:path'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.hierarchy-test')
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
const rejects = async (name, fn, needle) => {
  try {
    await fn()
    ok(name, false, 'kein Fehler')
  } catch (error) {
    ok(name, String(error.message).includes(needle), error.message)
  }
}

try {
  const { init, shutdown } = await import('../lib/orchestrator.mjs')
  await init()
  const { createSession } = await import('../lib/session-repo.mjs')
  const { execTool, toolDefsFor, HIERARCHY } = await import('../lib/tools.mjs')
  const { all, get, run, withWorkspace } = await import('../lib/db.mjs')

  ok('hierarchy.roles', ['orchestrator', 'department-manager', 'team-lead'].every((r) => (HIERARCHY[r] || []).length), JSON.stringify(HIERARCHY))
  ok('hierarchy.tool_orchestrator', toolDefsFor('orchestrator').some((t) => t.function.name === 'dispatch_job'))
  ok('hierarchy.tool_batch', toolDefsFor('orchestrator').some((t) => t.function.name === 'dispatch_jobs'))
  ok('hierarchy.tool_managers', ['department-manager', 'team-lead'].every((role) => { const names = toolDefsFor(role).map((t) => t.function.name); return names.includes('dispatch_job') && names.includes('dispatch_jobs') }))
  ok('hierarchy.tool_editor', !['dispatch_job', 'dispatch_jobs'].some((name) => toolDefsFor('editor').some((t) => t.function.name === name)))
  const testAgentTools = toolDefsFor('test-agent').map((tool) => tool.function.name)
  // read_session_note ist Lesen des eigenen Session-Kontexts (auch archivierter
  // Notizen) und deshalb fuer jede Rolle erlaubt; die Session-Grenze prueft der
  // Handler, nicht die Rollenliste. Kein Schreibwerkzeug, kein Dispatch.
  ok('hierarchy.test_agent_readonly', JSON.stringify([...testAgentTools].sort()) === JSON.stringify(['github_issue', 'github_issues', 'list_dir', 'read_file', 'read_session_note', 'run_test', 'search_code']), JSON.stringify(testAgentTools))
  const { loadRole } = await import('../lib/roles.mjs')
  const testAgentPrompt = (await loadRole('test-agent')).text
  const normalizedPrompt = testAgentPrompt.replace(/\s+/g, ' ')
  ok('hierarchy.test_agent_prompt', normalizedPrompt.includes('test-exec') && normalizedPrompt.includes('run_test') && !normalizedPrompt.includes('kein Ausfuehrungswerkzeug'), 'Test-Agent-Prompt nennt die freigabepflichtige Sandbox')
  await rejects('hierarchy.test_agent_write_rejected', () => execTool('write_file', { path: 'factory/test/.hierarchy-test/blocked.txt', content: 'x' }, { role: 'test-agent' }), 'Schreibwerkzeug nur fuer editor')
  const basherPrompt = (await loadRole('basher')).text.replace(/\s+/g, ' ')
  ok('hierarchy.basher_prompt', !basherPrompt.includes('run_command') && !basherPrompt.includes('## Ausgeführt'), 'Basher-Prompt behauptet keine Ausfuehrung')
  const prompts = await Promise.all(['orchestrator', 'department-manager', 'team-lead'].map((role) => readFile(path.join(ROOT, 'factory', 'roles', `${role}.txt`), 'utf8')))
  ok('hierarchy.batch_prompt', prompts.every((text) => text.includes('dispatch_jobs')), 'Rollen-Prompts nennen dispatch_jobs')
  const managers = await Promise.all(['orchestrator', 'department-manager', 'team-lead'].map((role) => toolDefsFor(role).map((tool) => tool.function.name)))
  ok('hierarchy.self_repair_tools', managers.every((names) => names.includes('release_job') && names.includes('repair_job')), JSON.stringify(managers))
  // Phase 3: Lillith ist erreichbar. Vorher stand `evil-twin` in keiner Ebene,
  // also durfte kein Manager ihn beauftragen und er selbst niemanden.
  ok('hierarchy.evil_twin_child',
    HIERARCHY['department-manager'].includes('evil-twin') && HIERARCHY['team-lead'].includes('evil-twin'),
    JSON.stringify({ departmentManager: HIERARCHY['department-manager'], teamLead: HIERARCHY['team-lead'] }))
  const evilTools = toolDefsFor('evil-twin').map((tool) => tool.function.name)
  ok('hierarchy.evil_twin_delegates',
    evilTools.includes('dispatch_job') && evilTools.includes('dispatch_jobs') && evilTools.includes('write_comparison_artifact'),
    JSON.stringify(evilTools))
  const writableRoot = path.join(TMP, 'writable')
  await mkdir(writableRoot, { recursive: true })
  const previousWorkspaces = process.env.FACTORY_WORKSPACES
  process.env.FACTORY_WORKSPACES = `Edit=${writableRoot}|rw`
  const { getWorkspace } = await import('../lib/workspaces.mjs')
  const writable = getWorkspace('Edit')
  await execTool('write_file', { path: 'proof.txt', content: 'freigegeben' }, { role: 'editor', workspaceRoot: writable.root, factoryWorktree: writable.root, workspaceReadOnly: writable.readOnly, approvals: ['edit'] })
  ok('hierarchy.editor_writable_workspace', writable.readOnly === false && (await readFile(path.join(writableRoot, 'proof.txt'), 'utf8')) === 'freigegeben', JSON.stringify(writable))
  if (previousWorkspaces === undefined) delete process.env.FACTORY_WORKSPACES
  else process.env.FACTORY_WORKSPACES = previousWorkspaces

  // A guarded manager batch starts empty; it must retain the session's
  // workspace store while the guard validates the parent and creates children.
  const previousDispatchWorkspaces = process.env.FACTORY_WORKSPACES
  process.env.FACTORY_WORKSPACES = `Edit=${writableRoot}|rw`
  const workspaceSession = createSession({ name: 'Workspace-Dispatch-Beweis', project: 'factory', workspace: 'Edit' })
  withWorkspace('Edit', () => run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id, workspace)
     VALUES ('job-parent-edit', 'orchestrator', 'Workspace-Parent', 'running', ?, ?, 'Edit')`,
    new Date().toISOString(),
    workspaceSession.id,
  ))
  let workspaceChild = null
  let workspaceDispatchError = ''
  try {
    workspaceChild = await withWorkspace('Edit', () => execTool('dispatch_job', {
      role: 'department-manager',
      task: 'Pruefe den Workspace-gebundenen Dispatch.',
      acceptance: 'Kindauftrag liegt im selben Workspace-Store wie seine Parent-Session.',
    }, { role: 'orchestrator', jobId: 'job-parent-edit', sessionId: workspaceSession.id, workspaceName: 'Edit' }))
  } catch (error) {
    workspaceDispatchError = String(error?.message || error)
  }
  const workspaceChildRow = workspaceChild
    ? withWorkspace('Edit', () => get('SELECT role, parent_id, session_id, workspace FROM jobs WHERE id = ?', workspaceChild.id))
    : null
  const leakedChild = workspaceChild
    ? withWorkspace('', () => get('SELECT id FROM jobs WHERE id = ?', workspaceChild.id))
    : null
  ok('hierarchy.workspace_dispatch',
    !workspaceDispatchError && workspaceChild?.role === 'department-manager' &&
    workspaceChildRow?.parent_id === 'job-parent-edit' && workspaceChildRow?.session_id === workspaceSession.id &&
    workspaceChildRow?.workspace === 'Edit' && leakedChild === null,
    workspaceDispatchError || JSON.stringify({ workspaceChild, workspaceChildRow, leakedChild }))
  if (previousDispatchWorkspaces === undefined) delete process.env.FACTORY_WORKSPACES
  else process.env.FACTORY_WORKSPACES = previousDispatchWorkspaces

  const session = createSession({ name: 'Hierarchie-Beweis', project: 'factory' })
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id)
     VALUES ('job-parent', 'orchestrator', 'Parent', 'running', ?, ?)`,
    new Date().toISOString(),
    session.id,
  )

  const child = await execTool('dispatch_job', {
    role: 'department-manager',
    task: 'Abteilung Entwicklung: pruefe die Session-API.',
    acceptance: 'Session-API belegt: jeder Endpunkt mit Datei:Zeile, offene Punkte benannt.',
  }, { role: 'orchestrator', jobId: 'job-parent', sessionId: session.id })
  ok('hierarchy.dispatch', child.role === 'department-manager' && child.parentId === 'job-parent', JSON.stringify(child))
  const row = get('SELECT role, parent_id, session_id FROM jobs WHERE id = ?', child.id)
  ok('hierarchy.persisted', row?.role === 'department-manager' && row?.parent_id === 'job-parent' && row?.session_id === session.id, JSON.stringify(row))
  const testFile = path.join(TMP, 'approved.test.mjs')
  await writeFile(testFile, "import { test } from 'node:test'; import assert from 'node:assert'; test('sandbox', () => assert.equal(1, 1));\n", 'utf8')
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id)
     VALUES ('job-test-agent', 'test-agent', 'QA', 'running', ?, ?)`,
    new Date().toISOString(),
    session.id,
  )
  const checkByRole = await execTool('run_test', { suite: 'node-check', path: 'factory/test/hierarchy.mjs' }, { role: 'test-agent', jobId: 'job-test-agent', workspaceRoot: ROOT })
  ok('hierarchy.run_test_by_role', checkByRole?.suite === 'node-check' && checkByRole?.exit === 0, JSON.stringify(checkByRole).slice(0, 160))
  run('UPDATE jobs SET approvals = ? WHERE id = ?', JSON.stringify(['test-exec']), 'job-test-agent')
  const checked = await execTool('run_test', { suite: 'node-check', path: 'factory/test/hierarchy.mjs' }, { role: 'test-agent', jobId: 'job-test-agent', workspaceRoot: ROOT })
  ok('hierarchy.run_test_node_check', checked.exit === 0 && checked.sandbox === 'syntax-only', JSON.stringify({ exit: checked.exit, command: checked.command }))
  const sandboxed = await execTool('run_test', { suite: 'node-test', path: 'factory/test/.hierarchy-test/approved.test.mjs' }, { role: 'test-agent', jobId: 'job-test-agent', workspaceRoot: ROOT })
  ok('hierarchy.run_test_sandbox', sandboxed.exit === 0 && sandboxed.sandbox === 'node-permission' && String(sandboxed.stdout).includes('pass 1'), JSON.stringify({ exit: sandboxed.exit, stdout: String(sandboxed.stdout).slice(0, 120) }))
  const secretPath = path.join(ROOT, '.env.self-repair-probe')
  const secretProbe = path.join(TMP, 'secret-probe.test.mjs')
  await writeFile(secretProbe, "import { test } from 'node:test'; import assert from 'node:assert'; import { readFile } from 'node:fs/promises'; test('secret copy excluded', async () => { await assert.rejects(readFile(new URL('../../../.env.self-repair-probe', import.meta.url)), /ENOENT/); });\n", 'utf8')
  await writeFile(secretPath, 'SENTINEL-MUSS-DRAUSSEN-BLEIBEN', 'utf8')
  try {
    const isolated = await execTool('run_test', { suite: 'node-test', path: 'factory/test/.hierarchy-test/secret-probe.test.mjs' }, { role: 'test-agent', jobId: 'job-test-agent', workspaceRoot: ROOT })
    ok('hierarchy.run_test_secret_isolated', isolated.exit === 0 && String(isolated.stdout).includes('pass 1'), JSON.stringify({ exit: isolated.exit, stdout: String(isolated.stdout).slice(0, 120) }))
  } finally {
    await rm(secretPath, { force: true })
  }
  await rejects('hierarchy.run_test_wrong_role', () => execTool('run_test', { suite: 'node-check', path: 'factory/test/hierarchy.mjs' }, { role: 'editor', jobId: 'job-test-agent', workspaceRoot: ROOT }), 'nur fuer test-agent')
  const duplicate = await execTool('dispatch_job', {
    role: 'department-manager',
    task: 'Abteilung Entwicklung: pruefe die Session-API.',
    acceptance: 'Session-API belegt: jeder Endpunkt mit Datei:Zeile, offene Punkte benannt.',
  }, { role: 'orchestrator', jobId: 'job-parent', sessionId: session.id })
  ok('hierarchy.dedupe', duplicate.id === child.id && duplicate.deduped === true, JSON.stringify(duplicate))

  // Der Falsifizierer schickt einen offenen Punkt zurueck. Das ist die Probe
  // dafuer, dass die Rolle nicht nur im Prompt existiert.
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id)
     VALUES ('job-lilith', 'evil-twin', 'Falsifiziere den Plan', 'running', ?, ?)`,
    new Date().toISOString(),
    session.id,
  )
  const lilithChild = await execTool('dispatch_job', {
    role: 'code-researcher',
    task: 'Belege die Annahme A des Plans mit einer Fundstelle.',
    acceptance: 'Fundstelle oder Gegenbeleg mit Datei:Zeile genannt.',
  }, { role: 'evil-twin', jobId: 'job-lilith', sessionId: session.id })
  ok('hierarchy.lilith_dispatches',
    lilithChild.role === 'code-researcher' && lilithChild.parentId === 'job-lilith',
    JSON.stringify(lilithChild))

  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id)
     VALUES ('job-batch-parent', 'orchestrator', 'Batch-Parent', 'running', ?, ?)`,
    new Date().toISOString(),
    session.id,
  )
  const batchArgs = {
    jobs: [
      { role: 'department-manager', task: 'Batch-Abteilung A.', acceptance: 'Abteilung A ist belegt abgenommen.' },
      { role: 'department-manager', task: 'Batch-Abteilung B.', acceptance: 'Abteilung B ist belegt abgenommen.' },
    ],
  }
  const batch = await execTool('dispatch_jobs', batchArgs, { role: 'orchestrator', jobId: 'job-batch-parent', sessionId: session.id })
  ok('hierarchy.batch_dispatch', batch.count === 2 && batch.created === 2 && batch.jobs.every((job) => job.parentId === 'job-batch-parent' && job.sessionId === session.id), JSON.stringify(batch))
  const batchRows = all('SELECT id, role, parent_id, session_id FROM jobs WHERE parent_id = ? ORDER BY created_at', 'job-batch-parent')
  ok('hierarchy.batch_persisted', batchRows.length === 2 && batchRows.every((row) => row.session_id === session.id), JSON.stringify(batchRows))
  const batchAgain = await execTool('dispatch_jobs', batchArgs, { role: 'orchestrator', jobId: 'job-batch-parent', sessionId: session.id })
  ok('hierarchy.batch_dedupe', batchAgain.created === 0 && batchAgain.jobs.every((job) => job.deduped === true) && batchAgain.jobs.map((job) => job.id).join(',') === batch.jobs.map((job) => job.id).join(','), JSON.stringify(batchAgain))

  const beforeRejected = Number(get('SELECT COUNT(*) AS n FROM jobs WHERE parent_id = ?', 'job-batch-parent')?.n || 0)
  await rejects('hierarchy.batch_reject_atomic', () => execTool('dispatch_jobs', {
    jobs: [
      { role: 'department-manager', task: 'darf nicht halb landen', acceptance: 'Nichts landet halb.' },
      { role: 'editor', task: 'falsche Ebene', acceptance: 'Falsche Ebene darf nicht landen.' },
    ],
  }, { role: 'orchestrator', jobId: 'job-batch-parent', sessionId: session.id }), 'nicht an editor')
  const afterRejected = Number(get('SELECT COUNT(*) AS n FROM jobs WHERE parent_id = ?', 'job-batch-parent')?.n || 0)
  ok('hierarchy.batch_atomic', beforeRejected === afterRejected, `${beforeRejected} -> ${afterRejected}`)
  await rejects('hierarchy.batch_reject_role', () => execTool('dispatch_jobs', batchArgs, { role: 'editor', jobId: 'job-batch-parent', sessionId: session.id }), 'Managerrollen')
  await rejects('hierarchy.batch_parent_session', () => execTool('dispatch_jobs', batchArgs, { role: 'orchestrator', jobId: 'job-batch-parent', sessionId: 'session-fremd' }), 'Session')
  await rejects('hierarchy.batch_parent_unknown', () => execTool('dispatch_jobs', batchArgs, { role: 'orchestrator', jobId: 'job-fehlt', sessionId: session.id }), 'unbekannt')
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id)
     VALUES ('job-role-parent', 'team-lead', 'Rollen-Parent', 'running', ?, ?)`,
    new Date().toISOString(),
    session.id,
  )
  await rejects('hierarchy.batch_parent_role', () => execTool('dispatch_jobs', { jobs: [{ role: 'department-manager', task: 'falsche Parent-Rolle', acceptance: 'Parent-Rolle ist belegt.' }] }, { role: 'orchestrator', jobId: 'job-role-parent', sessionId: session.id }), 'Parent-Rolle')

  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id)
     VALUES ('job-dupe-parent', 'orchestrator', 'Dupe-Parent', 'running', ?, ?)`,
    new Date().toISOString(),
    session.id,
  )
  const dupeBatch = await execTool('dispatch_jobs', {
    jobs: [
      { role: 'department-manager', task: 'gleicher Batch-Eintrag', acceptance: 'Gleicher Eintrag, eine Abnahme.' },
      { role: 'department-manager', task: 'gleicher Batch-Eintrag', acceptance: 'Gleicher Eintrag, eine Abnahme.' },
    ],
  }, { role: 'orchestrator', jobId: 'job-dupe-parent', sessionId: session.id })
  ok('hierarchy.batch_duplicate_metadata', dupeBatch.created === 1 && dupeBatch.jobs[0].deduped === false && dupeBatch.jobs[1].deduped === true && dupeBatch.jobs[0].id === dupeBatch.jobs[1].id, JSON.stringify(dupeBatch))

  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id)
     VALUES ('job-parallel-parent', 'orchestrator', 'Parallel-Parent', 'running', ?, ?)`,
    new Date().toISOString(),
    session.id,
  )
  const makeParallelBatch = (prefix) => ({
    jobs: Array.from({ length: 7 }, (_, index) => ({ role: 'department-manager', task: `${prefix}-${index}`, acceptance: 'Slice ist abgenommen, wenn er ohne Rueckfrage pruefbar ist.' })),
  })
  const parallel = await Promise.allSettled([
    execTool('dispatch_jobs', makeParallelBatch('parallel-a'), { role: 'orchestrator', jobId: 'job-parallel-parent', sessionId: session.id }),
    execTool('dispatch_jobs', makeParallelBatch('parallel-b'), { role: 'orchestrator', jobId: 'job-parallel-parent', sessionId: session.id }),
  ])
  const parallelRows = Number(get('SELECT COUNT(*) AS n FROM jobs WHERE parent_id = ?', 'job-parallel-parent')?.n || 0)
  ok('hierarchy.batch_parallel_cap', parallel.filter((item) => item.status === 'fulfilled').length === 1 && parallel.filter((item) => item.status === 'rejected').length === 1 && parallelRows === 7, JSON.stringify({ states: parallel.map((item) => item.status), parallelRows }))

  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id)
     VALUES ('job-cap-parent', 'orchestrator', 'Cap-Parent', 'running', ?, ?)`,
    new Date().toISOString(),
    session.id,
  )
  for (let index = 0; index < 11; index += 1) {
    run(
      `INSERT INTO jobs(id, role, task, state, created_at, session_id, parent_id)
       VALUES (?, 'department-manager', ?, 'queued', ?, ?, 'job-cap-parent')`,
      `job-cap-${index}`,
      `cap-${index}`,
      new Date().toISOString(),
      session.id,
    )
  }
  const capOk = await execTool('dispatch_jobs', { jobs: [{ role: 'department-manager', task: 'cap-11', acceptance: 'Cap-Grenze exakt belegt.' }] }, { role: 'orchestrator', jobId: 'job-cap-parent', sessionId: session.id })
  ok('hierarchy.batch_cap_exact', capOk.created === 1 && Number(get('SELECT COUNT(*) AS n FROM jobs WHERE parent_id = ?', 'job-cap-parent')?.n) === 12, JSON.stringify(capOk))
  await rejects('hierarchy.batch_cap_reject', () => execTool('dispatch_jobs', { jobs: [{ role: 'department-manager', task: 'cap-12', acceptance: 'Cap-Grenze haelt.' }] }, { role: 'orchestrator', jobId: 'job-cap-parent', sessionId: session.id }), 'maximal 12')
  ok('hierarchy.batch_cap_unchanged', Number(get('SELECT COUNT(*) AS n FROM jobs WHERE parent_id = ?', 'job-cap-parent')?.n) === 12)

  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id)
     VALUES ('job-rollback-parent', 'orchestrator', 'Rollback-Parent', 'running', ?, ?)`,
    new Date().toISOString(),
    session.id,
  )
  run('DROP TRIGGER IF EXISTS hierarchy_batch_abort')
  run(`CREATE TRIGGER hierarchy_batch_abort BEFORE INSERT ON jobs
       WHEN NEW.task = 'trigger-rollback-second'
       BEGIN SELECT RAISE(ABORT, 'hierarchy rollback'); END`)
  try {
    await rejects('hierarchy.batch_rollback', () => execTool('dispatch_jobs', {
      jobs: [
        { role: 'department-manager', task: 'trigger-rollback-first', acceptance: 'Rollback laesst keine Zeile zurueck.' },
        { role: 'department-manager', task: 'trigger-rollback-second', acceptance: 'Rollback laesst keine Zeile zurueck.' },
      ],
    }, { role: 'orchestrator', jobId: 'job-rollback-parent', sessionId: session.id }), 'hierarchy rollback')
  } finally {
    run('DROP TRIGGER IF EXISTS hierarchy_batch_abort')
  }
  ok('hierarchy.batch_rollback_clean', Number(get('SELECT COUNT(*) AS n FROM jobs WHERE parent_id = ?', 'job-rollback-parent')?.n) === 0)

  const closedSession = createSession({ name: 'Geschlossene Session', project: 'factory' })
  run('UPDATE sessions SET state = ? WHERE id = ?', 'closed', closedSession.id)
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id)
     VALUES ('job-closed-parent', 'orchestrator', 'Closed-Parent', 'running', ?, ?)`,
    new Date().toISOString(),
    closedSession.id,
  )
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id, parent_id)
     VALUES ('job-closed-existing', 'department-manager', 'schon vorhanden', 'queued', ?, ?, 'job-closed-parent')`,
    new Date().toISOString(),
    closedSession.id,
  )
  await rejects('hierarchy.batch_closed_session', () => execTool('dispatch_jobs', { jobs: [{ role: 'department-manager', task: 'darf nicht in geschlossene Session', acceptance: 'Geschlossene Session bleibt zu.' }] }, { role: 'orchestrator', jobId: 'job-closed-parent', sessionId: closedSession.id }), 'Session ist geschlossen')
  await rejects('hierarchy.batch_closed_dedupe', () => execTool('dispatch_jobs', { jobs: [{ role: 'department-manager', task: 'schon vorhanden', acceptance: 'Geschlossene Session bleibt zu.' }] }, { role: 'orchestrator', jobId: 'job-closed-parent', sessionId: closedSession.id }), 'Session ist geschlossen')

  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id)
     VALUES ('job-terminal-parent', 'orchestrator', 'Terminal-Parent', 'complete', ?, ?)`,
    new Date().toISOString(),
    session.id,
  )
  await rejects('hierarchy.batch_terminal_parent', () => execTool('dispatch_jobs', { jobs: [{ role: 'department-manager', task: 'darf nicht an terminalen Parent', acceptance: 'Terminaler Parent nimmt nichts an.' }] }, { role: 'orchestrator', jobId: 'job-terminal-parent', sessionId: session.id }), 'nicht aktiv')

  const team = await execTool('dispatch_job', {
    role: 'team-lead',
    task: 'Team Edit: kleiner Slice.',
    acceptance: 'Slice ist abgenommen, wenn der Test gruen ist.',
  }, { role: 'department-manager', jobId: child.id, sessionId: session.id })
  ok('hierarchy.second_level', team.parentId === child.id, team.id)

  const qa = await execTool('dispatch_job', {
    role: 'test-agent',
    task: 'QA-Slice: pruefe die freigegebene Sandbox.',
    acceptance: 'QA ist abgenommen, wenn die Suite mit Exit 0 endet.',
  }, { role: 'team-lead', jobId: team.id, sessionId: session.id })
  await rejects('hierarchy.release_not_direct', () => execTool('release_job', { job_id: qa.id, scope: 'test-exec' }, { role: 'department-manager', jobId: child.id, sessionId: session.id }), 'nur direkte Kinder')
  const released = await execTool('release_job', { job_id: qa.id, scope: 'test-exec', note: 'QA freigegeben' }, { role: 'team-lead', jobId: team.id, sessionId: session.id })
  ok('hierarchy.release_child', released.approvals.includes('test-exec') && get('SELECT approvals FROM jobs WHERE id = ?', qa.id)?.approvals.includes('test-exec'), JSON.stringify(released))
  const approvedRun = await execTool('run_test', { suite: 'node-check', path: 'factory/test/hierarchy.mjs' }, { role: 'test-agent', jobId: qa.id, workspaceRoot: ROOT })
  ok('hierarchy.release_enables_test', approvedRun.exit === 0, JSON.stringify({ exit: approvedRun.exit, suite: approvedRun.suite }))

  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id, parent_id, exit)
     VALUES ('job-broken-qa', 'test-agent', 'kaputter QA-Lauf', 'failed', ?, ?, ?, 95)`,
    new Date().toISOString(),
    session.id,
    team.id,
  )
  const repaired = await execTool('repair_job', { job_id: 'job-broken-qa', task: 'QA-Slice erneut, mit engerem Scope.', acceptance: 'QA ist abgenommen, wenn die Suite mit Exit 0 endet.' }, { role: 'team-lead', jobId: team.id, sessionId: session.id })
  ok('hierarchy.repair_child', repaired.replacesJobId === 'job-broken-qa' && repaired.role === 'test-agent' && get('SELECT replaces_job_id FROM jobs WHERE id = ?', repaired.id)?.replaces_job_id === 'job-broken-qa', JSON.stringify(repaired))
  await rejects('hierarchy.repair_not_failed', () => execTool('repair_job', { job_id: qa.id }, { role: 'team-lead', jobId: team.id, sessionId: session.id }), 'nicht fehlgeschlagen')

  await rejects('hierarchy.reject_skip', () => execTool('dispatch_job', {
    role: 'editor',
    task: 'darf nicht direkt',
    acceptance: 'Direkter Sprung ist abgelehnt.',
  }, { role: 'orchestrator', jobId: 'job-parent', sessionId: session.id }), 'nicht an editor')

  await rejects('hierarchy.reject_unknown', () => execTool('dispatch_job', {
    role: 'ceo',
    task: 'gibt es nicht',
    acceptance: 'Unbekannte Rolle ist abgelehnt.',
  }, { role: 'team-lead', jobId: child.id, sessionId: session.id }), 'nicht an ceo')

  await rejects('hierarchy.reject_without_session', () => execTool('dispatch_job', {
    role: 'team-lead',
    task: 'ohne Session',
    acceptance: 'Ohne Session entsteht nichts.',
  }, { role: 'department-manager', jobId: child.id }), 'Session')

  await shutdown()
} catch (error) {
  failed += 1
  console.error(`FAIL  hierarchy.lauf — ${error.stack || error.message}`)
  // Eine Mission nennt ihre Rollen je Stufe. Der Dispatch-Guard liest diese
  // Liste; sonst zieht der Planungsmanager Arbeit nach, die es noch nicht gibt.
  const { stageRoleProblem } = await import('../lib/dispatch.mjs')
  ok('hierarchy.stage_role_plan_blocks_editor',
    /arbeitet nicht in Stufe plan/.test(String(stageRoleProblem('plan', 'editor'))),
    String(stageRoleProblem('plan', 'editor')))
  ok('hierarchy.stage_role_plan_allows_thinker', stageRoleProblem('plan', 'thinker') === null)
  ok('hierarchy.stage_role_manager_middle_layer', stageRoleProblem('plan', 'department-manager') === null)
  ok('hierarchy.stage_role_only_inside_mission', stageRoleProblem('', 'editor') === null)
} finally {
  // shutdown() schliesst die DB nur auf dem Erfolgspfad. Bricht der Lauf
  // vorher ab (etwa in der Sandbox-Kopie), haelt Windows die Datei gesperrt,
  // der Aufraeumschritt stirbt an EBUSY und der eigentliche Fehler ist weg.
  try { (await import('../lib/db.mjs')).closeDb() } catch {}
  await rm(TMP, { recursive: true, force: true })
}

if (failed) {
  console.error(`${failed} Hierarchie-Pruefung(en) rot`)
  process.exit(1)
}
console.log('Hierarchie-Pruefungen grün')
