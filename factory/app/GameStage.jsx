import { useEffect, useRef, useState } from 'react'
import { CAST, figureForRole, roleName } from './cast.mjs'
import { figureStateForRole } from './client/chat.mjs'
import { latestJobForRole } from './client/leitstand.mjs'
import { eventDisplay } from './client/honest.mjs'
import { collectEventBadges, figureMoodLabel, jobStateBadge, stageEventBadge } from './client/game-feel.mjs'
import {
  ROOM_LABELS,
  STAGE_PROPS,
  figureImageFor,
  fxSrcForEvent,
  propSrc,
  roomFullSrc,
  roomSrc,
  situationFor,
  visualStateForRoleState,
} from './assetMap.mjs'

// Spielbuehne: Raum, Requisiten und Figuren kommen aus echten Assets; jeder
// Zustand stammt aus echten Jobs, jede Sprechblase aus echten Thread-Nachrichten.
// Keine erfundenen XP, Prozente, Posen oder Zeiten.
const STATE_LABEL = Object.freeze({
  idle: 'bereit',
  waiting: 'wartet',
  active: 'laeuft',
  review: 'prueft',
  done: 'fertig',
  failed: 'gescheitert',
})

function roleInitial(name) {
  const clean = String(name || '').trim()
  return clean ? clean.slice(0, 1).toUpperCase() : '?'
}

function stateLabel(runtimeState, visualState) {
  if (runtimeState === 'blocked') return 'blockiert'
  if (runtimeState === 'partial') return 'teilweise'
  return STATE_LABEL[visualState] || visualState
}

function lastMessageOf(thread) {
  const messages = Array.isArray(thread?.messages) ? thread.messages : []
  return messages.length > 0 ? messages[messages.length - 1] : null
}

function tickerText(event) {
  if (!event || typeof event !== 'object') return 'Noch kein Event empfangen.'
  const seq = Number.isInteger(event.seq) ? event.seq : '?'
  const display = eventDisplay(event)
  return `Sequenz ${seq} · ${display.label}${display.detail ? ` · ${display.detail}` : ''}`
}

function extraFigure(role) {
  if (!role || figureForRole(role)) return null
  return { id: role, role, name: roleName(role), accent: '#c9b8a0', perspective: '' }
}

