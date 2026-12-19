// Mehr-Workspace-Verdrahtung der Runtime: loest Kontexte ueber den Store-Router
// auf, prueft Schreibbarkeit/Verfuegbarkeit und bestimmt getrennte Apply-Ziele.
// Keine eigene Datenhaltung; jede Wahrheit bleibt im Store des Workspace.
import fs from 'node:fs'
import path from 'node:path'
import { assertSeparateTarget, resolveApplyDir, targetLabel } from './apply-target.mjs'
import { resolveFactoryHome } from '../core/factory-home.mjs'
import { RuntimeError } from './errors.mjs'

export function createWorkspaceGateway({ router, rootDir, env = {}, applyDir, layout } = {}) {
  if (!router || typeof router.context !== 'function' || typeof router.list !== 'function') {
    throw new RuntimeError('bad_request', 'Workspace-Router fehlt')
  }
  const resolvedLayout = layout ?? resolveFactoryHome({ root: rootDir, env })
  const defaultBase = router.context('default')
  const defaultTarget = assertSeparateTarget(
    resolveApplyDir({ root: rootDir, env, applyDir }),
    defaultBase.root,
  )
  const targets = new Map([
    ['default', { dir: defaultTarget, name: targetLabel(rootDir, defaultTarget) }],
  ])

  function targetFor(ctx) {
    if (!targets.has(ctx.id)) {
      const dir = assertSeparateTarget(
        path.join(resolvedLayout.targetsDir, 'workspaces', ctx.id),
        ctx.root,
      )
      targets.set(ctx.id, { dir, name: targetLabel(rootDir, dir) })
    }
    return targets.get(ctx.id)
  }

  function resolve(workspace) {
    const id = workspace === undefined || workspace === null ? 'default' : workspace
    if (typeof id !== 'string' || !id.trim()) {
      throw new RuntimeError('unknown_workspace', `Workspace unbekannt: ${String(workspace)}`)
    }
    const raw = router.context(id)
    const target = targetFor(raw)
    return { ...raw, targetDir: target.dir, targetName: target.name }
  }

  function requireWritable(workspace) {
    const ctx = resolve(workspace)
    const readOnly = ctx.readOnly ?? ctx.entry?.readOnly
    if (readOnly) throw new RuntimeError('workspace_read_only', `Workspace ist schreibgeschuetzt: ${ctx.id}`)
    let available = false
    try {
      available = fs.statSync(ctx.root).isDirectory()
    } catch {
      available = false
    }
    if (!available) throw new RuntimeError('workspace_unavailable', `Workspace nicht verfuegbar: ${ctx.id}`)
    return ctx
  }

  // Nur Workspaces mit vorhandener Store-Datei oeffnen; der Default ist immer
  // dabei. So legt ein Scan ueber alle Eintraege keine leeren DBs fuer
  // unbenutzte Workspaces an.
  function all() {
    const out = []
    for (const entry of router.list()) {
      if (entry.id === 'default' || router.hasStore(entry.id)) {
        out.push(resolve(entry.id))
      }
    }
    return out
  }

  function findDeliverable(id) {
    for (const ctx of all()) {
      const job = ctx.store.listJobs().find((entry) => entry.deliverable && entry.deliverable.id === id)
      if (job) return { ctx, job }
    }
    return null
  }

  const defaultContext = resolve('default')
  return { defaultContext, resolve, requireWritable, all, findDeliverable }
}
