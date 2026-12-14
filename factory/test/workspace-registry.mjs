// Workspace-Registry: Env-Eintraege bleiben unveraenderlich, UI-Eintraege
// brauchen eine explizite Bestaetigung und werden gegen echte Verzeichnisse,
// Dateisystemwurzel und geschuetzte interne Pfade validiert. Kein Daemon, kein
// Browser, keine echten Host-Pfade in der Listen-API.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(here, '../..')
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-workspaces-'))
const envDir = path.join(work, 'env')
const roDir = path.join(work, 'readonly')
const regDir = path.join(work, 'registry')
const writeDir = path.join(work, 'writable')
const childDir = path.join(regDir, 'unterordner')
fs.mkdirSync(envDir, { recursive: true })
fs.mkdirSync(roDir, { recursive: true })
fs.mkdirSync(childDir, { recursive: true })
fs.mkdirSync(writeDir, { recursive: true })
fs.writeFileSync(path.join(regDir, 'notiz.txt'), 'kein Verzeichnis\n')

process.env.FACTORY_DB = path.join(work, 'factory.db')
process.env.FACTORY_WORKSPACES = `Env=${envDir}|rw;Ro=${roDir};Data=${path.join(ROOT, 'factory', 'data')}|rw`

const {
  browseWorkspaceDirectories,
  getWorkspace,
  listWorkspaces,
  registerWorkspace,
  removeWorkspace,
} = await import('../lib/workspaces.mjs')
const { isAbsoluteProtectedPath } = await import('../lib/paths.mjs')
const { systemRoutes } = await import('../server/routes/system.mjs')

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  workspaces.${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  workspaces.${name}${detail ? ` — ${detail}` : ''}`) }
}
const throws = (fn, pattern) => {
  try { fn(); return false } catch (error) {
    return pattern ? pattern.test(error.message) : true
  }
}
const rejects = async (fn, pattern) => {
  try { await fn(); return false } catch (error) {
    return pattern ? pattern.test(error.message) : true
  }
}
const samePath = (a, b) => process.platform === 'win32'
  ? String(a).toLowerCase() === String(b).toLowerCase()
  : a === b

const envEntry = listWorkspaces().find((entry) => entry.id === 'Env')
ok('env_entry_visible', Boolean(envEntry) && envEntry.source === 'env' && envEntry.removable === false)
ok('env_entry_has_no_root', envEntry && !('root' in envEntry) && !('path' in envEntry))
const protectedEnv = listWorkspaces().find((entry) => entry.id === 'Data')
ok('env_protected_root_inactive', protectedEnv?.available === false && protectedEnv.reason === 'geschuetzt')
const roEntry = listWorkspaces().find((entry) => entry.id === 'Ro')
ok('env_read_only_without_mountinfo',
  fs.existsSync('/proc/self/mountinfo')
    ? roEntry?.available === false && roEntry.reason === 'nicht_read_only'
    : roEntry?.available === true && roEntry.readOnly === true,
  JSON.stringify(roEntry))

ok('confirm_required', throws(() => registerWorkspace({ name: 'Reg', path: regDir }), /bestaetigt/))
ok('relative_path_rejected', throws(() => registerWorkspace({ name: 'Reg', path: 'registry', confirm: true }), /absolut/))
ok('missing_path_is_not_leaked',
  throws(() => registerWorkspace({ name: 'Reg', path: path.join(work, 'fehlt-geheim'), confirm: true }), /nicht erreichbar/) &&
  !listWorkspaces().some((entry) => entry.id === 'Reg'))
ok('file_is_not_a_workspace', throws(() => registerWorkspace({ name: 'Reg', path: path.join(regDir, 'notiz.txt'), confirm: true }), /kein Verzeichnis/))
ok('writable_protected_path_rejected',
  throws(() => registerWorkspace({
    name: 'UIWritable', path: path.join(ROOT, 'factory', 'ui'), readOnly: false, confirm: true, confirmWritable: true,
  }), /schreibgeschuetzt/))
ok('filesystem_root_rejected', throws(() => registerWorkspace({ name: 'Root', path: path.parse(regDir).root, confirm: true }), /Dateisystemwurzel/))
ok('protected_internal_path_rejected',
  throws(() => registerWorkspace({ name: 'Data', path: path.join(ROOT, 'factory', 'data'), confirm: true }), /geschuetzter interner Pfad/) &&
  isAbsoluteProtectedPath(path.join(ROOT, 'factory', 'data', 'factory.db')))

const { execTool } = await import('../lib/tools.mjs')
const parentRoot = path.dirname(ROOT)
const parentRelative = path.relative(parentRoot, path.join(ROOT, 'factory', 'data', 'factory.db'))
let parentReadBlocked = false
try {
  await execTool('read_file', { path: parentRelative }, {
    role: 'code-researcher', jobId: 'job-workspace-test', workspaceRoot: parentRoot, approvals: [],
  })
} catch (error) {
  parentReadBlocked = /gesperrt/.test(error.message)
}
ok('absolute_guard_blocks_parent_workspace', parentReadBlocked, parentRelative)

const reg = registerWorkspace({ name: 'Reg', path: regDir, readOnly: true, confirm: true })
ok('registry_entry_registered', reg.id === 'Reg' && reg.source === 'registry' && reg.removable === true && reg.readOnly === true)
ok('registry_entry_has_no_root', !('root' in reg) && !('path' in reg))
const merged = listWorkspaces()
ok('registry_is_merged_with_env', merged.some((entry) => entry.id === 'Env') && merged.some((entry) => entry.id === 'Reg'))
ok('get_workspace_resolves_registry', samePath(getWorkspace('Reg')?.root, fs.realpathSync(regDir)))
ok('duplicate_name_rejected', throws(() => registerWorkspace({ name: 'Reg', path: writeDir, confirm: true }), /existiert bereits/))
ok('duplicate_realpath_rejected', throws(() => registerWorkspace({ name: 'RegAlias', path: regDir, confirm: true }), /bereits als Reg/))
ok('env_realpath_duplicate_rejected', throws(() => registerWorkspace({ name: 'EnvAlias', path: envDir, confirm: true }), /bereits als Env/))

let symlinkPath = ''
let insideLink = ''
try {
  symlinkPath = path.join(work, 'reg-link')
  fs.symlinkSync(regDir, symlinkPath, process.platform === 'win32' ? 'junction' : 'dir')
  insideLink = path.join(regDir, 'link-unterordner')
  fs.symlinkSync(childDir, insideLink, process.platform === 'win32' ? 'junction' : 'dir')
} catch {
  symlinkPath = ''
  insideLink = ''
}
ok('symlink_realpath_duplicate_rejected', !symlinkPath || throws(() => registerWorkspace({ name: 'RegLink', path: symlinkPath, confirm: true }), /bereits als Reg/))
ok('write_requires_separate_confirmation',
  throws(() => registerWorkspace({ name: 'Write', path: writeDir, readOnly: false, confirm: true }), /separat bestaetigt/))
const write = registerWorkspace({ name: 'Write', path: writeDir, readOnly: false, confirm: true, confirmWritable: true })
ok('write_allowed_after_confirmation', write.id === 'Write' && write.readOnly === false)

let browseOriginBlocked = false
try {
  await systemRoutes({
    req: { method: 'GET', headers: { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' } },
    res: {},
    url: new URL('http://127.0.0.1/api/workspaces/browse?path=' + encodeURIComponent(regDir)),
    route: '/api/workspaces/browse',
  })
} catch (error) {
  browseOriginBlocked = error?.code === 'forbidden'
}
ok('browse_route_blocks_cross_origin', browseOriginBlocked)

const listing = await browseWorkspaceDirectories(regDir)
ok('browse_lists_only_directories', samePath(listing.path, fs.realpathSync(regDir)) &&
  listing.entries.includes('unterordner') && !listing.entries.includes('notiz.txt'),
  JSON.stringify({ path: listing.path, real: fs.realpathSync(regDir), entries: listing.entries }))
ok('browse_has_parent', samePath(listing.parent, fs.realpathSync(work)),
  JSON.stringify({ parent: listing.parent, real: fs.realpathSync(work) }))
ok('browse_skips_directory_symlink', !insideLink || !listing.entries.includes('link-unterordner'))
ok('browse_rejects_relative_path', await rejects(() => browseWorkspaceDirectories('registry'), /absolut/))
ok('browse_rejects_protected_path', await rejects(() => browseWorkspaceDirectories(path.join(ROOT, '.git')), /geschuetzter interner Pfad/))

ok('env_entry_cannot_be_removed', throws(() => removeWorkspace('Env'), /Env-Workspaces/))

// Eine Session bindet ihren Workspace; ein Registry-Loeschvorgang darf diese
// Bindung nicht unterlaufen. Der Fall ist bewusst archived: auch ein spaeter
// wiederhergestelltes Archiv braucht den Workspace noch.
const { run, withWorkspace } = await import('../lib/db.mjs')
const now = new Date().toISOString()
withWorkspace('Reg', () => run(
  `INSERT INTO sessions(id, name, project, state, workspace, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?)`,
  'session-workspace-guard', 'Workspace-Guard', 'factory', 'archived', 'Reg', now, now,
))
let sessionBlocked = null
try { removeWorkspace('Reg') } catch (error) { sessionBlocked = error }
ok('remove_blocked_by_session',
  sessionBlocked?.code === 'conflict' && /Session/.test(sessionBlocked.message) && listWorkspaces().some((entry) => entry.id === 'Reg'),
  sessionBlocked?.message || 'kein Fehler')
withWorkspace('Reg', () => run('DELETE FROM sessions WHERE id = ?', 'session-workspace-guard'))

ok('registry_entry_removed', removeWorkspace('Reg').removed === true && !listWorkspaces().some((entry) => entry.id === 'Reg'))
ok('removed_folder_stays', fs.existsSync(regDir))
ok('unknown_remove_rejected', throws(() => removeWorkspace('Unbekannt'), /unbekannt/))
ok('registry_can_be_registered_again', registerWorkspace({ name: 'Reg', path: regDir, confirm: true }).id === 'Reg')

// Ein noch nicht beendeter Job haelt den Workspace ebenfalls. Erst nach dem
// terminalen Zustand darf der Eintrag verschwinden.
withWorkspace('Reg', () => run(
  `INSERT INTO jobs(id, role, task, state, workspace, created_at)
   VALUES (?, ?, ?, ?, ?, ?)`,
  'job-workspace-guard', 'thinker', 'Workspace-Guard', 'queued', 'Reg', now,
))
let jobBlocked = null
try { removeWorkspace('Reg') } catch (error) { jobBlocked = error }
ok('remove_blocked_by_queued_job',
  jobBlocked?.code === 'conflict' && /Job/.test(jobBlocked.message) && listWorkspaces().some((entry) => entry.id === 'Reg'),
  jobBlocked?.message || 'kein Fehler')
withWorkspace('Reg', () => run("UPDATE jobs SET state = 'complete' WHERE id = ?", 'job-workspace-guard'))
ok('remove_after_job_terminal', removeWorkspace('Reg').removed === true)
withWorkspace('Reg', () => run('DELETE FROM jobs WHERE id = ?', 'job-workspace-guard'))

// Baum-Loeschen ist eine ausdrueckliche Wahl: ohne Flag bleibt der Ordner,
// mit Flag faellt er — aber nie ein Profil-, Wurzel- oder Factory-Baum. Die
// Listen-API zeigt nur den Ordnernamen, nie den absoluten Pfad.
const treeDir = path.join(work, 'tree-projekt')
fs.mkdirSync(path.join(treeDir, 'src'), { recursive: true })
fs.writeFileSync(path.join(treeDir, 'src', 'datei.txt'), 'baum\n')
const treeReg = registerWorkspace({ name: 'TreeProj', path: treeDir, readOnly: true, confirm: true })
ok('folder_name_exposed_no_path',
  treeReg.folder === 'tree-projekt' && !('root' in treeReg) && !('path' in treeReg),
  JSON.stringify(treeReg))
ok('tree_deleted_with_entry',
  removeWorkspace('TreeProj', { deleteTree: true }).treeDeleted === true && !fs.existsSync(treeDir))

const shellDir = path.join(work, 'Desktop')
fs.mkdirSync(shellDir, { recursive: true })
registerWorkspace({ name: 'ShellFold', path: shellDir, confirm: true })
let shellBlocked = null
try { removeWorkspace('ShellFold', { deleteTree: true }) } catch (error) { shellBlocked = error }
ok('tree_delete_refuses_shell_folder',
  shellBlocked?.code === 'conflict' && fs.existsSync(shellDir) && listWorkspaces().some((e) => e.id === 'ShellFold'),
  shellBlocked?.message || 'kein Fehler')
ok('shell_folder_registry_only_removable',
  removeWorkspace('ShellFold').treeDeleted === false && fs.existsSync(shellDir))

const treeParentDir = path.join(work, 'elternbaum')
const treeChildDir = path.join(treeParentDir, 'kindbaum')
fs.mkdirSync(treeChildDir, { recursive: true })
registerWorkspace({ name: 'KindBaum', path: treeChildDir, confirm: true })
registerWorkspace({ name: 'ElternBaum', path: treeParentDir, confirm: true })
let ancestorBlocked = null
try { removeWorkspace('ElternBaum', { deleteTree: true }) } catch (error) { ancestorBlocked = error }
ok('tree_delete_refuses_ancestor',
  ancestorBlocked?.code === 'conflict' && fs.existsSync(treeChildDir) && listWorkspaces().some((e) => e.id === 'ElternBaum'),
  ancestorBlocked?.message || 'kein Fehler')
ok('child_tree_deleted_first',
  removeWorkspace('KindBaum', { deleteTree: true }).treeDeleted === true && !fs.existsSync(treeChildDir))
ok('parent_tree_deleted_after_child',
  removeWorkspace('ElternBaum', { deleteTree: true }).treeDeleted === true && !fs.existsSync(treeParentDir))

ok('env_tree_delete_refused',
  throws(() => removeWorkspace('Env', { deleteTree: true }), /Env-Workspaces/))

// Store je Workspace: eine gebundene Session lebt nur in stores/<id>/, eine
// ungebundene nur global — beide Zustaende und das Loeschen werden geprueft.
const {
  createSession: createStoreSession,
  deleteSession: deleteStoreSession,
  listSessions: listStoreSessions,
} = await import('../lib/session/lifecycle.mjs')
const { get: dbGet, withGlobal: dbWithGlobal, withWorkspace: dbWithWorkspace } = await import('../lib/db.mjs')
const boundSession = createStoreSession({ name: 'Store-Probe', workspace: 'Write' })
const plainSession = createStoreSession({ name: 'Global-Probe' })
const inWs = dbWithWorkspace('Write', () => dbGet('SELECT id FROM sessions WHERE id = ?', boundSession.id))
const inGlobalBound = dbWithGlobal(() => dbGet('SELECT id FROM sessions WHERE id = ?', boundSession.id))
const inWsPlain = dbWithWorkspace('Write', () => dbGet('SELECT id FROM sessions WHERE id = ?', plainSession.id))
const inGlobalPlain = dbWithGlobal(() => dbGet('SELECT id FROM sessions WHERE id = ?', plainSession.id))
ok('store_bound_session_in_ws_only',
  Boolean(inWs) && !inGlobalBound && !inWsPlain && Boolean(inGlobalPlain),
  JSON.stringify({ inWs: Boolean(inWs), inGlobalBound: Boolean(inGlobalBound), inWsPlain: Boolean(inWsPlain), inGlobalPlain: Boolean(inGlobalPlain) }))
ok('store_list_merges_stores',
  listStoreSessions().some((s) => s.id === boundSession.id) && listStoreSessions().some((s) => s.id === plainSession.id))
let writeBlocked = null
try { removeWorkspace('Write') } catch (error) { writeBlocked = error }
ok('store_bound_session_blocks_remove',
  writeBlocked?.code === 'conflict' && /Session/.test(writeBlocked.message),
  writeBlocked?.message || 'kein Fehler')
deleteStoreSession(boundSession.id)
deleteStoreSession(plainSession.id)
ok('store_sessions_deleted_in_place',
  !dbWithWorkspace('Write', () => dbGet('SELECT id FROM sessions WHERE id = ?', boundSession.id)) &&
  !dbWithGlobal(() => dbGet('SELECT id FROM sessions WHERE id = ?', plainSession.id)))

const storeTreeDir = path.join(work, 'store-baum')
fs.mkdirSync(storeTreeDir, { recursive: true })
registerWorkspace({ name: 'StoreTreeDel', path: storeTreeDir, confirm: true })
const treeSession = createStoreSession({ name: 'Baum-Probe', workspace: 'StoreTreeDel' })
const treeStoreDir = path.join(path.dirname(process.env.FACTORY_DB), 'stores', 'StoreTreeDel')
ok('store_file_created_for_workspace', fs.existsSync(path.join(treeStoreDir, 'factory.db')), treeStoreDir)
deleteStoreSession(treeSession.id)
const treeResult = removeWorkspace('StoreTreeDel', { deleteTree: true })
ok('tree_delete_removes_store_too',
  treeResult.treeDeleted === true && !fs.existsSync(storeTreeDir) && !fs.existsSync(treeStoreDir))

// Die Suite oeffnet die gemeinsame DB fuer die Registry. Erst schliessen, dann
// Temp-Baum entfernen; unter Windows wuerde die offene SQLite-Datei sonst den
// Ordner sperren.
const { closeDb } = await import('../lib/db.mjs')
closeDb()
// Testaufbau: Fehler absichtlich ignoriert
try { fs.rmSync(work, { recursive: true, force: true }) } catch {}

if (failed) {
  console.error(`${failed} Workspace-Pruefung(en) rot`)
  process.exitCode = 1
} else {
  console.log('Workspace-Registry gruen')
}
