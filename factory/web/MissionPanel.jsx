import React, { useState } from 'react'
import { condenseStatusText, missionHeadline } from '/ui/ui-state.js'
import { useStoreSelector } from './useStoreSelector.js'

const LIVE_STATES = ['queued', 'running', 'waiting']
const BADGE_STATES = new Set(['complete', 'blocked', 'failed', 'invalid_contract', 'running', 'waiting'])
// Der Zustand kommt als Maschinenwort aus der DB. Sichtbar wird die Handlung,
// nicht der Schluessel — sonst liest der Nutzer `invalid_contract`.
const STATE_LABELS = {
  queued: 'eingereiht',
  running: 'läuft',
  waiting: 'wartet',
  complete: 'fertig',
  blocked: 'blockiert',
  failed: 'gescheitert',
  invalid_contract: 'Regel verletzt',
  pending: 'steht aus',
  complete_with_errors: 'fertig mit Fehlern',
}
const stateLabel = (state) => STATE_LABELS[String(state || '')] || 'steht aus'

function fmtSpan(ms) {
  const n = Number(ms)
  if (!Number.isFinite(n) || n <= 0) return '—'
  if (n < 1000) return n + ' ms'
  const s = Math.round(n / 1000)
  if (s < 60) return s + ' s'
  const m = Math.floor(s / 60)
  if (m < 60) return m + ' m ' + (s % 60) + ' s'
  return Math.floor(m / 60) + ' h ' + (m % 60) + ' m'
}

function clip(value, max = 420) {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  return text.length > max ? text.slice(0, max - 1) + '…' : text
}

function missionJobId(mission, jobs) {
  const live = (job) => job && LIVE_STATES.includes(job.state)
  const stage = mission?.stages?.[Math.max(0, Number(mission.stageIndex) || 0)]
  const fromStage = stage?.jobId ? jobs.find((job) => job.id === stage.jobId) : null
  if (live(fromStage)) return fromStage.id
  // Nie den Orchestrator einer fremden Session als Fallback nehmen: senden
  // und abbrechen wuerden sonst die falsche Mission treffen.
  const lead = jobs.find((job) => job.role === 'orchestrator' && live(job)
    && (!mission?.sessionId || job.sessionId === mission.sessionId))
  return lead?.id || ''
}

