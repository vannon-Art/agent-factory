import React, { useCallback, useMemo, useState } from 'react'
import { eventKind, narrateTraceEvent } from '/ui/domain.js'
import { useStoreSelector } from './useStoreSelector.js'
import { VirtualList } from './VirtualList.jsx'

const FILTERS = [
  { id: 'all', label: 'alle' },
  { id: 'job', label: 'jobs' },
  { id: 'mission', label: 'mission' },
  { id: 'skill', label: 'skills' },
  { id: 'tool', label: 'tools' },
  { id: 'routing', label: 'routing' },
  { id: 'board', label: 'forum' },
]

function eventDetail(ev) {
  return narrateTraceEvent(ev)
}

function keyFactOf(ev) {
  const type = String(ev?.type || '')
  if (!type.startsWith('routing.') && !type.startsWith('llm.')) return null
  const payload = ev?.payload && typeof ev.payload === 'object' ? ev.payload : ev
  const key = payload?.key || payload?.keyId || ev?.key
  if (!key) return null
  return {
    key: String(key),
    model: String(payload?.model || payload?.modell || ev?.model || ''),
    status: payload?.status ?? null,
    at: ev?.t || '',
    type,
  }
}

export function TracePanel({ store, stageBridge }) {
  const { events, filter, paused, connection, lastEventId, traceError } = useStoreSelector(store, store.selectors.trace)
  const [scrollLocked, setScrollLocked] = useState(false)
  const [heldCount, setHeldCount] = useState(0)
  const [jumpSeq, setJumpSeq] = useState(0)
  const latestKey = useMemo(() => (events || []).map(keyFactOf).find(Boolean) || null, [events])

  const connState = connection?.state || 'reconnecting'
  const showGap = connState !== 'live'
  const gapText = connState === 'offline'
    ? `Datenlücke: Verbindung getrennt (${connection?.error || 'Daemon nicht erreichbar'})`
    : connState === 'reconnecting'
      ? `Live-Strom wird verbunden — Replay läuft ab ID ${connection?.lastEventId || lastEventId}`
      : `Datenstand veraltet — Fallback aktiv (${connection?.error || 'keine neuen Live-Ereignisse'})`

  const togglePause = () => {
    const next = !paused
    store.setPaused(next)
    if (next) stageBridge?.pauseScheduler?.()
    else stageBridge?.resumeScheduler?.()
  }

  const handleScrollLockChange = useCallback((locked) => {
    setScrollLocked(locked)
    if (!locked) setHeldCount(0)
  }, [])

  const handlePrependedWhileLocked = useCallback((added) => {
    setHeldCount((prev) => prev + added)
  }, [])

  const jumpToLive = () => {
    setScrollLocked(false)
    setHeldCount(0)
    setJumpSeq((seq) => seq + 1)
  }

  const switchFilter = (filterId) => {
    setScrollLocked(false)
    setHeldCount(0)
    setJumpSeq((seq) => seq + 1)
    store.loadTrace(filterId)
  }

  return (
    <section className="panel trace" id="p-trace" data-scroll-locked={scrollLocked ? '1' : '0'}>
      <div className="phead">
        <h2>Strom</h2>
        <div className="chips" id="filters">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              className={'chip' + (filter === f.id ? ' on' : '')}
              data-f={f.id}
              type="button"
              onClick={() => switchFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <button
          className={'ghost' + (paused ? ' on' : '')}
          id="pause"
          type="button"
          onClick={togglePause}
        >
          {paused ? 'läuft weiter' : 'pausieren'}
        </button>
      </div>
      {latestKey ? (
        <button
          type="button"
          className="trace-key-float"
          title={`${latestKey.key} · ${latestKey.model || 'Modell offen'} · ${latestKey.type}`}
          onPointerEnter={() => store.setState({ focusKey: latestKey.key })}
          onPointerLeave={() => store.setState({ focusKey: null })}
          onClick={() => {
            store.setStageView?.('router')
            store.setState({ focusKey: latestKey.key })
          }}
        >
          <span className="trace-key-kicker">SCHLÜSSEL</span>
          <b>{latestKey.key.length > 18 ? latestKey.key.slice(0, 17) + '…' : latestKey.key}</b>
          <small>{latestKey.model ? latestKey.model.split('/').pop().slice(0, 20) : 'Routing'}</small>
        </button>
      ) : null}
      <div className="ev head" aria-hidden="true">
        <span className="t">Zeit</span>
        <span className="type">Typ</span>
        <span className="msg">Detail</span>
      </div>
      <div className={'trace-gap' + (connState === 'offline' ? ' bad' : '')} id="trace-gap" hidden={!showGap}>
        {showGap ? gapText : ''}
      </div>
      {scrollLocked ? (
        <div className="trace-lock-bar" id="trace-scroll-lock" role="status" aria-live="polite">
          <span className="trace-lock-label">
            <i className="trace-lock-dot" aria-hidden="true" />
            Scroll-Sperre aktiv{heldCount > 0 ? ` · ${heldCount} neu` : ' · Leseposition fixiert'}
          </span>
          <button type="button" className="ghost trace-lock-btn" id="trace-jump-live" onClick={jumpToLive}>
            Zum Neuesten ↑
          </button>
        </div>
      ) : null}
      <VirtualList
        id="events"
        className="stream"
        ariaLive="polite"
        items={events}
        itemHeight={25}
        threshold={40}
        preserveScrollOnPrepend
        resetKey={filter}
        scrollToTopSeq={jumpSeq}
        onScrollLockChange={handleScrollLockChange}
        onPrependedWhileLocked={handlePrependedWhileLocked}
        getKey={(ev, idx) => (ev.id != null ? `ev-${ev.id}` : `ev-${ev.t || ''}-${ev.type || ''}-${idx}`)}
        empty={traceError ? <div className="row"><span className="meta">{traceError}</span></div> : null}
        renderItem={(ev) => (
          <div className={'ev' + (ev._fresh ? ' fresh' : '')} data-kind={eventKind(ev.type)} data-event-id={ev.id != null ? String(ev.id) : undefined}>
            <span className="t">{String(ev.t || '').slice(11, 19)}</span>
            <span className="type">{ev.type}</span>
            <span className="msg">{eventDetail(ev)}</span>
          </div>
        )}
      />
    </section>
  )
}

