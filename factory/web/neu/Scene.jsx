import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { CORE, nameFor } from '/ui/cast.js'
import { jobGroup, stateLabel, shortTime } from './api.js'
import { StageCanvas } from './StageCanvas.jsx'
import { buildGraph, elapsedOf } from './stage-graph.mjs'
import { VnLeiste } from './VnLeiste.jsx'
import { emotionSrc } from './portraits.js'
import { FxLayer } from './FxLayer.jsx'
import { StageBubbles } from './StageBubbles.jsx'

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
// Verbindlicher Hauptkast: die fuenf Legacy-Figuren aus cast.js (CORE).
const CORE_RANK = new Map(CORE.map((entry, index) => [entry.name, index]))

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
    rows.push({ role, name: nameFor(role), state, startedAt: job.startedAt || null, task: String(job.task || '').slice(0, 48) })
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
  for (const entry of CORE) {
    if (seen.has(entry.name)) continue
    seen.add(entry.name)
    rows.push({ role: entry.role, name: entry.name, state: { group: 'idle', symbol: '·', word: 'ruht' }, task: '' })
  }
  // Verbindlicher Hauptkast: CORE-Figuren immer zuerst in Cast-Reihenfolge.
  rows.sort((a, b) => (CORE_RANK.get(a.name) ?? 99) - (CORE_RANK.get(b.name) ?? 99))
  return rows
}

