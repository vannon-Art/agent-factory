import React, { useMemo, useState } from 'react'
import { jobGroup, setPriority, setTask, stateLabel, shortTime } from './api.js'
import { nameFor } from '/ui/cast.js'

// Warteschlange als Quest-Liste. Nur wartende Zeilen sind bedienbar; laufende
// und fertige tragen ein sichtbares Schloss und keinen Eingabeweg.
// Die Prioritaet wirkt: der Scheduler claimt mit `ORDER BY priority DESC`.
function QuestRow({ job, rank }) {
  const [text, setText] = useState(String(job.task || ''))
  const [priority, setPriorityValue] = useState(Number(job.priority || 0))
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)

  const run = async (action, success) => {
    setBusy(true)
    setNote(null)
    try { await action(); setNote({ tone: 'ok', text: success }) } catch (error) { setNote({ tone: 'bad', text: error.message }) }
    setBusy(false)
  }

  const bump = (delta) => {
    const next = Math.max(-100, Math.min(100, priority + delta))
    setPriorityValue(next)
    run(() => setPriority(job.id, next), 'Priorität ' + next + ' gespeichert — der Scheduler liest sie beim nächsten Claim.')
  }

  return (
    <li className="n-quest-row">
      <div className="n-quest-head">
        <span className="n-rank-badge">#{rank}</span>
        <b>{nameFor(job.role)}</b>
        <span className="n-tone n-tone-wait">⏳ wartet</span>
        <span className="n-prio">Priorität {priority} · seit {shortTime(job.createdAt) || 'unbekannt'}</span>
      </div>
      <label className="n-sr" htmlFor={'n-text-' + job.id}>Auftragstext</label>
      <textarea
        id={'n-text-' + job.id}
        value={text}
        rows={2}
        maxLength={8000}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="n-row">
        <button
          type="button"
          className="n-primary"
          disabled={busy || text.trim().length < 3 || text === job.task}
          onClick={() => run(() => setTask(job.id, text.trim()), 'Text gespeichert — der Agent liest ihn beim Start.')}
        >
          Text speichern
        </button>
        <div className="n-chips">
          <button type="button" className="n-ghost" disabled={busy} onClick={() => bump(10)}>▲ wichtiger</button>
          <button type="button" className="n-ghost" disabled={busy} onClick={() => bump(-10)}>▼ später</button>
        </div>
      </div>
      {note ? <p className={'n-note n-note-' + note.tone} role="status">{note.text}</p> : null}
    </li>
  )
}

function LockedRow({ job, reason }) {
  return (
    <li className="n-quest-row is-locked">
      <div className="n-quest-head">
        <span className="n-tone" aria-hidden="true">🔒</span>
        <b>{nameFor(job.role)}</b>
        <span className="n-tone">{stateLabel(job.state)}</span>
      </div>
      <p className="n-locked-text">{String(job.task || 'Auftragstext fehlt').slice(0, 200)}</p>
      <small>Gesperrt: {reason}. Laufende und fertige Aufträge werden nicht bearbeitet.</small>
    </li>
  )
}

export function Queue({ status }) {
  const jobs = useMemo(() => (Array.isArray(status?.jobs) ? status.jobs : []), [status])
  const groups = useMemo(() => {
    const result = { wartet: [], laeuft: [], fertig: [], blockiert: [], fehler: [] }
    for (const job of jobs) result[jobGroup(job.state)]?.push(job)
    result.wartet.sort((a, b) => (Number(b.priority || 0) - Number(a.priority || 0)) || String(a.createdAt).localeCompare(String(b.createdAt)))
    return result
  }, [jobs])

  return (
    <div className="n-view">
      <section className="n-card">
        <h2>Quests <small>{groups.wartet.length} wartend, bedienbar</small></h2>
        {groups.wartet.length
          ? <ul className="n-queue">{groups.wartet.map((job, index) => <QuestRow key={job.id} job={job} rank={index + 1} />)}</ul>
          : <p className="n-empty">Nichts wartet. Neue Aufträge entstehen im Chat.</p>}
      </section>

      <section className="n-card">
        <h2>In Arbeit <small>gesperrt</small></h2>
        {groups.laeuft.length
          ? <ul className="n-queue">{groups.laeuft.map((job) => <LockedRow key={job.id} job={job} reason="läuft gerade" />)}</ul>
          : <p className="n-empty">Niemand arbeitet gerade.</p>}
      </section>

      <section className="n-card">
        <h2>Fertig, blockiert, gescheitert <small>gesperrt</small></h2>
        {(groups.fertig.length + groups.blockiert.length + groups.fehler.length)
          ? (
            <ul className="n-queue">
              {groups.fertig.map((job) => <LockedRow key={job.id} job={job} reason="fertig" />)}
              {groups.blockiert.map((job) => <LockedRow key={job.id} job={job} reason="blockiert" />)}
              {groups.fehler.map((job) => <LockedRow key={job.id} job={job} reason="gescheitert" />)}
            </ul>
          )
          : <p className="n-empty">Noch kein Abschluss.</p>}
      </section>
    </div>
  )
}
