// UI-Verwaltung der Workspaces: Liste laden, verwalteten Workspace anlegen und
// entfernen. Fehler bleiben sichtbar; eine Auswahl aendert die App nur ueber die
// uebergebenen Rueckrufe, nie still im Hintergrund.
import { useCallback, useEffect, useState } from 'react'
import { parseWorkspaces, workspaceErrorMessage, workspaceNameError } from './workspaces.mjs'

export function useWorkspaceAdmin({ api, onSelect, onRemoved } = {}) {
  const [workspaces, setWorkspaces] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    try {
      const list = parseWorkspaces(await api.listWorkspaces())
      setWorkspaces(list)
      return list
    } catch (err) {
      if (err?.status !== 401) setError(`Workspaces nicht ladbar: ${workspaceErrorMessage(err)}`)
      return []
    }
  }, [api])

  useEffect(() => { refresh() }, [refresh])

  const create = useCallback(async (rawName) => {
    const invalid = workspaceNameError(rawName)
    if (invalid) { setError(invalid); return { ok: false, error: invalid } }
    setBusy(true); setError('')
    try {
      const out = await api.createWorkspace({ name: String(rawName).trim() })
      await refresh()
      const id = out.workspace.id
      if (typeof onSelect === 'function') onSelect(id)
      return { ok: true, id }
    } catch (err) {
      const message = workspaceErrorMessage(err)
      setError(`Workspace nicht angelegt: ${message}`)
      return { ok: false, error: message }
    } finally { setBusy(false) }
  }, [api, refresh, onSelect])

  const remove = useCallback(async (id) => {
    if (!id) return { ok: false }
    setBusy(true); setError('')
    try {
      await api.deleteWorkspace(id)
      await refresh()
      if (typeof onRemoved === 'function') onRemoved(id)
      return { ok: true, id }
    } catch (err) {
      const message = workspaceErrorMessage(err)
      setError(`Workspace nicht entfernt: ${message}`)
      return { ok: false, error: message }
    } finally { setBusy(false) }
  }, [api, refresh, onRemoved])

  // Ordner im Explorer zeigen: der echte Ordner kommt aus der Registry, die
  // UI sendet nur die ID. Ein Fehler bleibt sichtbar, nie ein stiller Klick.
  const open = useCallback(async (id) => {
    if (!id) return { ok: false }
    setBusy(true); setError('')
    try {
      await api.openWorkspace(id)
      return { ok: true, id }
    } catch (err) {
      const message = workspaceErrorMessage(err)
      setError(`Ordner nicht geoeffnet: ${message}`)
      return { ok: false, error: message }
    } finally { setBusy(false) }
  }, [api])

  return { workspaces, busy, error, create, remove, open, refresh }
}
