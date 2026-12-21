import { useRef, useState } from 'react'
import { roleName } from './cast.mjs'
import { figureImageFor, portraitForRole } from './assetMap.mjs'
import { MESSAGE_TEXT_MAX, THREAD_TITLE_MAX, threadPreview } from './client/chat.mjs'
import { chatJobOutcome, findJobForMessage, threadOutcomeBadge } from './client/chat-followups.mjs'
import { splitThreads, threadActivity } from './client/chat-projects.mjs'
import { ChatArchive, ChatProjectSelect } from './ChatArchive.jsx'
import { ChatStartHint } from './ChatStartHint.jsx'
import { ChatEffort } from './ChatEffort.jsx'
import { ChatMessage } from './ChatMessage.jsx'
import './chat-rail.css'

// Chat-Spalte links: neue Threads starten bei der Orchestratorin (Shinon),
// die Figurenauswahl ist raus. Laufdauer kompakt, Threads/Nachrichten aus dem
// echten Snapshot/SSE; beendete Jobs mit Status und Follow-ups, Fehler sichtbar.
const NEW_THREAD_ROLE = 'orchestrator'

const avatarFor = (role) => portraitForRole(role) || figureImageFor(role, 'idle')
const initialFor = (role) => roleName(role).slice(0, 1).toUpperCase() || '?'

