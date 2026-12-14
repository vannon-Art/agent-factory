import React from 'react'
import { duration, fmtNum } from '/ui/format.js'
import { nameFor } from '/ui/cast.js'
import { phaseOfJob, phaseSummary } from '/ui/l4-phases.js'
import { Avatar } from '../Avatar.jsx'
export function JobTableDossier({ store, status }) {
  const jobs = Array.isArray(status?.jobs) ? status.jobs : []
  const byId = new Map(jobs.map((j) => [j.id, j]))
  const summary = phaseSummary(jobs)
  const waitReasonFor = (job) => {
    if (job.error) return String(job.error)
    if (job.state === 'waiting') {
      const parent = job.parentId ? byId.get(job.parentId) : null
      return parent ? `wartet auf Kind-Auftraege (${parent.role})` : 'wartet auf Kind-Auftraege'
    }
    if (job.cancelRequested) return 'Abbruch angefordert'
    if (job.exit !== null && job.exit !== undefined && Number(job.exit) !== 0) return `Exit ${job.exit}`
    return '—'
  }

  return (
    <>
      <div className="kv">
        <span>Phasen</span>
        <span>{`eingereiht ${summary.queued} · läuft ${summary.running} · wartet ${summary.waiting} · prüfung ${summary.verifying} · fertig ${summary.terminal}`}</span>
      </div>
      {!jobs.length ? <div className="meta">Keine Vorgänge erfasst.</div> : (
        <div className="jobtable-wrap">
          <table className="jobtable">
            <thead>
              <tr>
                <th>Wer</th><th>Auftrag</th><th>Stand</th><th>Wartet auf</th><th>Dauer</th><th>Aufwand</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => {
                const phase = phaseOfJob(job)
                const parent = job.parentId ? byId.get(job.parentId) : null
                const delegation = job.parentId ? (parent ? nameFor(parent.role) : 'anderer Auftrag') : '—'
                const pTok = Number(job.tokens || 0)
                const cTok = Number(job.completion || 0)
                return (
                  <tr key={job.id} data-job={job.id} style={{ cursor: 'pointer' }} onClick={() => store.openJobDossier(job.id)}>
                    <td>
                      <span className="who">
                        <Avatar role={job.role} size={18} />
                        <span><b>{nameFor(job.role)}</b></span>
                      </span>
                    </td>
                    <td className="meta">{String(job.task || '').replace(/\s+/g, ' ').trim().slice(0, 72) || 'ohne Auftrag'}</td>
                    <td><span className={`badge ${phase.outcome}`}>{phase.label}</span></td>
                    <td className="meta">{delegation}</td>
                    <td className="meta">{waitReasonFor(job)}</td>
                    <td className="meta">{duration(job)}</td>
                    <td className="meta" title={job.id}>{fmtNum(pTok + cTok)} Zeichen gesendet, {fmtNum(cTok)} zurück</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
