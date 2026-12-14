// Rechte-Preflight als Grenze: der Guard `rechte-preflight` in `lib/hooks.mjs`.
//
// Geprueft wird, was #107 offen liess: der Rechteblock stand im Prompt und in
// `mission_rights`, aber kein Werkzeug wurde daran gemessen. Hier steht je
// Werkzeugklasse: erlaubt, nicht erlaubt, widerrufen, ohne Rechteblock.
// Eigene Temp-DB, kein Netz, kein Modell, kein Daemon.
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const dir = mkdtempSync(path.join(tmpdir(), 'factory-rights-guard-'))
const work = path.join(dir, 'workspace')
mkdirSync(path.join(work, 'src'), { recursive: true })
mkdirSync(path.join(work, 'docs'), { recursive: true })
process.env.FACTORY_DATA_DIR = path.join(dir, 'data')
process.env.FACTORY_DB = path.join(dir, 'rights-guard.db')
process.env.FACTORY_WORKERS = '0'

const { run, get, all, closeDb } = await import('../lib/db.mjs')
const { preToolUse } = await import('../lib/hooks.mjs')
const { execTool } = await import('../lib/tools.mjs')
const { buildPreflight } = await import('../lib/mission/preflight.mjs')
const {
  applyPreflight, decidePendingRights, listRights, revokeRight,
} = await import('../lib/mission/rights.mjs')
const { pathInAreas } = await import('../lib/mission/tool-rights.mjs')
const { createSession } = await import('../lib/session-repo.mjs')

const results = []
const check = (name, faults, detail = '') => results.push({ name, ok: faults.length === 0, faults, detail })
const at = '2026-12-10T00:00:00Z'
const session = createSession({ name: 'rights-guard' })

function mission(id, { rights = '', goal = 'Ziel' } = {}) {
  run(
    `INSERT INTO missions(id, session_id, goal, scope, state, stage, stage_index, acceptance, rights, created_at, updated_at)
     VALUES (?, ?, ?, 'scope', 'running', 'plan', 0, 'Abnahme', ?, ?, ?)`,
    id, session.id, goal, rights, at, at,
  )
}
function job(id, { missionId = null, role = 'editor', approvals = ['edit'] } = {}) {
  run(
    `INSERT INTO jobs(id, role, task, state, session_id, mission_id, approvals, created_at)
     VALUES (?, ?, 'Test', 'running', ?, ?, ?, ?)`,
    id, role, session.id, missionId, JSON.stringify(approvals), at,
  )
}
const toolCtx = (jobId, role, approvals = ['edit']) => ({
  role, jobId, sessionId: session.id, workspaceRoot: work, factoryWorktree: work, approvals,
})
const call = (tool, args, context) => preToolUse({ tool, args, context })

// --- 1. Auftrag mit Schreibrecht in `src` --------------------------------
const writeOrder = buildPreflight({
  goal: 'Implementiere die Freigabe in src/x.txt und speichere sie',
  scope: 'src/x.txt',
})
mission('mission-write', { goal: 'Implementiere die Freigabe in src/x.txt und speichere sie' })
applyPreflight({ missionId: 'mission-write', sessionId: session.id, preflight: writeOrder })
job('job-write', { missionId: 'mission-write' })

const allowed = await call('write_file', { path: 'src/x.txt', content: 'x' }, toolCtx('job-write', 'editor'))
check('guard.write_allowed', allowed.allow ? [] : [allowed.reason], JSON.stringify(allowed.evidence || {}))

const outside = await call('write_file', { path: 'docs/y.md', content: 'x' }, toolCtx('job-write', 'editor'))
check(
  'guard.write_outside_denied',
  !outside.allow && outside.guard === 'rechte-preflight' && /docs\/y\.md/.test(outside.reason || '')
    ? [] : [JSON.stringify(outside)],
  outside.reason || '',
)

