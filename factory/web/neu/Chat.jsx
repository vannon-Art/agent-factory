import React, { useEffect, useMemo, useRef, useState } from 'react'
import { portraitSrc, nameFor } from '/ui/cast.js'
import { req } from './api.js'
import { shortTime } from './api.js'

// Chat: eine Liste, ein Feld, ein Knopf. Genau ein Eingabeweg fuer Auftraege,
// Korrekturen, Freigaben und Abbruch. Kein zweites Formular daneben.
const SYMBOL = { info: '•', run: '▶', ok: '✓', bad: '✕', wait: '!', xp: '★' }
const WORD = { run: 'läuft', ok: 'fertig', bad: 'Fehler', wait: 'wartet', xp: 'Fähigkeit', info: 'Notiz' }

function Message({ row, onOpenAgent }) {
  const portrait = row.role ? portraitSrc(row.role) : null
  return (
    <li className={'n-msg tone-' + row.tone + (row.mine ? ' is-mine' : '')}>
      {portrait
        ? (
          <button
            type="button"
            className="n-msg-avatar-btn"
            onClick={() => onOpenAgent?.(row.role)}
            aria-label={row.who + ' öffnen, Charakter-Karte'}
          >
            <img className="n-msg-avatar" src={portrait} alt="" width={36} height={36} loading="lazy" decoding="async" />
          </button>
        )
        : <span className="n-msg-avatar" aria-hidden="true" />}
      <div>
        <div className="n-msg-meta">
          {row.role
            ? <button type="button" className="n-msg-name" onClick={() => onOpenAgent?.(row.role)}>{row.who}</button>
            : <b>{row.who}</b>}
          {row.tone !== 'info' ? <span className={'n-tone n-tone-' + row.tone}>{SYMBOL[row.tone] || '•'} {WORD[row.tone] || row.tone}</span> : null}
          <span>{shortTime(row.at) || 'Zeit unbekannt'}</span>
        </div>
        <p className="n-msg-text">{row.text}</p>
        {row.foot ? <div className="n-msg-foot">{row.foot}</div> : null}
      </div>
    </li>
  )
}

