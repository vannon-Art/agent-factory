import React, { useEffect, useRef, useState } from 'react'
import { duration, fmtNum, fmtTime } from '/ui/format.js'
import { nameFor } from '/ui/cast.js'
import { phaseOfJob, phaseSummary } from '/ui/l4-phases.js'
import { reportStatusLabel } from '/ui/job-report.js'
import { openConfig } from '/ui/config.js'
import { customFxShapePath, normalizeAnimSpec } from '/ui/progression.js'
import { Avatar } from './Avatar.jsx'
import { GithubPanel } from './GithubPanel.jsx'
import { useStoreSelector } from './useStoreSelector.js'

function SkillAnimPreview({ spec, craftedBy }) {
  const anim = normalizeAnimSpec(spec)
  const shapeD = customFxShapePath(anim.auraShape, 12, 12, 8.5)
  return (
    <div
      className={`skill-fx-preview preset-${anim.preset}`}
      style={{ '--fx-c1': anim.primaryColor, '--fx-c2': anim.secondaryColor, '--fx-dur': `${anim.durationMs}ms` }}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: 'none' }}>
        {shapeD ? (
          <path d={shapeD} fill="none" stroke={anim.primaryColor} strokeWidth="2" />
        ) : (
          <circle cx="12" cy="12" r="8" fill="none" stroke={anim.primaryColor} strokeWidth="2" />
        )}
        <circle cx="12" cy="12" r="3" fill={anim.secondaryColor} />
      </svg>
      <span>{anim.label} ({anim.preset})</span>
      {craftedBy === 'outjob_model' ? <span className="skill-outjob-tag">Outjob</span> : null}
    </div>
  )
}

function DossierHead({ role, owner }) {
  return (
    <div className="dossier">
      <Avatar role={role} size={46} />
      <div>
        <span className="dossier-name">{nameFor(role)}</span>
        {owner ? <span className="dossier-role">Geführt von {nameFor(owner)}</span> : null}
      </div>
    </div>
  )
}

