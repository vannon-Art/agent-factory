import React, { useCallback, useMemo, useRef, useState } from 'react'
import { nameFor } from '/ui/cast.js'
import { jobGroup, stateLabel } from './api.js'
import { StageCanvas } from './StageCanvas.jsx'
import { AgentCard } from './AgentCard.jsx'

// Die Bühne: der Graph ist die Hauptfläche. Figuren stehen als Cutouts im
// Raum, Aufträge und Gilden sind Knoten im selben Bild. Jeder Zustand trägt
// Text und Symbol; Farbe ist nie das einzige Merkmal. Bewegung entsteht aus
// Ereignissen (Poll, Abschluss, Blockade), nie aus einem Dauer-Timer.
const STATE_CLASS = { laeuft: 's-work', wartet: 's-wait', blockiert: 's-blocked', fehler: 's-failed', fertig: 's-done' }
const STATE_SYMBOL = { laeuft: '⚙', wartet: '⏳', blockiert: '!', fehler: '✕', fertig: '✓', sonstig: '·' }
const STATE_WORD = { laeuft: 'arbeitet', wartet: 'wartet', blockiert: 'blockiert', fehler: 'Fehler', fertig: 'fertig', sonstig: 'ruht' }

function stateOfJob(job) {
  const group = jobGroup(job.state)
  return { group, symbol: STATE_SYMBOL[group], word: STATE_WORD[group], tone: group }
}

// Wer ist auf der Buehne? Laufende und wartende Auftraege zuerst, dann die
// zuletzt fertigen, dann ruhende Figuren. Keine erfundene Besetzung.
function figuresOf(status) {
  const jobs = Array.isArray(status?.jobs) ? status.jobs : []
  const seen = new Set()
  const rows = []
  const push = (job) => {
    const role = job.role || 'unbekannt'
    // Schluessel ist der Personenname, nicht die Rolle: `legacy-shinon` und
    // `orchestrator` sind dieselbe Person. Zwei Gesichter fuer eine Figur
    // waren ein echter Befund an der alten Buehne.
    const key = nameFor(role)
    if (seen.has(key)) return
    seen.add(key)
    const state = stateOfJob(job)
    rows.push({ role, name: nameFor(role), state, task: String(job.task || '').slice(0, 48) })
  }
  for (const job of jobs.filter((j) => jobGroup(j.state) === 'laeuft')) push(job)
  for (const job of jobs.filter((j) => jobGroup(j.state) === 'wartet' || jobGroup(j.state) === 'blockiert')) push(job)
  for (const job of jobs.filter((j) => jobGroup(j.state) === 'fertig' || jobGroup(j.state) === 'fehler')) push(job)
  for (const agent of status?.agents || []) {
    if (rows.length >= 8) break
    const key = nameFor(agent.role)
    if (seen.has(key)) continue
    seen.add(key)
    rows.push({ role: agent.role, name: key, state: { group: 'idle', symbol: '·', word: 'ruht' }, task: '' })
  }
  return rows.slice(0, 8)
}

function Sparks({ fx }) {
  if (!fx) return null
  const color = fx.kind === 'blocked' ? 'var(--state-blocked)' : fx.kind === 'level' ? 'var(--gold-xp)' : 'var(--accent-cyan)'
  const spots = [-32, -18, -6, 8, 20, 34]
  return (
    <div className="n-fx" aria-hidden="true">
      {spots.map((x, index) => (
        <i key={fx.key + index} style={{ left: `calc(50% + ${x}%)`, '--fx-color': color, '--fx-x': x + 'px', animationDelay: index * 60 + 'ms' }} />
      ))}
    </div>
  )
}