// Derselbe Fall durch den Ausfuehrungspfad: nicht nur der Guard, auch
// `execTool` muss werfen und den Deny mit Grund in den Trace schreiben.
let execError = null
try {
  await execTool('write_file', { path: 'docs/z.md', content: 'x' }, toolCtx('job-write', 'editor'))
} catch (error) {
  execError = error
}
check(
  'guard.write_outside_denied_exec',
  execError?.code === 'hook_denied' && /rechte-preflight/.test(execError.message) ? [] : [String(execError?.message || 'kein Fehler')],
  String(execError?.message || ''),
)
const denyTrace = all("SELECT type, data FROM events WHERE type = 'hook.deny' ORDER BY seq DESC LIMIT 1")[0]
const denyData = denyTrace ? JSON.parse(denyTrace.data) : {}
check(
  'trace.hook_deny_reason',
  denyData.guard === 'rechte-preflight' && denyData.missionId === 'mission-write' && /docs\/z\.md/.test(denyData.grund || '')
    ? [] : [JSON.stringify(denyData)],
  JSON.stringify(denyData),
)

// --- 2. Widerruf greift sofort, ohne Neuaufbau des Laufs ------------------
const writeRight = listRights({ missionId: 'mission-write', status: 'granted' }).find((entry) => entry.tool === 'write')
const revoked = await revokeRight(writeRight.id, { reason: 'Test-Widerruf' })
const afterRevoke = await call('write_file', { path: 'src/x.txt', content: 'x' }, toolCtx('job-write', 'editor'))
check(
  'guard.revoke_immediate',
  revoked.status === 'revoked' && !afterRevoke.allow && /widerrufen/.test(afterRevoke.reason || '')
    ? [] : [`status=${revoked.status}`, JSON.stringify(afterRevoke)],
  afterRevoke.reason || '',
)

// Ein neuer Preflight (resume, Scope-Revision) gibt den Widerruf nicht zurueck.
applyPreflight({ missionId: 'mission-write', sessionId: session.id, preflight: writeOrder })
const afterResume = await call('write_file', { path: 'src/x.txt', content: 'x' }, toolCtx('job-write', 'editor'))
check(
  'guard.revoke_survives_preflight',
  !afterResume.allow && /widerrufen/.test(afterResume.reason || '') ? [] : [JSON.stringify(afterResume)],
  afterResume.reason || '',
)
const revokeBlock = JSON.parse(get('SELECT rights FROM missions WHERE id = ?', 'mission-write').rights)
check(
  'prompt.revoke_stays_denied',
  (revokeBlock.allowed || []).some((entry) => entry.tool === 'write') ? ['write steht wieder im Prompt als erlaubt']
    : (revokeBlock.denied || []).some((entry) => entry.tool === 'write') ? [] : ['write fehlt in den Sperren'],
  JSON.stringify(revokeBlock.summary || {}),
)

// --- 3. Altbestand ohne Rechteblock: heutiges Verhalten, markiert ---------
mission('mission-legacy')
job('job-legacy', { missionId: 'mission-legacy' })
const legacy = await call('write_file', { path: 'src/legacy.txt', content: 'x' }, toolCtx('job-legacy', 'editor'))
check(
  'guard.legacy_absent_allowed',
  legacy.allow && legacy.evidence?.rights === 'absent' && legacy.evidence?.rightsNote === 'ohne-rechteblock'
    ? [] : [JSON.stringify(legacy)],
  JSON.stringify(legacy.evidence || {}),
)
// Der Ausfuehrungspfad ohne Mission: der Altbestand bleibt erlaubt und wird im
// Trace markiert. (Ein Job an einer Mission hat eine Phase; die Capability-
// Pruefung danach ist nicht Teil dieses Tests.)
job('job-exec')
await execTool('write_file', { path: 'src/exec.txt', content: 'x' }, toolCtx('job-exec', 'editor'))
const absentTrace = all("SELECT data FROM events WHERE type = 'hook.rights_absent' ORDER BY seq DESC LIMIT 1")[0]
const absentData = absentTrace ? JSON.parse(absentTrace.data) : {}
check(
  'trace.rights_absent',
  absentData.jobId === 'job-exec' && absentData.grund === 'job-ohne-mission' ? [] : [JSON.stringify(absentData)],
  JSON.stringify(absentData),
)

