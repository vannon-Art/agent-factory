import { useEffect, useRef, useState } from 'react'
import { roleName } from './cast.mjs'
import { eventDisplay } from './client/honest.mjs'
import { collectEventBadges, jobStateBadge, stageEventBadge } from './client/game-feel.mjs'
import {
  ROOM_LABELS,
  STAGE_PROPS,
  fxSrcByName,
  propSrc,
  roomFullSrc,
  roomSrc,
  situationFor,
} from './assetMap.mjs'
import { StageGraph } from './StageGraph.jsx'
import { StageIdleStory, useIdleStory } from './StageIdleStory.jsx'
import { storyBeatFor } from './client/game-story.mjs'
import { fxForEvent, fxAssetForEvent } from './client/fx-pool.mjs'
import { activeMobs, groupMobs } from './client/mob-pool.mjs'
import { soundForEvent, mobSoundPlan } from './client/sound-pool.mjs'
import BattleHud from './BattleHud.jsx'

// Spielbuehne: Raum, Requisiten und der Buehnen-Graph kommen aus echten Assets
// und echten Projektionen; jeder Zustand stammt aus echten Jobs, jede
// Sprechblase aus echten Thread-Nachrichten. Keine erfundenen Daten.

function lastMessageOf(thread) {
  const messages = Array.isArray(thread?.messages) ? thread.messages : []
  return messages.length > 0 ? messages[messages.length - 1] : null
}

function tickerText(event, showWork = false) {
  if (!event || typeof event !== 'object') return 'Die Szene wartet auf den ersten Auftrag.'
  if (!showWork) {
    const beat = storyBeatFor(event)
    if (beat) return `${beat.actor} · ${beat.title}${beat.text ? ` · ${beat.text}` : ''}`
    return eventDisplay(event).label
  }
  const seq = Number.isInteger(event.seq) ? event.seq : '?'
  const display = eventDisplay(event)
  return `Sequenz ${seq} · ${display.label}${display.detail ? ` · ${display.detail}` : ''}`
}

export function GameStage({
  jobs = [],
  threads = [],
  graph = null,
  activeThreadId = '',
  lastEvent = null,
  events = [],
  lastSeq = 0,
  workspaceId = 'default',
  selectedNodeId = '',
  dock = false,
  onSelectNode,
  wide = false,
  onToggleWide,
  onSelectRole,
  showWork = false,
  sound = null,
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
  const idleStory = useIdleStory(jobs)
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
  const fx = fxForEvent(lastEvent)
  const fxSource = fxSrcByName(fxAssetForEvent(lastEvent))
  const mobs = activeMobs({ jobs })
  const mobGroups = groupMobs(mobs)
  const mobIdsKey = mobs.map((mob) => mob.id).join('|')
  const mobSoundRef = useRef(null)
  const soundSeqRef = useRef(0)
  useEffect(() => {
    if (!sound || !lastEvent || !Number.isInteger(lastEvent.seq)) return
    if (lastEvent.seq <= soundSeqRef.current) return
    soundSeqRef.current = lastEvent.seq
    const name = soundForEvent(lastEvent)
    if (name) sound.play(name)
  }, [lastEvent, sound])
  useEffect(() => {
    if (!sound) return
    const previous = mobSoundRef.current
    mobSoundRef.current = new Set(mobs.map((mob) => mob.id))
    if (!previous) return
    const plan = mobSoundPlan(previous, mobs)
    for (const spawn of plan.spawns) sound.play(spawn.sound)
    for (const defeat of plan.defeats) sound.play(defeat.sound)
  }, [mobIdsKey, sound])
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
  const propList = Array.isArray(STAGE_PROPS) ? STAGE_PROPS : []

  return (
    <section
      className={`game-stage${dock ? ' is-docked' : ''}`}
      data-stage="game"
      data-dock={dock ? 'true' : 'false'}
      data-room={roomState}
      data-story-kind={idleStory?.kind || ''}
      data-fx-animation={fx?.animation || ''}
      data-fx-tone={fx?.tone || ''}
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
          data-fx-animation={fx?.animation || ''}
          src={fxSource}
          alt=""
          aria-hidden="true"
        />
      ) : null}

      <div className="stage-head">
        <div>
          <h2 className="stage-title">SPIELBUEHNE</h2>
          <p className="stage-sub">{roomLabel} · Echte Auftraege, Gefaehrten und Wege aus dem laufenden System.</p>
        </div>
        <div className="stage-head-actions">
          <button
            type="button"
            className={`stage-view-toggle${wide ? ' is-active' : ''}`}
            aria-pressed={wide}
            data-testid="stage-view-toggle"
            title={wide ? 'Buehne wieder auf normale Breite' : 'Buehne auf volle Arbeitsbreite'}
            onClick={() => onToggleWide?.()}
          >
            {wide ? 'Buehne normal' : 'Buehne gross'}
          </button>
        </div>
        <div key={`ticker-${lastEvent?.seq ?? 'none'}`} className="event-ticker" data-event-type={lastEvent?.type || ''} aria-live="polite" title={tickerText(lastEvent, showWork)}>
          <span className="ticker-dot" aria-hidden="true" />
          <span>{tickerText(lastEvent, showWork)}</span>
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

      {mobs.length > 0 ? (
        <div className="stage-mobs" data-testid="stage-mobs" aria-label="Gegner aus echten Fehlern">
          {mobGroups.map((mob) => (
            <article
              key={mob.id}
              className={`stage-mob tone-${mob.tone}`}
              data-mob-id={mob.id}
              data-archetype={mob.archetype}
              data-job-id={mob.jobId}
              data-count={mob.count}
            >
              <span className="stage-mob-glyph" aria-hidden="true">{mob.glyph}</span>
              <span className="stage-mob-copy">
                <strong className="stage-mob-name">{mob.name}{mob.count > 1 ? <span className="stage-mob-count"> ×{mob.count}</span> : null}</strong>
                <small className="stage-mob-reason">{mob.reason}</small>
              </span>
            </article>
          ))}
        </div>
      ) : null}

      <BattleHud jobs={jobs} events={events} />
      {/* Im Dock: Graph und Pausenlager/Blase nebeneinander; sonst layoutlos. */}
      <div className="stage-body">
        <StageGraph graph={graph} jobs={jobs} activeRole={activeRole} onSelectRole={onSelectRole} story={idleStory} events={events} lastEvent={lastEvent} lastSeq={lastSeq} workspaceId={workspaceId} selectedNodeId={selectedNodeId} onSelectNode={onSelectNode} />
        <div className="stage-side">
          <StageIdleStory story={idleStory} />
          <div key={lastMessage ? lastMessage.id : `empty-${activeThreadId}`} className={`stage-bubble${lastMessage?.status === 'error' ? ' is-error' : ''}`} data-message-id={lastMessage?.id || ''} aria-live="polite">
            <span className="bubble-author">{bubbleAuthor || 'Buehne'}</span>
            <p>{bubbleText}</p>
          </div>
        </div>
      </div>
    </section>
  )
}