export function MissionPanel({ store }) {
  const { missions, jobs, progression, booted } = useStoreSelector(store, store.selectors.mission)
  const [message, setMessage] = useState('')

  const current = missions?.current || null
  const activeId = current ? missionJobId(current, jobs) : ''
  const stages = current?.stages || []
  const total = stages.length
  const index = Math.min(Math.max(0, Number(current?.stageIndex) || 0), Math.max(0, total - 1))
  const reports = (current?.reports || []).slice(-10).reverse()
  const target = String(current?.goal || '').replace(/\s+/g, ' ').trim()
  const goalLine = current ? (current.scope ? `${current.scope} — ${target}` : target) : ''
  // Kopfzeile in einem Satz statt einer Feldliste (state · shape · revision ·
  // stage). Was zur Entscheidung zaehlt, steht weiter im Satz.
  const headline = current
    ? missionHeadline({
      state: current.state,
      index,
      total,
      replanPending: current.replanPending,
      revision: current.revision,
    })
    : ''

  const handleSend = async (e) => {
    e.preventDefault()
    const body = message.trim()
    if (!activeId) { store.showToast('Kein aktiver Orchestrator'); return }
    if (!body) { document.getElementById('mission-message')?.focus(); return }
    try {
      await store.sendMissionMessage(activeId, body)
      setMessage('')
    } catch (error) {
      store.showToast('Fehler: ' + error.message)
    }
  }

  const handleResume = async () => {
    if (!current?.id) return
    try {
      await store.resumeMission(current.id)
    } catch (error) {
      store.showToast('Fehler: ' + error.message)
    }
  }

  const handleCancel = async () => {
    if (!activeId) { store.showToast('Kein aktiver Orchestrator'); return }
    if (!globalThis.confirm?.('Laufenden Orchestrator abbrechen? Die Kind-Jobs bleiben sichtbar.')) return
    try {
      await store.cancelMissionJob(activeId)
    } catch (error) {
      store.showToast('Fehler: ' + error.message)
    }
  }

  return (
    <section className="panel mission" id="p-mission" data-job={activeId}>
      <div className="phead">
        <h2>Mission</h2>
        <span className="hint" id="mission-meta">
          {!booted
            ? <span className="skel is-wide" role="status" aria-label="Mission wird geladen" />
                          : !current
                ? `${missions?.running || 0} laufen · ${missions?.blocked || 0} blockiert`
                : headline}
        </span>
      </div>
      <div className="mission-body">
        <div
          className={'mission-goal' + (current?.state === 'blocked' ? ' bad' : '')}
          id="mission-goal"
          title={goalLine.slice(0, 2000)}
        >
          {!booted
            ? <span className="skel is-wide" role="status" aria-label="Mission wird geladen" />
            : !current
              ? 'Keine Mission. Ein Orchestrator-Auftrag startet eine.'
              : clip(goalLine)}
        </div>
        {current && stages.length ? (
          <div className="mission-track" aria-label="Stufenfortschritt">
            {stages.map((stage, idx) => {
              const state = String(stage.state || 'pending')
              const cls = BADGE_STATES.has(state) ? state : state === 'complete_with_errors' ? 'failed' : 'pending'
              return (
                <span
                  key={(stage.stage || 's') + '-' + idx}
                  className={`mission-step ${cls}${idx === index ? ' current' : ''}`}
                  title={`${stage.stage || 'Stufe ' + (idx + 1)}: ${stateLabel(state)}`}
                />
              )
            })}
          </div>
        ) : null}
        <div className="mission-grid">
          <div className="mission-col">
            <div className="label">Stufen</div>
            <div className="mission-stages" id="mission-stages">
              {!booted ? <div className="mission-empty"><span className="skel is-wide" role="status" aria-label="Stufen werden geladen" /></div> : null}
              {!current ? null : stages.length ? stages.map((stage, idx) => {
                const state = String(stage.state || 'pending')
                const badgeCls = BADGE_STATES.has(state) ? state : state === 'complete_with_errors' ? 'failed' : ''
                const stageJob = stage.jobId ? jobs.find((job) => job.id === stage.jobId) : null
                const stageActs = Array.isArray(stageJob?.activatedSkills) && stageJob.activatedSkills.length
                  ? stageJob.activatedSkills
                  : (progression?.recentActivations || []).filter((act) => stage.jobId && act.jobId === stage.jobId)
                const stageLearn = (progression?.recentImpulses || []).find((imp) =>
                  (stage.jobId && imp.jobId === stage.jobId) ||
                  (imp.missionId && current.id && imp.missionId === current.id && imp.summary),
                )
                return (
                  <React.Fragment key={stage.stage || idx}>
                    <div className="mission-stage">
                      <span className="name">{stage.stage || '—'}</span>
                      <span className="dur">{fmtSpan(stage.durationMs)}</span>
                      <span className={`badge ${badgeCls}`}>{stateLabel(state)}</span>
                    </div>
                    {stage.error ? (
                      <div className="mission-error" title={stage.error}>{condenseStatusText(stage.error).text}</div>
                    ) : null}
                    {stage.report ? (() => {
                      const condensed = condenseStatusText(stage.report)
                      return (
                        <div className="mission-report" title={condensed.raw}>
                          {condensed.text}
                          {condensed.facts.length ? (
                            <span className="mission-facts"> · {condensed.facts.join(' · ')}</span>
                          ) : null}
                          {condensed.truncated ? <span className="mission-more"> · mehr in den Details</span> : null}
                        </div>
                      )
                    })() : null}
                    {stageActs.length ? (
                      <div
                        className="orch-skill-activated"
                        style={{ '--fx-c1': stageActs[0]?.animationSpec?.primaryColor || '#38bdf8' }}
                      >
                        ⚡ Fähigkeit aktiviert: {stageActs.map((a) => `${a.skillName} (Lv.${a.level || 1})`).join(' · ')}
                      </div>
                    ) : null}
                    {stageLearn?.summary ? <div className="mission-skill-note">✦ {stageLearn.summary}</div> : null}
                  </React.Fragment>
                )
              }) : <div className="mission-empty">keine Stufen erfasst</div>}
            </div>
          </div>
          <div className="mission-col">
            <div className="label">Zwischenberichte</div>
            <div className="mission-reports" id="mission-reports">
              {!current ? null : reports.length ? reports.map((report, idx) => (
                <div key={report.id || idx} className="mission-report">
                  <span className="who">{String(report.createdAt || '').slice(11, 19)} · {report.stage || '—'}</span>{' '}
                  {report.body || ''}
                </div>
              )) : <div className="mission-empty">noch kein Zwischenbericht</div>}
            </div>
          </div>
        </div>
      </div>
      <form className="mission-control" id="mission-control" onSubmit={handleSend}>
        <input
          id="mission-message"
          placeholder="Nachricht an den Orchestrator — Scope ändern, nachfragen"
          autoComplete="off"
          maxLength={4000}
          disabled={!activeId}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
        <button className="primary" type="submit" id="mission-send" disabled={!activeId}>senden</button>
        {current?.state === 'blocked' ? (
          <button className="primary" type="button" id="mission-resume" onClick={handleResume}>fortsetzen</button>
        ) : null}
        <button className="ghost" type="button" id="mission-cancel" disabled={!activeId} onClick={handleCancel}>abbrechen</button>
      </form>
    </section>
  )
}
