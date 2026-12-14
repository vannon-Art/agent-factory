import React, { useEffect, useMemo, useRef, useState } from 'react'
import { jobGroup, stateOf, taskOf } from './api.js'
import { avatarPersonaFor, nameFor, portraitSrc } from '/ui/cast.js'

// Bühne: die Oberfläche wird zum Spiel, sobald echte Arbeit existiert.
// Figuren, Zustände und XP kommen aus `/api/status` und `/api/progression`.
// Zustandsbilder trägt nur, wer sie wirklich hat (Shinon); alle anderen
// Rollen zeigen ihr Porträt. Nichts wird aus einem fehlenden Asset erfunden.
const POSE = Object.freeze({
  laeuft: 'work',
  wartet: 'waiting',
  blockiert: 'failed',
  fehler: 'failed',
  fertig: 'done',
})

function visualFor(role, group) {
  const persona = avatarPersonaFor(role)
  if (!persona) return { src: portraitSrc(role), portrait: portraitSrc(role) }
  return {
    src: '/ui/state-' + persona.id + '-' + (POSE[group] || 'idle') + '-cut.png',
    portrait: portraitSrc(role),
  }
}

function jobForAgent(agent, jobs) {
  const own = jobs.filter((job) => job.agentId === agent.id)
  const byRole = own.length ? own : jobs.filter((job) => job.role === agent.role)
  // Aktiv geht vor: laufend, wartend, blockiert. Sonst zählt die jüngste
  // Quest, nicht ein alter Fehlschlag von vorgestern.
  const active = byRole.find((job) => ['laeuft', 'wartet', 'blockiert'].includes(jobGroup(job.state)))
  if (active) return active
  return [...byRole].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))[0] || null
}

function Figure({ visual, name, className = '' }) {
  return (
    <img
      className={className}
      src={visual.src}
      alt={name}
      decoding="async"
      onError={(event) => {
        // Fehlt ein Zustandsbild, bleibt die Figur sichtbar statt kaputt.
        const node = event.currentTarget
        if (node.dataset.fallback) return
        node.dataset.fallback = '1'
        node.src = visual.portrait
      }}
    />
  )
}

function Particles({ burst }) {
  if (!burst) return null
  return (
    <div className="x-particles" key={burst} aria-hidden="true">
      {Array.from({ length: 14 }, (_, index) => (
        <i key={index} style={{ '--a': (index * 26) + 'deg', '--d': (70 + (index % 4) * 26) + 'px' }} />
      ))}
    </div>
  )
}

function Hero({ actor, progression, onChat, burst }) {
  const xp = progression?.agents?.[actor.agent.id]
  const group = actor.group
  const state = actor.job ? stateOf(actor.job.state) : { icon: '·', tone: 'idle', label: 'bereit' }
  const visual = visualFor(actor.agent.role, group)
  return (
    <div className={'x-hero is-' + group}>
      <div className="x-hero-figure">
        <Figure visual={visual} name={nameFor(actor.agent.role)} />
        <span className="x-hero-ring" aria-hidden="true" />
        <Particles burst={burst} />
      </div>
      <div className="x-hero-copy">
        <span className={'x-state x-tone-' + state.tone}><i aria-hidden="true">{state.icon}</i> {state.label}</span>
        <h2>{nameFor(actor.agent.role)}</h2>
        <p className="x-role">{actor.agent.role}</p>
        <p className="x-task">{actor.job ? taskOf(actor.job, 150) : 'Keine Quest zugewiesen. Die Figur ist bereit, nicht beschäftigt.'}</p>
        {xp ? (
          <div className="x-xp">
            <span>Level {xp.level}</span>
            <div className="x-xp-bar"><i style={{ width: Math.max(0, Math.min(100, Number(xp.progressPct) || 0)) + '%' }} /></div>
            <span>{xp.xp} / {xp.nextThreshold} XP</span>
          </div>
        ) : <p className="x-muted">Erfahrung nicht erfasst.</p>}
        <button type="button" className="x-ghost" onClick={onChat}>Zurück zum Chat</button>
      </div>
    </div>
  )
}

function Actor({ actor, index, levelUp }) {
  const state = actor.job ? stateOf(actor.job.state) : { icon: '·', tone: 'idle', label: 'bereit' }
  const group = actor.group
  const visual = visualFor(actor.agent.role, group)
  return (
    <li
      className={'x-actor is-' + group + (levelUp ? ' is-levelup' : '')}
      style={{ animationDelay: (index * 55) + 'ms' }}
    >
      <div className="x-actor-figure">
        <Figure visual={visual} name="" />
      </div>
      <div className="x-actor-copy">
        <b>{nameFor(actor.agent.role)}</b>
        <small>{actor.agent.role}</small>
        <span className={'x-state x-tone-' + state.tone}><i aria-hidden="true">{state.icon}</i> {state.label}</span>
        {actor.job ? <em>{taskOf(actor.job, 68)}</em> : <em>bereit</em>}
      </div>
    </li>
  )
}

