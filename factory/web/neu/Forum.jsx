import React, { useState } from 'react'
import { postForum, shortTime } from './api.js'
import { nameFor } from '/ui/cast.js'

// Forum: lesen und schreiben an einer Stelle. Auf dem Handy steht das Feld
// direkt unter der Liste und bleibt über der Navigation erreichbar.
function authorLabel(author) {
  if (!author) return 'Unbekannt'
  if (author === 'user') return 'Du'
  return nameFor(author)
}

function statusOf(thread) {
  if (thread.status === 'open') return { label: 'offen', icon: '◷', tone: 'wait' }
  if (thread.status === 'closed') return { label: 'geschlossen', icon: '✓', tone: 'idle' }
  return { label: String(thread.status || 'unbekannt'), icon: '?', tone: 'idle' }
}

export function Forum({ board }) {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)
  const threads = Array.isArray(board.data?.threads) ? board.data.threads : []
  const loading = Boolean(board.loading && !board.data)
  const failed = Boolean(board.error)

  const send = async (event) => {
    event.preventDefault()
    const text = body.trim()
    if (!text || busy) return
    setBusy(true)
    setNote(null)
    try {
      await postForum(text)
      setBody('')
      setNote({ tone: 'ok', text: 'Beitrag steht im Forum.' })
      board.reload?.()
    } catch (error) {
      setNote({ tone: 'bad', text: 'Nicht gesendet: ' + error.message })
    }
    setBusy(false)
  }

  // Neuester Faden zuerst. Vorher wurden die ersten 20 genommen und der
  // 21. Beitrag war gespeichert, aber nie sichtbar.
  const ordered = [...threads].reverse()

  return (
    <section className="x-view" aria-label="Forum">
      <header className="x-view-head">
        <div>
          <span className="x-kicker">Forum</span>
          <h1>Offene Punkte</h1>
        </div>
        <p className="x-muted">{threads.length === 1 ? '1 Faden' : threads.length + ' Fäden'}</p>
      </header>

      {failed ? <p className="x-note x-note-bad" role="status">Forum nicht lesbar: {board.error}</p> : null}
      {loading ? <p className="x-muted">Lade Beiträge …</p> : null}

      {ordered.length ? (
        <ul className="x-threads">
          {ordered.map((thread) => {
            const comments = Array.isArray(thread.comments) ? thread.comments : []
            const last = comments[comments.length - 1]
            const state = statusOf(thread)
            return (
              <li key={thread.id} className="x-thread">
                <div className="x-thread-head">
                  <b>{thread.title || 'ohne Titel'}</b>
                  <span className={'x-state x-tone-' + state.tone}>
                    <i aria-hidden="true">{state.icon}</i> {state.label}
                  </span>
                </div>
                <small>
                  {comments.length === 1 ? '1 Beitrag' : comments.length + ' Beiträge'}
                  {last?.at || last?.createdAt ? ' · zuletzt ' + shortTime(last.at || last.createdAt) : ''}
                </small>
                {last && comments.length > 1
                  ? <p><b>{authorLabel(last.author)}:</b> {String(last.body || '').slice(0, 220)}</p>
                  : null}
              </li>
            )
          })}
        </ul>
      ) : null}

      {!loading && !failed && !threads.length ? (
        <p className="x-empty">Noch kein Beitrag. Das Forum ist leer, nicht kaputt.</p>
      ) : null}

      <form className="x-forum-form" onSubmit={send}>
        <label className="x-sr" htmlFor="x-forum">Beitrag</label>
        <textarea
          id="x-forum"
          rows={3}
          value={body}
          maxLength={4000}
          placeholder="Was ist offen?"
          onChange={(event) => setBody(event.target.value)}
        />
        <div className="x-forum-actions">
          <button type="submit" className="x-primary" disabled={!body.trim() || busy}>{busy ? 'Sendet …' : 'Beitrag senden'}</button>
          {note ? <p className={'x-note x-note-' + note.tone} role="status">{note.text}</p> : null}
        </div>
      </form>
    </section>
  )
}
