// Haertung der Workspace-Registry: Env/DB-Kollisionen muessen beim Start laut
// scheitern, und hasStore darf beim Scan keine Stores oder Verzeichnisse anlegen.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, eq, ok, notOk, throws } from '../helpers/harness.mjs'
import { createWorkspaceRegistry } from '../../factory/runtime/workspaces.mjs'
import { createStoreRouter } from '../../factory/runtime/store-router.mjs'

export const required = [
  'runtime.workspaces_hardening.env_db_id_collision_rejected',
  'runtime.workspaces_hardening.env_db_path_collision_rejected',
  'runtime.workspaces_hardening.env_db_nested_collision_rejected',
  'runtime.workspaces_hardening.has_store_no_side_effects',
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

function options(base, extra = {}) {
  return {
    file: path.join(base, 'registry.db'),
    rootDir: mkDir(base, 'project'),
    dataDir: mkDir(base, 'data'),
    applyDir: mkDir(base, 'targets'),
    workspaceRoot: path.join(base, 'default-ws'),
    env: {},
    now: () => 1000,
    ...extra,
  }
}

function registerAndClose(base, name, dir) {
  const opts = options(base)
  const registry = createWorkspaceRegistry(opts)
  registry.register({ name, path: dir })
  registry.close()
  return opts
}

test('runtime.workspaces_hardening.env_db_id_collision_rejected', () => {
  const base = mkBase('ws-env-id')
  try {
    const teamDir = mkDir(base, 'zones', 'team')
    const opts = registerAndClose(base, 'team', teamDir)
    const error = expectCode(
      () => createWorkspaceRegistry({ ...opts, env: { FACTORY_WORKSPACES: `team=${teamDir}` } }),
      'workspace_env_invalid',
    )
    notOk(String(error.message).includes(base), 'Fehlermeldung leakt keinen Host-Pfad')
    const reopened = createWorkspaceRegistry(opts)
    try {
      eq(reopened.list().map((entry) => entry.id), ['default', 'team'])
      eq(reopened.get('team').source, 'registry')
    } finally { reopened.close() }
  } finally { cleanup(base) }
})

test('runtime.workspaces_hardening.env_db_path_collision_rejected', () => {
  const base = mkBase('ws-env-path')
  try {
    const shared = mkDir(base, 'zones', 'shared')
    const opts = registerAndClose(base, 'reg', shared)
    const error = expectCode(
      () => createWorkspaceRegistry({ ...opts, env: { FACTORY_WORKSPACES: `envws=${shared}` } }),
      'workspace_env_invalid',
    )
    notOk(String(error.message).includes(base), 'Fehlermeldung leakt keinen Host-Pfad')
  } finally { cleanup(base) }
})

test('runtime.workspaces_hardening.env_db_nested_collision_rejected', () => {
  const base = mkBase('ws-env-nested')
  try {
    const parent = mkDir(base, 'zones', 'parent')
    const child = mkDir(base, 'zones', 'parent', 'child')
    const opts = registerAndClose(base, 'reg', parent)
    expectCode(
      () => createWorkspaceRegistry({ ...opts, env: { FACTORY_WORKSPACES: `envchild=${child}` } }),
      'workspace_env_invalid',
    )
    const base2 = mkBase('ws-env-nested2')
    try {
      const outer = mkDir(base2, 'zones', 'outer')
      const inner = mkDir(base2, 'zones', 'outer', 'inner')
      const opts2 = registerAndClose(base2, 'reg', inner)
      expectCode(
        () => createWorkspaceRegistry({ ...opts2, env: { FACTORY_WORKSPACES: `envouter=${outer}` } }),
        'workspace_env_invalid',
      )
    } finally { cleanup(base2) }
  } finally { cleanup(base) }
})

test('runtime.workspaces_hardening.has_store_no_side_effects', () => {
  const base = mkBase('ws-has-store')
  let registry
  let router
  try {
    const opts = options(base)
    registry = createWorkspaceRegistry(opts)
    registry.register({ name: 'alpha', path: mkDir(base, 'zones', 'alpha') })
    router = createStoreRouter({ dataDir: opts.dataDir, registry })
    eq(router.hasStore('default'), true, 'Default-Store existiert ab Start')
    eq(router.hasStore('alpha'), false)
    eq(router.hasStore('fehlt'), false)
    eq(router.hasStore(''), false)
    eq(router.hasStore(null), false)
    notOk(fs.existsSync(path.join(opts.dataDir, 'stores', 'alpha')), 'hasStore legt kein Verzeichnis an')
    router.context('alpha')
    eq(router.hasStore('alpha'), true)
    ok(fs.existsSync(path.join(opts.dataDir, 'stores', 'alpha', 'runtime.db')))
  } finally { router?.close(); registry?.close(); cleanup(base) }
})
