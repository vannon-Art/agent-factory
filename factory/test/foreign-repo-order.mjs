// Fremde Repos: ein Auftrag, ein Zweig, ein Ziel.
//
// Erwartung vorher aufgeschrieben:
//  1. `Factory-Branch` existiert schon mit lokalem Inhalt -> auschecken, lokalen
//     Stand behalten (kein Werfen), `localAhead` benennen.
//  2. Push ohne ausdrueckliche Vorgabe auf `main` -> abgelehnt (`push_target_main`);
//     ohne Bestaetigung kein Push; mit Bestaetigung geht es auf den Fabrik-Zweig.
//  3. `origin/main` bewegt sich zwischen zwei Phasen -> Stand uebernommen,
//     Pruef-Zeitpunkt und Commit im Ledger.
//  4. Neue Commits entfernen die Ziel-Datei -> benannter Abbruch `ziel_weg`,
//     Mission blockiert, kein stilles Weiterlaufen.
//  5. Loeschen ohne `confirm=1` -> 400, nichts entfernt.
//  6. Loeschen mit Haekchen (`remove=1`) -> Klon und Zeile weg.
//  7. Schreiben in den Hauptbaum -> abgelehnt, Eintrag im Protokoll.
//  8. Schreiben ueber `..` aus dem Arbeitsbaum heraus -> abgelehnt.
//
// Eigene Temp-DB, kein Netz, kein Modell, kein Daemon.
import path from 'node:path'
import os from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtempSync, mkdirSync, existsSync, writeFileSync, symlinkSync, rmSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const execFileAsync = promisify(execFile)
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..')
const DIR = mkdtempSync(path.join(os.tmpdir(), 'factory-fremd-'))
process.env.FACTORY_DATA_DIR = path.join(DIR, 'data')
process.env.FACTORY_DB = path.join(DIR, 'fremd.db')
process.env.FACTORY_WORKERS = '0'
process.env.FACTORY_PORT = '1'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const git = async (args, cwd) => {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 't@example.invalid' },
    encoding: 'utf8',
  })
  return String(stdout || '').trim()
}

// --- Fixture: Bare-Repo mit `main`, Klon im Fabrik-Datenverzeichnis ----------
const origin = path.join(DIR, 'origin.git')
const seed = path.join(DIR, 'seed')
await git(['init', '--bare', '--initial-branch=main', origin], DIR)
await git(['init', '--initial-branch=main', seed], DIR)
mkdirSync(path.join(seed, 'src'), { recursive: true })
writeFileSync(path.join(seed, 'src', 'feature.mjs'), 'export function doThing() { return "alt" }\n')
await git(['add', '.'], seed)
await git(['commit', '-m', 'basis'], seed)
await git(['remote', 'add', 'origin', pathToFileURL(origin).href], seed)
await git(['push', 'origin', 'main'], seed)

const cloneDir = path.join(DIR, 'data', 'github', 'repos', 'owner__repo')
mkdirSync(path.dirname(cloneDir), { recursive: true })
await git(['clone', pathToFileURL(origin).href, cloneDir], DIR)

const { all, get, closeDb } = await import('../lib/db.mjs')
const { saveRepo, repoById, FACTORY_BRANCH, pushTarget, setPushTarget } = await import('../lib/github/store.mjs')
const { ensureFactoryBranch, pushTargetFor, pushRepoBranch, removeRepoFiles } = await import('../lib/github/service.mjs')
const { checkFactoryWrite, listWriteDenials } = await import('../lib/write-guard.mjs')
const { recordMissionBaseline, checkMissionBaseline } = await import('../lib/mission/baseline.mjs')
const { execTool } = await import('../lib/tools.mjs')
const { createSession } = await import('../lib/session-repo.mjs')
const { enqueue } = await import('../lib/job-queue.mjs')
const { jobFromRow } = await import('../lib/records.mjs')
const { prepareTurn } = await import('../lib/orchestrator/turn/setup.mjs')
const { queueOpenContinuation } = await import('../lib/self-repair.mjs')
const { flowRoutes } = await import('../server/routes/flow.mjs')
const { systemRoutes } = await import('../server/routes/system.mjs')
const { githubRoutes } = await import('../server/routes/github.mjs')

const repo = saveRepo({ fullName: 'Owner/Repo', defaultBranch: 'main', localPath: cloneDir })

