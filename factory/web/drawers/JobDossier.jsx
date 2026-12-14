import React, { useState } from 'react'
import { fmtTime } from '/ui/format.js'
import { phaseOfJob } from '/ui/l4-phases.js'
import { normalizeAnimSpec } from '/ui/progression.js'
import { DossierHead, SkillAnimPreview } from './common.jsx'
export function JobDossier({ job, store }) {
  const [outjobBusy, setOutjobBusy] = useState(false)
  const isOutjob = String(job.jobKind || 'work') === 'skill_outjob'
  const activated = Array.isArray(job.activatedSkills) ? job.activatedSkills : []
  const canTriggerOutjob = !isOutjob && job.state === 'complete' && Number(job.exit || 0) === 0 && Boolean(store?.triggerSkillOutjob)

  const handleRunOutjob = async () => {
    if (!store?.triggerSkillOutjob || outjobBusy) return
    setOutjobBusy(true)
    try {
      await store.triggerSkillOutjob(job.id, { force: true })
    } catch (error) {
      store.showToast?.('Fehler: ' + error.message)
    } finally {
      setOutjobBusy(false)
    }
  }

  // Die Akte erzaehlt den Vorgang, nicht seine Innereien. Kennungen, Pfade,
  // Kontingente und der rohe Contract standen hier als Tabelle und sagten
  // dem Leser nichts, was er fuer die naechste Entscheidung braucht.
  const phase = phaseOfJob(job)
  const rows = [
    ['Zustand', phase.label],
    ...(isOutjob ? [['Art', 'Arbeit an einer Fähigkeit']] : []),
    ['Stimme', job.model ? String(job.model).split('/').pop() : 'noch nicht gewählt'],
    ['Begonnen', fmtTime(job.createdAt)],
    ['Beendet', fmtTime(job.finishedAt)],
    ...(job.error ? [['Was schiefging', String(job.error)]] : []),
    ['Arbeitsregel', job.contractError ? 'verletzt' : job.contract ? 'eingehalten' : 'nicht vereinbart'],
  ]
  return (
    <>
      <DossierHead role={job.role} owner="" />
      {['complete', 'blocked', 'failed', 'cancelled'].includes(String(job.state || job.status)) ? (
        <div className="job-report-open-row">
          <button
            type="button"
            className="ghost job-report-open"
            id="job-report-open"
            onClick={() => store.openJobReport?.(job.id)?.catch?.(() => {})}
          >
            Werkbericht öffnen
          </button>
        </div>
      ) : null}
      <div className="kv">
        {rows.map(([k, v]) => (
          <React.Fragment key={k}>
            <span>{k}</span>
            <span className={k === 'Fehler' ? 'bad' : undefined}>{v}</span>
          </React.Fragment>
        ))}
      </div>
      {activated.length ? (
        <>
          <h2>⚡ Fähigkeit aktiviert (Skill-Injekt)</h2>
          <div className="job-activated-list">
            {activated.map((act, idx) => {
              const anim = normalizeAnimSpec(act.animationSpec)
              return (
                <div
                  key={act.skillKey || act.skillName || idx}
                  className="job-activated-card"
                  style={{ '--fx-c1': anim.primaryColor, '--fx-c2': anim.secondaryColor, '--fx-dur': `${anim.durationMs}ms` }}
                >
                  <div className="job-activated-head">
                    <b>⚡ Fähigkeit aktiviert: {act.skillName} (Lv.{act.level || 1})</b>
                    {act.matchReason ? <span className="job-activated-pill">{act.matchReason}</span> : null}
                  </div>
                  <SkillAnimPreview spec={anim} craftedBy={act.isSecretPower ? 'secret' : ''} />
                  {act.directive ? <div className="skill-card-directive">{act.directive}</div> : null}
                </div>
              )
            })}
          </div>
        </>
      ) : null}
      {canTriggerOutjob ? (
        <div style={{ margin: '6px 0 12px' }}>
          <button
            type="button"
            className="ghost"
            disabled={outjobBusy}
            onClick={handleRunOutjob}
          >
            {outjobBusy ? '⚒ Skill-Outjob wird gestartet…' : '⚒ Skill-Outjob jetzt ausführen'}
          </button>
        </div>
      ) : null}
      <h2>Auftrag</h2>
      <pre>{job.task || ''}</pre>
      {job.context ? <><h2>Mitgegeben</h2><pre>{String(job.context).slice(0, 4000)}</pre></> : null}
      {job.contractError ? (
        <>
          <h2>Arbeitsregel</h2>
          <p className="meta" title={String(job.contractError)}>Die vereinbarte Arbeitsregel wurde nicht eingehalten.</p>
        </>
      ) : null}
      <h2>Ergebnis</h2>
      <pre>{job.resultPreview || '(kein Ergebnis)'}</pre>
    </>
  )
}