export function GameStage({
  jobs = [],
  threads = [],
  activeThreadId = '',
  lastEvent = null,
  events = [],
  lastSeq = 0,
  onSelectRole,
}) {
  const list = Array.isArray(threads) ? threads : []
  const activeThread = list.find((thread) => thread && thread.id === activeThreadId) || null
  const activeRole = activeThread ? activeThread.role : ''
  const lastMessage = lastMessageOf(activeThread)
  const bubbleAuthor = lastMessage
    ? (lastMessage.author === 'user' ? 'Du' : roleName(lastMessage.role || activeRole))
    : ''
  const bubbleText = lastMessage
    ? lastMessage.text
    : activeThread
      ? 'Noch keine Nachricht in diesem Thread.'
      : 'Waehle einen Thread, damit eine Figur spricht.'
  const situation = situationFor(Date.now(), jobs)
  const [roomFallback, setRoomFallback] = useState(false)
  const [roomMissing, setRoomMissing] = useState(false)

  useEffect(() => {
    setRoomFallback(false)
    setRoomMissing(false)
  }, [situation])

  function handleRoomError() {
    if (!roomFallback) setRoomFallback(true)
    else setRoomMissing(true)
  }

  const roomSource = roomMissing ? null : roomFallback ? roomFullSrc(situation) : roomSrc(situation)
  const roomState = roomMissing ? 'fallback' : situation
  const roomLabel = ROOM_LABELS?.[situation] || situation
  const fxSource = fxSrcForEvent(lastEvent?.type)
  const [badgeQueue, setBadgeQueue] = useState([])
  const badge = badgeQueue[0] || null
  const seenJobs = useRef(null)
  const seenEventSeq = useRef(Number.isInteger(lastSeq) && lastSeq >= 0 ? lastSeq : 0)
  const seenLastEventSeq = useRef(Number.isInteger(lastEvent?.seq) ? lastEvent.seq : 0)
  function enqueueBadges(items) {
    if (!items.length) return
    setBadgeQueue((prev) => {
      const known = new Set(prev.map((entry) => entry.key))
      const fresh = items.filter((entry) => !known.has(entry.key))
      return fresh.length ? [...prev, ...fresh].slice(-5) : prev
    })
  }
  useEffect(() => {
    const list = Array.isArray(events) ? events : []
    if (list.length === 0) {
      if (Number.isInteger(lastSeq) && lastSeq > seenEventSeq.current) seenEventSeq.current = lastSeq
      return
    }
    const { badges: fresh, maxSeq } = collectEventBadges(list, seenEventSeq.current)
    const nextSeen = Math.max(maxSeq, Number.isInteger(lastSeq) ? lastSeq : 0)
    if (nextSeen > seenEventSeq.current) seenEventSeq.current = nextSeen
    if (fresh.length) enqueueBadges(fresh)
  }, [events, lastSeq])
  useEffect(() => {
    if (Array.isArray(events) && events.length > 0) return
    if (!lastEvent || !Number.isInteger(lastEvent.seq)) return
    if (lastEvent.seq <= seenLastEventSeq.current) return
    seenLastEventSeq.current = lastEvent.seq
    const next = stageEventBadge(lastEvent)
    if (next) enqueueBadges([{ ...next, key: `event-${lastEvent.seq}`, seq: lastEvent.seq, type: lastEvent.type || '' }])
  }, [lastEvent, events])
  useEffect(() => {
    const list = Array.isArray(jobs) ? jobs : []
    if (list.length === 0) { seenJobs.current = null; return }
    const states = new Map(list.filter((job) => job?.id).map((job) => [job.id, job.state]))
    if (seenJobs.current) {
      const fresh = []
      for (const job of list) {
        const before = seenJobs.current.get(job.id)
        if (before === job.state) continue
        if (before === undefined && !['failed', 'complete', 'complete_with_warnings', 'blocked'].includes(job.state)) continue
        const next = jobStateBadge(job)
        if (next) fresh.push({ ...next, key: `job-${job.id}`, seq: `job-${job.id}-${job.state}`, type: `job.${job.state}` })
      }
      if (fresh.length) enqueueBadges(fresh)
    }
    seenJobs.current = states
  }, [jobs])
  useEffect(() => {
    if (!badge) return undefined
    const timer = setTimeout(() => setBadgeQueue((prev) => prev.slice(1)), 6000)
    return () => clearTimeout(timer)
  }, [badge?.key])
  const figures = [...CAST, extraFigure(activeRole)].filter(Boolean)
  const propList = Array.isArray(STAGE_PROPS) ? STAGE_PROPS : []

  return (
    <section
      className="game-stage"
      data-stage="game"
      data-room={roomState}
      aria-label="Spielbuehne"
    >
      {roomSource ? (
        <img
          key={`${situation}-${roomFallback ? 'full' : 'stage'}`}
          className="stage-room"
          src={roomSource}
          alt=""
          draggable="false"
          data-room={roomState}
          onError={handleRoomError}
        />
      ) : (
        <div className="stage-room-fallback" data-room="fallback" aria-hidden="true" />
      )}
      <div className="stage-vignette" aria-hidden="true" />

      <div className="stage-props" aria-hidden="true">
        {propList.map((prop) => {
          const id = typeof prop === 'string' ? prop : prop?.id
          if (!id) return null
          const className = typeof prop === 'object' && typeof prop.className === 'string'
            ? prop.className
            : `prop-${id}`
          return (
            <img
              key={id}
              className={`stage-prop ${className}`}
              src={propSrc(id)}
              alt=""
              draggable="false"
            />
          )
        })}
      </div>

      {fxSource ? (
        <img
          key={`fx-${lastEvent?.seq ?? 'none'}`}
          className="stage-fx"
          src={fxSource}
          alt=""
          aria-hidden="true"
        />
      ) : null}

      <div className="stage-head">
        <div>
          <h2 className="stage-title">BÜHNE</h2>
          <p className="stage-sub">Zustaende aus echten Jobs, Worte aus echten Thread-Nachrichten.</p>
        </div>
        <span className="stage-situation" data-situation={situation}>{roomLabel}</span>
        <div key={`ticker-${lastEvent?.seq ?? 'none'}`} className="event-ticker" data-event-type={lastEvent?.type || ''} aria-live="polite">
          <span className="ticker-dot" aria-hidden="true" />
          <span>{tickerText(lastEvent)}</span>
        </div>
      </div>

      {badge ? (
        <div
          key={`badge-${badge.key ?? badge.seq ?? 'none'}`}
          className={`stage-toast stage-toast-${badge.tone}`}
          data-testid="stage-event-badge"
          data-event-type={badge.type}
          role="status"
        >
          <strong>{badge.label}</strong>
          {badge.detail ? <span>{badge.detail}</span> : null}
        </div>
      ) : null}

      <div className="stage-floor">
        {figures.map((figure) => {
          const runtimeState = figureStateForRole(jobs, figure.role)
          const rawState = latestJobForRole(jobs, figure.role)?.state
          const visual = visualStateForRoleState(rawState || runtimeState, figure.role)
          const label = rawState === 'blocked'
            ? 'blockiert'
            : rawState === 'partial'
              ? 'teilweise'
              : stateLabel(runtimeState, visual)
          const image = figureImageFor(figure.role, visual)
          const mood = figureMoodLabel(rawState || runtimeState)
          const isActive = Boolean(activeRole) && activeRole === figure.role
          const figureLabel = figure.name || roleName(figure.role)
          return (
            <button
              key={figure.role}
              type="button"
              className={`stage-figure is-${visual}${isActive ? ' is-speaking' : ''}`}
              style={{ '--accent': figure.accent }}
              data-role={figure.role}
              data-state={visual}
              data-runtime-state={runtimeState}
              data-active={isActive ? 'true' : 'false'}
              data-mood={mood}
              title={mood}
              aria-label={`${figureLabel} · ${figure.role} · ${label}`}
              onClick={() => onSelectRole?.(figure.role)}
            >
              <span className="stage-avatar">
                {image ? (
                  <img
                    key={`${figure.role}-${visual}-${runtimeState}`}
                    className="stage-portrait"
                    src={image}
                    alt={figureLabel}
                    draggable="false"
                  />
                ) : (
                  <span className="stage-fallback" aria-hidden="true">{roleInitial(figureLabel)}</span>
                )}
                <span className="avatar-ring" aria-hidden="true" />
              </span>
              <span className="stage-nameplate">
                <strong className="stage-name">{figureLabel}</strong>
                <span className="stage-role">{figure.role}</span>
                <span className={`stage-state state-${visual}`}>{label}</span>
              </span>
            </button>
          )
        })}
      </div>

      <div
        key={lastMessage ? lastMessage.id : `empty-${activeThreadId}`}
        className={`stage-bubble${lastMessage?.status === 'error' ? ' is-error' : ''}`}
        data-message-id={lastMessage?.id || ''}
        aria-live="polite"
      >
        <span className="bubble-author">{bubbleAuthor || 'Buehne'}</span>
        <p>{bubbleText}</p>
      </div>
    </section>
  )
}
