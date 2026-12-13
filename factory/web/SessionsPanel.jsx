import React, { useState } from 'react'
import { fmtArchive, fmtTime } from '/ui/format.js'
import { sessionTurnState } from '/ui/domain.js'
import { useStoreSelector } from './useStoreSelector.js'
import { VirtualList } from './VirtualList.jsx'

export function SessionsPanel({ store }) {
  const { sessions, jobs, selectedSessionId } = useStoreSelector(store, store.selectors.sessions)
  const [nameInput, setNameInput] = useState('')

  const activeCount = sessions.filter((s) => s.state === 'active').length
  const archivedCount = sessions.filter((s) => s.state !== 'active').length
  const turnsOf = (id) => jobs.filter((job) => job.sessionId === id).slice(0, 4)

  const handleSubmit = async (e) => {
    e.preventDefault()
    const clean = nameInput.trim()
    if (!clean) {
      document.getElementById('chat-name')?.focus()
      return
    }
    try {
      await store.createSession({ name: clean })
      setNameInput('')
    } catch (error) {
      store.showToast('Fehler: ' + error.message)
    }
  }

  return (
    <section className="panel chats" id="p-chats">
      <div className="phead">
        <h2>Kapitel</h2>
        <span className="hint" id="chat-count">{sessions.length} · {activeCount} aktiv · {archivedCount} Archiv</span>
      </div>
      <VirtualList
        id="chats"
        className="chatlist"
        items={sessions}
        itemHeight={84}
        threshold={35}
        getKey={(s) => s.id}
        empty={
          <div className="chat-empty">
            Noch kein Kapitel. Unten eins anlegen oder einfach einen Auftrag senden — das Kapitel entsteht automatisch.
          </div>
        }
        renderItem={(s) => {
          const turns = turnsOf(s.id)
          const hidden = Math.max(0, Number(s.jobs || 0) - turns.length)
          return (
            <div
              className={'chat' + (s.id === selectedSessionId ? ' on' : '')}
              data-session={s.id}
              role="button"
              tabIndex={0}
              onClick={() => store.selectSession(s.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  store.selectSession(s.id)
                }
              }}
            >
              <div className="chat-top">
                <span className="chat-name">{s.name}</span>
                <span className="chat-meta">
                  {s.state === 'active' ? 'aktiv' : fmtArchive(s, { compact: true })}
                </span>
              </div>
              <div className="chat-meta">
                {s.project || 'ohne Projekt'} · {Number(s.jobs || 0)} Turns · {fmtTime(s.updatedAt)}
              </div>
              {turns.length ? (
                <div className="chat-turns">
                  {turns.map((job) => (
                    <div
                      key={job.id}
                      className="chat-turn"
                      data-turn={job.id}
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation()
                        store.openJobDossier(job.id).catch((err) => store.showToast('Akte nicht lesbar: ' + err.message))
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          e.stopPropagation()
                          store.openJobDossier(job.id).catch((err) => store.showToast('Akte nicht lesbar: ' + err.message))
                        }
                      }}
                    >
                      <span className="role">{job.role}</span>
                      <span className="task">{String(job.task || '').replace(/\s+/g, ' ').slice(0, 64) || '—'}</span>
                      <span className="state">
                        {sessionTurnState(job)}{job.exit === null || job.exit === undefined ? '' : ` ${job.exit}`}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
              {hidden > 0 ? <div className="chat-meta">+{hidden} ältere Turns</div> : null}
            </div>
          )
        }}
      />
      <form className="chatnew" id="chat-new" onSubmit={handleSubmit}>
        <input
          id="chat-name"
          placeholder="neues Kapitel — Name"
          maxLength={80}
          autoComplete="off"
          required
          value={nameInput}
          onChange={(e) => setNameInput(e.target.value)}
        />
        <button className="primary" type="submit">anlegen</button>
      </form>
    </section>
  )
}
