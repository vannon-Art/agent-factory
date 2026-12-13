// Forum-Aktionen des Stores: Board-Post, Antwort, Schliessen und die
// Thread-Akte. Aus store.js geschnitten (Modularisierung unter dem
// LOC-Deckel); laeuft ueber dieselben Closure-Dienste wie der Rest des
// Stores, damit es nur EINE Wahrheit fuer Toasts, Refresh und Drawer gibt.
export function createBoardActions({ apiFn, getState, setState, showToast, refreshAll, closeDrawer }) {
  const postBoard = async ({ body, mentions = '' }) => {
    await apiFn('/api/board', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        author: 'main',
        sessionId: getState().selectedSessionId || null,
        body: String(body || ''),
        mentions: String(mentions || '').split(',').map((s) => s.trim()).filter(Boolean),
      }),
    })
    showToast('ins Forum geschrieben')
    await refreshAll()
  }

  const replyThread = async (threadId, body) => {
    await apiFn('/api/board/' + encodeURIComponent(threadId) + '/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ author: 'main', body }),
    })
    showToast('Antwort geschrieben')
    closeDrawer()
    await refreshAll()
  }

  const closeThread = async (threadId) => {
    await apiFn('/api/board/' + encodeURIComponent(threadId) + '/close', {
      method: 'POST',
    })
    showToast('Thread als Ergebnis geschlossen')
    closeDrawer()
    await refreshAll()
  }

  const openThreadDossier = async (id, returnToId = null) => {
    const board = await apiFn('/api/board')
    const thread = (board.threads || []).find((t) => t.id === id)
    if (!thread) { showToast('Thread unbekannt'); return }
    setState({
      drawer: { open: true, kind: 'thread', title: 'Gespräch', payload: thread, returnToId },
    })
  }

  return { postBoard, replyThread, closeThread, openThreadDossier }
}
