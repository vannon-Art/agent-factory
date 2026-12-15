import React, { useCallback, useMemo, useState } from 'react'
import { nameFor } from '/ui/cast.js'
import { jobGroup, stateLabel } from './api.js'
import { StageCanvas } from './StageCanvas.jsx'
import { VnLeiste } from './VnLeiste.jsx'
import { choreographyFor, stepTiming } from '../../ui/scheduler.js'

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
    const key = nameFor(agent.role)
    if (seen.has(key)) continue
    seen.add(key)
    rows.push({ role: agent.role, name: key, state: { group: 'idle', symbol: '·', word: 'ruht' }, task: '' })
  }
  return rows
}

function Sparks({ fx, reduced = false }) {
  if (!fx) return null
  // Choreografie aus dem Scheduler: ein Ereignis, eine Spur. Die Funken
  // folgen dem ersten Schritt (pulse/agent_react), die Farbe kommt aus der
  // Choreografie — keine zweite Farb-Wahrheit hier.
  const { steps } = choreographyFor(fx.kind)
  const step = steps[0] || { color: 'var(--signal)', delayMs: 0 }
  const timing = stepTiming(step, { reducedMotion: reduced })
  const spots = [-32, -18, -6, 8, 20, 34]
  return (
    <div className="n-fx" aria-hidden="true" data-event-class={choreographyFor(fx.kind).eventClass}>
      {spots.map((x, index) => (
        <i key={fx.key + index} style={{ left: `calc(50% + ${x}%)`, '--fx-color': step.color, '--fx-x': x + 'px', animationDelay: (timing.delayMs + index * 60) + 'ms', animationDuration: timing.durationMs + 'ms' }} />
      ))}
    </div>
  )
}

export function Scene({ status, fx, enter, reduced = false, lowPower = false, board = null, globalStatus = null, waitingJob = null, onChoice, onOpenAgent, onNavigate }) {
  const figures = useMemo(() => figuresOf(status), [status])
  const jobs = Array.isArray(status?.jobs) ? status.jobs : []
  // Auswahl im Graph: Knoten oder Kante. Die Karte der Figur kommt aus der
  // einen Wahrheit in NeuApp; hier steht nur die Auswahl-Rueckmeldung.
  const [selected, setSelected] = useState(null)
  const [selectedEdge, setSelectedEdge] = useState(null)
  const selectNode = useCallback((node) => {
    setSelectedEdge(null)
    setSelected(node || null)
  }, [])
  const selectEdge = useCallback((edge) => {
    setSelected(null)
    setSelectedEdge(edge || null)
  }, [])
  const members = useMemo(() => {
    const seen = new Set()
    const rows = []
    for (const agent of (status?.agents || [])) {
      const name = nameFor(agent.role)
      if (seen.has(name)) continue
      seen.add(name)
      rows.push({ role: agent.role, name, team: agent.team || 'ohne Team' })
    }
    return rows
  }, [status])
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
      <div className="n-fx-layer n-fx-vignette" aria-hidden="true" />
      <div className="n-fx-layer n-fx-dust" aria-hidden="true" />
      {fx && (fx.kind === 'fusion' || fx.kind === 'level') ? <div className="n-fx-layer n-fx-scanlines" aria-hidden="true" /> : null}
      {fx && fx.kind === 'level' ? <div className="n-fx-layer n-fx-bloom" aria-hidden="true" /> : null}
      <Sparks fx={fx} reduced={reduced} />
      <div className="n-scene-head">
        <span className="n-scene-title">Werkstatt <small>{working === 1 ? '1 Auftrag läuft' : working + ' Aufträge laufen'}</small></span>
        <span className={'n-scene-live' + (working ? '' : ' is-idle')}>
          <i aria-hidden="true" />
          Bühne · {working ? 'läuft' : ticking ? 'Takt' : 'ruht'}
        </span>
      </div>
      <StageCanvas
        status={status}
        fx={fx}
        reduced={reduced}
        lowPower={lowPower}
        onSelect={selectNode}
        onSelectEdge={selectEdge}
      />
      {/* Rueckmeldung der Auswahl: Figur, Auftrag, Gilde oder Kante. */}
      {selected ? (
        <div className="n-canvas-card n-select-card" role="status">
          <b>{selected.label}</b>
          <span>{selected.kind === 'quest' ? 'Auftrag' : selected.kind === 'guild' ? 'Gilde' : 'Figur'} · {selected.stateWord}</span>
          {selected.task ? <p>{String(selected.task).slice(0, 140)}</p> : null}
          <div className="n-chips">
            {selected.kind === 'figure' && selected.role
              ? <button type="button" className="n-primary" onClick={() => onOpenAgent?.(selected.role)}>Charakter-Karte öffnen</button>
              : null}
            {selected.kind === 'quest'
              ? <button type="button" className="n-primary" onClick={() => onNavigate?.('quests')}>In Quests öffnen</button>
              : null}
            {selected.kind === 'guild'
              ? members.filter((member) => member.team === selected.label).slice(0, 6).map((member) => (
                <button key={member.role} type="button" className="n-ghost" onClick={() => onOpenAgent?.(member.role)}>{member.name}</button>
              ))
              : null}
          </div>
        </div>
      ) : null}
      {selectedEdge ? (
        <div className="n-canvas-card n-select-card n-edge-card" role="status">
          <b>Kante · {selectedEdge.meaning}</b>
          <span>Von {selectedEdge.fromLabel} nach {selectedEdge.toLabel}</span>
          <p>{selectedEdge.flow ? 'Datenfluss aktiv: der verbundene Auftrag arbeitet gerade.' : 'Kein Datenfluss: ruhige Linie, der Auftrag wartet, ruht oder ist fertig.'}</p>
        </div>
      ) : null}
      {/* Dieselbe Wahrheit als Text: der Graph ist Bedienung, die Liste ist
          Vorlesen und Kontrolle. Jeder Eintrag ist ein Knopf mit 44 px Ziel
          und oeffnet dieselbe Charakter-Karte wie der Knoten im Graph. */}
      <ul className="n-legend" aria-label="Figuren auf der Bühne">
        {figures.length ? figures.map((figure) => (
          <li key={figure.name}>
            <button
              type="button"
              className={'n-legend-item ' + (STATE_CLASS[figure.state.group] || 's-idle')}
              onClick={(event) => onOpenAgent?.(figure.role)}
              aria-label={figure.name + ' öffnen, Zustand ' + figure.state.word}
            >
              <span aria-hidden="true">{figure.state.symbol}</span>
              <b>{figure.name}</b>
              <span>{figure.state.word}</span>
            </button>
          </li>
        )) : <li className="n-empty">Keine Figur gemeldet. Die Bühne erfindet niemanden.</li>}
      </ul>
      <VnLeiste board={board} status={status} globalStatus={globalStatus} waitingJob={waitingJob} onChoice={onChoice} onOpenAgent={onOpenAgent} reduced={reduced} />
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
    </section>
  )
}
