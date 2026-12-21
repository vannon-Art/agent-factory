// Workspace-Restore: zuletzt geöffnetes Projekt überlebt Reload, ungültige
// gespeicherte IDs fallen ehrlich auf den Default zurück.
import { test, eq } from '../helpers/harness.mjs'
import { readSavedWorkspaceId, saveWorkspaceId, resolveWorkspaceId, WORKSPACE_KEY } from '../../factory/app/client/workspace-restore.mjs'
import { useWorkspaceRestore } from '../../factory/app/client/use-workspace-restore.mjs'

export const required = [
  'ui.workspace_restore.saves_and_reads',
  'ui.workspace_restore.storage_failure_is_empty',
  'ui.workspace_restore.resolve_validates_against_list',
]

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  }
}

test('ui.workspace_restore.saves_and_reads', () => {
  const storage = fakeStorage()
  eq(saveWorkspaceId('alpha', storage), true)
  eq(readSavedWorkspaceId(storage), 'alpha')
  eq(saveWorkspaceId('  ', storage), true)
  eq(readSavedWorkspaceId(storage), '')
})

test('ui.workspace_restore.storage_failure_is_empty', () => {
  const broken = { getItem() { throw new Error('gesperrt') }, setItem() { throw new Error('gesperrt') }, removeItem() {} }
  eq(readSavedWorkspaceId(broken), '')
  eq(saveWorkspaceId('alpha', broken), false)
  eq(WORKSPACE_KEY, 'factory.workspaceId')
})

test('ui.workspace_restore.resolve_validates_against_list', () => {
  const list = [{ id: 'default' }, { id: 'alpha' }]
  eq(resolveWorkspaceId({ savedId: 'alpha', workspaces: list }), 'alpha')
  eq(resolveWorkspaceId({ savedId: 'weg', workspaces: list }), 'default')
  eq(resolveWorkspaceId({ savedId: '', workspaces: [{ id: 'alpha' }] }), 'alpha')
  eq(resolveWorkspaceId({ savedId: 'alpha', workspaces: [] }), 'alpha')
  eq(resolveWorkspaceId({}), 'default')
  eq(typeof useWorkspaceRestore, 'function')
})
