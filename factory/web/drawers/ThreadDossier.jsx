import React, { useState } from 'react'
import { fmtTime } from '/ui/format.js'
import { nameFor } from '/ui/cast.js'
import { Avatar } from '../Avatar.jsx'
export function ThreadDossier({ store, thread }) {
  const [reply, setReply] = useState('')
  const [closing, setClosing] = useState(false)
  const handleSend = async () => {
    const clean = reply.trim()
    if (!clean) return
    try {
      await store.replyThread(thread.id, clean)
      setReply('')
    } catch (error) {
      store.showToast('Fehler: ' + error.message)
    }
  }
  const handleClose = async () => {
    if (!store?.closeThread || closing) return
    setClosing(true)
    try {
      await store.closeThread(thread.id)
    } catch (error) {
      store.showToast('Fehler: ' + error.message)
    } finally {
      setClosing(false)
    }
  }
  const authorLabel = nameFor(thread.author) && nameFor(thread.author) !== thread.author
    ? `${nameFor(thread.author)} (${thread.author})`
    : (thread.author || 'main')
  const receiptEntries = Object.entries(thread.receipts || {})
  return (
    <>
      <div className="dossier-thread-head">
        <Avatar role={thread.author} size={36} />
        <div className="dossier-thread-meta">
          <h2>{thread.title}</h2>
          <div className="meta">
            {authorLabel} · {fmtTime(thread.createdAt)} ·{' '}
            <span className={`thread-tag ${thread.status === 'closed' ? 'ergebnis' : 'frage'}`}>
              {thread.status === 'closed' ? 'ergebnis' : 'offen'}
            </span>
          </div>
        </div>
        {thread.status !== 'closed' && store?.closeThread ? (
          <button
            type="button"
            className="ghost"
            disabled={closing}
            onClick={handleClose}
          >
            {closing ? 'schließt…' : 'als Ergebnis schließen'}
          </button>
        ) : null}
      </div>

      <div className="dossier-thread-comments">
        {(thread.comments || []).length ? (thread.comments || []).map((c, idx) => (
          <div key={c.id || idx} className="comment dossier-comment-card">
            <Avatar role={c.author} size={22} />
            <div className="txt">
              <div className="dossier-comment-head">
                <b>{nameFor(c.author) || c.author}</b>
                {c.createdAt ? <span className="meta">{fmtTime(c.createdAt)}</span> : null}
              </div>
              <div>{c.body}</div>
            </div>
          </div>
        )) : (
          <div className="meta">Noch keine Antworten in diesem Thread.</div>
        )}
      </div>

      {receiptEntries.length ? (
        <>
          <h2 style={{ marginTop: '14px' }}>Zustellung &amp; Belege</h2>
          <div className="hist">
            {receiptEntries.map(([role, r]) => (
              <div key={role} className="hist-row">
                <b>{nameFor(role) || role}</b>
                <span>{r.fetchedAt ? 'abgerufen' : 'zugestellt'}</span>
                <span>{r.seenAt ? 'gelesen' : '—'}</span>
                <span>{r.answeredAt ? 'geantwortet' : '—'}</span>
              </div>
            ))}
          </div>
        </>
      ) : null}

      <h2 style={{ marginTop: '14px' }}>Antwort als Leitstand</h2>
      <textarea
        id="reply"
        rows={4}
        placeholder="Antwort schreiben (Strg+Enter zum Senden)"
        style={{ width: '100%' }}
        value={reply}
        onChange={(e) => setReply(e.target.value)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault()
            handleSend()
          }
        }}
      />
      <div style={{ marginTop: '8px', display: 'flex', gap: '8px', alignItems: 'center' }}>
        <button className="primary" id="reply-send" type="button" onClick={handleSend}>senden</button>
      </div>
    </>
  )
}
