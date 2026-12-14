import React, { useMemo } from 'react'
import { LeitstandStage } from './LeitstandStage.jsx'
import { StageBoundary } from './StageBoundary.jsx'
import { propSrc, roomSrc, SITUATION_META } from '../assets.js'
import { BUREAU_VIEWS } from '/ui/bureau-views.js'
import { stepClassFor } from '/ui/bureau-steps.js'
import { AgentSprite } from '../agent/AgentSprite.jsx'
import { SkillFxLayer } from './SkillFx.jsx'
import { BureauCanvas } from './BureauCanvas.jsx'
import { BureauWebGL } from './BureauWebGL.jsx'

const pctX = (value) => `${(value / 10.6).toFixed(2)}%`
const pctY = (value) => `${(value / 5.6).toFixed(2)}%`

function LongDesk({ agents, rooms }) {
  const back = agents.filter((agent) => agent.layer === 'back')
  if (!back.length) return null
  // Vier Raumsegmente statt einer durchgehenden Bank. Die Räume bleiben
  // lesbar, auch wenn sie sich eine Bodenreihe teilen.
  return rooms.map((room) => {
    const list = back.filter((agent) => agent.zone === room.id)
    if (!list.length) return null
    const dim = list.every((agent) => agent.dimmed)
    return (
      <div
        key={'bank-' + room.id}
        className={'bureau-longdesk is-segment' + (dim ? ' is-dim' : '')}
        style={{ left: pctX(room.x + 3), width: pctX(room.w - 6), zIndex: 500 }}
        aria-hidden="true"
      >
        <span className="bureau-longdesk-top" />
        <span className="bureau-longdesk-front" />
        {list.map((agent) => (
          <img
            key={'monitor-' + agent.id}
            className="bureau-longdesk-monitor"
            src={propSrc('monitors')}
            alt=""
            draggable="false"
            style={{ left: `${(((agent.x - room.x) / room.w) * 100).toFixed(1)}%` }}
          />
        ))}
        <span className="bureau-longdesk-lamp" />
      </div>
    )
  })
}

function Workstation({ agent }) {
  const desk = agent.desk
  if (!desk) return null
  const style = {
    left: pctX(desk.x),
    top: pctY(desk.y - desk.h),
    width: pctX(desk.w),
    height: pctY(desk.h),
    zIndex: Math.round(agent.y + 1),
  }
  if (desk.kind === 'lounge') {
    return (
      <div className={'bureau-sofa' + (agent.dimmed ? ' is-dim' : '')} style={style} aria-hidden="true">
        <span className="bureau-sofa-back" />
        <span className="bureau-sofa-seat" />
        <span className="bureau-sofa-glow" />
      </div>
    )
  }
  return (
    <div className={'bureau-desk is-' + desk.kind + (agent.dimmed ? ' is-dim' : '')} style={style} aria-hidden="true">
      <span className="bureau-desk-top" />
      <img className="bureau-desk-monitor" src={propSrc('monitors')} alt="" draggable="false" />
      <span className="bureau-desk-lamp" />
      <span className="bureau-desk-glow" />
    </div>
  )
}

function AgentActor({ agent, position, selected, stepClass, variant, onSelect, onOpen, stageBridge }) {
  const x = position?.x ?? agent.x
  const y = position?.y ?? agent.y
  const depth = position?.y ?? agent.y
  const active = ['work', 'review', 'waiting', 'failed', 'talk', 'cheer', 'done'].includes(agent.state)
  const showTag = active || selected
  return (
    <button
      type="button"
      className={
        'bureau-agent is-' + agent.state +
        (agent.dimmed ? ' is-dim' : '') +
        (selected ? ' is-selected' : '') +
        (stepClass ? ' ' + stepClass : '')
      }
      style={{
        left: pctX(x),
        top: pctY(y),
        '--s': agent.scale * (variant.figure || 1),
        '--ring': agent.accent,
        zIndex: Math.round(depth + (selected ? 0.5 : 0)),
      }}
      data-agent={agent.id}
      data-role={agent.role}
      data-state={agent.state}
      data-layer={agent.layer}
      onClick={() => onSelect?.(agent.id)}
      onDoubleClick={() => onOpen?.(agent.id)}
      onPointerEnter={() => stageBridge?.setPointerTarget?.(agent.id)}
      onPointerLeave={() => stageBridge?.setPointerTarget?.(null)}
      onFocus={() => stageBridge?.setPointerTarget?.(agent.id)}
      onBlur={() => stageBridge?.setPointerTarget?.(null)}
      title={[agent.name, agent.stateLabel, agent.task, agent.jobId].filter(Boolean).join(' · ')}
      aria-label={[agent.name, agent.stateLabel, agent.roomLabel, agent.lockMissing ? 'Lock fehlt' : ''].filter(Boolean).join(', ')}
    >
      <span className="bureau-shadow" aria-hidden="true" />
      <span className="bureau-figure">
        <span className="bureau-state-dot" data-state={agent.state} aria-hidden="true" />
        <AgentSprite role={agent.role} pool={agent.pool} state={agent.state} alt="" forceIcon={variant.icons} silhouette={agent.pool === 'jenova'} />
      </span>
      {agent.state === 'talk' ? (
        <span className="bureau-bubble" aria-hidden="true">{agent.task ? agent.task.slice(0, 34) : '…'}</span>
      ) : null}
      {stepClass === 'is-step-skill' ? <span className="bureau-skill-ring" aria-hidden="true" /> : null}
      {agent.lockMissing ? <span className="bureau-lock">Lock fehlt</span> : null}
      <span className={'bureau-tag' + (showTag ? ' is-shown' : '')}>
        <b>{agent.name}</b>
        <em>{agent.stateLabel}</em>
        {agent.lockMissing ? <i className="is-lock">Lock fehlt</i> : null}
      </span>
    </button>
  )
}

