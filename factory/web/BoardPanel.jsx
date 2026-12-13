import React, { useEffect, useMemo, useState } from 'react'
import { nameFor } from '/ui/cast.js'
import { Avatar } from './Avatar.jsx'
import { useStoreSelector } from './useStoreSelector.js'
import { matchesAllTokensLower, tokenizeQuery } from './panel-logic.js'
import { VirtualList } from './VirtualList.jsx'

// Der Listen-Index rechnet mit einer festen Zeilenhoehe. Die Karten sind
// unterschiedlich hoch (mit/ohne letzte Antwort); die Werte sind die
// gemessene Obergrenze bei 1440 bzw. 900 px, kein Wunschwert. 156 war zu
// klein: ab 30 Threads haetten sich die Zeilen ueberlappt.
function threadRowHeight(width) {
  return width <= 1000 ? 288 : 252
}

function displayActor(role) {
  const clean = String(role || '').trim()
  if (!clean || clean === 'main') return 'Leitstand'
  const cast = nameFor(clean)
  return cast && cast !== clean ? `${cast} (${clean})` : clean
}

export function BoardPanel({ store }) {
  const { threads, statuses } = useStoreSelector(store, store.selectors.board)
  const [filterMode, setFilterMode] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [statusesOpen, setStatusesOpen] = useState(false)
  // Ein Filter aus der vorigen Session ist ein Rest, kein Zustand: beim
  // Sessionbeginn steht das Forum wieder auf „alle“.
  const selectedSessionId = useStoreSelector(store, (s) => s.selectedSessionId || '')
  useEffect(() => {
    setFilterMode('all')
    setSearchQuery('')
    setStatusesOpen(false)
  }, [selectedSessionId])
  const [itemHeight, setItemHeight] = useState(() =>
    threadRowHeight(typeof window === 'undefined' ? 1440 : window.innerWidth))
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const sync = () => setItemHeight(threadRowHeight(window.innerWidth))
    window.addEventListener('resize', sync)
    return () => window.removeEventListener('resize', sync)
  }, [])

  const ordered = useMemo(() => threads.slice().reverse(), [threads])

  const counts = useMemo(() => {
    let open = 0
    let pings = 0
    let closed = 0
    for (const t of ordered) {
      if (t.status === 'closed') closed += 1
      else open += 1
      if (t.pings?.length) pings += 1
    }
    return { all: ordered.length, open, pings, closed }
  }, [ordered])

  // Der Index entsteht einmal pro Board-Änderung, nicht pro Tastendruck.
  // Er enthält alle Kommentare: ein Forum, das nur die letzten drei Antworten
  // durchsucht, verliert genau die Entscheidungen, für die man es befragt.
  const searchIndex = useMemo(() => {
    const map = new Map()
    for (const t of ordered) {
      const parts = [t.title, t.author, nameFor(t.author), ...(t.pings || []).map((p) => p.role)]
      for (const c of t.comments || []) {
        parts.push(c.author, nameFor(c.author), c.body)
      }
      map.set(t.id, parts.filter(Boolean).join(' ').toLowerCase())
    }
    return map
  }, [ordered])

  const searchTokens = useMemo(() => tokenizeQuery(searchQuery), [searchQuery])

  const visibleThreads = useMemo(() => {
    return ordered.filter((t) => {
      if (filterMode === 'open' && t.status === 'closed') return false
      if (filterMode === 'closed' && t.status !== 'closed') return false
      if (filterMode === 'pings' && (!t.pings || !t.pings.length)) return false
      return matchesAllTokensLower(searchIndex.get(t.id) || '', searchTokens)
    })
  }, [ordered, filterMode, searchIndex, searchTokens])

  const headerBlock = (
    <div className="board-status-wrap">
      <button
        type="button"
        className={`board-status-toggle ${statusesOpen ? 'is-open' : ''}`}
        onClick={() => setStatusesOpen((v) => !v)}
        aria-expanded={statusesOpen ? 'true' : 'false'}
      >
        <span className="board-status-label">
          <b>Team-Status</b>
          <span>{statuses.length ? `${statuses.length} ${statuses.length === 1 ? 'Figur' : 'Figuren'} im Dienst` : 'noch kein Statusbericht'}</span>
        </span>
        <span className="board-status-dots" aria-hidden="true">
          {statuses.slice(0, 6).map((s, idx) => (
            <span key={(s.id || s.role || 'rolle') + '-' + idx} className={`board-role-pill state-${String(s.state || 'idle').toLowerCase()}`}>
              {nameFor(s.role) || s.role}
            </span>
          ))}
        </span>
        <span className="board-status-chevron">{statusesOpen ? '▲' : '▼'}</span>
      </button>
      {statusesOpen ? (
        <div className="board-status-list">
          {statuses.length ? (
            statuses.slice(0, 8).map((s, idx) => (
              <div key={(s.id || s.role || 'rolle') + '-' + idx} className="statusline">
                <Avatar role={s.role} size={18} />
                <b>{displayActor(s.role)}</b>
                <span className="status-state">{s.state}</span>
                <span className="status-summary">{s.summary}</span>
                {s.openTasks?.length ? <span className="status-open">offen: {s.openTasks.join(' · ')}</span> : null}
              </div>
            ))
          ) : (
            <div className="statusline">Board-Status leer. Beim nächsten Lauf schreibt der Agent ihn.</div>
          )}
        </div>
      ) : null}
    </div>
  )

  return (
    <section className="panel board" id="p-board">
      <div className="phead">
        <h2>Forum</h2>
        <span className="hint" id="board-count">
          {ordered.length === 1 ? '1 Thread' : `${ordered.length} Threads`} · {counts.open} offen
          {searchTokens.length ? ` · ${visibleThreads.length} Treffer` : ''}
        </span>
      </div>

      <div className="board-toolbar">
        <div className="board-filters" role="tablist" aria-label="Forum filtern">
          {[
            { id: 'all', label: 'Alle', count: counts.all },
            { id: 'open', label: 'Offen', count: counts.open },
            { id: 'pings', label: 'Pings', count: counts.pings },
            { id: 'closed', label: 'Ergebnis', count: counts.closed },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filterMode === tab.id ? 'true' : 'false'}
              className={`chip ${filterMode === tab.id ? 'on' : ''}`}
              onClick={() => setFilterMode(tab.id)}
            >
              {tab.label} <span className="board-chip-n">{tab.count}</span>
            </button>
          ))}
        </div>
        <div className="board-search-wrap">
          <input
            type="search"
            className="board-search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Titel, Rollen und alle Antworten durchsuchen…"
            title="Durchsucht Titel, Autoren, Rollen und jeden Kommentar — nicht nur die letzten drei."
            aria-label="Forum durchsuchen"
          />
          {searchQuery ? (
            <button
              type="button"
              className="board-search-clear"
              onClick={() => setSearchQuery('')}
              aria-label="Filter leeren"
            >
              ×
            </button>
          ) : null}
        </div>
      </div>

      <VirtualList
        id="threads"
        items={visibleThreads}
        itemHeight={itemHeight}
        threshold={30}
        header={headerBlock}
        getKey={(t) => t.id}
        empty={
          <div className="thread is-empty">
            <div className="meta">
              {ordered.length
                ? 'Keine Threads passend zum aktuellen Filter.'
                : 'Forum leer. Offene Punkte und Rückfragen gehören hierher.'}
            </div>
          </div>
        }
        renderItem={(t) => {
          const kind = t.status === 'closed' ? 'ergebnis' : (t.comments?.length ? 'antwort' : 'frage')
          const comments = t.comments || []
          const answers = comments.length
          const lastComment = answers ? comments[answers - 1] : null
          const extraComments = Math.max(0, answers - 1)
          return (
            <div
              className={`thread is-${kind}`}
              role="button"
              tabIndex={0}
              data-thread={t.id}
              onClick={() => store.openThreadDossier(t.id).catch((err) => store.showToast('Thread nicht lesbar: ' + err.message))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  store.openThreadDossier(t.id).catch((err) => store.showToast('Thread nicht lesbar: ' + err.message))
                }
              }}
            >
              <div className="who">
                <Avatar role={t.author} size={22} />
                <span className="thread-author">{displayActor(t.author)}</span>
                <span className="meta">{String(t.createdAt || '').slice(11, 16) || '—'}</span>
                <span className={`thread-tag ${kind}`}>{kind}</span>
              </div>
              <h3>{t.title}</h3>
              {lastComment ? (
                <div className="comment thread-latest-comment">
                  <Avatar role={lastComment.author} size={18} />
                  <div className="txt">
                    <b>{displayActor(lastComment.author)}</b>
                    <span>{lastComment.body}</span>
                    {extraComments > 0 ? (
                      <span className="thread-more-replies">+{extraComments} {extraComments === 1 ? 'frühere Antwort' : 'frühere Antworten'}</span>
                    ) : null}
                  </div>
                </div>
              ) : null}
              {t.pings?.length ? (
                <div className="receipt-strip" aria-label="Zustellung">
                  {t.pings.map((p, pingIndex) => {
                    const r = (t.receipts || {})[p.role] || {}
                    const state = r.answeredAt ? 'done' : r.seenAt ? 'seen' : r.fetchedAt ? 'fetched' : 'open'
                    const label = { open: 'zugestellt', fetched: 'abgerufen', seen: 'gelesen', done: 'geantwortet' }[state]
                    return (
                      <span key={(p.agentId || p.role || 'ping') + '-' + pingIndex} className={`ping ${state}`}>
                        <i aria-hidden="true" />
                        <span>{p.role}</span>
                        <span className="ping-state">{label}</span>
                      </span>
                    )
                  })}
                </div>
              ) : null}
              <div className="thread-foot">
                <span>{answers} {answers === 1 ? 'Antwort' : 'Antworten'}</span>
                {t.pings?.length ? <span>· {t.pings.map((p) => '@' + p.role).join(' ')}</span> : null}
                <span className={'open' + (t.status === 'closed' ? ' closed' : '')}>
                  {t.status === 'closed' ? 'Ergebnis' : 'Offen'} →
                </span>
              </div>
            </div>
          )
        }}
      />
    </section>
  )
}
