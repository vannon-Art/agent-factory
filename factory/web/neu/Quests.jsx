import React, { useEffect, useMemo, useState } from 'react'
import { jobGroup, setPriority, setTask, stateOf, taskOf } from './api.js'
import { nameFor } from '/ui/cast.js'

// Quest-Liste: nur wartende Aufträge in der Queue sind bedienbar. Ein Job im
// Zustand `waiting` wartet auf Eingang, nicht auf den Scheduler; Priorität
// ändert daran nichts. Laufende, fertige und gescheiterte Quests sind sichtbar
// gesperrt. Der Text geht über PATCH an denselben Job.
function Waiting({ job, index }) {
  const [text, setText] = useState(String(job.task || ''))
  const [priority, setLocalPriority] = useState(Number(job.priority) || 0)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)

  // Ein anderer Client darf Text oder Priorität ändern. Solange das Feld nicht
  // gerade gespeichert wird, zieht die Anzeige den echten Stand nach.
  useEffect(() => {
    setText(String(job.task || ''))
    setLocalPriority(Number(job.priority) || 0)
  }, [job.id, job.task, job.priority])

  const run = async (action, message) => {
    if (busy) return null
    setBusy(true)
    setNote(null)
    try {
      const saved = await action()
      setNote({ tone: 'ok', text: message })
      return saved
    } catch (error) {
      setNote({ tone: 'bad', text: error.message })
      return null
    } finally {
      setBusy(false)
    }
  }

  const changePriority = async (delta) => {
    const next = Math.max(-100, Math.min(100, Number(job.priority || 0) + delta))
    const saved = await run(() => setPriority(job.id, next), 'Priorität ' + next + ' gespeichert')
    if (saved) setLocalPriority(Number(saved.priority ?? next))
  }

  const saveText = async () => {
    const saved = await run(() => setTask(job.id, text.trim()), 'Text gespeichert. Der Agent liest ihn beim Start.')
    if (saved) setText(String(saved.task ?? text.trim()))
  }

  return (
    <li className="x-quest is-open">
      <div className="x-quest-head">
        <span className="x-quest-index" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
        <div className="x-quest-title">
          <b>{nameFor(job.role)}</b>
          <small>{job.role} · {job.id}</small>
        </div>
        <span className="x-state x-tone-wait"><i aria-hidden="true">◷</i> {stateOf(job.state).label}</span>
      </div>
      <label className="x-sr" htmlFor={'q-' + job.id}>Auftragstext</label>
      <textarea
        id={'q-' + job.id}
        rows={2}
        value={text}
        maxLength={8000}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="x-quest-actions">
        <div className="x-prio" role="group" aria-label={'Priorität ' + priority}>
          <button type="button" disabled={busy} onClick={() => changePriority(-10)} aria-label="Priorität senken">−</button>
          <span><b>{priority}</b> Priorität</span>
          <button type="button" disabled={busy} onClick={() => changePriority(10)} aria-label="Priorität erhöhen">+</button>
        </div>
        <button
          type="button"
          className="x-primary"
          disabled={busy || text.trim().length < 3 || text.trim() === String(job.task || '')}
          onClick={saveText}
        >
          {busy ? 'Speichert …' : 'Text speichern'}
        </button>
      </div>
      {note ? <p className={'x-note x-note-' + note.tone} role="status">{note.text}</p> : null}
      <p className="x-hint">Reihenfolge und Text kommen aus der Runtime. Ein Neustart behält beides.</p>
    </li>
  )
}

function Locked({ job, reason }) {
  const state = stateOf(job.state)
  return (
    <li className="x-quest is-locked">
      <div className="x-quest-head">
        <span className="x-lock" aria-label={reason + ': gesperrt'} title={reason + ': gesperrt'}>🔒</span>
        <div className="x-quest-title">
          <b>{nameFor(job.role)}</b>
          <small>{job.role} · {job.id}</small>
        </div>
        <span className={'x-state x-tone-' + state.tone}><i aria-hidden="true">{state.icon}</i> {state.label}</span>
      </div>
      <p className="x-quest-task">{taskOf(job, 180)}</p>
      <p className="x-hint">Gesperrt: {reason}. {job.error ? 'Grund: ' + job.error : 'Kein Eingriff in laufende oder fertige Quests.'}</p>
    </li>
  )
}

export function Quests({ status }) {
  const jobs = Array.isArray(status?.jobs) ? status.jobs : []
  const groups = useMemo(() => {
    const result = { wartet: [], eingang: [], laeuft: [], fertig: [], blockiert: [], fehler: [], sonstig: [] }
    for (const job of jobs) {
      const group = jobGroup(job.state)
      if (group === 'wartet' && job.state === 'waiting') result.eingang.push(job)
      else result[group].push(job)
    }
    result.wartet.sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0))
    return result
  }, [jobs])

  const empty = !jobs.length
  return (
    <section className="x-view" aria-label="Quests">
      <header className="x-view-head">
        <div>
          <span className="x-kicker">Quest-Liste</span>
          <h1>Was als Nächstes läuft</h1>
        </div>
        <p className="x-muted">{groups.wartet.length} wartend · {groups.laeuft.length} laufend · {groups.fertig.length} fertig</p>
      </header>

      {empty ? (
        <p className="x-empty">Keine Quest in der Runtime. Ohne Auftrag gibt es nichts zu sortieren.</p>
      ) : null}

      {groups.wartet.length ? (
        <div className="x-block">
          <h2>Wartend <small>bedienbar</small></h2>
          <ul className="x-quests">
            {groups.wartet.map((job, index) => <Waiting key={job.id} job={job} index={index} />)}
          </ul>
        </div>
      ) : null}

      {groups.eingang.length ? (
        <div className="x-block">
          <h2>Wartet auf Eingang <small>gesperrt</small></h2>
          <ul className="x-quests">
            {groups.eingang.map((job) => <Locked key={job.id} job={job} reason="wartet auf Eingang" />)}
          </ul>
        </div>
      ) : null}

      {groups.laeuft.length ? (
        <div className="x-block">
          <h2>Laufend <small>gesperrt</small></h2>
          <ul className="x-quests">
            {groups.laeuft.map((job) => <Locked key={job.id} job={job} reason="läuft" />)}
          </ul>
        </div>
      ) : null}

      {(groups.blockiert.length + groups.fehler.length) ? (
        <div className="x-block">
          <h2>Blockiert und gescheitert <small>gesperrt</small></h2>
          <ul className="x-quests">
            {[...groups.blockiert, ...groups.fehler].map((job) => (
              <Locked key={job.id} job={job} reason={jobGroup(job.state) === 'blockiert' ? 'blockiert' : 'gescheitert'} />
            ))}
          </ul>
        </div>
      ) : null}

      {groups.fertig.length ? (
        <div className="x-block">
          <h2>Fertig <small>gesperrt</small></h2>
          <ul className="x-quests">
            {groups.fertig.map((job) => <Locked key={job.id} job={job} reason="abgeschlossen" />)}
          </ul>
        </div>
      ) : null}

      {groups.sonstig.length ? (
        <div className="x-block">
          <h2>Ohne klaren Zustand <small>gesperrt</small></h2>
          <ul className="x-quests">
            {groups.sonstig.map((job) => <Locked key={job.id} job={job} reason="Zustand unbekannt" />)}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
