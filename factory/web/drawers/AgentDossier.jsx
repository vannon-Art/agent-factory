import React, { useState } from 'react'
import { fmtNum, fmtTime } from '/ui/format.js'
import { nameFor } from '/ui/cast.js'
import { reportStatusLabel } from '/ui/job-report.js'
import { normalizeAnimSpec } from '/ui/progression.js'
import { DossierHead, SkillAnimPreview } from './common.jsx'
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
export function AgentDossier({ payload, jobs, store }) {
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
