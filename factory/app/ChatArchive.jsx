// Projektwahl und Chat-Archiv als eigene Bausteine der Chat-Spalte: die Wahl
// wechselt das Projekt, das Archiv listet archivierte Chats mit ihrer Frist und
// bietet das Wiederherstellen an. Alle Werte kommen aus echten Thread-Daten.
import { roleName } from './cast.mjs'
import { archiveRetentionLabel } from './client/chat-projects.mjs'

export function ChatProjectSelect({ workspaces = [], workspaceId = 'default', onWorkspaceChange, busy = false }) {
  const list = Array.isArray(workspaces) ? workspaces : []
  return (
    <label className="chat-project">
      <span>Projekt</span>
      <select id="chat-project" name="chat-project" aria-label="Projekt" value={workspaceId}
        disabled={busy || list.length <= 1}
        onChange={(event) => onWorkspaceChange?.(event.target.value)}>
        {list.map((entry) => (
          <option key={entry.id} value={entry.id}>{entry.label || entry.id}</option>
        ))}
      </select>
    </label>
  )
}

export function ChatArchive({ threads = [], activeThreadId = '', onSelectThread, onArchiveThread, archiveBusy = '' }) {
  const list = Array.isArray(threads) ? threads : []
  if (list.length === 0) return null
  return (
    <details className="chat-archive">
      <summary>Archiv · {list.length}</summary>
      <ul className="chat-archive-list">
        {list.map((thread) => {
          const active = thread.id === activeThreadId
          return (
            <li key={thread.id}>
              <button type="button" className={`thread-card is-archived${active ? ' is-active' : ''}`}
                onClick={() => onSelectThread?.(thread.id)} data-thread-id={thread.id} aria-pressed={active}>
                <span className="thread-copy">
                  <span className="thread-title">{thread.title || 'Ohne Titel'}</span>
                  <span className="thread-meta">{roleName(thread.role)} · {archiveRetentionLabel(thread.archivedAt)}</span>
                </span>
              </button>
              <button type="button" className="thread-restore" disabled={archiveBusy === thread.id}
                onClick={() => onArchiveThread?.(thread.id, false)}>Wiederherstellen</button>
            </li>
          )
        })}
      </ul>
    </details>
  )
}