// --- 1. Zweig existiert schon, mit lokalem Inhalt ---------------------------
const first = await ensureFactoryBranch(cloneDir, { defaultBranch: 'main' })
ok('branch_created_on_connect', first.created === true && first.head === FACTORY_BRANCH, `head=${first.head}`)
await git(['commit', '--allow-empty', '-m', 'lokal'], cloneDir)
const second = await ensureFactoryBranch(cloneDir, { defaultBranch: 'main' })
const localHead = await git(['log', '-1', '--format=%s'], cloneDir)
ok('branch_existing_keeps_local', second.localAhead === true && localHead === 'lokal', `localAhead=${second.localAhead} head=${localHead}`)

// --- 2. Push ohne Vorgabe trifft nicht `main` -------------------------------
ok('push_target_default', pushTarget(repo.id) === FACTORY_BRANCH, pushTarget(repo.id))
let mainPush = ''
try { pushTargetFor(repo.id, { branch: 'main' }) } catch (error) { mainPush = error.code }
ok('push_main_without_explicit_denied', mainPush === 'push_target_main', `code=${mainPush}`)
const explicit = pushTargetFor(repo.id, { branch: 'main', explicit: true })
ok('push_main_with_explicit_allowed', explicit.branch === 'main' && explicit.explicit === true)
let unconfirmed = ''
try { await pushRepoBranch(repo.id, { confirm: false }) } catch (error) { unconfirmed = error.code }
ok('push_requires_confirm', unconfirmed === 'conflict', `code=${unconfirmed}`)
const pushed = await pushRepoBranch(repo.id, { confirm: true })
const remoteBranch = await git(['rev-parse', '--verify', `refs/heads/${FACTORY_BRANCH}`], origin)
ok('push_goes_to_factory_branch', pushed.branch === FACTORY_BRANCH && Boolean(remoteBranch), `branch=${pushed.branch}`)
setPushTarget(repo.id, FACTORY_BRANCH, { confirm: true })

// --- 3./4. Basis zwischen zwei Phasen ---------------------------------------
const session = createSession({ name: 'fremd' })
const at = new Date().toISOString()
const missionId = 'mission-fremd'
get('SELECT 1')
const { run } = await import('../lib/db.mjs')
run(
  `INSERT INTO missions(id, session_id, goal, scope, acceptance, work_shape, revision, state, stage, stage_index, repo_id, created_at, updated_at)
   VALUES (?, ?, ?, 'scope', 'Abnahme', 'standard', 1, 'running', 'plan', 0, ?, ?, ?)`,
  missionId, session.id, 'Repariere src/feature.mjs', repo.id, at, at,
)
const mission = () => get('SELECT * FROM missions WHERE id = ?', missionId)
const base = await recordMissionBaseline(mission())
ok('baseline_recorded', base.recorded === true && Boolean(base.commit), `commit=${String(base.commit).slice(0, 7)}`)

writeFileSync(path.join(seed, 'src', 'other.mjs'), 'export const other = 1\n')
await git(['add', '.'], seed)
await git(['commit', '-m', 'zwischenstand'], seed)
await git(['push', 'origin', 'main'], seed)
const moved = await checkMissionBaseline(mission())
ok('baseline_moved', moved.moved === true && moved.blocked === undefined && moved.to !== base.commit, `to=${String(moved.to).slice(0, 7)}`)
const ledger = all("SELECT type, data FROM events WHERE type LIKE 'mission.baseline%' ORDER BY seq")
const ledgerText = ledger.map((row) => row.type + ' ' + row.data).join('\n')
ok('baseline_in_ledger', ledgerText.includes('mission.baseline_moved') && ledgerText.includes(moved.to) && ledgerText.includes('checkedAt'), `events=${ledger.length}`)

await git(['rm', 'src/feature.mjs'], seed)
await git(['commit', '-m', 'ziel entfernt'], seed)
await git(['push', 'origin', 'main'], seed)
const blocked = await checkMissionBaseline(mission())
ok('baseline_blocks_when_target_gone', blocked.blocked === 'ziel_weg', `blocked=${blocked.blocked}`)
ok('mission_blocked_with_reason', mission().state === 'blocked', `state=${mission().state}`)

