import React, { useState } from 'react'
import { useStatus, useProgression, useBoard } from './api.js'
import { Home } from './Home.jsx'
import { Queue } from './Queue.jsx'
import { Fusion } from './Fusion.jsx'
import { Forum } from './Forum.jsx'
import { Tech } from './Tech.jsx'
import './neu.css'

// Die neue Oberflaeche: eine Shell, vier Ansichten, ein Technik-Schrank.
// Genau ein Weg pro Eingabe. Kein zweites Register, keine Dock-Leiste, die
// dieselben Ziele ein zweites Mal anbietet.
const VIEWS = [
  { id: 'home', label: 'Übersicht' },
  { id: 'queue', label: 'Warteschlange' },
  { id: 'fusion', label: 'Fusion' },
  { id: 'forum', label: 'Forum' },
]

export function NeuApp() {
  const [view, setView] = useState('home')
  const [techOpen, setTechOpen] = useState(false)
  const status = useStatus()
  const progression = useProgression()
  const board = useBoard()

  const s = status.data
  const running = (s?.runningJobs || []).length
  const waiting = (s?.waitingJobs || []).length + (Number(s?.queue) || 0)
  // `blockedJobs` ist eine Zahl aus dem Status, keine Liste. `.length` darauf
  // ergab undefined, und der Kopf zeigte an dieser Stelle gar nichts.
  const blocked = Number(s?.blockedJobs) || 0
  const connection = status.error ? 'offline' : s ? 'live' : 'stumm'

  return (
    <div className="n-app">
      <header className="n-head">
        <div className="n-brand">
          <span className="n-mark">Werkstatt</span>
          <span className={'n-live n-live-' + connection}>
            <i aria-hidden="true" /> {connection === 'live' ? 'live' : connection}
          </span>
        </div>
        <div className="n-counts" aria-label="Lage">
          <b>{running}</b><span>in Arbeit</span>
          <b>{waiting}</b><span>wartend</span>
          <b className={blocked ? 'n-bad' : ''}>{blocked}</b><span>blockiert</span>
        </div>
        <button
          type="button"
          className={'n-tech-toggle' + (techOpen ? ' is-on' : '')}
          aria-expanded={techOpen}
          onClick={() => setTechOpen((open) => !open)}
        >
          Technik
        </button>
      </header>

      <nav className="n-tabs" role="tablist" aria-label="Ansichten">
        {VIEWS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={view === entry.id}
            className={'n-tab' + (view === entry.id ? ' is-on' : '')}
            onClick={() => setView(entry.id)}
          >
            {entry.label}
            {entry.id === 'queue' && waiting ? <em>{waiting}</em> : null}
          </button>
        ))}
      </nav>

      <main className="n-main">
        {status.error ? (
          <p className="n-note n-note-bad" role="status">Verbindung gestört: {status.error}</p>
        ) : null}
        {view === 'home' ? <Home status={s} loading={status.loading} /> : null}
        {view === 'queue' ? <Queue status={s} /> : null}
        {view === 'fusion' ? <Fusion progression={progression.data} loading={progression.loading} error={progression.error} /> : null}
        {view === 'forum' ? <Forum board={board} /> : null}
      </main>

      <Tech open={techOpen} onClose={() => setTechOpen(false)} view={view} status={status} progression={progression} board={board} />
    </div>
  )
}
