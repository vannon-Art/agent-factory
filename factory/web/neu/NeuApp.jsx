import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBoard, useGuild, useProgression, useStatus } from './api.js'
import { Chat } from './Chat.jsx'
import { Stage } from './Stage.jsx'
import { Quests } from './Quests.jsx'
import { Fusion } from './Fusion.jsx'
import { Forum } from './Forum.jsx'
import { Tech } from './Tech.jsx'
import { nameFor } from '/ui/cast.js'
import './neu.css'

// Eine Shell, fünf Ziele. Der Chat ist der Eingang; die Bühne ist die
// Verwandlung, sobald echte Arbeit läuft. Technik bleibt ein Schrank.
const VIEWS = [
  { id: 'chat', label: 'Chat', icon: '◍' },
  { id: 'stage', label: 'Bühne', icon: '✦' },
  { id: 'quests', label: 'Quests', icon: '◷' },
  { id: 'fusion', label: 'Fusion', icon: '⚡' },
  { id: 'forum', label: 'Forum', icon: '✎' },
]

export function NeuApp() {
  const [view, setView] = useState('chat')
  const [techOpen, setTechOpen] = useState(false)
  const [curtain, setCurtain] = useState(false)
  const status = useStatus()
  const progression = useProgression()
  const board = useBoard()
  const guild = useGuild()
  const previous = useRef(null)
  const autoStage = useRef(false)
  const openedAt = useRef(0)
  const viewRef = useRef(view)
  const curtainTimer = useRef(null)
  viewRef.current = view

  const s = status.data
  const jobs = Array.isArray(s?.jobs) ? s.jobs : []
  const runningIds = new Set((s?.runningJobs || []).map((job) => job.id))
  const waitingIds = new Set((s?.waitingJobs || []).map((job) => job.id))
  for (const job of jobs) {
    if (job.state === 'running' || job.state === 'claimed') runningIds.add(job.id)
    if (job.state === 'queued' || job.state === 'waiting') waitingIds.add(job.id)
  }
  const running = runningIds.size
  const waiting = waitingIds.size
  const blocked = Number(s?.blockedJobs) || 0
  const active = running + waiting
  const connection = status.error ? 'offline' : s ? 'live' : 'stumm'

  const roles = useMemo(() => {
    const set = new Set(['editor', 'orchestrator', 'test-agent', 'red-team', 'code-searcher', 'harden'])
    for (const agent of s?.agents || []) if (agent.role) set.add(agent.role)
    for (const role of Object.keys(s?.roles || {})) set.add(role)
    return [...set].sort((a, b) => nameFor(a).localeCompare(nameFor(b), 'de'))
  }, [s])

  const openStage = useCallback(() => {
    autoStage.current = true
    openedAt.current = Date.now()
    setView('stage')
    setCurtain(true)
    clearTimeout(curtainTimer.current)
    curtainTimer.current = setTimeout(() => setCurtain(false), 950)
  }, [])

  useEffect(() => () => clearTimeout(curtainTimer.current), [])

  // Die Verwandlung: 0 -> Arbeit öffnet die Bühne mit Vorhang. Arbeit -> 0
  // führt sichtbar in den Chat zurück. Der Wechsel startet nur aus dem Chat:
  // wer gerade im Forum schreibt, verliert seinen Entwurf nicht, weil ein
  // fremder Client einen Job startet.
  useEffect(() => {
    if (previous.current === null) { previous.current = active; return }
    if (active > 0 && previous.current === 0 && viewRef.current === 'chat') {
      openStage()
      previous.current = active
      return
    }
    if (active === 0 && previous.current > 0) { setView('chat'); autoStage.current = false }
    previous.current = active
  }, [active, openStage])

  // Fallback: Auch wenn ein Poll den Wechsel 0 -> Arbeit -> 0 verpasst, darf
  // die Bühne niemanden festhalten. Nur die automatisch geöffnete Bühne kehrt
  // zurück; wer sie selbst öffnet, bleibt dort.
  useEffect(() => {
    if (active === 0 && view === 'stage' && autoStage.current && Date.now() - openedAt.current > 1500) {
      autoStage.current = false
      setView('chat')
    }
  }, [active, view, s])

  const closeTech = useCallback(() => setTechOpen(false), [])
  const current = VIEWS.find((entry) => entry.id === view)

  return (
    <div className={'x-app is-view-' + view}>
      <header className="x-top">
        <div className="x-brand">
          <span className="x-mark" aria-hidden="true">AF</span>
          <div>
            <strong>Agent Factory</strong>
            <span className={'x-conn x-conn-' + connection}><i aria-hidden="true" /> {connection === 'live' ? 'verbunden' : connection}</span>
          </div>
        </div>
        <div className="x-counts" aria-label="Lage">
          <span><b>{running}</b> arbeitet</span>
          <span><b>{waiting}</b> wartet</span>
          <span className={blocked ? 'x-bad' : ''}><b>{blocked}</b> blockiert</span>
        </div>
        <button
          type="button"
          className={'x-tech-btn' + (techOpen ? ' is-on' : '')}
          aria-expanded={techOpen}
          aria-controls="x-tech"
          onClick={() => setTechOpen((open) => !open)}
        >
          Technik
        </button>
      </header>

      <main className="x-main">
        <p className="x-sr" aria-live="polite">Ansicht: {current?.label || view}</p>
        {status.error ? <p className="x-note x-note-bad x-offline" role="status">Verbindung gestört: {status.error}</p> : null}
        <Chat
          hidden={view !== 'chat'}
          status={s}
          error={status.error}
          roles={roles}
          onStarted={openStage}
        />
        {view === 'stage' ? (
          <Stage status={s} progression={progression.data} onChat={() => setView('chat')} />
        ) : null}
        {view === 'quests' ? <Quests status={s} /> : null}
        {view === 'fusion' ? <Fusion progression={progression.data} loading={progression.loading} error={progression.error} onFused={progression.reload} /> : null}
        {view === 'forum' ? <Forum board={board} /> : null}
      </main>

      <nav className="x-nav" aria-label="Ansichten">
        {VIEWS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={'x-nav-btn' + (view === entry.id ? ' is-on' : '')}
            aria-current={view === entry.id ? 'page' : undefined}
            onClick={() => setView(entry.id)}
          >
            <i aria-hidden="true">{entry.icon}</i>
            <span>{entry.label}</span>
            {entry.id === 'quests' && waiting ? <em>{waiting}</em> : null}
          </button>
        ))}
      </nav>

      {curtain ? (
        <div className="x-curtain" aria-hidden="true">
          <div className="x-curtain-half is-left" />
          <div className="x-curtain-half is-right" />
          <span className="x-curtain-word">Bühne</span>
        </div>
      ) : null}

      <Tech
        open={techOpen}
        onClose={closeTech}
        view={view}
        status={status}
        progression={progression}
        board={board}
        guild={guild}
      />
    </div>
  )
}