// Reine Präsentation: Szene, Räume, Möbel, Figuren. Keine Statusaufbereitung,
// keine erfundenen Figuren, keine zweite Animation. Bewegung kommt als
// Position von aussen; der Scheduler liefert nur die Klasse.
export function BureauStage({
  scene,
  variant,
  selectedId,
  positions,
  situation,
  schedulerSteps = [],
  onSelect,
  onOpen,
  onFocusRoom,
  onVariant,
  stageBridge,
  now,
  status,
  progression,
  recentEvents,
  reducedMotion = false,
  store,
  board,
}) {
  // Die szenische Variante ersetzt die DOM-Bühne vollständig durch ein Canvas.
  // Der Umschalter bleibt oben stehen, damit die alten Ansichten erreichbar
  // sind — sie sind der Fallback, nicht die Voreinstellung.
  if (variant.canvas) {
    return (
      <section className="bureau-stage is-theater" data-variant={variant.id} aria-label="Leitstand: Bühne">
        <StageBoundary>
        <LeitstandStage
          store={store}
          scene={scene}
          situation={situation}
          status={status}
          board={board}
          progression={progression}
          recentEvents={recentEvents}
          now={now}
          reducedMotion={reducedMotion}
          onOpenAgent={onOpen}
        />
        </StageBoundary>
        <header className="bureau-top">
          <div className="bureau-brand">
            <span>Büro</span><em>2.0</em>
          </div>
          <div className="bureau-views" role="group" aria-label="Ansicht">
            {BUREAU_VIEWS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={entry.id === variant.id ? 'on' : ''}
                onClick={() => onVariant?.(entry.id)}
                title={entry.hint}
                aria-pressed={entry.id === variant.id}
              >
                {entry.label}
              </button>
            ))}
          </div>
          <div className="bureau-meta">
            <span className={'bureau-conn is-' + scene.signals.connection}>{scene.signals.connection}</span>
            <span>{scene.agents.length} Agenten</span>
          </div>
        </header>
      </section>
    )
  }
  const steps = Array.isArray(schedulerSteps) ? schedulerSteps.slice(-16) : []
  const fxPos = useMemo(
    () => new Map(scene.agents.map((agent) => [agent.id, { x: positions?.[agent.id]?.x ?? agent.x, y: (positions?.[agent.id]?.y ?? agent.y) - 70 }])),
    [scene.agents, positions],
  )
  const selected = scene.agents.find((agent) => agent.id === selectedId) || null
  // x/10.6 ist bereits Prozent der 1060er-Bühne; keine zweite 100er-Skala.
  const camOrigin = scene.focus
    ? `${((scene.focus.x + scene.focus.w / 2) / 10.6).toFixed(1)}% ${((scene.focus.y + scene.focus.h / 2) / 5.6).toFixed(1)}%`
    : '50% 50%'

  return (
    <section
      className={'bureau-stage' + (reducedMotion ? ' is-reduced' : '')}
      data-variant={variant.id}
      data-focus={scene.focus?.id || 'all'}
      data-connection={scene.signals.connection}
      aria-label="Büro 2.0: Räume, Arbeitsplätze und Agenten des Werks"
    >
      <div className="bureau-camera">
        <div className="bureau-world" style={{ '--cam-origin': camOrigin }}>
          <img className="bureau-backwall" src={roomSrc(situation)} alt="" draggable="false" />
          <div className="bureau-wall-shade" aria-hidden="true" />
          <div className="bureau-floor" aria-hidden="true" />
          <BureauCanvas scene={scene} variant={variant} positions={positions} animated={variant.fx && !reducedMotion} />
          <BureauWebGL enabled={variant.fx && !reducedMotion} />

          {scene.zones.map((room) => (
            <button
              key={room.id}
              type="button"
              className={'bureau-room is-' + room.kind + (room.active ? ' is-active' : '') + (room.dimmed ? ' is-dim' : '')}
              data-room={room.id}
              style={{
                left: pctX(room.x),
                top: pctY(room.y),
                width: pctX(room.w),
                height: pctY(room.h),
              }}
              onClick={() => onFocusRoom?.(room.id)}
              aria-pressed={room.active}
              title={`${room.label}: ${room.count} Agent${room.count === 1 ? '' : 'en'}`}
            >
              <span className="bureau-room-label">{room.label}</span>
              {room.count ? <span className="bureau-room-count">{room.count}</span> : null}
            </button>
          ))}

          <LongDesk agents={scene.agents} rooms={scene.zones} />

          {scene.agents.map((agent) => (
            <Workstation key={'desk-' + agent.id} agent={agent} />
          ))}

          {scene.agents.map((agent) => (
            <AgentActor
              key={agent.id}
              agent={agent}
              position={positions?.[agent.id]}
              selected={agent.id === selectedId}
              stepClass={stepClassFor(steps, agent)}
              variant={variant}
              onSelect={onSelect}
              onOpen={onOpen}
              stageBridge={stageBridge}
            />
          ))}

          <div className="bureau-front" aria-hidden="true" />

          {variant.fx ? (
            <svg className="bureau-fx" viewBox="0 0 1060 560" preserveAspectRatio="none" aria-hidden="true">
              <SkillFxLayer
                nodes={scene.agents.map((agent) => ({ id: agent.id, role: agent.role }))}
                posOf={fxPos}
                jobs={status?.jobs || []}
                progression={progression || null}
                recentEvents={recentEvents || []}
                now={now}
              />
            </svg>
          ) : null}
        </div>
      </div>

      <header className="bureau-top">
        <div className="bureau-brand">
          <span>Büro</span><em>2.0</em>
        </div>
        <div className="bureau-views" role="group" aria-label="Ansicht">
          {BUREAU_VIEWS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={entry.id === variant.id ? 'on' : ''}
              onClick={() => onVariant?.(entry.id)}
              title={entry.hint}
              aria-pressed={entry.id === variant.id}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <div className="bureau-rooms" role="group" aria-label="Raum wählen">
          <button type="button" className={!scene.focus ? 'on' : ''} onClick={() => onFocusRoom?.(null)}>Alle</button>
          {scene.zones.map((room) => (
            <button
              key={room.id}
              type="button"
              className={room.active ? 'on' : ''}
              onClick={() => onFocusRoom?.(room.id)}
            >
              {room.label}
            </button>
          ))}
        </div>
        <div className="bureau-meta">
          <span className={'bureau-conn is-' + scene.signals.connection}>{scene.signals.connection}</span>
          <span>{SITUATION_META[situation]?.label || situation}</span>
          <span>{scene.agents.length} Agenten</span>
        </div>
      </header>

      {variant.status ? (
        <footer className="bureau-bottom">
          <div className="bureau-counts" aria-label="Zustände">
            {['work', 'review', 'waiting', 'failed', 'done', 'talk'].map((state) => {
              const count = scene.counts[state] || 0
              if (!count) return null
              return <span key={state} className={'is-' + state}><b>{count}</b>{state === 'work' ? 'arbeitet' : state === 'review' ? 'prüft' : state === 'waiting' ? 'wartet' : state === 'failed' ? 'Problem' : state === 'done' ? 'fertig' : 'im Gespräch'}</span>
            })}
            {!Object.values(scene.counts).some(Boolean) ? <span className="is-empty">Keine laufende Arbeit</span> : null}
          </div>
          <div className="bureau-selected-hint">
            {selected ? <><b>{selected.name}</b><span>{selected.stateLabel}</span></> : <span>Figur wählen für die Akte · Raum wählen für den Fokus</span>}
          </div>
        </footer>
      ) : null}

      {scene.empty ? (
        <div className="bureau-empty">
          <b>Das Büro ist leer.</b>
          <span>{scene.missing || 'Kein Agent im Status. Es wird nichts erfunden.'}</span>
        </div>
      ) : null}
    </section>
  )
}
