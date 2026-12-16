import React, { useState } from 'react'
import { postThread, shortTime } from './api.js'

// Forum: lesen und schreiben an einer Stelle. Das Feld steht direkt unter der
// Liste, nicht hinter einem Drawer und nicht am Seitenende — auch auf dem
// Handy mit offener Tastatur erreichbar.
export function Forum({ board, forum, sessionId }) {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)
  const threads = Array.isArray(board.data?.threads) ? board.data.threads : []
  const posts = Array.isArray(forum.data?.posts) ? forum.data.posts : []

  const send = async (event) => {
    event.preventDefault()
    const text = body.trim()
    if (!text || busy) return
    setBusy(true)
    setNote(null)
    try {
      await postThread({ author: 'user', role: 'main', title: text.split('\n')[0].slice(0, 80), body: text, sessionId })
      setBody('')
      setNote({ tone: 'ok', text: 'Beitrag steht im Forum.' })
    } catch (error) {
      setNote({ tone: 'bad', text: 'Nicht gesendet: ' + error.message })
    }
    setBusy(false)
  }

  return (
    <div className="n-view">
      <section className="n-card">
        <h2>Forum <small>{threads.length} Fäden · {posts.length} Chronik-Beiträge</small></h2>
        {board.error ? <p className="n-note n-note-bad" role="status">Forum nicht lesbar: {board.error}</p> : null}
        {threads.length ? (
          <ul className="n-threads">
            {threads.slice(0, 8).map((thread) => (
              <li key={thread.id}>
                <b>{thread.title || 'ohne Titel'}</b>
                <small>{thread.author ? thread.author + ' · ' : ''}{thread.status === 'open' ? 'offen' : 'geschlossen'} · {(thread.comments || []).length} Beiträge · {shortTime(thread.createdAt) || 'Zeit unbekannt'}</small>
                {(thread.comments || []).length ? (
                  <ul className="n-thread-comments">
                    {(thread.comments || []).slice(-5).map((comment) => (
                      <li key={comment.id || comment.createdAt}>
                        <small>{comment.author || 'System'} · {shortTime(comment.createdAt) || 'Zeit unbekannt'}</small>
                        <p>{String(comment.body || '').slice(0, 400)}{String(comment.body || '').length > 400 ? '…' : ''}</p>
                      </li>
                    ))}
                    {(thread.comments || []).length > 5 ? (
                      <li><small>… +{(thread.comments || []).length - 5} ältere Beiträge</small></li>
                    ) : null}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p className="n-empty">Noch kein Faden. Schreib den ersten Beitrag unten.</p>}
        {posts.length ? (
          <>
            <h3>Chronik der Figuren</h3>
            <ul className="n-threads">
              {posts.slice(0, 6).map((post) => (
                <li key={post.id}>
                  <b>{post.figure?.name || 'Figur unbekannt'} <small>{post.figure?.role || 'Rolle unbekannt'} · {post.kind || 'Beitrag'}</small></b>
                  <small>{shortTime(post.occurredAt) || 'Zeit unbekannt'}</small>
                  <p>{String(post.body || '').slice(0, 220)}{String(post.body || '').length > 220 ? '…' : ''}</p>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>

      <section className="n-card">
        <h2>Beitrag schreiben</h2>
        <form onSubmit={send}>
          <label className="n-sr" htmlFor="n-forum">Beitrag</label>
          <textarea
            id="n-forum"
            rows={3}
            value={body}
            maxLength={4000}
            placeholder="Offener Punkt ins Forum"
            onChange={(event) => setBody(event.target.value)}
          />
          <div className="n-row">
            <button type="submit" className="n-primary" disabled={!body.trim() || busy}>{busy ? 'Sendet …' : 'Senden'}</button>
          </div>
        </form>
        {note ? <p className={'n-note n-note-' + note.tone} role="status">{note.text}</p> : null}
      </section>
    </div>
  )
}
