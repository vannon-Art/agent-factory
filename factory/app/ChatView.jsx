import { useState } from 'react'
import { CAST, ROLE_OPTIONS, roleName } from './cast.mjs'
import { figureImageFor, portraitForRole } from './assetMap.mjs'
import { MESSAGE_TEXT_MAX, THREAD_TITLE_MAX, messageAuthorLabel, threadPreview } from './client/chat.mjs'
import { messageJobReference } from './client/leitstand.mjs'

// Chat-Ansicht: Thread-Liste, neuer Thread und Nachrichtenverlauf. Jede
// Nachricht kommt aus dem echten Thread-Zustand (Snapshot/SSE), nie aus einer
// lokalen Erfindung. Fehler bleiben als Alert sichtbar; Felder leeren sich nur
// nach einem belegten Erfolg. Die Buehne liegt global in App.
function avatarFor(role) {
  return portraitForRole(role) || figureImageFor(role, 'idle')
}

function initialFor(role) {
  return roleName(role).slice(0, 1).toUpperCase() || '?'
}

export function ChatView({
  threads = [],
  activeThreadId = '',
  jobs = [],
  onSelectThread,
  onSelectRole,
  onCreateThread,
  onSendMessage,
  busy = false,
  feedback = null,
}) {
  const [role, setRole] = useState(CAST[0].role)
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [localError, setLocalError] = useState('')
  const list = Array.isArray(threads) ? threads : []
  const activeThread = list.find((thread) => thread && thread.id === activeThreadId) || null
  const messages = activeThread && Array.isArray(activeThread.messages) ? activeThread.messages : []
  const isBusy = Boolean(busy) || sending
  const trimmedLength = text.trim().length
  const overLimit = trimmedLength > MESSAGE_TEXT_MAX
  const shownFeedback = localError ? { kind: 'error', text: localError } : feedback
  const activeAvatar = activeThread ? avatarFor(activeThread.role) : null

  async function submitThread(event) {
    event.preventDefault()
    if (isBusy) return
    setSending(true)
    setLocalError('')
    try {
      const result = await onCreateThread({ role, title })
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
    <section className="chat-view" data-view="chat">
      {shownFeedback?.kind === 'error' ? (
        <p className="chat-feedback is-error" role="alert">{shownFeedback.text}</p>
      ) : null}
      {shownFeedback?.kind === 'success' ? (
        <p className="chat-feedback is-success" role="status">{shownFeedback.text}</p>
      ) : null}

      <div className="chat-layout">
        <aside className="chat-side">
          <form className="card thread-form" onSubmit={submitThread} data-testid="thread-form">
            <h2>Neuer Thread</h2>
            <label>
              <span>Figur / Rolle</span>
              <select value={role} onChange={(event) => setRole(event.target.value)} disabled={isBusy}>
                {ROLE_OPTIONS.map((option) => (
                  <option key={option.role} value={option.role}>
                    {option.name === option.role ? option.role : `${option.name} · ${option.role}`}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Titel (optional)</span>
              <input
                type="text"
                value={title}
                maxLength={THREAD_TITLE_MAX}
                placeholder="Worum geht es?"
                onChange={(event) => setTitle(event.target.value)}
                disabled={isBusy}
              />
            </label>
            <button type="submit" className="primary" disabled={isBusy}>
              {isBusy ? 'Sendet …' : 'Thread eroeffnen'}
            </button>
          </form>

          <div className="list-head">
            <h2>Threads</h2>
            <span className="count">{list.length}</span>
          </div>
          {list.length === 0 ? (
            <p className="empty">Noch kein Thread. Eroeffne einen Thread und sprich mit einer Figur.</p>
          ) : (
            <ul className="thread-list">
              {list.map((thread) => {
                const count = Array.isArray(thread.messages) ? thread.messages.length : 0
                const active = thread.id === activeThreadId
                const avatar = avatarFor(thread.role)
                return (
                  <li key={thread.id}>
                    <button
                      type="button"
                      className={`thread-card${active ? ' is-active' : ''}`}
                      onClick={() => onSelectThread?.(thread.id)}
                      data-thread-id={thread.id}
                      aria-pressed={active}
                    >
                      <span
                        className="orb thread-avatar"
                        aria-hidden="true"
                        style={{ width: 38, height: 38, flex: 'none', overflow: 'hidden', display: 'grid', placeItems: 'center' }}
                      >
                        {avatar ? (
                          <img
                            src={avatar}
                            alt=""
                            loading="lazy"
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : initialFor(thread.role)}
                      </span>
                      <span className="thread-title">{thread.title || 'Ohne Titel'}</span>
                      <span className="thread-meta">
                        {roleName(thread.role)} · {count} Nachricht{count === 1 ? '' : 'en'}
                      </span>
                      <span className="thread-preview">{threadPreview(thread)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </aside>

        <section className="card chat-panel" aria-label="Chatverlauf">
          {!activeThread ? (
            <p className="empty">Waehle einen Thread oder eroeffne einen neuen.</p>
          ) : (
            <>
              <div className="chat-head">
                <div className="chat-head-main" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span
                    className="orb chat-avatar"
                    aria-hidden="true"
                    style={{ width: 46, height: 46, flex: 'none', overflow: 'hidden', display: 'grid', placeItems: 'center' }}
                  >
                    {activeAvatar ? (
                      <img
                        src={activeAvatar}
                        alt=""
                        loading="lazy"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : initialFor(activeThread.role)}
                  </span>
                  <div>
                    <h2>{activeThread.title || 'Ohne Titel'}</h2>
                    <p className="role">{roleName(activeThread.role)} · {activeThread.role}</p>
                  </div>
                </div>
                <span className="count">{messages.length} Nachricht{messages.length === 1 ? '' : 'en'}</span>
              </div>

              <div className="message-log" role="log" aria-live="polite" aria-label="Nachrichten">
                {messages.length === 0 ? (
                  <p className="empty small">Noch keine Nachricht. Schreib die erste.</p>
                ) : (
                  messages.map((message) => {
                    const jobRef = messageJobReference(message, jobs)
                    return (
                      <article
                        key={message.id}
                        className={`message is-${message.author} is-${message.status || 'ok'}`}
                        data-message-id={message.id}
                        data-job-id={jobRef.jobId || undefined}
                      >
                        <header className="message-head">
                          <strong>{messageAuthorLabel(message, roleName(message.role || activeThread.role))}</strong>
                          <span className="message-role">{message.role || activeThread.role}</span>
                          {message.status === 'error' ? <span className="badge state-failed">Fehler</span> : null}
                        </header>
                        <p className="message-text">{message.text}</p>
                        {jobRef.linked ? (
                          <div className="message-job" data-testid="message-job">
                            {jobRef.role && typeof onSelectRole === 'function' ? (
                              <button
                                type="button"
                                className="message-job-link"
                                data-testid="message-job-open"
                                onClick={() => onSelectRole(jobRef.role, jobRef.jobId)}
                              >
                                {jobRef.label}
                              </button>
                            ) : (
                              <span>{jobRef.label}</span>
                            )}
                            {jobRef.role ? <span className="message-job-meta">Rolle {jobRef.role}</span> : null}
                            {jobRef.status ? <span className={`badge state-${jobRef.status}`}>{jobRef.status}</span> : null}
                          </div>
                        ) : (
                          <p className="message-job is-empty" data-testid="message-job-none">{jobRef.label}</p>
                        )}
                      </article>
                    )
                  })
                )}
              </div>

              <form className="chat-composer" onSubmit={submitMessage}>
                <label className="grow">
                  <span>Nachricht</span>
                  <textarea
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
            </>
          )}
        </section>
      </div>
    </section>
  )
}