job('job-nomission')
const noMission = await call('write_file', { path: 'src/nomission.txt', content: 'x' }, toolCtx('job-nomission', 'editor'))
check(
  'guard.job_without_mission',
  noMission.allow && noMission.evidence?.rightsNote === 'job-ohne-mission' ? [] : [JSON.stringify(noMission)],
  JSON.stringify(noMission.evidence || {}),
)

job('job-ghost', { missionId: 'mission-fehlt' })
const ghost = await call('write_file', { path: 'src/ghost.txt', content: 'x' }, toolCtx('job-ghost', 'editor'))
check(
  'guard.unclear_binding_denied',
  !ghost.allow && ghost.guard === 'rechte-preflight' && /fehlt/.test(ghost.reason || '') ? [] : [JSON.stringify(ghost)],
  ghost.reason || '',
)

// --- 4. Das Recht hebt keine bestehende Grenze auf -----------------------
mission('mission-role', { goal: 'Implementiere die Freigabe in src/y.txt' })
applyPreflight({
  missionId: 'mission-role',
  sessionId: session.id,
  preflight: buildPreflight({ goal: 'Implementiere die Freigabe in src/y.txt', scope: 'src/y.txt' }),
})
job('job-role', { missionId: 'mission-role', role: 'crosscheck' })
const roleFirst = await call('write_file', { path: 'src/y.txt', content: 'x' }, toolCtx('job-role', 'crosscheck'))
check(
  'guard.role_before_rights',
  !roleFirst.allow && roleFirst.guard === 'rolle-werkzeug' ? [] : [JSON.stringify(roleFirst)],
  roleFirst.reason || '',
)

// Das Missionsrecht ist die Schreibfreigabe fuer den gedeckten Pfad: es wurde
// vor dem Lauf mit Pfad entschieden, ohne Modell. Der Umweg ueber einen Manager
// war im echten Lauf der Flaschenhals (Teamlead rief `factory_tool`, der Editor
// wurde gesperrt und meldete trotzdem "complete").
job('job-nofreigabe', { missionId: 'mission-role', role: 'editor', approvals: [] })
const rightCovers = await call('write_file', { path: 'src/y.txt', content: 'x' }, toolCtx('job-nofreigabe', 'editor', []))
check(
  'guard.edit_from_mission_right',
  rightCovers.allow ? [] : [JSON.stringify(rightCovers)],
  rightCovers.reason || '',
)
// Derselbe Pfad in absoluter Form. Im echten Lauf schrieb der Editor
// `c:\windows\temp\af-live-work\notiz.md`, das Recht nennt `notiz.md` — und
// derselbe Pfad galt als fremd.
const absolutePath = path.resolve(work, 'src/y.txt')
const rightAbsolute = await call('write_file', { path: absolutePath, content: 'x' }, toolCtx('job-nofreigabe', 'editor', []))
check(
  'guard.edit_absolute_path',
  rightAbsolute.allow ? [] : [JSON.stringify(rightAbsolute)],
  rightAbsolute.reason || absolutePath,
)
const rightMisses = await call('write_file', { path: 'docs/notiz.md', content: 'x' }, toolCtx('job-nofreigabe', 'editor', []))
check(
  'guard.edit_right_is_path_scoped',
  !rightMisses.allow && rightMisses.guard === 'schreibfreigabe' && /ausserhalb|gesperrt|offen/.test(rightMisses.reason || '')
    ? [] : [JSON.stringify(rightMisses)],
  rightMisses.reason || '',
)

mission('mission-state', { goal: 'Schreibe den Zustand nach factory/state/report.json' })
applyPreflight({
  missionId: 'mission-state',
  sessionId: session.id,
  preflight: buildPreflight({ goal: 'Schreibe den Zustand nach factory/state/report.json', scope: 'factory/state/report.json' }),
})
job('job-state', { missionId: 'mission-state' })
const protectedWrite = await call(
  'write_file',
  { path: 'factory/state/report.json', content: 'x' },
  toolCtx('job-state', 'editor'),
)
check(
  'guard.protected_path_not_granted',
  !protectedWrite.allow && protectedWrite.guard === 'pfad-grenze' ? [] : [JSON.stringify(protectedWrite)],
  protectedWrite.reason || '',
)

