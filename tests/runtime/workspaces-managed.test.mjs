// Pflichtfaelle fuer verwaltete Workspaces unter .factory/workspaces:
// Anlegen ohne Pfad, relativer Ordner fuer den Nutzer, Schutz externer Pfade
// und Entfernen samt Ordner nur fuer verwaltete Workspaces.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, eq, ok, notOk, throws } from '../helpers/harness.mjs'
import { createWorkspaceRegistry } from '../../factory/runtime/workspaces.mjs'
import { createStoreRouter } from '../../factory/runtime/store-router.mjs'

export const required = [
  'runtime.workspaces_managed.create_without_path',
  'runtime.workspaces_managed.validation_and_duplicates',
  'runtime.workspaces_managed.public_location_relative',
  'runtime.workspaces_managed.router_remove_deletes_managed_only',
  'runtime.workspaces_managed.discovered_folders_shown_safely',
]

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'factory-managed-'))
const mkDir = (base, ...parts) => {
  const dir = path.join(base, ...parts)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function setup(base, extra = {}) {
  const rootDir = mkDir(base, 'project')
  const dataDir = mkDir(rootDir, '.factory', 'data')
  const applyDir = mkDir(rootDir, '.factory', 'targets', 'default')
  const managedRoot = path.join(rootDir, '.factory', 'workspaces')
  mkDir(rootDir, '.factory', 'workspaces', 'default')
  const registry = createWorkspaceRegistry({
    file: path.join(dataDir, 'registry.db'),
    rootDir, dataDir, applyDir,
    workspaceRoot: path.join(managedRoot, 'default'),
    managedRoot, env: {}, now: () => 1000, ...extra,
  })
  return { rootDir, dataDir, applyDir, managedRoot, registry }
}

test('runtime.workspaces_managed.create_without_path', () => {
  const base = tmp()
  let registry
  try {
    const env = setup(base)
    registry = env.registry
    const created = registry.register({ name: 'todo-shell' })
    eq(created.id, 'todo-shell')
    eq(created.readOnly, false, 'verwalteter Workspace ist beschreibbar')
    eq(created.source, 'registry')
    eq(created.available, true)
    eq(created.location, '.factory/workspaces/todo-shell')
    eq(created.managed, true)
    const dir = path.join(env.managedRoot, 'todo-shell')
    ok(fs.statSync(dir).isDirectory(), 'Ordner wird physisch angelegt')
    eq(registry.get('todo-shell').root, fs.realpathSync(dir))
    eq(registry.get('todo-shell').managed, true)
    const target = path.join(env.rootDir, '.factory', 'targets', 'workspaces', 'todo-shell')
    ok(fs.statSync(target).isDirectory(), 'Neubau bekommt ein getrenntes Anwendungsziel')
    const list = registry.list()
    eq(list.map((entry) => entry.id), ['default', 'todo-shell'])
    eq(list[0].location, '.factory/workspaces/default')
    // Ohne confirmWritable, weil die Factory den Ordner selbst verwaltet.
    eq(registry.register({ name: 'lesen', readOnly: true }).readOnly, true)
    notOk(fs.existsSync(path.join(env.rootDir, '.factory', 'targets', 'workspaces', 'lesen')), 'schreibgeschuetzter Workspace bekommt kein Ziel')
  } finally { registry?.close(); fs.rmSync(base, { recursive: true, force: true }) }
})

test('runtime.workspaces_managed.validation_and_duplicates', () => {
  const base = tmp()
  let registry
  try {
    const env = setup(base)
    registry = env.registry
    eq(throws(() => registry.register({ name: 'bad name' })).code, 'bad_request')
    eq(throws(() => registry.register({ name: 'default' })).code, 'workspace_exists')
    registry.register({ name: 'alpha' })
    eq(throws(() => registry.register({ name: 'alpha' })).code, 'workspace_exists')
    // Vorhandene Ordner werden nie adoptiert und nie geloescht.
    const env2 = setup(mkDir(base, 'zweite'))
    try {
      const notesDir = mkDir(env2.managedRoot, 'notes')
      fs.writeFileSync(path.join(notesDir, 'wichtig.txt'), 'bleibt\n')
      eq(throws(() => env2.registry.register({ name: 'notes' })).code, 'workspace_exists')
      eq(fs.readFileSync(path.join(notesDir, 'wichtig.txt'), 'utf8'), 'bleibt\n')
      fs.writeFileSync(path.join(env2.managedRoot, 'datei'), 'x')
      eq(throws(() => env2.registry.register({ name: 'datei' })).code, 'workspace_path_duplicate')
      // Expliziter Pfad in den verwalteten Bereich bleibt verboten.
      const externDir = mkDir(env2.managedRoot, 'extern')
      eq(throws(() => env2.registry.register({
        name: 'fremd', path: externDir, readOnly: false, confirmWritable: true,
      })).code, 'workspace_path_protected')
      // Symlink auf einen externen Ordner wird nicht als verwaltet angelegt.
      const target = mkDir(base, 'weit-weg')
      let linked = false
      try {
        fs.symlinkSync(target, path.join(env2.managedRoot, 'link'), 'junction')
        linked = true
      } catch { /* Plattform ohne Symlink-Rechte: naechster Fall deckt es ab */ }
      if (linked) {
        eq(throws(() => env2.registry.register({ name: 'link' })).code, 'workspace_path_duplicate')
        notOk(env2.registry.list().some((entry) => entry.id === 'link'))
      }
    } finally { env2.registry.close() }
    // Ohne managedRoot kein verwalteter Modus.
    const plainBase = mkDir(base, 'ohne')
    const plain = createWorkspaceRegistry({
      file: ':memory:', rootDir: mkDir(plainBase, 'project'), dataDir: mkDir(plainBase, 'data'),
      applyDir: mkDir(plainBase, 'targets'), workspaceRoot: path.join(plainBase, 'default-ws'), env: {},
    })
    try {
      eq(throws(() => plain.register({ name: 'x' })).code, 'workspace_path_invalid')
      eq(throws(() => plain.register({ name: 'x', path: '' })).code, 'bad_request')
    } finally { plain.close() }
  } finally { registry?.close(); fs.rmSync(base, { recursive: true, force: true }) }
})

test('runtime.workspaces_managed.public_location_relative', () => {
  const base = tmp()
  let registry
  try {
    const env = setup(base)
    registry = env.registry
    const external = mkDir(base, 'extern', 'projekt')
    const created = registry.register({ name: 'extern', path: external, readOnly: false, confirmWritable: true })
    notOk(Object.hasOwn(created, 'location'), 'externer Host-Pfad bleibt draussen')
    notOk(JSON.stringify(registry.list()).includes(base), 'Liste leakt keinen Host-Pfad')
    eq(registry.get('extern').managed, false)
    // Env-Workspace ist nie verwaltet, auch wenn er unter dem managedRoot liegt.
    const envDir = mkDir(base, 'env-dir')
    const env2 = setup(mkDir(base, 'env-test'), {
      env: { FACTORY_WORKSPACES: `team=${envDir}` },
    })
    try {
      eq(env2.registry.get('team').managed, false)
      notOk(Object.hasOwn(env2.registry.list().find((entry) => entry.id === 'team'), 'location'))
    } finally { env2.registry.close() }
  } finally { registry?.close(); fs.rmSync(base, { recursive: true, force: true }) }
})

test('runtime.workspaces_managed.router_remove_deletes_managed_only', () => {
  const base = tmp()
  let router
  let registry
  try {
    const env = setup(base)
    registry = env.registry
    router = createStoreRouter({ dataDir: env.dataDir, registry, now: () => 1 })
    registry.register({ name: 'managed' })
    const externalDir = mkDir(base, 'extern')
    fs.writeFileSync(path.join(externalDir, 'wichtig.txt'), 'bleibt\n')
    registry.register({ name: 'extern', path: externalDir, readOnly: false, confirmWritable: true })
    router.context('managed').store.createJob({ id: 'j1', role: 'editor', goal: 'offen', now: 5 })
    eq(throws(() => router.remove('managed'), /aktive Jobs/).code, 'workspace_busy')
    router.context('managed').store.finishJob('j1', { state: 'complete', exit: 0, now: 9 })
    router.remove('managed')
    notOk(fs.existsSync(path.join(env.managedRoot, 'managed')), 'verwalteter Ordner wird mit entfernt')
    notOk(fs.existsSync(path.join(env.dataDir, 'stores', 'managed')))
    router.remove('extern')
    ok(fs.existsSync(path.join(externalDir, 'wichtig.txt')), 'externer Ordner bleibt erhalten')
    // Schreibgeschuetzter verwalteter Workspace bleibt geschuetzt und stehen.
    registry.register({ name: 'lesen', readOnly: true })
    const lesenDir = path.join(env.managedRoot, 'lesen')
    fs.writeFileSync(path.join(lesenDir, 'notiz.txt'), 'bleibt\n')
    // Der Store muss vor dem verbotenen Entfernen existieren, sonst beweist der
    // Fehler nur die Registry-Pruefung und nicht den Schutz im Router selbst.
    router.context('lesen')
    const lesenStore = path.join(env.dataDir, 'stores', 'lesen')
    ok(fs.existsSync(lesenStore), 'Store des readOnly-Workspace existiert')
    eq(throws(() => router.remove('lesen')).code, 'workspace_protected')
    ok(fs.existsSync(path.join(lesenDir, 'notiz.txt')), 'readOnly-Ordner wird nicht geloescht')
    ok(fs.existsSync(lesenStore), 'Store des readOnly-Workspace bleibt erhalten')
    eq(registry.get('lesen').readOnly, true)
    eq(throws(() => router.remove('default')).code, 'workspace_protected')
  } finally {
    router?.close?.()
    registry?.close?.()
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('runtime.workspaces_managed.discovered_folders_shown_safely', () => {
  const base = tmp()
  let router
  let registry
  try {
    const env = setup(base)
    registry = env.registry
    router = createStoreRouter({ dataDir: env.dataDir, registry, now: () => 1 })
    // Direkt abgelegter Ordner erscheint automatisch als Workspace.
    const dropped = mkDir(env.managedRoot, 'fallback')
    fs.writeFileSync(path.join(dropped, 'datei.txt'), 'da\n')
    const listed = registry.list()
    const entry = listed.find((item) => item.id === 'fallback')
    ok(entry, 'Ordner erscheint in der Liste')
    eq(entry.source, 'folder')
    eq(entry.readOnly, false)
    eq(entry.available, true)
    eq(entry.location, '.factory/workspaces/fallback')
    eq(registry.get('fallback').root, fs.realpathSync(dropped))
    ok(registry.get('fallback').managed, true)
    eq(router.context('fallback').workspace.root, fs.realpathSync(dropped))
    // Automatisch erkannte Ordner werden nie geloescht, nur der Eintrag ist tabu.
    eq(throws(() => router.remove('fallback')).code, 'workspace_protected')
    eq(throws(() => registry.remove('fallback')).code, 'workspace_protected')
    eq(fs.readFileSync(path.join(dropped, 'datei.txt'), 'utf8'), 'da\n')
    // Dateien, ungueltige Namen und Symlinks zaehlen nicht als Workspace.
    fs.writeFileSync(path.join(env.managedRoot, 'datei.txt'), 'x')
    mkDir(env.managedRoot, '.versteckt')
    mkDir(env.managedRoot, 'mit leerzeichen')
    const outside = mkDir(base, 'draussen')
    let linked = false
    try {
      fs.symlinkSync(outside, path.join(env.managedRoot, 'verlinkt'), 'junction')
      linked = true
    } catch { /* Plattform ohne Symlink-Rechte */ }
    const ids = registry.list().map((item) => item.id)
    notOk(ids.includes('datei.txt'))
    notOk(ids.includes('.versteckt'))
    notOk(ids.includes('mit leerzeichen'))
    notOk(ids.includes('verlinkt'))
    eq(registry.get('verlinkt'), null)
    if (linked) {
      eq(throws(() => registry.register({ name: 'verlinkt' })).code, 'workspace_path_duplicate')
      eq(throws(() => router.remove('verlinkt')).code, 'workspace_missing')
      ok(fs.statSync(outside).isDirectory(), 'Symlink-Ziel bleibt unberuehrt')
    }
    // Ein bereits registrierter Name gewinnt vor einem gleichnamigen Ordner.
    const ext = mkDir(base, 'extern-registriert')
    registry.register({ name: 'extern2', path: ext, readOnly: true })
    mkDir(env.managedRoot, 'extern2')
    const externEntry = registry.list().filter((item) => item.id === 'extern2')
    eq(externEntry.length, 1)
    eq(externEntry[0].source, 'registry')
    eq(registry.get('extern2').root, fs.realpathSync(ext))
  } finally {
    router?.close?.()
    registry?.close?.()
    fs.rmSync(base, { recursive: true, force: true })
  }
})