export function ChatView({
  threads = [],
  activeThreadId = '',
  workspaces = [],
  workspaceId = 'default',
  onWorkspaceChange,
  onArchiveThread,
  archiveBusy = '',
  jobs = [],
  effort = null,
  effortBusy = false,
  effortFeedback = null,
  onEffortChange,
  onSelectThread,
  onSelectRole,
  onCreateThread,
  onSendMessage,
  busy = false,
  feedback = null,
  showWork = false,
}) {
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [localError, setLocalError] = useState('')
  const composerRef = useRef(null)
  const list = Array.isArray(threads) ? threads : []
  const activeThread = list.find((thread) => thread && thread.id === activeThreadId) || list[0] || null
  const { active: openThreads, archived: archivedThreads } = splitThreads(list)
  const threadArchived = Boolean(activeThread?.archivedAt)
  const messages = activeThread && Array.isArray(activeThread.messages) ? activeThread.messages : []
  const isBusy = Boolean(busy) || sending
  const trimmedLength = text.trim().length
  const overLimit = trimmedLength > MESSAGE_TEXT_MAX
  const shownFeedback = localError ? { kind: 'error', text: localError } : feedback
  const activeAvatar = activeThread ? avatarFor(activeThread.role) : null

  function useFollowUp(suggestion) {
    setText(suggestion)
    setLocalError('')
    const node = composerRef.current
    if (node && typeof node.focus === 'function') node.focus()
  }

  async function submitThread(event) {
    event.preventDefault()
    if (isBusy) return
    setSending(true)
    setLocalError('')
    try {
      const result = await onCreateThread({ role: NEW_THREAD_ROLE, title })
      if (result?.ok) setTitle('')
    } catch {
      setLocalError('Thread konnte nicht eroeffnet werden: unerwarteter Fehler.')
    } finally {
      setSending(false)
    }
  }

  async function submitMessage(event) {
    event.preventDefault()
    if (isBusy || !activeThread) return
    setSending(true)
    setLocalError('')
    try {
      const result = await onSendMessage(activeThread.id, text)
      if (result?.ok) setText('')
    } catch {
      setLocalError('Nachricht konnte nicht gesendet werden: unerwarteter Fehler.')
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="chat-view" data-view="chat" data-pane="chat">
      <div className="chat-tools">
        <div className="chat-title">
          <span className="chat-title-mark" aria-hidden="true">◆</span>
          <div>
            <h2>Kommando</h2>
            <p>Zentrale Interaktion · Chat mit dem Team</p>
          </div>
        </div>
        <ChatProjectSelect workspaces={workspaces} workspaceId={workspaceId} busy={isBusy}
          onWorkspaceChange={onWorkspaceChange} />
        <ChatEffort effort={effort} busy={effortBusy} feedback={effortFeedback} onChange={onEffortChange} />
        <form className="card thread-form" onSubmit={submitThread} data-testid="thread-form">
          <label className="thread-form-row">
            <span className="sr-only">Titel (optional)</span>
            <input
              id="chat-thread-title" name="thread-title" autoComplete="off"
              type="text"
              value={title}
              maxLength={THREAD_TITLE_MAX}
              placeholder="Neuer Thread · Titel (optional)"
              aria-label="Titel (optional)"
              onChange={(event) => setTitle(event.target.value)}
              disabled={isBusy}
            />
            <button type="submit" className="primary" disabled={isBusy}>
              {isBusy ? 'Sendet …' : 'Thread eroeffnen'}
            </button>
          </label>
        </form>
      </div>

      {shownFeedback?.kind === 'error' ? (
        <p className="chat-feedback is-error" role="alert">{shownFeedback.text}</p>
      ) : null}
      {shownFeedback?.kind === 'success' ? (
        <p className="chat-feedback is-success" role="status">{shownFeedback.text}</p>
      ) : null}

      <div className="list-head chat-list-head">
        <h2>Threads</h2>
        <span className="count">{list.length}</span>
      </div>
      {list.length === 0 ? (
        <ChatStartHint busy={isBusy} onCreate={() => onCreateThread({ role: NEW_THREAD_ROLE, title: '' })} />
      ) : openThreads.length === 0 ? (
        <p className="empty small">Alle Chats dieses Projekts liegen im Archiv.</p>
      ) : (
        <ul className="thread-list chat-thread-list">
          {openThreads.map((thread) => {
            const count = Array.isArray(thread.messages) ? thread.messages.length : 0
            const active = thread.id === activeThread?.id
            const avatar = avatarFor(thread.role)
            const badge = threadOutcomeBadge(thread, jobs)
            const activity = threadActivity(thread, jobs)
            return (
              <li key={thread.id}>
                <button
                  type="button"
                  className={`thread-card${active ? ' is-active' : ''}`}
                  onClick={() => onSelectThread?.(thread.id)}
                  data-thread-id={thread.id}
                  data-activity={activity.key}
                  aria-pressed={active}
                >
                  <span className="orb thread-avatar" aria-hidden="true">
                    {avatar ? <img src={avatar} alt="" width="30" height="30" loading="lazy" /> : initialFor(thread.role)}
                  </span>
                  <span className="thread-copy">
                    <span className="thread-title">{thread.title || 'Ohne Titel'}</span>
                    <span className="thread-meta">
                      {roleName(thread.role)} · {count} Nachricht{count === 1 ? '' : 'en'} · {activity.label}
                    </span>
                    <span className="thread-preview">{threadPreview(thread)}</span>
                  </span>
                  {badge ? (
                    <span className={`chat-thread-badge is-${badge.tone}`}>{badge.label}</span>
                  ) : null}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <ChatArchive threads={archivedThreads} activeThreadId={activeThread?.id || ''}
        onSelectThread={onSelectThread} onArchiveThread={onArchiveThread} archiveBusy={archiveBusy} />

      <section className="card chat-panel" aria-label="Chatverlauf">
        {!activeThread ? (
          <p className="empty">Waehle einen Thread oder eroeffne einen neuen.</p>
        ) : (
          <>
            <div className="chat-head">
              <div className="chat-head-main">
                <span className="orb chat-avatar" aria-hidden="true">
                  {activeAvatar ? <img src={activeAvatar} alt="" width="38" height="38" loading="lazy" /> : initialFor(activeThread.role)}
                </span>
                <div>
                  <h2>{activeThread.title || 'Ohne Titel'}</h2>
                  <p className="role">{roleName(activeThread.role)}{showWork ? ` · ${activeThread.role}` : ''}</p>
                </div>
              </div>
              <span className="chat-head-actions">
                <span className="count">{messages.length} Nachricht{messages.length === 1 ? '' : 'en'}</span>
                {!threadArchived && typeof onArchiveThread === 'function' ? (
                  <button type="button" className="thread-archive" disabled={archiveBusy === activeThread.id || isBusy}
                    title="Chat ins Archiv schieben" onClick={() => onArchiveThread(activeThread.id, true)}>Archivieren</button>
                ) : null}
              </span>
            </div>

            <div className="message-log" role="log" aria-live="polite" aria-label="Nachrichten">
              {messages.length === 0 ? (
                <p className="empty small">Noch keine Nachricht. Schreib die erste.</p>
              ) : (
                messages.map((message, messageIndex) => {
                  const job = findJobForMessage(message, jobs)
                  const outcome = chatJobOutcome(job)
                  const messageRole = message.role || activeThread.role
                  const messageAvatar = avatarFor(messageRole)
                  const roleLabel = roleName(messageRole)
                  return (
                    <article
                      key={message.id}
                      className={`message is-${message.author} is-${message.status || 'ok'}${outcome?.terminal ? ` has-outcome is-${outcome.key}` : ''}`}
                      data-message-id={message.id}
                      data-job-id={message.jobId || undefined}
                      data-job-outcome={outcome?.terminal ? outcome.key : undefined}
                    >
                      <span className="message-avatar" aria-hidden="true">
                        {messageAvatar ? <img src={messageAvatar} alt="" width="28" height="28" loading="lazy" /> : initialFor(messageRole)}
                      </span>
                      <ChatMessage message={message} messages={messages} index={messageIndex} jobs={jobs} showWork={showWork}
                        messageRole={messageRole} roleLabel={roleLabel} onSelectRole={onSelectRole} useFollowUp={useFollowUp} />
                    </article>
                  )
                })
              )}
            </div>

            {threadArchived ? (
              <div className="chat-archived-note" role="status">
                <p>Dieser Chat ist archiviert. Er bleibt lesbar und wandert erst nach der Frist in die History.</p>
                <button type="button" disabled={archiveBusy === activeThread.id}
                  onClick={() => onArchiveThread?.(activeThread.id, false)}>Wiederherstellen</button>
              </div>
            ) : (
            <form className="chat-composer" onSubmit={submitMessage}>
              <label className="grow">
                <span>Nachricht</span>
                <textarea
                  id="chat-message-text" name="message-text" autoComplete="off"
                  ref={composerRef}
                  value={text}
                  rows={3}
                  placeholder="Was soll die Figur wissen oder tun?"
                  onChange={(event) => setText(event.target.value)}
                  disabled={isBusy}
                />
              </label>
              <div className="composer-foot">
                <span className={`char-count${overLimit ? ' is-over' : ''}`}>
                  {trimmedLength}/{MESSAGE_TEXT_MAX}
                </span>
                <button type="submit" className="primary" disabled={isBusy || trimmedLength === 0 || overLimit}>
                  {isBusy ? 'Sendet …' : 'Senden'}
                </button>
              </div>
            </form>
            )}
          </>
        )}
      </section>
    </section>
  )
}