// --- 7./8. Schreib-Guard ----------------------------------------------------
const inside = checkFactoryWrite({ factoryWorktree: cloneDir }, 'src/neu.mjs')
ok('write_inside_worktree_allowed', inside.ok === true && inside.relative === 'src/neu.mjs')
const dotdot = checkFactoryWrite({ factoryWorktree: cloneDir }, '../raus.mjs')
ok('write_dotdot_denied', dotdot.ok === false && dotdot.code === 'ausserhalb', `code=${dotdot.code}`)
const absolute = checkFactoryWrite({ factoryWorktree: cloneDir }, path.join(ROOT, 'factory', 'lib', 'tools.mjs'))
ok('write_main_tree_denied', absolute.ok === false && absolute.code === 'ausserhalb', `code=${absolute.code}`)
const unbound = checkFactoryWrite({}, 'src/neu.mjs')
ok('write_without_worktree_denied', unbound.ok === false && unbound.code === 'kein_fabrik_arbeitsbaum', `code=${unbound.code}`)
// Echter Schreibversuch, kein nur gerechneter Pfad: nach jeder Ablehnung wird
// geprueft, dass die Datei draussen NICHT existiert.
const outside = path.join(DIR, 'aussen')
mkdirSync(outside, { recursive: true })
const dotdotTarget = path.join(DIR, 'data', 'github', 'repos', 'raus.mjs')
let toolCode = ''
try {
  await execTool('write_file', { path: '../raus.mjs', content: 'x' }, { role: 'editor', workspaceRoot: cloneDir, factoryWorktree: cloneDir })
} catch (error) { toolCode = error.code }
ok('tool_write_dotdot_denied', toolCode === 'hook_denied' && !existsSync(dotdotTarget),
  `code=${toolCode} datei=${existsSync(dotdotTarget)}`)
ok('write_denial_recorded', listWriteDenials().some((row) => row.code === 'fabrik-arbeitsbaum'))

const absoluteTarget = path.join(outside, 'absolut.mjs')
let absoluteCode = ''
try {
  await execTool('write_file', { path: absoluteTarget, content: 'x' }, { role: 'editor', workspaceRoot: cloneDir, factoryWorktree: cloneDir })
} catch (error) { absoluteCode = error.code }
ok('tool_write_absolute_denied', absoluteCode === 'hook_denied' && !existsSync(absoluteTarget),
  `code=${absoluteCode} datei=${existsSync(absoluteTarget)}`)

// Symlink im Arbeitsbaum nach draussen: der reale Pfad entscheidet, nicht der
// lexikalische. Ohne Symlink-Recht gibt es keinen Beleg, dann ist der Fall rot.
const linkPath = path.join(cloneDir, 'link-aussen')
symlinkSync(outside, linkPath, 'dir')
let symlinkCode = ''
try {
  await execTool('write_file', { path: 'link-aussen/symlink.mjs', content: 'x' }, { role: 'editor', workspaceRoot: cloneDir, factoryWorktree: cloneDir })
} catch (error) { symlinkCode = error.code }
ok('tool_write_symlink_denied', symlinkCode === 'hook_denied' && !existsSync(path.join(outside, 'symlink.mjs')),
  `code=${symlinkCode} datei=${existsSync(path.join(outside, 'symlink.mjs'))}`)
ok('write_denial_symlink_recorded', listWriteDenials().some((row) => row.code === 'fabrik-arbeitsbaum' && /Symlink/.test(row.reason || '')))

// --- Einfacher Nutzerweg: Job mit repo-Bindung --------------------------------
// Erwartung vorher aufgeschrieben: Ein Job mit repo: 'Owner/Repo' bindet sich
// an den verbundenen Klon, ohne dass der Nutzer einen Workspace registrieren
// oder eine Mission per Hand bauen muss. Der Editor bekommt die edit-Freigabe
// (der Denker nicht), ein unbekanntes Repo wird am Eingang abgelehnt, und der
// Turn loest workspaceRoot + factoryWorktree aus der Bindung auf — erst dann
// darf der Schreib-Guard in den Klon schreiben.
const repoEditor = await enqueue({ role: 'editor', repo: 'Owner/Repo', task: 'Repo-Job: schreibe src/neu.mjs' })
ok('job_repo.editor_bound', repoEditor.repoId === repo.id, `repoId=${repoEditor.repoId}`)
ok('job_repo.editor_edit_approval', (repoEditor.approvals || []).includes('edit'), `approvals=${JSON.stringify(repoEditor.approvals)}`)
const repoReread = jobFromRow(get('SELECT * FROM jobs WHERE id = ?', repoEditor.id))
ok('job_repo.persisted', repoReread?.repoId === repo.id, `repoId=${repoReread?.repoId}`)
const repoThinker = await enqueue({ role: 'thinker', repo: repo.id, task: 'Repo-Job: nur lesen und berichten' })
ok('job_repo.thinker_no_edit', repoThinker.repoId === repo.id && !(repoThinker.approvals || []).includes('edit'),
  `repoId=${repoThinker.repoId}, approvals=${JSON.stringify(repoThinker.approvals)}`)
