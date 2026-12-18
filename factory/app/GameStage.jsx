import { useEffect, useState } from 'react'
import { CAST, figureForRole, roleName } from './cast.mjs'
import { figureStateForRole } from './client/chat.mjs'
import { eventDetail, eventLabel, latestJobForRole } from './client/leitstand.mjs'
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
  const label = eventLabel(event.type)
  const detail = eventDetail(event)
  return `Sequenz ${seq} · ${label}${detail ? ` · ${detail}` : ''}`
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
