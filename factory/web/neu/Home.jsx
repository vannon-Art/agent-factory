import React, { useMemo, useState } from 'react'
import { enqueueJob, jobGroup } from './api.js'

// Uebersicht: was laeuft, was wartet, was ist blockiert, wer arbeitet.
// Fortschritt ist nur da ein Balken, wo es eine echte Bezugsgroesse gibt:
// erledigte gegen bekannte Auftraege. Sonst steht dort "unbekannt".
function splitJobs(status) {
  const jobs = Array.isArray(status?.jobs) ? status.jobs : []
  const groups = { laeuft: [], wartet: [], fertig: [], blockiert: [], fehler: [], sonstig: [] }
  for (const job of jobs) groups[jobGroup(job.state)].push(job)
  // Die Statuslisten sind die Wahrheit fuer "laeuft" und "wartet"; die
  // Jobliste kann gekuerzt sein. Doppelte Eintraege werden an der id erkannt.
  const seen = new Set(jobs.map((job) => job.id))
  for (const job of status?.runningJobs || []) {
    if (!seen.has(job.id)) { groups.laeuft.push(job); seen.add(job.id) }
  }
  for (const job of status?.waitingJobs || []) {
    if (!seen.has(job.id)) { groups.wartet.push(job); seen.add(job.id) }
  }
  return groups
}

function JobLine({ job, tone = '' }) {
  return (
    <li className={'n-jobline ' + tone}>
      <span className="n-jobrole">{job.role || 'Rolle unbekannt'}</span>
      <span className="n-jobtask">{String(job.task || 'Auftragstext fehlt').slice(0, 140)}</span>
      <span className="n-jobstate">{job.state || 'unbekannt'}</span>
    </li>
  )
}

function Character({ agent, jobs }) {
  const own = jobs.filter((job) => job.agentId === agent.id || job.agent_id === agent.id)
  const active = own.find((job) => jobGroup(job.state) === 'laeuft')
  return (
    <li className={'n-char' + (active ? ' is-busy' : '')}>
      <span className="n-avatar" aria-hidden="true">{(agent.role || '?').slice(0, 1).toUpperCase()}</span>
      <span className="n-char-body">
        <b>{agent.role || 'Rolle unbekannt'}</b>
        <small>{active ? 'arbeitet an: ' + String(active.task || '').slice(0, 60) : 'bereit'}</small>
      </span>
      <span className={'n-chip ' + (active ? 'n-chip-work' : '')}>{active ? 'Arbeit' : 'frei'}</span>
    </li>
  )
}

export function Home({ status, loading, onOpenQueue }) {
  const [task, setTask] = useState('')
  const [role, setRole] = useState('editor')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const groups = useMemo(() => splitJobs(status), [status])
  const agents = Array.isArray(status?.agents) ? status.agents : []
  const allJobs = Array.isArray(status?.jobs) ? status.jobs : []
  const known = allJobs.length
  const done = groups.fertig.length
  const roles = Array.isArray(status?.roles) ? status.roles.map((r) => (typeof r === 'string' ? r : r.role)).filter(Boolean) : []

  const submit = async (event) => {
    event.preventDefault()
    const text = task.trim()
    if (!text || busy) return
    setBusy(true)
    setNotice(null)
    try {
      const created = await enqueueJob({ role, task: text })
      setTask('')
      setNotice({ tone: 'ok', text: 'Auftrag angenommen: ' + (created?.id || 'ohne Kennung') })
    } catch (error) {
      setNotice({ tone: 'bad', text: 'Nicht angenommen: ' + error.message })
    }
    setBusy(false)
  }

  return (
    <div className="n-view">
      <section className="n-card n-composer">
        <h2>Neuer Auftrag</h2>
        {/* Ein Feld, ein Knopf, ein Ziel. Die Rolle ist Teil desselben Formulars. */}
        <form onSubmit={submit}>
          <label className="n-sr" htmlFor="n-task">Auftrag</label>
          <textarea
            id="n-task"
            value={task}
            placeholder="Was soll erledigt werden?"
            rows={2}
            maxLength={8000}
            onChange={(event) => setTask(event.target.value)}
          />
          <div className="n-row">
            <label className="n-inline" htmlFor="n-role">Rolle
              <select id="n-role" value={role} onChange={(event) => setRole(event.target.value)}>
                {(roles.length ? roles : ['editor']).map((entry) => <option key={entry} value={entry}>{entry}</option>)}
              </select>
            </label>
            <button type="submit" className="n-primary" disabled={!task.trim() || busy}>
              {busy ? 'Sendet …' : 'Auftrag geben'}
            </button>
          </div>
        </form>
        {notice ? <p className={'n-note n-note-' + notice.tone} role="status">{notice.text}</p> : null}
      </section>

      <section className="n-card n-progress">
        <div className="n-progress-head">
          <h2>Fortschritt</h2>
          <span>{known ? done + ' von ' + known + ' erledigt' : 'noch kein Auftrag bekannt'}</span>
        </div>
        {known ? (
          <div className="n-bar" role="img" aria-label={done + ' von ' + known + ' Aufträgen erledigt'}>
            <i style={{ width: Math.round((done / known) * 100) + '%' }} />
          </div>
        ) : (
          <p className="n-note">Keine Aufträge. Ein Balken ohne Bezug wäre eine Behauptung.</p>
        )}
        <button type="button" className="n-link" onClick={onOpenQueue}>Zur Warteschlange</button>
      </section>

      <section className="n-card">
        <h2>Figuren <small>{agents.length ? agents.length + ' im Dienst' : 'niemand gemeldet'}</small></h2>
        {agents.length ? (
          <ul className="n-chars">{agents.slice(0, 12).map((agent) => <Character key={agent.id} agent={agent} jobs={allJobs} />)}</ul>
        ) : <p className="n-note">Die Runtime meldet keine Agenten.</p>}
      </section>

      <section className="n-card">
        <h2>Arbeit <small>{loading ? 'lädt' : 'Stand jetzt'}</small></h2>
        {allJobs.length ? (
          <div className="n-columns">
            <div><h3>Wartet · {groups.wartet.length}</h3><ul>{groups.wartet.map((job) => <JobLine key={job.id} job={job} />)}</ul></div>
            <div><h3>Arbeitet · {groups.laeuft.length}</h3><ul>{groups.laeuft.map((job) => <JobLine key={job.id} job={job} />)}</ul></div>
            <div><h3>Fertig · {groups.fertig.length}</h3><ul>{groups.fertig.map((job) => <JobLine key={job.id} job={job} tone="is-done" />)}</ul></div>
            <div><h3>Blockiert · {groups.blockiert.length + groups.fehler.length}</h3><ul>{[...groups.blockiert, ...groups.fehler].map((job) => <JobLine key={job.id} job={job} tone="is-bad" />)}</ul></div>
          </div>
        ) : <p className="n-note">Keine Aufträge in der Runtime. Was nicht da ist, wird nicht gezeichnet.</p>}
      </section>
    </div>
  )
}
