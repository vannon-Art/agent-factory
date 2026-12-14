import React, { useState } from 'react'
import { req, useBoard } from './api.js'

// Forum: lesen und schreiben an einer Stelle. Auf schmalen Bildschirmen steht
// das Feld direkt unter der Liste, nicht hinter einem Drawer und nicht am
// Seitenende. Ein Feld, ein Knopf.
export function Forum() {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)
  const board = useBoard()
  const threads = Array.isArray(board.data?.threads) ? board.data.threads : []

  const send = async (event) => {
    event.preventDefault()
    const text = body.trim()
    if (!text || busy) return
    setBusy(true)
    setNote(null)
    try {
      await req('/api/board', { method: 'POST', body: JSON.stringify({ author: 'user', body: text }) })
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
        <h2>Forum <small>{threads.length} Fäden</small></h2>
        {board.error ? <p className="n-note n-note-bad" role="status">Forum nicht lesbar: {board.error}</p> : null}
        {threads.length ? (
          <ul className="n-threads">
            {threads.slice(0, 12).map((thread) => (
              <li key={thread.id}>
                <b>{thread.title || 'ohne Titel'}</b>
                <small>{thread.status === 'open' ? 'offen' : 'geschlossen'} · {thread.comments?.length ?? 0} Beiträge</small>
                {thread.comments?.length ? <p>{String(thread.comments[thread.comments.length - 1].body || '').slice(0, 140)}</p> : null}
              </li>
            ))}
          </ul>
        ) : <p className="n-note">Noch kein Beitrag. Das Forum ist leer, nicht kaputt.</p>}
      </section>

      <section className="n-card">
        <h2>Beitrag schreiben</h2>
        <form onSubmit={send}>
          <label className="n-sr" htmlFor="n-forum">Beitrag</label>
          <textarea id="n-forum" rows={3} value={body} placeholder="Offener Punkt ins Forum" onChange={(event) => setBody(event.target.value)} />
          <div className="n-row">
            <button type="submit" className="n-primary" disabled={!body.trim() || busy}>{busy ? 'Sendet …' : 'Senden'}</button>
          </div>
        </form>
        {note ? <p className={'n-note n-note-' + note.tone} role="status">{note.text}</p> : null}
      </section>
    </div>
  )
}