export function Scene({ status, animations = [], scheduler, enter = false, reduced = false, lowPower = false, board = null, globalStatus = null, waitingJob = null, onChoice, onOpenAgent, onNavigate, selectedJobId = undefined, onSelectJob = null }) {
  const figures = useMemo(() => figuresOf(status), [status])
  const jobs = Array.isArray(status?.jobs) ? status.jobs : []
  // Auswahl im Graph: Knoten oder Kante. Die Karte der Figur kommt aus der
  // einen Wahrheit in NeuApp; hier steht nur die Auswahl-Rueckmeldung.
  const [selected, setSelected] = useState(null)
  const [selectedEdge, setSelectedEdge] = useState(null)
  const [stageStats, setStageStats] = useState(null)
  const selectNode = useCallback((node) => {
    setSelectedEdge(null)
    setSelected(node || null)
    // Dieselbe Auswahl wie in der Queue: Quest-Knoten setzen die
    // Job-Auswahl, alles andere hebt sie auf (ein Modell, ein Zustand).
    onSelectJob?.(node?.kind === 'quest' && String(node.id || '').startsWith('job-') ? node.id.slice(4) : null)
  }, [onSelectJob])
  const selectEdge = useCallback((edge) => {
    setSelected(null)
    setSelectedEdge(edge || null)
    onSelectJob?.(null)
  }, [onSelectJob])
  const graphNodes = useMemo(() => {
    try { return buildGraph(status).nodes || [] } catch { return [] }
  }, [status])
  useEffect(() => {
    if (selectedJobId === undefined) return
    if (!selectedJobId) {
      if (selected?.kind === 'quest') setSelected(null)
      return
    }
    const want = 'job-' + selectedJobId
    if (selected?.id === want) return
    const node = graphNodes.find((entry) => entry.id === want)
    if (node) { setSelected(node); setSelectedEdge(null) }
    // selected absichtlich keine Abhaengigkeit: nur externe Wechsel zaehlen.
  }, [selectedJobId, graphNodes])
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
  // Fluss-Zeile der Buehne: juengste Ereignisse aus echten Job-Zeiten
  // (kein erfundener Strom) — Start/Abschluss mit Uhrzeit und Zustand.
  const flowJobs = [...jobs]
    .filter((j) => j.finishedAt || jobGroup(j.state) === 'laeuft')
    .sort((a, b) => String(b.finishedAt || b.startedAt || '').localeCompare(String(a.finishedAt || a.startedAt || '')))
    .slice(0, 6)
  const ticking = status && (Number(status.queue) || 0) > 0
  // Übergangs-Effekte hängen nur an aktiven Scheduler-Records (echte
  // Ereignisse), nicht an einem Komponenten-Timer.
  const activeRecords = animations.filter((entry) => !entry.cancelledAt)
  const fusionFx = activeRecords.find((entry) => entry.class === 'skill.fused')
  const levelFx = activeRecords.find((entry) => entry.class === 'skill.upgraded' || entry.class === 'progression.level_up')

  return (
    <section className={'n-scene' + (working ? ' is-live' : '') + (enter ? ' enter' : '')} aria-label="Bühne">
      <div className="n-scene-veil" aria-hidden="true" />
      <div className="n-spotlight" aria-hidden="true" />
      <div className="n-floor" aria-hidden="true" />
      <div className="n-fx-layer n-fx-vignette" aria-hidden="true" />
      <div className="n-fx-layer n-fx-dust" aria-hidden="true" />
      {fusionFx ? <div className="n-fx-layer n-fx-scanlines" style={{ animationDuration: Math.max(1, Number(fusionFx.durationMs) || 900) + 'ms' }} aria-hidden="true" /> : null}
      {levelFx ? <div className="n-fx-layer n-fx-bloom" style={{ animationDuration: Math.max(1, Number(levelFx.durationMs) || 900) + 'ms' }} aria-hidden="true" /> : null}
      <FxLayer animations={animations} reduced={reduced} lowPower={lowPower} />
      <div className="n-scene-head">
        <span className="n-scene-title"><small>{working === 1 ? '1 Auftrag läuft' : working + ' Aufträge laufen'}</small></span>
        <span className={'n-scene-live' + (working ? '' : ' is-idle')}>
          <i aria-hidden="true" />
          Bühne · {working ? 'läuft' : ticking ? 'Takt' : 'ruht'}
        </span>
      </div>
      <StageCanvas
        status={status}
        selectedId={selected?.id ?? null}
        selectedEdgeId={selectedEdge ? (selectedEdge.id || selectedEdge.from + selectedEdge.to) : null}
        onStats={setStageStats}
        scheduler={scheduler}
        reduced={reduced}
        lowPower={lowPower}
        onSelect={selectNode}
        onSelectEdge={selectEdge}
      />
      <StageBubbles animations={animations} />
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
      {/* Dienst-Roster links: Portraet, Name, Zustand und Laufzeit je
          Figur — die Verfolgung laufender Arbeit ohne Canvas-Raten. */}
      <div className="n-roster" aria-label="Figuren im Dienst">
        {figures.map((figure) => (
          <button
            key={figure.name}
            type="button"
            className={'n-roster-card ' + (STATE_CLASS[figure.state.group] || 's-idle')}
            onClick={() => onOpenAgent?.(figure.role)}
            aria-label={figure.name + ' öffnen, Zustand ' + figure.state.word}
          >
            <img src={emotionSrc(figure.role, figure.state.group)} alt="" width={42} height={42} loading="lazy" decoding="async" />
            <span className="n-roster-meta">
              <b>{figure.name}</b>
              <small>{figure.role} · {figure.state.word}{figure.state.group === 'laeuft' && elapsedOf(figure.startedAt) ? ' · ' + elapsedOf(figure.startedAt) : ''}</small>
            </span>
          </button>
        ))}
        {flowJobs.length ? (
          <div className="n-flow" aria-label="Letzte Ereignisse">
            {flowJobs.map((j) => (
              <p key={j.id}>{shortTime(j.finishedAt || j.startedAt) || ''} {nameFor(j.role)} {stateLabel(j.state)} — {String(j.task || '').slice(0, 44)}</p>
            ))}
          </div>
        ) : null}
      </div>
      <ul className="n-legend" aria-label="Figuren auf der Bühne">
        {figures.length ? figures.slice(0, 8).map((figure) => (
          <li key={figure.name}>
            <button
              type="button"
              className={'n-legend-item ' + (STATE_CLASS[figure.state.group] || 's-idle')}
              onClick={(event) => onOpenAgent?.(figure.role)}
              aria-label={figure.name + ' öffnen, Zustand ' + figure.state.word}
            >
              <span aria-hidden="true">{figure.state.symbol}</span>
              <b>{figure.name}</b>
              <span>{figure.state.word}{figure.state.group === 'laeuft' && elapsedOf(figure.startedAt) ? ' · ' + elapsedOf(figure.startedAt) : ''}</span>
            </button>
          </li>
        )) : <li className="n-empty">Keine Figur gemeldet. Die Bühne erfindet niemanden.</li>}
      </ul>
      {stageStats?.fps ? <div className="n-fps" aria-label={'Bildrate ' + stageStats.fps + ' Bilder je Sekunde'}>{stageStats.fps} FPS</div> : null}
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
