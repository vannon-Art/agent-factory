import React, { useEffect, useMemo, useState } from 'react'
import { jobDetail, jobGroup, setPriority, setTask, stateLabel, shortTime } from './api.js'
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
  const [open, setOpen] = useState(false)
  const taskText = String(job.task || 'Auftragstext fehlt')
  // Arbeit verfolgbar machen: ohne Laufzeit war "arbeitet" nicht von
  // "haengt seit 10 Minuten" zu unterscheiden. Der Status-Poll liefert
  // startedAt mit; die Anzeige rechnet daraus bei jedem Render neu.
  const startedMs = job.startedAt ? Date.parse(job.startedAt) : NaN
  const elapsedSec = Number.isFinite(startedMs) ? Math.max(0, Math.floor((Date.now() - startedMs) / 1000)) : null
  const elapsedText = jobGroup(job.state) === 'laeuft' && elapsedSec !== null
    ? 'läuft seit ' + Math.floor(elapsedSec / 60) + ':' + String(elapsedSec % 60).padStart(2, '0') + ' · gestartet ' + (shortTime(job.startedAt) || 'unbekannt')
    : null
  return (
    <li className="n-quest-row is-locked">
      <div className="n-quest-head">
        <span className="n-tone" aria-hidden="true">🔒</span>
        <b>{nameFor(job.role)}</b>
        <span className="n-tone">{stateLabel(job.state)}</span>
      </div>
      <p className="n-locked-text">{taskText.length > 200 ? taskText.slice(0, 200).trimEnd() + '…' : taskText}</p>
      <small>Gesperrt: {reason}. Laufende und fertige Aufträge werden nicht bearbeitet.</small>
      {elapsedText ? <small className="n-run-elapsed">{elapsedText}</small> : null}
      <div className="n-row">
        <button type="button" className="n-ghost" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? 'Details schließen' : 'Job-Details'}
        </button>
      </div>
      {open ? <JobDetailPanel jobId={job.id} /> : null}
    </li>
  )
}

// Aufklappbares Job-Detail aus der Runtime (/api/jobs/:id): Kind-Jobs als
// Workflow-Schritte, aktivierte Skills, Ergebnis-Auszug und Vertragszustand.
// Alles nur Anzeige aus dem Detailobjekt — unbekannte Felder bleiben
// unbekannt, der Ergebnis-Auszug wird als Text gerendert, nie als HTML.
function JobDetailPanel({ jobId }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    let alive = true
    jobDetail(jobId)
      .then((detail) => { if (alive) setData(detail?.job || detail) })
      .catch((failure) => { if (alive) setError(failure.message) })
    return () => { alive = false }
  }, [jobId])
  if (error) return <p className="n-note n-note-bad" role="status">Details nicht ladbar: {error}</p>
  if (!data) return <p className="n-empty">Lade Job-Details …</p>
  const skills = Array.isArray(data.activatedSkills) ? data.activatedSkills : []
  const children = Array.isArray(data.children) ? data.children : []
  const started = data.startedAt ? Date.parse(data.startedAt) : NaN
  const finished = data.finishedAt ? Date.parse(data.finishedAt) : NaN
  const seconds = Number.isFinite(started) && Number.isFinite(finished) && finished >= started ? Math.round((finished - started) / 1000) : null
  const tokens = typeof data.usage?.totalTokens === 'number' ? data.usage.totalTokens
    : typeof data.usage?.tokens === 'number' ? data.usage.tokens
    : typeof data.tokens === 'number' ? data.tokens : null
  return (
    <div className="n-job-detail" aria-label={'Job-Details ' + String(jobId).slice(-10)}>
      <dl>
        <div><dt>Status</dt><dd>{stateLabel(data.state)}{data.exit !== null && data.exit !== undefined ? ' · Exit ' + data.exit : ''}</dd></div>
        <div><dt>Agent</dt><dd>{nameFor(data.role)}{data.agentId ? ' · ' + data.agentId : ''}</dd></div>
        <div><dt>Provider / Modell</dt><dd>{[data.provider, data.model].filter(Boolean).join(' · ') || 'unbekannt'}</dd></div>
        <div><dt>Zeitraum</dt><dd>{shortTime(data.startedAt) || data.startedAt || 'unbekannt'} → {shortTime(data.finishedAt) || data.finishedAt || 'läuft noch'}{seconds !== null ? ' · ' + seconds + ' s' : ''}</dd></div>
        <div><dt>Tokens</dt><dd>{tokens !== null ? tokens : 'unbekannt'}</dd></div>
        {data.parentId ? <div><dt>Eltern-Job</dt><dd>{String(data.parentId).slice(-10)}</dd></div> : null}
      </dl>
      {data.contractError ? <p className="n-note n-note-bad" role="status">Vertrag: {String(data.contractError).slice(0, 200)}</p> : null}
      {data.error ? <p className="n-note n-note-bad" role="status">Fehler: {String(data.error).slice(0, 200)}</p> : null}
      <p><b>Kind-Jobs</b> <small>Workflow-Schritte</small></p>
      {children.length ? (
        <ul className="n-card-evidence">
          {children.map((child) => (
            <li key={child.id}>{nameFor(child.role)} · {stateLabel(child.state)} · Exit {child.exit ?? 'unbekannt'} · {String(child.id || '').slice(-10)}</li>
          ))}
        </ul>
      ) : <p className="n-card-note">Keine Kind-Jobs gemeldet.</p>}
      <p><b>Aktivierte Skills</b></p>
      {skills.length ? (
        <ul className="n-card-evidence">
          {skills.map((skill, index) => (
            <li key={skill.id || index}>{skill.icon ? skill.icon + ' ' : ''}{skill.skillName || 'Skill unbekannt'} · Stufe {skill.level ?? 'unbekannt'}{skill.domainLabel ? ' · ' + skill.domainLabel : ''}</li>
          ))}
        </ul>
      ) : <p className="n-card-note">Keine Skills für diesen Job aktiviert gemeldet.</p>}
      {typeof data.resultPreview === 'string' && data.resultPreview.trim() ? (
        <>
          <p><b>Ergebnis-Auszug</b> <small>aus der Runtime</small></p>
          <pre>{data.resultPreview.slice(0, 900)}</pre>
        </>
      ) : null}
    </div>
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
