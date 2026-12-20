// Pflichtfall fuer die Projekt-Verdrahtung: Archivieren und Anwenden tragen
// den Workspace mit, sonst landen Projekt-Chats als 404 auf dem Default.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes } from '../helpers/harness.mjs'

export const required = ['ui.api.workspace_args_sent']

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

test('ui.api.workspace_args_sent', () => {
  const api = read('factory/app/client/api.mjs')
  includes(api, 'applyDeliverable: (id, workspace)')
  includes(api, 'withWorkspaceQuery(`/api/deliverables/${encodeURIComponent(id)}/apply`, workspace)')
  includes(api, 'archiveThread: (id, archived = true, workspace)')
  includes(api, 'if (ws) body.workspace = ws')
  const hook = read('factory/app/client/use-thread-archive.mjs')
  includes(hook, 'workspaceId = ')
  includes(hook, 'api.archiveThread(threadId, archived, workspaceId)')
  includes(hook, 'workspaceId,')
  const app = read('factory/app/App.jsx')
  includes(app, 'api, refreshSnapshot, activeThreadId, workspaceId, onArchived')
  includes(app, 'api.applyDeliverable(id, workspaceId)')
  const routes = read('factory/api/routes.mjs')
  includes(routes, "runtime.applyDeliverable(deliveryId, workspaceParam(url) !== undefined ? { workspace: ctxFor(workspaceParam(url)).id } : {})")
  ok(true)
})