// --- 5. Test- und Terminal-Rechte ---------------------------------------
mission('mission-test', { goal: 'Pruefe die Suiten in factory/test/x.mjs' })
applyPreflight({
  missionId: 'mission-test',
  sessionId: session.id,
  preflight: buildPreflight({ goal: 'Pruefe die Suiten in factory/test/x.mjs', scope: 'factory/test/x.mjs' }),
})
job('job-test', { missionId: 'mission-test', role: 'test-agent', approvals: ['test-exec'] })
const testPending = await call('run_test', { suite: 'node-check', path: 'factory/test/x.mjs' }, toolCtx('job-test', 'test-agent', ['test-exec']))
check(
  'guard.test_pending_denied',
  !testPending.allow && testPending.guard === 'rechte-preflight' && /offen/.test(testPending.reason || '')
    ? [] : [JSON.stringify(testPending)],
  testPending.reason || '',
)
await decidePendingRights({ missionId: 'mission-test', decision: 'deny' })
const testDenied = await call('run_test', { suite: 'node-check', path: 'factory/test/x.mjs' }, toolCtx('job-test', 'test-agent', ['test-exec']))
check(
  'guard.test_denied_after_decision',
  !testDenied.allow && /gesperrt/.test(testDenied.reason || '') ? [] : [JSON.stringify(testDenied)],
  testDenied.reason || '',
)

job('job-manager', { missionId: 'mission-write', role: 'team-lead', approvals: ['test'] })
const factory = await call('factory_tool', { command: 'git status' }, toolCtx('job-manager', 'team-lead', ['test']))
check(
  'guard.factory_tool_denied',
  !factory.allow && factory.guard === 'rechte-preflight' ? [] : [JSON.stringify(factory)],
  factory.reason || '',
)
const delegate = await call('dispatch_job', { role: 'editor', task: 'x' }, toolCtx('job-manager', 'team-lead', ['test']))
check(
  'guard.delegate_allowed',
  delegate.allow && delegate.evidence?.rightsRight === 'delegate' ? [] : [JSON.stringify(delegate)],
  JSON.stringify(delegate.evidence || {}),
)

// --- 6. Lesen: Klasse ja, Pfadbereich nein ------------------------------
job('job-reader', { missionId: 'mission-write', role: 'code-researcher', approvals: [] })
const readOutside = await call('read_file', { path: 'docs/notes.md' }, toolCtx('job-reader', 'code-researcher', []))
check(
  'guard.read_outside_area_allowed',
  readOutside.allow && readOutside.evidence?.rights === 'granted' ? [] : [JSON.stringify(readOutside)],
  readOutside.reason || '',
)

// --- 7. Pfadbereiche: Verzeichnis, Muster, kein Praefix-Trick -----------
check(
  'paths.areas',
  pathInAreas('alpha/beta.mjs', ['alpha/**']) &&
    pathInAreas('x.md', ['*.md']) &&
    pathInAreas('src/deep/file.mjs', ['src']) &&
    !pathInAreas('srcx/a.mjs', ['src'])
    ? [] : ['Pfadbereich falsch bewertet'],
)

// --- Vorher/Nachher, sichtbar -------------------------------------------
console.log('INFO  vorher  (Altbestand, kein Rechteblock): write_file docs/y.md -> erlaubt')
console.log(`INFO  nachher (Mission mit Rechteblock):       write_file docs/y.md -> verweigert: ${outside.reason}`)
console.log(`INFO  nachher (Widerruf, gleicher Lauf):       write_file src/x.txt -> verweigert: ${afterRevoke.reason}`)

// --- Ergebnis -----------------------------------------------------------
closeDb()
rmSync(dir, { recursive: true, force: true })

let failed = 0
for (const result of results) {
  if (result.ok) console.log(`PASS  ${result.name}${result.detail ? ` — ${result.detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${result.name}${result.faults.length ? ` — ${result.faults.join('; ')}` : ''}`)
  }
}
console.log(failed === 0
  ? `\nPASS  rightsGuard (${results.length} Pruefungen, 0 Fehler)`
  : `\nFAIL  rightsGuard (${failed} Fehler)`)
process.exit(failed === 0 ? 0 : 1)