export function Stage({ status, progression, onChat }) {
  const [levelUp, setLevelUp] = useState(null)
  const [burst, setBurst] = useState(0)
  const doneRef = useRef(null)
  const burstTimer = useRef(null)
  const levelTimer = useRef(null)
  const levels = useRef({})
  const jobs = Array.isArray(status?.jobs) ? status.jobs : []
  const agents = Array.isArray(status?.agents) ? status.agents : []
  const running = jobs.filter((job) => jobGroup(job.state) === 'laeuft').length
  const waiting = jobs.filter((job) => jobGroup(job.state) === 'wartet').length
  const blocked = Number(status?.blockedJobs) || 0

  const actors = useMemo(() => {
    const seen = new Set()
    const rows = agents
      .filter((agent) => {
        if (!agent?.id || seen.has(agent.id)) return false
        seen.add(agent.id)
        return true
      })
      .map((agent) => {
        const job = jobForAgent(agent, jobs)
        return { agent, job, group: job ? jobGroup(job.state) : 'sonstig' }
      })
    // Eine Quest kann eine Rolle tragen, für die (noch) kein Agent gemeldet
    // ist. Dann steht die Figur der Rolle auf der Bühne, nicht niemand.
    const roles = new Set(rows.map((row) => row.agent.role))
    for (const job of jobs) {
      const group = jobGroup(job.state)
      if (!['laeuft', 'wartet', 'blockiert', 'fehler'].includes(group) || roles.has(job.role)) continue
      roles.add(job.role)
      rows.push({ agent: { id: 'quest-' + job.id, role: job.role }, job, group })
    }
    return rows
      .sort((a, b) => {
        const order = { laeuft: 0, wartet: 1, blockiert: 2, fehler: 3, fertig: 4, sonstig: 5 }
        return (order[a.group] ?? 9) - (order[b.group] ?? 9)
      })
      .slice(0, 12)
  }, [agents, jobs])

  const hero = actors.find((entry) => entry.group === 'laeuft')
    || actors.find((entry) => entry.group === 'wartet')
    || actors.find((entry) => entry.group === 'blockiert')
    || [...actors].filter((entry) => entry.job).sort((a, b) => new Date(b.job.createdAt || 0) - new Date(a.job.createdAt || 0))[0]
    || actors[0]

  const finished = jobs.filter((job) => jobGroup(job.state) === 'fertig')
  const total = jobs.length
  const finishedKey = finished.map((job) => job.id).sort().join('|')

  // Abschluss ist ein echtes Ereignis: nur eine neue fertige Job-Kennung
  // zündet die Partikel. Ein verschwundener Job zählt nicht als Erfolg.
  useEffect(() => {
    const current = new Set(finished.map((job) => job.id))
    if (doneRef.current === null) { doneRef.current = current; return }
    const fresh = [...current].filter((id) => !doneRef.current.has(id))
    doneRef.current = current
    if (!fresh.length) return
    setBurst(Date.now())
    clearTimeout(burstTimer.current)
    burstTimer.current = setTimeout(() => setBurst(0), 1300)
  }, [finishedKey])

  // Levelaufstieg nur, wenn die Progression wirklich eine Stufe höher meldet.
  useEffect(() => {
    const entries = Object.values(progression?.agents || {})
    for (const entry of entries) {
      const previous = levels.current[entry.agentId]
      if (previous !== undefined && entry.level > previous) {
        setLevelUp(entry.agentId)
        clearTimeout(levelTimer.current)
        levelTimer.current = setTimeout(() => setLevelUp(null), 2400)
      }
      levels.current[entry.agentId] = entry.level
    }
  }, [progression])

  useEffect(() => () => {
    clearTimeout(burstTimer.current)
    clearTimeout(levelTimer.current)
  }, [])

  return (
    <section className="x-stage" aria-label="Spielbühne">
      <img className="x-stage-bg" src="/ui/room-deepnight-stage.png" alt="" aria-hidden="true" decoding="async" />
      <div className="x-stage-sky" aria-hidden="true" />
      <div className="x-stage-head">
        <div>
          <span className="x-kicker">Bühne</span>
          <h1>{running ? 'Die Werkstatt arbeitet' : waiting ? 'Die Quest wartet' : 'Die Bühne ist ruhig'}</h1>
        </div>
        <div className="x-stage-counts">
          <span><b>{running}</b> arbeitet</span>
          <span><b>{waiting}</b> wartet</span>
          <span className={blocked ? 'x-bad' : ''}><b>{blocked}</b> blockiert</span>
        </div>
      </div>

      {hero ? <Hero actor={hero} progression={progression} onChat={onChat} burst={burst} /> : (
        <p className="x-empty">Die Runtime meldet keine Agenten. Ohne Figur wird keine Bühne erfunden.</p>
      )}

      <div className="x-questbar">
        <div>
          <strong>{finished.length} von {total}</strong>
          <span> der letzten Quests abgeschlossen</span>
        </div>
        <div className="x-questbar-track" role="img" aria-label={finished.length + ' von ' + total + ' Quests abgeschlossen'}>
          <i style={{ width: (total ? Math.round((finished.length / total) * 100) : 0) + '%' }} />
        </div>
      </div>

      {actors.length ? (
        <ul className="x-actors">
          {actors.map((actor, index) => (
            <Actor key={actor.agent.id} actor={actor} index={index} levelUp={levelUp === actor.agent.id} />
          ))}
        </ul>
      ) : null}
    </section>
  )
}