let repoUnknown = ''
try {
  await enqueue({ role: 'editor', repo: 'nope/nope', task: 'Repo-Job: unbekanntes Repo' })
} catch (error) { repoUnknown = `${error.code}:${error.feld || ''}` }
ok('job_repo.unknown_rejected', repoUnknown === 'bad_request:repo', repoUnknown)
const repoTurn = { job: repoReread }
await prepareTurn(repoTurn)
ok('job_repo.turn_binds_worktree',
  repoTurn.job.factoryWorktree === path.resolve(cloneDir) && repoTurn.job.workspaceRoot === path.resolve(cloneDir),
  `worktree=${repoTurn.job.factoryWorktree}, root=${repoTurn.job.workspaceRoot}`)
// Autonome Fortsetzung: ein offener Repo-Job (blocked/96) mit edit-Freigabe
// bekommt seinen Folgejob ohne Session-Opt-in — und der Folgejob traegt
// dieselbe Repo-Bindung weiter, sonst stuende er wieder im falschen Baum.
run("UPDATE jobs SET state = 'blocked', exit = 96 WHERE id = ?", repoEditor.id)
// Der Vorgaenger hinterlaesst offene Punkte im Contract-Board: Die
// Fortsetzung bekommt genau diese Punkte als Auftrag, nicht den
// Ursprungsauftrag zum zweiten Mal (sonst liest sie wieder alles).
run('UPDATE jobs SET contract = ? WHERE id = ?', JSON.stringify({
  role: 'editor', status: 'blocked', summary: 'Budget erschoepft',
  board: { state: 'blocked', openTasks: ['docs/money.js: per-Row change ergaenzen', 'lib/report.js: Change-Spalte ergaenzen'], handoff: 'Direkt mit der Ersetzung beginnen.' },
}), repoEditor.id)
const continuation = await queueOpenContinuation(repoEditor.id, { source: 'test' })
ok('job_repo.continuation_spawned', Boolean(continuation?.id) && continuation.id !== repoEditor.id,
  `continuation=${continuation?.id || 'keine'}`)
ok('job_repo.continuation_keeps_repo', continuation?.repoId === repo.id && continuation?.replacesJobId === repoEditor.id,
  `repoId=${continuation?.repoId}, ersetzt=${continuation?.replacesJobId}`)
const continuationAgain = await queueOpenContinuation(repoEditor.id, { source: 'test' })
ok('job_repo.continuation_deduped', continuationAgain?.id === continuation?.id && continuationAgain?.deduped === true,
  `again=${continuationAgain?.id}, deduped=${continuationAgain?.deduped}`)
ok('job_repo.continuation_uses_board_tasks',
  String(continuation?.task || '').includes('per-Row change ergaenzen')
    && String(continuation?.task || '').includes('Direkt mit der Ersetzung beginnen')
    && !String(continuation?.task || '').includes('Ursprungsauftrag:'),
  `task=${String(continuation?.task || '').slice(0, 160)}`)
// Lesen im gebundenen Klon: echte Klone liegen unter factory/data und sind
// dort absolut geschuetzt — relativ zum Arbeitsbaum darf das die Lesewege
// nicht sperren, sonst sieht der Editor seine eigenen Zieldateien nicht.
// Der Probe-Klon steht deshalb bewusst unter factory/data wie ein echter.
const dataClone = path.join(ROOT, 'factory', 'data', 'github', 'repos', 'probe-lesezugriff')
mkdirSync(path.join(dataClone, 'src'), { recursive: true })
writeFileSync(path.join(dataClone, 'src', 'feature.mjs'), 'export function doThing() { return "neu" }\n')
const repoReadCtx = { role: 'editor', workspaceRoot: dataClone, factoryWorktree: dataClone, approvals: ['edit'] }
const repoRead = await execTool('read_file', { path: 'src/feature.mjs' }, repoReadCtx).catch((error) => ({ error: error.message }))
ok('job_repo.read_inside_clone', String(repoRead?.text || '').includes('doThing'),
  `error=${repoRead?.error || ''}`)
const repoList = await execTool('list_dir', { path: '.' }, repoReadCtx).catch((error) => ({ error: error.message }))
ok('job_repo.list_inside_clone', Array.isArray(repoList?.entries) && repoList.entries.includes('src/'),
  `error=${repoList?.error || ''}, entries=${JSON.stringify(repoList?.entries)}`)