function JobDossier({ job, store }) {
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

function SkillPoolSection({ agent, skillPool, store }) {
  const [busyId, setBusyId] = useState('')
  const [autoBusy, setAutoBusy] = useState(false)
  if (!skillPool) return null

  const capacity = Math.max(4, Math.min(6, Number(skillPool.capacity || 4)))
  const used = Number(skillPool.used || 0)
  const skills = Array.isArray(skillPool.skills) ? skillPool.skills : []
  const prefs = Array.isArray(skillPool.preferredDirections) ? skillPool.preferredDirections : []
  const candidates = Array.isArray(skillPool.fusionCandidates) ? skillPool.fusionCandidates : []
  const workMetrics = skillPool.workMetrics || {}
  const comboStats = Array.isArray(skillPool.comboStats) ? skillPool.comboStats : []
  const freqBoost = Number(skillPool.skillFrequencyBoost ?? workMetrics.skillFrequencyBoost ?? 1)
  const specNames = {
    'design-editor': 'Design-Editor (Canvas & React)',
    'engine-editor': 'Engine-Editor (Runtime & State)',
    'orchestrator-command': 'Orchestrator (Delegation & Spawn)',
    'team-lead-design': 'Team-Lead · Design',
    'team-lead-engine': 'Team-Lead · Engine',
    'team-lead-qa': 'Team-Lead · Prüfung',
    'atomizer-role': 'Atomizer (Schnitt)',
    'compress-role': 'Compressor (Kontext)',
    'distill-role': 'Distill (Destillat)',
  }
  const specLabel = specNames[skillPool.specialization || workMetrics.specialization] || ''
  const trendLabel = workMetrics.trendState === 'rising'
    ? 'steigend'
    : workMetrics.trendState === 'declining'
      ? 'fallend'
      : workMetrics.trackedRuns >= 2
        ? 'flach'
        : 'neu'

  const handleFuse = async (candidate) => {
    if (!store?.fuseAgentSkills || busyId) return
    setBusyId(candidate.id || 'fuse')
    try {
      await store.fuseAgentSkills(agent.id, candidate.skillIds)
    } catch (error) {
      store.showToast?.('Fehler: ' + error.message)
    } finally {
      setBusyId('')
    }
  }

  const handleAutoToggle = async () => {
    if (!store?.toggleAgentAutoFuse || autoBusy) return
    setAutoBusy(true)
    try {
      await store.toggleAgentAutoFuse(agent.id, !skillPool.autoFuse)
    } catch (error) {
      store.showToast?.('Fehler: ' + error.message)
    } finally {
      setAutoBusy(false)
    }
  }

  return (
    <>
      <div className="skill-section-head">
        <h2>Skill-Pool ({used} / {capacity} Slots voll)</h2>
        <button
          type="button"
          className={'ghost skill-autofuse-toggle' + (skillPool.autoFuse ? ' on' : '')}
          disabled={autoBusy}
          onClick={handleAutoToggle}
        >
          {skillPool.autoFuse ? 'Bündeln: an' : 'Bündeln: aus'}
        </button>
      </div>
      <div className="skill-telemetry-bar" aria-label="Arbeits-Telemetrie und Skill-Frequenz">
        {specLabel ? (
          <div className="skill-telem-cell">
            <span>Bereich</span>
            <b>{specLabel}</b>
          </div>
        ) : null}
        <div className="skill-telem-cell">
          <span>Ausbeute</span>
          <b>Qualität {Math.round((workMetrics.medianQuality ?? 0.5) * 100)} %, sparsam {Math.round((workMetrics.medianEfficiency ?? 0.5) * 100)} %</b>
        </div>
        <div className="skill-telem-cell">
          <span>Tendenz</span>
          <b className={workMetrics.stagnating ? 'is-warn' : workMetrics.trendState === 'rising' ? 'is-good' : ''}>
            {trendLabel}{workMetrics.trackedRuns >= 2 ? ` (${workMetrics.trendDelta >= 0 ? '+' : ''}${Number(workMetrics.trendDelta || 0).toFixed(2)})` : ''}
          </b>
        </div>
        <div className="skill-telem-cell">
          <span>Wirkung</span>
          <b className={freqBoost > 1.0 ? 'is-boost' : ''}>{freqBoost > 1.0 ? 'wirkt häufiger' : 'wirkt wie gewohnt'}</b>
        </div>
      </div>
      {prefs.length ? (
        <div className="skill-dir-row" aria-label="Bevorzugte Skill-Richtungen">
          <span className="skill-dir-kicker">Stärken:</span>
          {prefs.map((d) => (
            <span key={d.id} className="skill-dir-badge">
              {d.icon} {d.label}
            </span>
          ))}
        </div>
      ) : null}
      <div className="skill-grid">
        {Array.from({ length: capacity }, (_, idx) => {
          const sk = skills[idx]
          if (!sk) {
            return (
              <div key={`empty-${idx}`} className="skill-card is-empty">
                <div className="skill-card-head">
                  <span className="skill-card-icon">+</span>
                  <b>Leerer Slot {idx + 1}</b>
                </div>
                <div className="meta">Frei für den nächsten Lernimpuls</div>
              </div>
            )
          }
          const pct = Math.max(4, Math.min(100, Number(sk.progressPct || 0)))
          const anim = normalizeAnimSpec(sk.animationSpec)
          const lastActMs = sk.lastActivatedAt ? new Date(sk.lastActivatedAt).getTime() : 0
          const isActivatedNow = lastActMs > 0 && (Date.now() - lastActMs) < 30000
          const triggers = Array.isArray(sk.triggers) ? sk.triggers.slice(0, 4) : []
          return (
            <div
              key={sk.id || sk.skillKey}
              className={'skill-card' + (sk.isSecretPower ? ' is-secret' : '') + (isActivatedNow ? ' is-activated' : '')}
              style={{ '--fx-c1': anim.primaryColor, '--fx-c2': anim.secondaryColor, '--fx-dur': `${anim.durationMs}ms` }}
            >
              <div className="skill-card-head">
                <span className="skill-card-icon">{sk.icon || '◆'}</span>
                <b title={sk.name}>{sk.name}</b>
                {sk.isWorkstyle ? <span className="skill-workstyle-tag">Arbeitsweise</span> : null}
                <span className="skill-lvl-tag">Stufe {sk.level}</span>
              </div>
              <div className="skill-card-meta">
                {sk.originWork} · Nutzen {Math.round(Number(sk.utilityScore ?? 0.5) * 100)} % · {sk.activationCount || 0}× gewirkt
              </div>
              <SkillAnimPreview spec={anim} craftedBy={sk.craftedBy} />
              {triggers.length ? (
                <div className="skill-trigger-row">
                  {triggers.map((t) => (
                    <span key={t} className="skill-trigger-pill">{t}</span>
                  ))}
                </div>
              ) : null}
              {sk.directive ? <div className="skill-card-directive">{sk.directive}</div> : null}
              {sk.isSecretPower && sk.fusedFrom?.length ? (
                <div className="skill-secret-src">Bund: {sk.fusedFrom.join(' + ')}</div>
              ) : null}
              <div className="xp-bar skill-xp-bar" title={`${pct}% bis Lv.${sk.level + 1}`}>
                <i style={{ width: `${pct}%` }} />
              </div>
              <div className="skill-card-foot">
                <span>{sk.xp} von {sk.nextXp} EP</span>
                <span>{sk.domainLabel || sk.domain}</span>
              </div>
            </div>
          )
        })}
      </div>
      <div className={'skill-fusion-box' + (skillPool.fusionReady ? ' is-ready' : '')}>
        <div className="skill-fusion-head">
          <b>Meisterkräfte bündeln</b>
          <span className="meta">
            {skillPool.fusionReady
              ? 'Redundanzen oder Synergien bereit'
              : candidates.length
                ? 'Kompatible Skills können gebündelt werden'
                : 'Mind. 2 verwandte Skills nötig'}
          </span>
        </div>
        {candidates.length ? (
          candidates.slice(0, 3).map((c) => (
            <div key={c.id} className="skill-fusion-row">
              <div className="skill-fusion-info">
                <b>{c.targetName} · Stufe {c.resultingLevel}</b>
                <div className="meta">
                  {c.sourceNames.join(' + ')} · {c.reason} · +{c.freedSlots || 1} Slot frei
                </div>
              </div>
              <button
                type="button"
                className="primary skill-fuse-btn"
                disabled={Boolean(busyId)}
                onClick={() => handleFuse(c)}
              >
                {busyId === c.id ? 'Fusioniert…' : 'Fusionieren'}
              </button>
            </div>
          ))
        ) : (
          <div className="meta">Noch keine passenden Skill-Paare im Pool.</div>
        )}
      </div>
      {comboStats.length ? (
        <div className="skill-combo-box">
          <div className="skill-fusion-head">
            <b>Bewährte Kombinationen</b>
            <span className="meta">nach Qualität und Sparsamkeit geordnet</span>
          </div>
          {comboStats.slice(0, 4).map((c) => (
            <div key={c.comboKey} className="skill-combo-row">
              <b>{Array.isArray(c.skillNames) && c.skillNames.length ? c.skillNames.join(' + ') : c.comboKey}</b>
              <span>{c.samples}× gelaufen · Qualität {Math.round((c.avgQuality ?? 0.5) * 100)}%, Sparsamkeit {Math.round((c.avgEfficiency ?? 0.5) * 100)}%</span>
            </div>
          ))}
        </div>
      ) : null}
    </>
  )
}

const AGENT_STATE = { active: 'im Dienst', retired: 'im Ruhestand', blocked: 'blockiert', failed: 'gescheitert' }

function AgentDossier({ payload, jobs, store }) {
  const { agent, history, progData } = payload
  const profile = progData?.profile || null
  const skillPool = profile?.skillPool || null
  const calibration = progData?.calibration || {}
  const stats = profile?.stats || {}
  const receiptSummary = profile?.receiptSummary || {}
  const recentLedger = Array.isArray(profile?.history) ? profile.history.slice(0, 25) : []
  const pct = profile
    ? (profile.nextThreshold !== null && profile.nextThreshold !== undefined
      ? Math.max(2, Math.min(100, Number(profile.progressPct || 0)))
      : 100)
    : 0
  const nextTxt = profile
    ? (profile.nextThreshold !== null && profile.nextThreshold !== undefined
      ? `Noch ${fmtNum(Math.max(0, Number(profile.nextThreshold) - Number(profile.xp)))} EP bis zur nächsten Stufe`
      : 'Höchste Stufe erreicht')
    : ''
  // Der Zustand kommt als Maschinenwort aus der Datenbank. Sichtbar wird die
  // Lage der Figur, nicht der Schluessel; den Namen traegt schon der Kopf.
  const rows = [
    ['Zustand', AGENT_STATE[String(agent.state || '').toLowerCase()] || 'im Dienst'],
    ['Seit', fmtTime(agent.createdAt)],
    ['Ruhe seit', fmtTime(agent.retiredAt)],
    ['Aufträge', String(agent.jobs || 0)],
  ]

  return (
    <>
      <DossierHead role={agent.role} owner={agent.owner} />
      <div className="kv">
        {rows.map(([k, v]) => <React.Fragment key={k}><span>{k}</span><span>{v}</span></React.Fragment>)}
      </div>
      <SkillPoolSection agent={agent} skillPool={skillPool} store={store} />
      <h2>Progression &amp; Erfahrung</h2>
      {!profile ? (
        <div className="meta" style={{ marginBottom: '12px' }}>Noch keine Progressionsdaten erfasst.</div>
      ) : (
        <>
          <div className="kv">
            <span>Rang</span><span>Stufe {profile.level} / 4</span>
            <span>XP</span><span>{nextTxt}</span>
            <span>Leistungsbilanz</span><span>{stats.cleanJobs || 0} sauber · {stats.warnJobs || 0} mit Nacharbeit (-XP) · {stats.failedExperiences || 0} Fehler</span>
            <span>Muster-Bias</span><span>{Number(profile.activeBiasScore || 0).toFixed(1)} ({(profile.biases || []).filter((b) => b.streak > 0).length} aktiv)</span>
            <span>Belegketten</span><span>{receiptSummary.fullChains || 0} vollständig · {receiptSummary.pingsAnswered || 0} beantwortet</span>
            <span>Delegation &amp; Stufen</span><span>{stats.delegations || 0} Delegationen · {stats.missionStages || 0} Mission-Stufen</span>
            <span>Schwellen</span><span>{(calibration.thresholds || [0, 40, 140, 320]).join(' / ')} {calibration.basis === 'history_median_calibrated' ? 'aus dem Verlauf' : calibration.basis === 'calibrated_baseline' ? 'aus der Basis' : 'Standard'}</span>
          </div>
          <div className="xp-bar" title={`${pct}% im aktuellen Rang`}>
            <i style={{ width: `${pct}%` }} />
          </div>
          <h2>Fehlermuster &amp; Bias</h2>
          {Array.isArray(profile.biases) && profile.biases.length ? (
            <div className="bias-list">
              {profile.biases.map((b) => (
                <div key={b.patternKey} className={'bias-card' + (b.streak > 0 ? ' is-hot' : '')}>
                  <div className="bias-card-head">
                    <b>{b.patternLabel}</b>
                    <span className="bias-score">
                      Bias {Number(b.biasScore || 0).toFixed(1)} · {b.streak > 0 ? `Serie ×${b.streak}` : 'Gemeistert'}
                    </span>
                  </div>
                  <div className="meta">
                    {b.failCount || 0}× Fehler (-{Math.abs(b.cumulativePenaltyXp || 0)} XP) · {b.cleanAfterFail || 0}× sauber gelöst (+{b.cumulativeBonusXp || 0} Bonus-XP)
                  </div>
                  {b.lastDialogue ? <div className="bias-directive">{b.lastDialogue}</div> : null}
                </div>
              ))}
            </div>
          ) : (
            <div className="meta" style={{ marginBottom: '12px' }}>Keine aktiven Fehlermuster-Biases verzeichnet.</div>
          )}
          <h2>Meilensteine</h2>
          {profile.milestones?.length ? (
            <div className="milestone-list">
              {profile.milestones.map((m) => (
                <span key={m.id || m.label} className="milestone-pill">{m.label}</span>
              ))}
            </div>
          ) : (
            <div className="meta" style={{ marginBottom: '12px' }}>Noch keine Meilensteine abgeschlossen.</div>
          )}
          <h2>Warum hat dieser Agent XP erhalten?</h2>
          <div className="meta" style={{ marginBottom: '6px' }}>
            Bewertet werden nur Modellergebnisse &amp; Arbeitsweise (+XP / Bonus-XP; -XP bei Nacharbeit/Wiederholungsfehlern). Daemon-Abbrüche &amp; RPM-Limits bleiben 0 XP neutral.
          </div>
          {recentLedger.length ? (
            <div className="hist">
              {recentLedger.map((entry, idx) => {
                const delta = Number(entry.xpDelta || 0)
                return (
                  <div key={entry.sourceKey || entry.id || idx} className="hist-row prog-row">
                    <b title={entry.sourceKey || ''}>{entry.reason}</b>
                    <span className={delta > 0 ? 'xp-pos' : delta < 0 ? 'xp-neg' : 'xp-zero'}>
                      {delta > 0 ? `+${delta} XP` : delta < 0 ? `${delta} XP` : '0 XP · Historie'}
                    </span>
                    <span>
                      <span title={entry.refId ? String(entry.refId) : ''}>{entry.eventId ? 'Ereignis' : 'Buchung'}</span>
                    </span>
                    <span>{fmtTime(entry.createdAt)}</span>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="meta">Noch keine terminalen Ereignisse verbucht.</div>
          )}
        </>
      )}
      <h2>Übergaben</h2>
      <div className="meta" style={{ marginBottom: '4px' }}>{nameFor('main')} übergibt an {nameFor(agent.role)} · letzte Aufträge</div>
      <div className="hist">
        {jobs.filter((j) => j.agentId === agent.id).slice(0, 6).map((j) => (
          <div key={j.id} className="hist-row">
            <b title={j.task || ''}>{(j.task || '').slice(0, 22) || '—'}</b>
            <span>{reportStatusLabel(j)}</span>
            <span>{j.finishedAt ? fmtTime(j.finishedAt) : 'offen'}</span>
          </div>
        ))}
      </div>
      <h2>Frühere Führungen</h2>
      <div className="hist">
        {history.map((h) => (
          <div key={h.id} className="hist-row">
            <b>{nameFor(h.owner)}</b>
            <span>{fmtTime(h.createdAt)}</span>
            <span>{h.retiredAt ? `bis ${fmtTime(h.retiredAt)}` : 'heute'}</span>
            <span>{Number(h.jobs) === 1 ? '1 Auftrag' : `${h.jobs || 0} Aufträge`}</span>
          </div>
        ))}
      </div>
    </>
  )
}

function ThreadDossier({ store, thread }) {
  const [reply, setReply] = useState('')
  const [closing, setClosing] = useState(false)
  const handleSend = async () => {
    const clean = reply.trim()
    if (!clean) return
    try {
      await store.replyThread(thread.id, clean)
      setReply('')
    } catch (error) {
      store.showToast('Fehler: ' + error.message)
    }
  }
  const handleClose = async () => {
    if (!store?.closeThread || closing) return
    setClosing(true)
    try {
      await store.closeThread(thread.id)
    } catch (error) {
      store.showToast('Fehler: ' + error.message)
    } finally {
      setClosing(false)
    }
  }
  const authorLabel = nameFor(thread.author) && nameFor(thread.author) !== thread.author
    ? `${nameFor(thread.author)} (${thread.author})`
    : (thread.author || 'main')
  const receiptEntries = Object.entries(thread.receipts || {})
  return (
    <>
      <div className="dossier-thread-head">
        <Avatar role={thread.author} size={36} />
        <div className="dossier-thread-meta">
          <h2>{thread.title}</h2>
          <div className="meta">
            {authorLabel} · {fmtTime(thread.createdAt)} ·{' '}
            <span className={`thread-tag ${thread.status === 'closed' ? 'ergebnis' : 'frage'}`}>
              {thread.status === 'closed' ? 'ergebnis' : 'offen'}
            </span>
          </div>
        </div>
        {thread.status !== 'closed' && store?.closeThread ? (
          <button
            type="button"
            className="ghost"
            disabled={closing}
            onClick={handleClose}
          >
            {closing ? 'schließt…' : 'als Ergebnis schließen'}
          </button>
        ) : null}
      </div>

      <div className="dossier-thread-comments">
        {(thread.comments || []).length ? (thread.comments || []).map((c, idx) => (
          <div key={c.id || idx} className="comment dossier-comment-card">
            <Avatar role={c.author} size={22} />
            <div className="txt">
              <div className="dossier-comment-head">
                <b>{nameFor(c.author) || c.author}</b>
                {c.createdAt ? <span className="meta">{fmtTime(c.createdAt)}</span> : null}
              </div>
              <div>{c.body}</div>
            </div>
          </div>
        )) : (
          <div className="meta">Noch keine Antworten in diesem Thread.</div>
        )}
      </div>

      {receiptEntries.length ? (
        <>
          <h2 style={{ marginTop: '14px' }}>Zustellung &amp; Belege</h2>
          <div className="hist">
            {receiptEntries.map(([role, r]) => (
              <div key={role} className="hist-row">
                <b>{nameFor(role) || role}</b>
                <span>{r.fetchedAt ? 'abgerufen' : 'zugestellt'}</span>
                <span>{r.seenAt ? 'gelesen' : '—'}</span>
                <span>{r.answeredAt ? 'geantwortet' : '—'}</span>
              </div>
            ))}
          </div>
        </>
      ) : null}

      <h2 style={{ marginTop: '14px' }}>Antwort als Leitstand</h2>
      <textarea
        id="reply"
        rows={4}
        placeholder="Antwort schreiben (Strg+Enter zum Senden)"
        style={{ width: '100%' }}
        value={reply}
        onChange={(e) => setReply(e.target.value)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault()
            handleSend()
          }
        }}
      />
      <div style={{ marginTop: '8px', display: 'flex', gap: '8px', alignItems: 'center' }}>
        <button className="primary" id="reply-send" type="button" onClick={handleSend}>senden</button>
      </div>
    </>
  )
}

function PerfDossier({ store, stageBridge }) {
  const perfSnap = useStoreSelector(store, (s) => s.perfSnap) || stageBridge?.getPerfSnap?.() || {}
  const layerTelemetry = stageBridge?.getLayerTelemetry?.() || {}
  const s = { ...perfSnap, ...layerTelemetry }
  const hw = s.hw || {}
  const tierLabel = {
    full: 'Voll (volle Effekte)',
    spar: 'Spar (reduzierte Dichte)',
    not: 'Not (minimal / Ereignisimpuls)',
    'reduced-motion': 'Reduced-Motion (statisch)',
  }[s.tier] || s.tier || 'full'
  const webglStatus = s.webglActive
    ? (`aktiv${s.gpuMs !== null && s.gpuMs !== undefined ? ` · ${s.gpuMs} ms` : ''}`)
    : (`Fallback SVG/CSS${s.webglFallbackReason ? ` (${s.webglFallbackReason})` : ''}`)
  const canvasStatus = s.canvasActive
    ? `aktiv · ${s.canvasParticles || 0} Partikel`
    : 'Fallback SVG-Kanten'

  return (
    <>
      <div className="kv">
        <span>Aktives Profil</span><span>{tierLabel}</span>
        <span>Modus</span><span>{s.mode || 'auto'}</span>
        <span>FPS</span><span>{s.fps !== null && s.fps !== undefined ? String(s.fps) : 'wird gemessen / n/a'}</span>
        <span>CPU / RAM</span><span>{`${hw.cores || '?'} Kerne · ${hw.memoryGb ? `${hw.memoryGb} GB` : 'RAM n/a'}`}</span>
        <span>Long Tasks</span><span>{`${s.longTasks || 0} (${s.longTaskMs || 0} ms)`}</span>
        <span>JS-Heap</span><span>{s.heapUsedMb !== null && s.heapUsedMb !== undefined ? `${s.heapUsedMb} MB` : 'n/a'}</span>
        <span>L1 WebGL</span><span>{webglStatus}</span>
        <span>L2 Canvas</span><span>{canvasStatus}</span>
        <span>L3 SVG Diff</span><span>{`${s.l3DomReused || 0} wiederverwendet · ${s.l3DomRecreated || 0} aktualisiert`}</span>
        <span>Reduced-Motion</span><span>{hw.reducedMotion ? 'aktiv' : 'aus'}</span>
        <span>Sichtbarkeit</span><span>{s.hidden ? 'pausiert (Tab verborgen)' : 'sichtbar'}</span>
        <span>Aktive Effekte</span><span>{`${s.activeFx || 0} aktiv · ${s.droppedFx || 0} uebersprungen`}</span>
      </div>
      <h2>Profilsteuerung</h2>
      <div className="cfgbox">
        <div className="cfgrow">
          {['auto', 'full', 'spar', 'not'].map((m) => (
            <button
              key={m}
              className={(s.mode === m ? 'primary' : 'ghost') + ' perf-mode'}
              data-mode={m}
              type="button"
              onClick={() => stageBridge?.setPerfMode?.(m)}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

function JobTableDossier({ store, status }) {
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

export function DrawerHost({ store, stageBridge }) {
  const drawer = useStoreSelector(store, store.selectors.drawer)
  const jobs = useStoreSelector(store, (s) => s.status?.jobs || [])
  const status = useStoreSelector(store, (s) => s.status)
  const drawerRef = useRef(null)
  const bodyRef = useRef(null)
  const closeBtnRef = useRef(null)
  const returnElRef = useRef(null)
  const prevOpenRef = useRef(false)

  useEffect(() => {
    if (drawer.open && drawer.kind === 'config') {
      const ac = new AbortController()
      void openConfig(drawer.payload?.focusProvider || null, { signal: ac.signal })
      return () => {
        ac.abort()
        if (bodyRef.current) bodyRef.current.innerHTML = ''
      }
    }
    return undefined
  }, [drawer.open, drawer.kind, drawer.payload])

  useEffect(() => {
    const wasOpen = prevOpenRef.current
    if (!wasOpen && drawer.open) {
      const explicit = drawer.returnToId ? document.getElementById(drawer.returnToId) : null
      const active = document.activeElement
      const trigger = explicit || (active && active !== document.body && !drawerRef.current?.contains(active) ? active : null)
      returnElRef.current = trigger && typeof trigger.focus === 'function' ? trigger : null
      if (active && !drawerRef.current?.contains(active)) {
        closeBtnRef.current?.focus?.()
      }
    } else if (wasOpen && !drawer.open) {
      const back = returnElRef.current && document.contains(returnElRef.current)
        ? returnElRef.current
        : (drawer.returnToId ? document.getElementById(drawer.returnToId) : null)
      returnElRef.current = null
      if (back && typeof back.focus === 'function') back.focus()
    }
    prevOpenRef.current = drawer.open
  }, [drawer.open, drawer.returnToId])

  // Fokusfalle: offen ist die Akte ein Dialog, kein Regal. Ohne Falle lief
  // Tab nach dem letzten Knopf in die Seite dahinter, waehrend der Dialog
  // sichtbar blieb. Escape schliesst weiterhin zentral in App.jsx.
  useEffect(() => {
    if (!drawer.open) return undefined
    const root = drawerRef.current
    if (!root) return undefined
    const onKey = (event) => {
      if (event.key !== 'Tab') return
      const items = [...root.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
        .filter((node) => !node.disabled && node.offsetParent !== null)
      if (!items.length) {
        event.preventDefault()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      const inside = root.contains(active)
      if (!inside) {
        event.preventDefault()
        first.focus()
      } else if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [drawer.open])

  const handleClose = () => {
    if (document.activeElement && drawerRef.current?.contains(document.activeElement)) {
      document.activeElement.blur()
    }
    store.closeDrawer()
  }

  return (
    <aside
      ref={drawerRef}
      className={'drawer' + (drawer.open ? ' open' : '')}
      id="drawer"
      data-kind={drawer.open ? (drawer.kind || undefined) : undefined} data-job-id={drawer.open && drawer.kind === 'job' ? (drawer.payload?.id || undefined) : undefined}
      role={drawer.open ? 'dialog' : undefined}
      aria-modal={drawer.open ? 'true' : undefined}
      aria-hidden={drawer.open ? 'false' : 'true'}
      aria-label={drawer.title || 'Akte'}
    >
      <header>
        <h2 id="drawer-title">{drawer.title || 'Akte'}</h2>
        <button ref={closeBtnRef} className="ghost" id="drawer-close" type="button" onClick={handleClose}>esc</button>
      </header>
      <div className="body" id="drawer-body" ref={bodyRef}>
        {drawer.open && drawer.kind === 'job' && drawer.payload ? <JobDossier job={drawer.payload} store={store} /> : null}
        {drawer.open && drawer.kind === 'agent' && drawer.payload ? <AgentDossier payload={drawer.payload} jobs={jobs} store={store} /> : null}
        {drawer.open && drawer.kind === 'thread' && drawer.payload ? <ThreadDossier store={store} thread={drawer.payload} /> : null}
        {drawer.open && drawer.kind === 'history' && Array.isArray(drawer.payload) ? (
          drawer.payload.length ? (
            <div className="hist">
              {drawer.payload.map((a) => (
                <div
                  key={a.id}
                  className="hist-row"
                  data-retired={a.id}
                  role="button"
                  tabIndex={0}
                  style={{ cursor: 'pointer' }}
                  onClick={() => store.openAgentDossier(a.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      store.openAgentDossier(a.id)
                    }
                  }}
                >
                  <b>{a.role}</b>
                  <span>{a.owner}</span>
                  <span>{fmtTime(a.createdAt)} – {fmtTime(a.retiredAt)}</span>
                  <span>{a.jobs || 0} jobs</span>
                </div>
              ))}
            </div>
          ) : <div className="meta">Noch kein Agent im Ruhestand.</div>
        ) : null}
        {drawer.open && drawer.kind === 'perf' ? <PerfDossier store={store} stageBridge={stageBridge} /> : null}
        {drawer.open && drawer.kind === 'github' ? <GithubPanel store={store} /> : null}
        {drawer.open && drawer.kind === 'jobtable' ? <JobTableDossier store={store} status={status} /> : null}
      </div>
    </aside>
  )
}