export function Chat({ messages, onSend, onSwarm, onCancel, busy, notice, waitingJob, status, extra, prefill, onPrefillUsed, onOpenAgent }) {
  const [text, setText] = useState('')
  const [toneFilter, setToneFilter] = useState('alle')
  const [agentFilter, setAgentFilter] = useState('')
  const [timeFilter, setTimeFilter] = useState('alle')
  const [target, setTarget] = useState('')
  const [modelPin, setModelPin] = useState('')
  const [mode, setMode] = useState('single')
  const [hierarchical, setHierarchical] = useState(false)
  const [counts, setCounts] = useState({ collectors: 4, thinkers: 1, editors: 2, reviewers: 3 })
  const [modelGroups, setModelGroups] = useState([])
  const [activeModel, setActiveModel] = useState(null)
  const [preview, setPreview] = useState(null)
  const listRef = useRef(null)
  const stick = useRef(true)

  // Auswahl für Filter und neuen Auftrag: dieselbe Personen-Wahrheit wie
  // Bühne und Karte (Name aus dem Cast, Rolle aus der Runtime-Liste).
  const agentOptions = useMemo(() => {
    const seen = new Map()
    for (const agent of status?.agents || []) {
      const name = nameFor(agent.role)
      if (!seen.has(name)) seen.set(name, agent.role)
    }
    return [...seen.entries()].map(([name, role]) => ({ name, role }))
  }, [status])
  const today = new Date().toISOString().slice(0, 10)
  const visible = messages.filter((row) =>
    (toneFilter === 'alle' || row.tone === toneFilter) &&
    (!agentFilter || row.role === agentFilter) &&
    (timeFilter !== 'heute' || String(row.at || '').slice(0, 10) === today))

  // Vorbefuellung aus einer Charakter-Karte: der Text landet im einen
  // Eingabefeld, nicht in einem zweiten Formular.
  useEffect(() => {
    if (!prefill) return
    setText(prefill)
    onPrefillUsed?.()
    document.getElementById('n-task')?.focus()
  }, [prefill]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const node = listRef.current
    if (!node || !stick.current) return undefined
    // Bilder und Schriften verschieben die Höhe nach dem ersten Paint:
    // deshalb nach dem Commit und einmal spät nachkleben, solange der
    // Nutzer selbst nicht weggescrollt hat (stick-Flag).
    const stickIt = () => { if (stick.current) node.scrollTop = node.scrollHeight }
    stickIt()
    const raf = requestAnimationFrame(stickIt)
    const late = setTimeout(stickIt, 350)
    return () => { cancelAnimationFrame(raf); clearTimeout(late) }
  }, [visible.length])

  // Modell-Pool aus der Konfiguration der Runtime: nur aktivierte
  // Pool-Modelle, gruppiert je Provider. Die Gueltigkeit eines Pins
  // entscheidet weiter die Runtime beim Absenden (serve-seitig geprueft).
  useEffect(() => {
    let alive = true
    req('/api/config')
      .then((data) => {
        if (!alive) return
        setActiveModel(data?.model || null)
        const groups = (Array.isArray(data?.providers) ? data.providers : [])
          .map((provider) => ({
            id: provider.id,
            name: provider.name || provider.id,
            models: (Array.isArray(provider.models) ? provider.models : [])
              .filter((model) => model && model.enabled && model.pool && model.id)
              .map((model) => model.id),
          }))
          .filter((group) => group.models.length)
        setModelGroups(groups)
      })
      .catch(() => { if (alive) setModelGroups([]) })
    return () => { alive = false }
  }, [])

  // Auto-Vorschau: die Intake-Klassifikation der Runtime nennt Rolle und
  // Grund, bevor der Auftrag lautet. Nur Anzeige — die Auswahl selbst
  // trifft weiter das Routing beim Absenden (Auto) oder der Nutzer (manuell).
  useEffect(() => {
    const task = text.trim()
    if (target || mode === 'team' || task.length < 8) { setPreview(null); return undefined }
    let alive = true
    const timer = setTimeout(() => {
      req('/api/intake/preview', { method: 'POST', body: JSON.stringify({ task }) })
        .then((data) => {
          if (!alive) return
          // Lane ohne Rolle (reines Gespraech) wird ebenfalls gezeigt, sonst
          // bliebe ein alter Chip mit veralteter Rolle stehen.
          setPreview(data?.lane ? { role: data.role || '', lane: data.lane, reason: data.reason || null } : null)
        })
        .catch(() => { if (alive) setPreview(null) })
    }, 600)
    return () => { alive = false; clearTimeout(timer) }
  }, [text, target, mode])

  const onScroll = () => {
    const node = listRef.current
    if (!node) return
    stick.current = node.scrollHeight - node.scrollTop - node.clientHeight < 60
  }

  const submit = (event) => {
    event.preventDefault()
    const value = text.trim()
    if (!value || busy) return
    setText('')
    if (mode === 'team') {
      const clamp = (count, min, max) => Math.max(min, Math.min(max, Number.isFinite(count) ? count : min))
      onSwarm({
        goal: value,
        orchestrator: hierarchical,
        collectors: clamp(counts.collectors, 1, 12),
        thinkers: clamp(counts.thinkers, 0, 2),
        editors: clamp(counts.editors, 0, 6),
        reviewers: clamp(counts.reviewers, 1, 8),
      })
      return
    }
    onSend(value, target || undefined, modelPin || undefined)
  }

  const quick = (value) => {
    setText('')
    onSend(value)
  }

  return (
    <section className={'n-card n-chat' + (mode === 'team' ? ' is-team' : '')} aria-label="Chat mit der Factory">
      <h2>Chat <small>{status?.runningJobs?.length === 1 ? '1 Auftrag läuft' : status?.runningJobs?.length ? status.runningJobs.length + ' Aufträge laufen' : 'Auftrag, Korrektur, Freigabe'}</small></h2>
      <div className="n-feed-filters">
        <div className="n-chips" role="group" aria-label="Feed nach Ereignistyp filtern">
          {[['alle', 'Alle'], ['run', 'läuft'], ['ok', 'fertig'], ['bad', 'Fehler'], ['xp', 'Fähigkeit'], ['info', 'Notiz']].map(([id, label]) => (
            <button key={id} type="button" className={'n-ghost' + (toneFilter === id ? ' is-on' : '')} aria-pressed={toneFilter === id} onClick={() => setToneFilter(id)}>{label}</button>
          ))}
        </div>
        <label>Agent
          <select aria-label="Feed nach Agent filtern" value={agentFilter} onChange={(event) => setAgentFilter(event.target.value)}>
            <option value="">Alle</option>
            {agentOptions.map((option) => <option key={option.role} value={option.role}>{option.name}</option>)}
          </select>
        </label>
        <label>Zeitraum
          <select aria-label="Feed nach Zeitraum filtern" value={timeFilter} onChange={(event) => setTimeFilter(event.target.value)}>
            <option value="alle">Alle Zeit</option>
            <option value="heute">Heute</option>
          </select>
        </label>
      </div>
      <ul className="n-msgs" ref={listRef} onScroll={onScroll} aria-live="polite">
        {visible.length
          ? visible.map((row) => <Message key={row.key} row={row} onOpenAgent={onOpenAgent} />)
          : <li className="n-empty">{messages.length ? 'Keine Nachricht passt zu den Filtern.' : 'Noch nichts gesagt. Schreib deinen Auftrag unten in normaler Sprache.'}</li>}
      </ul>
      {extra}
      {waitingJob ? (
        <div className="n-chips">
          <button type="button" className="n-ghost" onClick={() => quick('Ja, so umsetzen.')}>Ja, so umsetzen</button>
          <button type="button" className="n-ghost" onClick={() => quick('Nein, bitte anders: ')}>Nein, anders</button>
          <button type="button" className="n-ghost" onClick={() => onCancel(waitingJob.id)}>Auftrag abbrechen</button>
        </div>
      ) : null}
      <form className="n-composer" onSubmit={submit}>
        <div className="n-choice-row">
          <label className="n-target-row">Agent
            <select id="n-task-target" aria-label="Agentenauswahl für neuen Auftrag: Auto nutzt das Routing" value={target} onChange={(event) => setTarget(event.target.value)}>
              <option value="">Auto (Routing)</option>
              {agentOptions.map((option) => <option key={option.role} value={option.role}>{option.name}</option>)}
            </select>
          </label>
          <label className="n-target-row">Modell
            <select id="n-task-model" aria-label="Modellwahl für neuen Auftrag: Auto nutzt das Routing, ein Pin fixiert das Modell" value={modelPin} onChange={(event) => setModelPin(event.target.value)}>
              <option value="">Auto{activeModel ? ' (aktiv: ' + activeModel + ')' : ''}</option>
              {modelGroups.map((group) => (
                <optgroup key={group.id} label={group.name}>
                  {group.models.map((model) => <option key={model} value={model}>{model}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="n-target-row">Art
            <select id="n-task-mode" aria-label="Auftragsart: Einzelauftrag oder Team-Auftrag" value={mode} onChange={(event) => setMode(event.target.value)}>
              <option value="single">Einzelauftrag</option>
              <option value="team">Team-Auftrag</option>
            </select>
          </label>
        </div>
        {!target && preview ? (
        <p className="n-note" role="status">Auto-Vorschau: <b>{preview.role ? nameFor(preview.role) : 'kein Auftrag erkannt'}</b>{preview.lane ? ' · ' + preview.lane : ''}{preview.reason ? ' · ' + preview.reason : ''}</p>
        ) : null}
        {mode === 'team' ? (
          <div className="n-swarm-fields">
            <label>Modus
              <select id="n-swarm-mode" aria-label="Team-Modus: flach parallel oder hierarchisch" value={hierarchical ? 'hier' : 'flat'} onChange={(event) => setHierarchical(event.target.value === 'hier')}>
                <option value="flat">Parallel (flacher Swarm)</option>
                <option value="hier">Hierarchisch (Orchestrator)</option>
              </select>
            </label>
            {hierarchical ? <p className="n-note">Shinon zerlegt den Auftrag und delegiert in Abteilungen.</p> : (
              <>
                {[['collectors', 'Sammler', 1, 12, 'n-swarm-collectors'], ['thinkers', 'Denker', 0, 2, 'n-swarm-thinkers'], ['editors', 'Editoren', 0, 6, 'n-swarm-editors'], ['reviewers', 'Prüfer', 1, 8, 'n-swarm-reviewers']].map(([key, label, min, max, id]) => (
                  <label key={key}>{label}
                    <input id={id} type="number" min={min} max={max} value={counts[key]} onChange={(event) => setCounts((prev) => ({ ...prev, [key]: Number(event.target.value) }))} />
                  </label>
                ))}
              </>
            )}
          </div>
        ) : null}
        <div className="n-composer-row">
          <div>
            <label htmlFor="n-task">Dein Auftrag</label>
            <textarea
              id="n-task"
              value={text}
              rows={2}
              maxLength={8000}
                              placeholder="Was soll die Factory tun?"
              aria-label="Dein Auftrag"
              onChange={(event) => setText(event.target.value)}
            />
          </div>
          <button type="submit" className="n-primary n-send" disabled={!text.trim() || busy}>
            {busy ? '…' : 'Senden'}
          </button>
        </div>
        <p className="n-hint">Auto wählt die Rolle über das Routing; eine Auswahl schickt den Auftrag direkt an diese Figur. Im Team-Modus startet ein Swarm mit mehreren Rollen parallel oder hierarchisch. Ein Feld für alles: Auftrag, Antwort, Korrektur, Freigabe.</p>
        {notice ? <p className={'n-note n-note-' + (notice.tone || 'ok')} role="status">{notice.text}</p> : null}
      </form>
    </section>
  )
}