const repoSearch = await execTool('search_code', { pattern: 'doThing' }, repoReadCtx).catch((error) => ({ error: error.message }))
ok('job_repo.search_inside_clone', (repoSearch?.hits || []).length > 0,
  `error=${repoSearch?.error || ''}, hits=${(repoSearch?.hits || []).length}`)
const repoShell = await execTool('shell', { command: 'ls src' }, repoReadCtx).catch((error) => ({ error: error.message }))
ok('job_repo.shell_inside_clone', repoShell?.ok === true && String(repoShell.stdout || '').includes('feature.mjs'),
  `error=${repoShell?.error || ''}, stdout=${String(repoShell?.stdout || '').slice(0, 80)}`)
// Ersetzen in einer Datei mit CRLF-Zeilenenden: Der Editor sendet seine
// Ausschnitte mit LF (so stehen sie im Modell), die Datei im Klon traegt
// CRLF vom Windows-Checkout. Der Abgleich darf daran nicht scheitern.
writeFileSync(path.join(dataClone, 'src', 'crlf.mjs'), 'export const a = 1\r\nexport const b = 2\r\n')
const repoReplace = await execTool('replace_in_file', { path: 'src/crlf.mjs', oldString: 'export const a = 1\nexport const b = 2', newString: 'export const a = 1\nexport const b = 3' }, repoReadCtx)
  .catch((error) => ({ error: error.message }))
const repoReplaced = await execTool('read_file', { path: 'src/crlf.mjs' }, repoReadCtx).catch(() => null)
ok('job_repo.replace_crlf_tolerant', repoReplace?.written === true && String(repoReplaced?.text || '').includes('b = 3'),
  `error=${repoReplace?.error || ''}`)
rmSync(dataClone, { recursive: true, force: true })

// --- 5./6. Loeschen braucht Bestaetigung im Request -------------------------
const res = () => ({
  statusCode: 0,
  body: '',
  writeHead(code) { this.statusCode = code },
  setHeader() {},
  end(chunk) { this.body = String(chunk || '') },
})
const req = (method) => ({ method, headers: { origin: 'http://127.0.0.1:1', host: '127.0.0.1:1' }, on() {} })
// Der Daemon uebergibt `route` ohne Query; die Query steht in `url`. Genau so
// hier, sonst landet `?confirm=1` im Pfad-Parameter.
const call = async (handler, fullRoute, method) => {
  const response = res()
  const url = new URL('http://127.0.0.1:1' + fullRoute)
  await handler({ req: req(method), res: response, url, route: fullRoute.split('?')[0] })
  return response
}

const sessionDelete = `/api/sessions/${session.id}`
let noConfirm = ''
try { await call(flowRoutes, sessionDelete, 'DELETE') } catch (error) { noConfirm = error.code }
ok('session_delete_without_confirm_denied', noConfirm === 'bad_request', `code=${noConfirm}`)
const sessionGone = await call(flowRoutes, sessionDelete + '?confirm=1', 'DELETE')
ok('session_delete_with_confirm', sessionGone.statusCode === 200, `status=${sessionGone.statusCode}`)

let workspaceNoConfirm = ''
try { await call(systemRoutes, '/api/workspaces/Irgendwas', 'DELETE') } catch (error) { workspaceNoConfirm = error.code }
ok('workspace_delete_without_confirm_denied', workspaceNoConfirm === 'bad_request', `code=${workspaceNoConfirm}`)

const repoRoute = `/api/github/repos/${repo.id}`
let repoNoConfirm = ''
try { await call(githubRoutes, repoRoute, 'DELETE') } catch (error) { repoNoConfirm = error.code }
ok('repo_delete_without_confirm_denied', repoNoConfirm === 'bad_request' && existsSync(cloneDir), `code=${repoNoConfirm}`)
const repoGone = await call(githubRoutes, repoRoute + '?confirm=1&remove=1', 'DELETE')
ok('repo_delete_with_worktree', repoGone.statusCode === 200 && !existsSync(cloneDir), `status=${repoGone.statusCode}`)
ok('repo_row_removed', !get('SELECT id FROM github_repos WHERE id = ?', repo.id))

closeDb()
console.log(failed ? `\n${failed} Fall/Faelle rot` : '\nalle Faelle gruen')
process.exit(failed ? 1 : 0)
