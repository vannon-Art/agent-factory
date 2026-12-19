// Pflichtfaelle fuer Workspace-Registry, Store-Router und Legacy-Umzug:
// getrennte SQLite-Dateien und Event-Logs je Workspace, echte Guards statt
// stiller Defaults, keine Host-Pfade in der oeffentlichen Sicht.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, eq, ok, notOk, includes, throws } from '../helpers/harness.mjs'
import { createWorkspaceRegistry, isWorkspaceId, DEFAULT_WORKSPACE_ID, MAX_WORKSPACES } from '../../factory/runtime/workspaces.mjs'
import { createStoreRouter, migrateLegacyData } from '../../factory/runtime/store-router.mjs'

export const required = [
  'runtime.workspaces.registry_default_env', 'runtime.workspaces.registry_register_persist', 'runtime.workspaces.registry_validation', 'runtime.workspaces.registry_protected_paths',
  'runtime.workspaces.registry_duplicates_nesting', 'runtime.workspaces.registry_readonly_confirm', 'runtime.workspaces.registry_limit', 'runtime.workspaces.registry_remove_guards',
  'runtime.workspaces.public_view_hides_root', 'runtime.workspaces.router_isolation_files', 'runtime.workspaces.router_unknown', 'runtime.workspaces.router_remove_guard_cleanup',
  'runtime.workspaces.router_close_reopen', 'runtime.workspaces.legacy_migration', 'runtime.workspaces.home_defaults',
]

const mkBase = (label) => fs.mkdtempSync(path.join(os.tmpdir(), `factory-${label}-`))
const mkDir = (base, ...parts) => {
  const target = path.join(base, ...parts)
  fs.mkdirSync(target, { recursive: true })
  return target
}
const cleanup = (base) => fs.rmSync(base, { recursive: true, force: true })
const expectCode = (fn, code) => {
  const error = throws(fn)
  eq(error.code, code)
  return error
}
function registryOptions(base, extra = {}) {
  return { file: ':memory:', rootDir: mkDir(base, 'project'), dataDir: mkDir(base, 'data'),
    applyDir: mkDir(base, 'targets'), workspaceRoot: path.join(base, 'default-ws'),
    env: {}, now: () => 1000, ...extra,
  }
}

