import React, { useEffect, useRef, useState } from 'react'
import { portraitSrc } from '/ui/cast.js'
import { shortTime } from './api.js'

// Chat: eine Liste, ein Feld, ein Knopf. Genau ein Eingabeweg fuer Auftraege,
// Korrekturen, Freigaben und Abbruch. Kein zweites Formular daneben.
const SYMBOL = { info: '•', run: '▶', ok: '✓', bad: '✕', wait: '!', xp: '★' }
const WORD = { run: 'läuft', ok: 'fertig', bad: 'Fehler', wait: 'wartet', xp: 'Fähigkeit', info: 'Notiz' }

function Message({ row, onOpenAgent }) {
  const portrait = row.role ? portraitSrc(row.role) : null
  return (
    <li className={'n-msg tone-' + row.tone + (row.mine ? ' is-mine' : '')}>
      {portrait
        ? (
          <button
            type="button"
            className="n-msg-avatar-btn"
            onClick={() => onOpenAgent?.(row.role)}
            aria-label={row.who + ' öffnen, Charakter-Karte'}
          >
            <img className="n-msg-avatar" src={portrait} alt="" width={36} height={36} loading="lazy" decoding="async" />
          </button>
        )
        : <span className="n-msg-avatar" aria-hidden="true" />}
      <div>
        <div className="n-msg-meta">
          {row.role
            ? <button type="button" className="n-msg-name" onClick={() => onOpenAgent?.(row.role)}>{row.who}</button>
            : <b>{row.who}</b>}
          {row.tone !== 'info' ? <span className={'n-tone n-tone-' + row.tone}>{SYMBOL[row.tone] || '•'} {WORD[row.tone] || row.tone}</span> : null}
          <span>{shortTime(row.at) || 'Zeit unbekannt'}</span>
        </div>
        <p className="n-msg-text">{row.text}</p>
        {row.foot ? <div className="n-msg-foot">{row.foot}</div> : null}
      </div>
    </li>
  )
}

export function Chat({ messages, onSend, onCancel, busy, notice, waitingJob, status, extra, prefill, onPrefillUsed, onOpenAgent }) {
  const [text, setText] = useState('')
  const listRef = useRef(null)
  const stick = useRef(true)

  // Vorbefuellung aus einer Charakter-Karte: der Text landet im einen
  // Eingabefeld, nicht in einem zweiten Formular.
  useEffect(() => {
    if (!prefill) return
    setText(prefill)
    onPrefillUsed?.()
    document.getElementById('n-task')?.focus()
  }, [prefill]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const node = listRef.current
    if (!node || !stick.current) return
    node.scrollTop = node.scrollHeight
  }, [messages.length])

  const onScroll = () => {
    const node = listRef.current
    if (!node) return
    stick.current = node.scrollHeight - node.scrollTop - node.clientHeight < 60
  }

  const submit = (event) => {
    event.preventDefault()
    const value = text.trim()
    if (!value || busy) return
    setText('')
    onSend(value)
  }

  const quick = (value) => {
    setText('')
    onSend(value)
  }

  return (
    <section className="n-card n-chat" aria-label="Chat mit der Factory">
      <h2>Chat <small>{status?.runningJobs?.length === 1 ? '1 Auftrag läuft' : status?.runningJobs?.length ? status.runningJobs.length + ' Aufträge laufen' : 'Auftrag, Korrektur, Freigabe'}</small></h2>
      <ul className="n-msgs" ref={listRef} onScroll={onScroll} aria-live="polite">
        {messages.length
          ? messages.map((row) => <Message key={row.key} row={row} onOpenAgent={onOpenAgent} />)
          : <li className="n-empty">Noch nichts gesagt. Schreib deinen Auftrag unten in normaler Sprache.</li>}
      </ul>
      {extra}
      {waitingJob ? (
        <div className="n-chips">
          <button type="button" className="n-ghost" onClick={() => quick('Ja, so umsetzen.')}>Ja, so umsetzen</button>
          <button type="button" className="n-ghost" onClick={() => quick('Nein, bitte anders: ')}>Nein, anders</button>
          <button type="button" className="n-ghost" onClick={() => onCancel(waitingJob.id)}>Auftrag abbrechen</button>
        </div>
      ) : null}
      <form className="n-composer" onSubmit={submit}>
        <div className="n-composer-row">
          <div>
            <label htmlFor="n-task">Dein Auftrag</label>
            <textarea
              id="n-task"
              value={text}
              rows={2}
              maxLength={8000}
                              placeholder="Was soll die Factory tun?"
              aria-label="Dein Auftrag"
              onChange={(event) => setText(event.target.value)}
            />
          </div>
          <button type="submit" className="n-primary n-send" disabled={!text.trim() || busy}>
            {busy ? '…' : 'Senden'}
          </button>
        </div>
        <p className="n-hint">Ein Feld für alles: Auftrag, Antwort, Korrektur, Freigabe.</p>
        {notice ? <p className={'n-note n-note-' + (notice.tone || 'ok')} role="status">{notice.text}</p> : null}
      </form>
    </section>
  )
}
