import React, { useMemo, useState } from 'react'
import { jobGroup, setPriority, setTask, stateLabel } from './api.js'

// Warteschlange: nur wartende Zeilen sind bedienbar. Laufende und fertige
// Zeilen tragen ein sichtbares Schloss und haben keine Eingabefelder.
// Prioritaet wirkt wirklich: der Scheduler claimt mit `ORDER BY priority DESC`.
function WaitingRow({ job }) {
  const [text, setText] = useState(String(job.task || ''))
  const [priority, setPriorityValue] = useState(Number(job.priority || 0))
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)

  const run = async (action, success) => {
    setBusy(true)
    setNote(null)
    try {
      await action()
      setNote({ tone: 'ok', text: success })
    } catch (error) {
      setNote({ tone: 'bad', text: error.message })
    }
    setBusy(false)
  }

  const changePriority = (delta) => {
    const next = Math.max(-100, Math.min(100, priority + delta))
    setPriorityValue(next)
    run(() => setPriority(job.id, next), 'Priorität ' + next + ' gespeichert')
  }

  return (
    <li className="n-queue-row">
      <div className="n-queue-head">
        <span className="n-jobrole">{job.role || 'Rolle unbekannt'}</span>
        <span className="n-chip">wartet</span>
        <span className="n-prio">Priorität {priority}</span>
      </div>
      <label className="n-sr" htmlFor={'n-text-' + job.id}>Auftragstext</label>
      <textarea
        id={'n-text-' + job.id}
        value={text}
        rows={2}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="n-row n-row-wrap">
        <button type="button" disabled={busy || text.trim().length < 3 || text === job.task}
          onClick={() => run(() => setTask(job.id, text.trim()), 'Text gespeichert — der Agent liest ihn beim Start')}>
          Text speichern
        </button>
        <button type="button" disabled={busy} onClick={() => changePriority(10)}>+10</button>
        <button type="button" disabled={busy} onClick={() => changePriority(-10)}>−10</button>
      </div>
      {note ? <p className={'n-note n-note-' + note.tone} role="status">{note.text}</p> : null}
    </li>
  )
}

function LockedRow({ job, reason }) {
  return (
    <li className="n-queue-row is-locked">
      <div className="n-queue-head">
        <span className="n-lock" aria-label={reason + ': gesperrt'} title={reason + ': gesperrt'}>🔒</span>
        <span className="n-jobrole">{job.role || 'Rolle unbekannt'}</span>
        <span className="n-jobstate">{stateLabel(job.state)}</span>
      </div>
      <p className="n-locked-text">{String(job.task || 'Auftragstext fehlt').slice(0, 180)}</p>
      <small>Gesperrt: {reason}. Laufende und fertige Aufträge werden nicht bearbeitet.</small>
    </li>
  )
}

export function Queue({ status }) {
  const jobs = Array.isArray(status?.jobs) ? status.jobs : []
  const groups = useMemo(() => {
    const result = { wartet: [], laeuft: [], fertig: [], blockiert: [], fehler: [] }
    for (const job of jobs) result[jobGroup(job.state)]?.push(job)
    return result
  }, [jobs])

  return (
    <div className="n-view">
      <section className="n-card">
        <h2>Wartet <small>{groups.wartet.length} bedienbar</small></h2>
        {groups.wartet.length
          ? <ul className="n-queue">{groups.wartet.map((job) => <WaitingRow key={job.id} job={job} />)}</ul>
          : <p className="n-note">Nichts wartet. Neue Aufträge entstehen in der Übersicht.</p>}
      </section>

      <section className="n-card">
        <h2>In Arbeit <small>gesperrt</small></h2>
        {groups.laeuft.length
          ? <ul className="n-queue">{groups.laeuft.map((job) => <LockedRow key={job.id} job={job} reason="läuft" />)}</ul>
          : <p className="n-note">Niemand arbeitet gerade.</p>}
      </section>

      <section className="n-card">
        <h2>Fertig und blockiert <small>gesperrt</small></h2>
        {(groups.fertig.length + groups.blockiert.length + groups.fehler.length)
          ? <ul className="n-queue">{groups.fertig.map((job) => <LockedRow key={job.id} job={job} reason="abgeschlossen" />)}{groups.blockiert.map((job) => <LockedRow key={job.id} job={job} reason="blockiert" />)}{groups.fehler.map((job) => <LockedRow key={job.id} job={job} reason="gescheitert" />)}</ul>
          : <p className="n-note">Noch kein Abschluss.</p>}
      </section>
    </div>
  )
}