test('runtime.workspaces.registry_default_env', () => {
  const base = mkBase('ws-env')
  let registry
  try {
    eq(DEFAULT_WORKSPACE_ID, 'default')
    eq(MAX_WORKSPACES, 24)
    const rootDir = mkDir(base, 'project')
    const workspaceRoot = path.join(base, 'default-ws')
    const alphaDir = mkDir(base, 'alpha-env')
    mkDir(rootDir, 'beta-env')
    registry = createWorkspaceRegistry({
      file: ':memory:', rootDir, dataDir: mkDir(base, 'data'), applyDir: mkDir(base, 'targets'), workspaceRoot,
      env: { FACTORY_WORKSPACES: `alpha=${alphaDir},beta=beta-env` },
    })
    const list = registry.list()
    eq(list.map((entry) => entry.id), ['default', 'alpha', 'beta'])
    eq(list[0], { id: 'default', label: 'Default', readOnly: false, available: true, source: 'default', managed: false })
    eq([list[1].readOnly, list[1].available, list[1].source], [true, true, 'env'])
    ok(typeof list[1].label === 'string' && list[1].label.length > 0)
    eq(list[2].source, 'env')
    eq(registry.get('alpha').root, fs.realpathSync(alphaDir))
    eq(registry.get('beta').root, fs.realpathSync(path.join(rootDir, 'beta-env')))
    eq(registry.get('default').root, fs.realpathSync(workspaceRoot))
    ok(fs.existsSync(workspaceRoot), 'Default-Workspace-Root wird angelegt')
    eq(registry.get('fehlt'), null)
    const badEnv = (label, value) => createWorkspaceRegistry(registryOptions(mkDir(base, label), {
      env: { FACTORY_WORKSPACES: value },
    }))
    expectCode(() => badEnv('bad1', 'kaputt'), 'workspace_env_invalid')
    expectCode(() => badEnv('bad2', `x=${path.join(base, 'gibt-es-nicht')}`), 'workspace_env_invalid')
    expectCode(() => badEnv('bad3', `default=${alphaDir}`), 'workspace_env_invalid')
  } finally { registry?.close(); cleanup(base) }
})
test('runtime.workspaces.home_defaults', () => {
  const base = mkBase('ws-home')
  let registry
  try {
    const rootDir = mkDir(base, 'project')
    const home = mkDir(base, 'home')
    for (const parts of [['data'], ['targets', 'default'], ['data', 'x']]) mkDir(home, ...parts)
    registry = createWorkspaceRegistry({ file: ':memory:', rootDir, env: { FACTORY_HOME: home } })
    const expectedDefault = fs.realpathSync(path.join(home, 'workspaces', 'default'))
    eq(registry.get('default').root, expectedDefault)
    ok(fs.existsSync(path.join(home, 'workspaces', 'default')), 'Default-Workspace liegt im FACTORY_HOME')
    expectCode(() => registry.register({ name: 'imdata', path: path.join(home, 'data', 'x'), readOnly: false, confirmWritable: true }), 'workspace_path_protected')
    expectCode(() => registry.register({ name: 'imtarget', path: path.join(home, 'targets', 'default'), readOnly: false, confirmWritable: true }), 'workspace_path_protected')
    registry.close()
    registry = null
    // Explizite Parameter schlagen FACTORY_HOME.
    const ownData = mkDir(base, 'eigen', 'data')
    mkDir(base, 'eigen', 'data', 'y')
    const ownTarget = mkDir(base, 'eigen', 'target'), ownWorkspace = mkDir(base, 'eigen', 'workspace')
    registry = createWorkspaceRegistry({
      file: ':memory:', rootDir, env: { FACTORY_HOME: home },
      dataDir: ownData, applyDir: ownTarget, workspaceRoot: ownWorkspace,
    })
    eq(registry.get('default').root, fs.realpathSync(ownWorkspace))
    expectCode(() => registry.register({ name: 'imown', path: path.join(ownData, 'y'), readOnly: false, confirmWritable: true }), 'workspace_path_protected')
    registry.close()
    registry = null
    // Ohne FACTORY_HOME bleibt das alte .factory-Layout.
    registry = createWorkspaceRegistry({ file: ':memory:', rootDir, env: {} })
    eq(registry.get('default').root, fs.realpathSync(path.join(rootDir, '.factory', 'workspaces', 'default')))
    ok(fs.existsSync(path.join(rootDir, '.factory', 'workspaces', 'default')))
  } finally { registry?.close(); cleanup(base) }
})
test('runtime.workspaces.registry_register_persist', () => {
  const base = mkBase('ws-persist')
  let first
  let second
  try {
    const options = registryOptions(base, { file: path.join(base, 'registry.db') })
    const alphaDir = mkDir(base, 'zones', 'alpha')
    first = createWorkspaceRegistry(options)
    const created = first.register({ name: 'Alpha', path: alphaDir, readOnly: false, confirmWritable: true })
    eq(created, { id: 'Alpha', label: 'Alpha', readOnly: false, available: true, source: 'registry', managed: false })
    eq(first.get('Alpha').root, fs.realpathSync(alphaDir))
    eq(first.register({ name: 'NurLesen', path: mkDir(base, 'zones', 'ro') }).readOnly, true)
    first.close()
    first = null
    second = createWorkspaceRegistry(options)
    eq(second.list().map((entry) => entry.id), ['default', 'Alpha', 'NurLesen'])
    eq([second.get('Alpha').readOnly, second.get('Alpha').root], [false, fs.realpathSync(alphaDir)])
    eq(second.get('NurLesen').readOnly, true)
  } finally { first?.close(); second?.close(); cleanup(base) }
})
test('runtime.workspaces.registry_validation', () => {
  const base = mkBase('ws-validate')
  let registry
  try {
    registry = createWorkspaceRegistry(registryOptions(base))
    ok(isWorkspaceId('a'))
    ok(isWorkspaceId('A1_-x'))
    ok(isWorkspaceId('x'.repeat(64)))
    for (const bad of ['', 'a b', '-a', '_a', 'a/b', 'a.b', 'x'.repeat(65), null, 7]) {
      notOk(isWorkspaceId(bad), `ID ungueltig: ${String(bad)}`)
    }
    const stage = mkDir(base, 'zones', 'valid')
    const filePath = path.join(base, 'datei.txt')
    fs.writeFileSync(filePath, 'x')
    expectCode(() => registry.register(), 'bad_request')
    for (const input of [
      { name: '', path: stage }, { name: '-bad', path: stage }, { name: 'a b', path: stage },
      { name: 7, path: stage }, { name: 'Bad', path: 42 }, { name: 'Bad', path: '' },
      { name: 'Bad', path: null },
    ]) expectCode(() => registry.register(input), 'bad_request')
    expectCode(() => registry.register({ name: 'default', path: stage }), 'workspace_exists')
    for (const badPath of ['relativ/pfad', path.join(base, 'fehlt'), filePath]) {
      const error = expectCode(() => registry.register({ name: 'BadPath', path: badPath }), 'workspace_path_invalid')
      notOk(String(error.message).includes(base), 'Fehlermeldung leakt keinen Host-Pfad')
    }
    eq(registry.list().map((entry) => entry.id), ['default'])
  } finally { registry?.close(); cleanup(base) }
})
test('runtime.workspaces.registry_protected_paths', () => {
  const base = mkBase('ws-protect')
  let registry
  try {
    registry = createWorkspaceRegistry(registryOptions(base))
    const rootDir = path.join(base, 'project')
    const protectedPaths = [
      path.parse(base).root, os.homedir(), rootDir, mkDir(rootDir, 'unter'), mkDir(base, 'data'),
      mkDir(base, 'data', 'unter'), mkDir(base, 'targets'), mkDir(base, 'targets', 'unter'), base,
    ]
    let index = 0
    for (const candidate of protectedPaths) {
      index += 1
      const error = expectCode(() => registry.register({ name: `P${index}`, path: candidate }), 'workspace_path_protected')
      notOk(String(error.message).includes(candidate) || String(error.message).includes(base), 'Pfad bleibt draussen')
    }
    eq(registry.list().map((entry) => entry.id), ['default'])
  } finally { registry?.close(); cleanup(base) }
})
test('runtime.workspaces.registry_duplicates_nesting', () => {
  const base = mkBase('ws-dupe')
  let registry
  try {
    registry = createWorkspaceRegistry(registryOptions(base))
    const parent = mkDir(base, 'zones', 'parent')
    const child = mkDir(base, 'zones', 'parent', 'child')
    const grand = mkDir(base, 'zones', 'grand')
    const outer = mkDir(base, 'zones')
    const other = mkDir(base, 'zones', 'other')
    registry.register({ name: 'parent', path: parent })
    expectCode(() => registry.register({ name: 'same', path: parent }), 'workspace_path_duplicate')
    const alias = path.join(base, 'alias-parent')
    fs.symlinkSync(parent, alias, process.platform === 'win32' ? 'junction' : 'dir')
    expectCode(() => registry.register({ name: 'alias', path: alias }), 'workspace_path_duplicate')
    expectCode(() => registry.register({ name: 'child', path: child }), 'workspace_nested')
    expectCode(() => registry.register({ name: 'outer', path: outer }), 'workspace_nested')
    registry.register({ name: 'grand', path: grand })
    expectCode(() => registry.register({ name: 'grand', path: other }), 'workspace_exists')
    expectCode(() => registry.register({ name: 'parent', path: other }), 'workspace_exists')
  } finally { registry?.close(); cleanup(base) }
})
test('runtime.workspaces.registry_readonly_confirm', () => {
  const base = mkBase('ws-ro')
  let registry
  try {
    registry = createWorkspaceRegistry(registryOptions(base))
    eq(registry.register({ name: 'ro', path: mkDir(base, 'zones', 'ro') }).readOnly, true)
    const roConfirmed = registry.register({ name: 'ro2', path: mkDir(base, 'zones', 'ro2'), readOnly: true, confirmWritable: true })
    eq(roConfirmed.readOnly, true)
    const roDefault = registry.register({ name: 'ro3', path: mkDir(base, 'zones', 'ro3'), confirmWritable: true })
    eq(roDefault.readOnly, true)
    expectCode(() => registry.register({ name: 'rwbad', path: mkDir(base, 'zones', 'rwbad'), readOnly: false }), 'confirm_writable_required')
    expectCode(() => registry.register({ name: 'rwbad2', path: mkDir(base, 'zones', 'rwbad2'), readOnly: false, confirmWritable: 'ja' }), 'confirm_writable_required')
    eq([registry.get('rwbad'), registry.get('rwbad2')], [null, null])
    eq(registry.register({ name: 'rw', path: mkDir(base, 'zones', 'rw'), readOnly: false, confirmWritable: true }).readOnly, false)
  } finally { registry?.close(); cleanup(base) }
})
test('runtime.workspaces.registry_limit', () => {
  const base = mkBase('ws-limit')
  let registry
  try {
    registry = createWorkspaceRegistry(registryOptions(base))
    for (let index = 1; index <= MAX_WORKSPACES - 1; index += 1) {
      eq(registry.register({ name: `w${index}`, path: mkDir(base, 'zones', `w${index}`) }).id, `w${index}`)
    }
    eq(registry.list().length, MAX_WORKSPACES)
    const extraDir = mkDir(base, 'zones', 'w24')
    expectCode(() => registry.register({ name: 'w24', path: extraDir }), 'workspace_limit')
    registry.remove('w23')
    eq(registry.register({ name: 'w24', path: extraDir }).id, 'w24')
    eq(registry.list().length, MAX_WORKSPACES)
  } finally { registry?.close(); cleanup(base) }
})
test('runtime.workspaces.registry_remove_guards', () => {
  const base = mkBase('ws-remove')
  let registry
  try {
    const envDir = mkDir(base, 'zones', 'env')
    registry = createWorkspaceRegistry(registryOptions(base, { env: { FACTORY_WORKSPACES: `envws=${envDir}` } }))
    expectCode(() => registry.remove('default'), 'workspace_protected')
    expectCode(() => registry.remove('envws'), 'workspace_protected')
    expectCode(() => registry.remove('gibt-es-nicht'), 'workspace_missing')
    registry.register({ name: 'reg', path: mkDir(base, 'zones', 'reg') })
    const removed = registry.remove('reg')
    eq([removed.id, removed.source, registry.get('reg')], ['reg', 'registry', null])
    expectCode(() => registry.remove('reg'), 'workspace_missing')
    registry.register({ name: 'weg', path: mkDir(base, 'zones', 'weg') })
    fs.rmSync(path.join(base, 'zones', 'weg'), { recursive: true, force: true })
    eq(registry.list().find((entry) => entry.id === 'weg').available, false)
    eq(registry.list().find((entry) => entry.id === 'default').available, true)
  } finally { registry?.close(); cleanup(base) }
})
test('runtime.workspaces.public_view_hides_root', () => {
  const base = mkBase('ws-public')
  let registry
  try {
    const options = registryOptions(base)
    registry = createWorkspaceRegistry(options)
    registry.register({ name: 'Alpha', path: mkDir(base, 'zones', 'alpha') })
    const list = registry.list()
    for (const entry of list) eq(Object.keys(entry).sort(), ['available', 'id', 'label', 'managed', 'readOnly', 'source'])
    const text = JSON.stringify(list)
    for (const secret of [base, options.rootDir, options.dataDir, options.applyDir, options.workspaceRoot]) {
      notOk(text.includes(secret), `oeffentliche Sicht enthaelt keinen Host-Pfad: ${secret}`)
    }
    includes(Object.keys(registry.get('Alpha')), 'root')
  } finally { registry?.close(); cleanup(base) }
})
test('runtime.workspaces.router_isolation_files', () => {
  const base = mkBase('ws-router')
  let registry
  let router
  try {
    const options = registryOptions(base)
    registry = createWorkspaceRegistry(options)
    registry.register({ name: 'alpha', path: mkDir(base, 'zones', 'alpha'), readOnly: false, confirmWritable: true })
    registry.register({ name: 'beta', path: mkDir(base, 'zones', 'beta'), readOnly: false, confirmWritable: true })
    let tick = 1000
    router = createStoreRouter({ dataDir: options.dataDir, registry, now: () => { tick += 1; return tick } })
    const alpha = router.context('alpha')
    const beta = router.context('beta')
    const fallback = router.context('default')
    eq(router.context('alpha'), alpha, 'Kontext wird gecacht')
    eq([alpha.root, alpha.workspace.root], [fs.realpathSync(path.join(base, 'zones', 'alpha')), alpha.root])
    eq(alpha.store.listJobs(), [])
    for (const id of ['default', 'alpha', 'beta']) {
      ok(fs.existsSync(path.join(options.dataDir, 'stores', id, 'runtime.db')), `SQLite-Datei fuer ${id}`)
    }
    alpha.store.createJob({ id: 'job-alpha', role: 'editor', goal: 'Nur Alpha', now: 10 })
    alpha.eventLog.append({ type: 'job.assigned', jobId: 'job-alpha', payload: { state: 'queued' } })
    beta.store.createJob({ id: 'job-beta', role: 'editor', goal: 'Nur Beta', now: 11 })
    beta.eventLog.append({ type: 'job.assigned', jobId: 'job-beta', payload: { state: 'queued' } })
    eq([alpha.store.listJobs().map((job) => job.id), beta.store.listJobs().map((job) => job.id)], [['job-alpha'], ['job-beta']])
    eq([fallback.store.listJobs(), fallback.workspace.list()], [[], []])
    const alphaLogPath = path.join(options.dataDir, 'stores', 'alpha', 'events.jsonl')
    const betaLogPath = path.join(options.dataDir, 'stores', 'beta', 'events.jsonl')
    ok(fs.existsSync(alphaLogPath) && fs.existsSync(betaLogPath), 'Event-Logs liegen getrennt auf Platte')
    const alphaLog = fs.readFileSync(alphaLogPath, 'utf8')
    const betaLog = fs.readFileSync(betaLogPath, 'utf8')
    includes(alphaLog, 'job-alpha')
    notOk(alphaLog.includes('job-beta'))
    includes(betaLog, 'job-beta')
    notOk(betaLog.includes('job-alpha'))
    eq([alpha.eventLog.lastSeq(), beta.eventLog.lastSeq(), fallback.eventLog.lastSeq()], [1, 1, 0])
    eq([router.hasActiveJobs('alpha'), router.hasActiveJobs('default')], [true, false])
    eq(router.list(), registry.list())
  } finally { router?.close(); registry?.close(); cleanup(base) }
})
test('runtime.workspaces.router_unknown', () => {
  const base = mkBase('ws-unknown')
  let registry
  let router
  try {
    const options = registryOptions(base)
    registry = createWorkspaceRegistry(options)
    router = createStoreRouter({ dataDir: options.dataDir, registry })
    for (const id of ['fehlt', '', '../fehlt']) expectCode(() => router.context(id), 'unknown_workspace')
    expectCode(() => router.hasActiveJobs('fehlt'), 'unknown_workspace')
    expectCode(() => router.remove('fehlt'), 'workspace_missing')
  } finally { router?.close(); registry?.close(); cleanup(base) }
})
test('runtime.workspaces.router_remove_guard_cleanup', () => {
  const base = mkBase('ws-cleanup')
  let registry
  let router
  try {
    const options = registryOptions(base)
    const envDir = mkDir(base, 'zones', 'envws')
    registry = createWorkspaceRegistry({ ...options, env: { FACTORY_WORKSPACES: `envws=${envDir}` } })
    registry.register({ name: 'alpha', path: mkDir(base, 'zones', 'alpha'), readOnly: false, confirmWritable: true })
    router = createStoreRouter({ dataDir: options.dataDir, registry })
    expectCode(() => router.remove('default'), 'workspace_protected')
    expectCode(() => router.remove('envws'), 'workspace_protected')
    expectCode(() => router.remove('fehlt'), 'workspace_missing')
    const alpha = router.context('alpha')
    alpha.store.createJob({ id: 'job-1', role: 'editor', goal: 'Laeuft noch', now: 1 })
    eq(router.hasActiveJobs('alpha'), true)
    expectCode(() => router.remove('alpha'), 'workspace_busy')
    ok(registry.get('alpha'), 'Eintrag bleibt bei busy erhalten')
    ok(fs.existsSync(path.join(options.dataDir, 'stores', 'alpha', 'runtime.db')))
    alpha.store.finishJob('job-1', { state: 'running', now: 2 })
    expectCode(() => router.remove('alpha'), 'workspace_busy')
    alpha.store.finishJob('job-1', { state: 'complete', exit: 0, now: 3 })
    eq(router.hasActiveJobs('alpha'), false)
    eq(router.remove('alpha'), { removed: true, id: 'alpha' })
    eq(registry.get('alpha'), null)
    notOk(fs.existsSync(path.join(options.dataDir, 'stores', 'alpha')))
    expectCode(() => router.context('alpha'), 'unknown_workspace')
    ok(fs.existsSync(path.join(options.dataDir, 'stores', 'default', 'runtime.db')), 'Default-Store bleibt')
  } finally { router?.close(); registry?.close(); cleanup(base) }
})
test('runtime.workspaces.router_close_reopen', () => {
  const base = mkBase('ws-reopen')
  let registry
  let router
  try {
    const options = registryOptions(base, { file: path.join(base, 'registry.db') })
    registry = createWorkspaceRegistry(options)
    registry.register({ name: 'alpha', path: mkDir(base, 'zones', 'alpha'), readOnly: false, confirmWritable: true })
    router = createStoreRouter({ dataDir: options.dataDir, registry })
    const alpha = router.context('alpha')
    alpha.store.createJob({ id: 'job-persist', role: 'editor', goal: 'Bleibt', now: 5 })
    alpha.eventLog.append({ type: 'job.assigned', jobId: 'job-persist', payload: { state: 'queued' } })
    router.close()
    router = null
    registry.close()
    registry = null
    registry = createWorkspaceRegistry(options)
    router = createStoreRouter({ dataDir: options.dataDir, registry })
    const reopened = router.context('alpha')
    eq(reopened.store.listJobs().map((job) => job.id), ['job-persist'])
    eq(reopened.eventLog.lastSeq(), 1)
    eq(reopened.eventLog.list().map((event) => event.jobId), ['job-persist'])
    eq(router.context('default').store.listJobs(), [])
  } finally { router?.close(); registry?.close(); cleanup(base) }
})
test('runtime.workspaces.legacy_migration', () => {
  const base = mkBase('ws-legacy')
  try {
    const dataDir = mkDir(base, 'data')
    const legacyDb = path.join(dataDir, 'runtime.db')
    fs.writeFileSync(legacyDb, 'db-alt')
    fs.writeFileSync(`${legacyDb}-wal`, 'wal-alt')
    fs.writeFileSync(`${legacyDb}-shm`, 'shm-alt')
    fs.writeFileSync(path.join(dataDir, 'runtime-events.jsonl'), '{"seq":1}\n')
    eq(migrateLegacyData({ dataDir }), { migratedDb: true, migratedEvents: true })
    const targetDir = path.join(dataDir, 'stores', 'default')
    eq(fs.readFileSync(path.join(targetDir, 'runtime.db'), 'utf8'), 'db-alt')
    eq(fs.readFileSync(path.join(targetDir, 'runtime.db-wal'), 'utf8'), 'wal-alt')
    eq(fs.readFileSync(path.join(targetDir, 'runtime.db-shm'), 'utf8'), 'shm-alt')
    eq(fs.readFileSync(path.join(targetDir, 'events.jsonl'), 'utf8'), '{"seq":1}\n')
    for (const name of ['runtime.db', 'runtime.db-wal', 'runtime.db-shm', 'runtime-events.jsonl']) {
      notOk(fs.existsSync(path.join(dataDir, name)), `${name} ist umgezogen`)
    }
    eq(migrateLegacyData({ dataDir }), { migratedDb: false, migratedEvents: false })
    fs.writeFileSync(legacyDb, 'db-neu')
    eq(migrateLegacyData({ dataDir }), { migratedDb: false, migratedEvents: false })
    eq(fs.readFileSync(path.join(targetDir, 'runtime.db'), 'utf8'), 'db-alt', 'Ziel wird nie ueberschrieben')
    const secondData = mkDir(base, 'data2')
    fs.writeFileSync(path.join(secondData, 'runtime.db'), 'nur-db')
    eq(migrateLegacyData({ dataDir: secondData }), { migratedDb: true, migratedEvents: false })
    eq(fs.readFileSync(path.join(secondData, 'stores', 'default', 'runtime.db'), 'utf8'), 'nur-db')
    eq(migrateLegacyData({ dataDir: mkDir(base, 'data3') }), { migratedDb: false, migratedEvents: false })
  } finally {
    cleanup(base)
  }
})
