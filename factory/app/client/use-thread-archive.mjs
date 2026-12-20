// Archiv-Handgriff der App: API aufrufen, Snapshot neu laden, den aktiven Chat
// freigeben und ehrliches Feedback setzen. Kein optimistischer Zustand; ein
// Fehler bleibt als Meldung stehen.
import { useCallback, useState } from 'react'
import { workspaceErrorMessage } from './workspaces.mjs'

export function useThreadArchive({ api, refreshSnapshot, activeThreadId, workspaceId = '', onArchived = null, onFeedback = null } = {}) {
  const [archiveBusy, setArchiveBusy] = useState('')

  const archive = useCallback(async (threadId, archived) => {
    if (!threadId || archiveBusy) return { ok: false, code: 'busy' }
    setArchiveBusy(threadId)
    if (typeof onFeedback === 'function') onFeedback(null)
    try {
      await api.archiveThread(threadId, archived, workspaceId)
      if (typeof refreshSnapshot === 'function') await refreshSnapshot()
      if (archived && threadId === activeThreadId && typeof onArchived === 'function') onArchived()
      if (typeof onFeedback === 'function') {
        onFeedback({ kind: 'success', text: archived ? 'Chat archiviert.' : 'Chat wiederhergestellt.' })
      }
      return { ok: true }
    } catch (error) {
      const prefix = archived ? 'Chat nicht archiviert' : 'Chat nicht wiederhergestellt'
      const text = `${prefix}: ${workspaceErrorMessage(error)}`
      if (typeof onFeedback === 'function') onFeedback({ kind: 'error', text })
      return { ok: false, error: text }
    } finally {
      setArchiveBusy('')
    }
  }, [api, archiveBusy, activeThreadId, workspaceId, onArchived, onFeedback, refreshSnapshot])

  return { archiveBusy, archive }
}
