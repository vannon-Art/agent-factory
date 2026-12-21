// Gespeicherte Workspace-Auswahl gegen die echte Liste prüfen; weggefallene
// Projekte fallen auf den Default zurück statt falschen Status zu zeigen.
import { useEffect } from 'react'
import { resolveWorkspaceId } from './workspace-restore.mjs'

export function useWorkspaceRestore({ workspaces = [], workspaceId = 'default', onResolve } = {}) {
  useEffect(() => {
    if (!workspaces.length || typeof onResolve !== 'function') return
    const resolved = resolveWorkspaceId({ savedId: workspaceId, workspaces })
    if (resolved !== workspaceId) onResolve(resolved)
  }, [workspaces, workspaceId, onResolve])
}