export function Scene({ status, fx, enter, reduced = false, lowPower = false, progression = null, onMessage, onPrefill }) {
  const figures = useMemo(() => figuresOf(status), [status])
  const jobs = Array.isArray(status?.jobs) ? status.jobs : []
  // Eine Karte je Figur. Geoeffnet wird sie aus Graph und Legende; beim
  // Schliessen kehrt der Fokus zum ausloesenden Knopf zurueck.
  const [openRole, setOpenRole] = useState(null)
  const opener = useRef(null)
  const openerLabel = useRef(null)
  const openCard = useCallback((role, element, label) => {
    opener.current = element || null
    openerLabel.current = label || null
    setOpenRole(role)
  }, [])
  const closeCard = useCallback(() => {
    setOpenRole(null)
    const target = opener.current
    const label = openerLabel.current
    setTimeout(() => {
      if (target && target.isConnected) { target.focus(); return }
      if (!label || typeof document === 'undefined') return
      const match = [...document.querySelectorAll('.n-legend-item')].find((node) => (node.textContent || '').includes(label))
      match?.focus()
    }, 0)
  }, [])
  const running = jobs.filter((job) => jobGroup(job.state) === 'laeuft')
  const waiting = jobs.filter((job) => jobGroup(job.state) === 'wartet').slice(0, 3)
  const blocked = jobs.filter((job) => jobGroup(job.state) === 'blockiert' || jobGroup(job.state) === 'fehler').slice(0, 2)
  const working = running.length
  const ticking = status && (Number(status.queue) || 0) > 0

  return (
    <section className={'n-scene' + (working ? ' is-live' : '') + (enter ? ' enter' : '')} aria-label="Bühne">
      <div className="n-scene-veil" aria-hidden="true" />
      <div className="n-spotlight" aria-hidden="true" />
      <div className="n-floor" aria-hidden="true" />
      <Sparks fx={fx} />
      <div className="n-scene-head">
        <span className="n-scene-title">Werkstatt <small>{working === 1 ? '1 Auftrag läuft' : working + ' Aufträge laufen'}</small></span>
        <span className={'n-scene-live' + (working ? '' : ' is-idle')}>
          <i aria-hidden="true" />
          {working ? 'läuft' : ticking ? 'Takt' : 'ruht'}
        </span>
      </div>
      <StageCanvas
        status={status}
        fx={fx}
        reduced={reduced}
        lowPower={lowPower}
        onSelect={(node) => { if (node?.kind === 'figure' && node.role) openCard(node.role, null) }}
      />
      {/* Dieselbe Wahrheit als Text: der Graph ist Bedienung, die Liste ist
          Vorlesen und Kontrolle. Jeder Eintrag ist ein Knopf mit 44 px Ziel
          und oeffnet dieselbe Charakter-Karte wie der Knoten im Graph. */}
      <ul className="n-legend" aria-label="Figuren auf der Bühne">
        {figures.length ? figures.map((figure) => (
          <li key={figure.name}>
            <button
              type="button"
              className={'n-legend-item ' + (STATE_CLASS[figure.state.group] || 's-idle')}
              onClick={(event) => openCard(figure.role, event.currentTarget, figure.name)}
              aria-label={figure.name + ' öffnen, Zustand ' + figure.state.word}
            >
              <span aria-hidden="true">{figure.state.symbol}</span>
              <b>{figure.name}</b>
              <span>{figure.state.word}</span>
            </button>
          </li>
        )) : <li className="n-empty">Keine Figur gemeldet. Die Bühne erfindet niemanden.</li>}
      </ul>
      {waiting.length || blocked.length || running.length ? (
        <div className="n-quests">
          {running.slice(0, 1).map((job) => (
            <div key={job.id} className="n-quest is-run">
              <span className="n-quest-rank">▶</span>
              <span className="n-quest-text">{String(job.task || 'Auftragstext fehlt')}</span>
              <span className="n-quest-state">{stateLabel(job.state)}</span>
            </div>
          ))}
          {waiting.map((job, index) => (
            <div key={job.id} className="n-quest">
              <span className="n-quest-rank">{index + 1}</span>
              <span className="n-quest-text">{String(job.task || 'Auftragstext fehlt')}</span>
              <span className="n-quest-state">{nameFor(job.role)} · wartet</span>
            </div>
          ))}
          {blocked.map((job) => (
            <div key={job.id} className="n-quest is-bad">
              <span className="n-quest-rank">!</span>
              <span className="n-quest-text">{String(job.task || 'Auftragstext fehlt')}</span>
              <span className="n-quest-state">{stateLabel(job.state)}</span>
            </div>
          ))}
        </div>
      ) : null}
      {openRole ? (
        <AgentCard
          role={openRole}
          jobs={jobs}
          progression={progression}
          agents={status?.agents || []}
          onClose={closeCard}
          onMessage={onMessage}
          onPrefill={(value) => { closeCard(); onPrefill?.(value) }}
        />
      ) : null}
    </section>
  )
}
