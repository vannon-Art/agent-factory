import React, { useEffect, useMemo, useState } from 'react'
import { shallowEqual } from '/ui/store-selectors.js'
import { narrateActivityPulse } from '/ui/domain.js'
import { identity } from '/ui/characters.js'
import { shortTask } from '/ui/graph-geometry.js'
import { phaseOfJob } from '/ui/l4-phases.js'
import { buildScene } from '/ui/l4-scene.js'
import { HEALTH_STATES } from '/ui/swarm-health.js'
import { deriveSwarmProgress } from '/ui/progression.js'
import { useStoreSelector } from './useStoreSelector.js'
import { BuehnenText } from './BuehnenText.jsx'
import { GuildHall } from './GuildHall.jsx'
import { Letters } from './Letters.jsx'
import { TeamGrowth } from './TeamGrowth.jsx'

function LegendCounters({ store }) {
  const board = useStoreSelector(store, (s) => s.status?.board || {})
  const delivered = board.delivered || 0
  const fetched = board.fetched || 0
  const seen = board.seen || 0
  const done = board.done || 0
  // Vier Nullen in einer Zeile sind keine Aussage. Ohne Meldung steht ein Satz;
  // mit Meldung bleibt die Staffel sichtbar, weil sie dann etwas erzaehlt.
  if (!delivered && !fetched && !seen && !done) {
    return (
      <div className="legend" aria-label="Zustände der Zustellung">
        <span><i className="open" />Noch keine Meldung unterwegs</span>
      </div>
    )
  }
  return (
    <div className="legend" aria-label="Zustände der Zustellung">
      {delivered ? <span><i className="open" />zugestellt <b id="lg-delivered">{delivered}</b></span> : null}
      {fetched ? <span><i className="fetched" />abgerufen <b id="lg-fetched">{fetched}</b></span> : null}
      {seen ? <span><i className="seen" />gelesen <b id="lg-seen">{seen}</b></span> : null}
      {done ? <span><i className="done" />geantwortet <b id="lg-done">{done}</b></span> : null}
    </div>
  )
}

function LiveActivityChip({ store }) {
  const { jobs, runningJobs, recentEvents } = useStoreSelector(store, (s) => ({
    jobs: s.status?.jobs || [],
    runningJobs: s.status?.runningJobs || [],
    recentEvents: s.recentEvents || [],
  }))

  const activeJob = runningJobs.length
    ? jobs.find((j) => j.id === runningJobs[0].id) || runningJobs[0]
    : jobs.find((j) => j.state === 'running' || j.state === 'waiting') || null

  const latestEvent = recentEvents.length ? recentEvents[recentEvents.length - 1] : null
  const recentCompleted = !activeJob ? jobs.find((j) => j.state === 'complete' || j.state === 'failed') : null

  const isRunning = Boolean(activeJob)
  const actorRole = activeJob?.role || latestEvent?.role || recentCompleted?.role || ''
  const actor = actorRole ? identity(actorRole) : null
  const evType = String(latestEvent?.type || '')
  const phase = activeJob ? phaseOfJob(activeJob) : null
  const pulse = narrateActivityPulse({
    activeJob,
    latestEvent,
    recentCompleted,
    actorName: actor?.name || actorRole,
    phaseLabel: phase?.label || '',
    taskShort: shortTask((activeJob || recentCompleted)?.task, 34),
    nowMs: Date.now(),
  })
  const tagText = pulse.tagText
  const tagTone = evType.startsWith('routing.') ? ' is-warn' : isRunning ? ' is-live' : ''
  const summary = pulse.summary

  const handleOpen = () => {
    if (activeJob?.id) {
      store.openJobDossier(activeJob.id).catch(() => {})
    } else if (recentCompleted?.id) {
      store.openJobDossier(recentCompleted.id).catch(() => {})
    } else {
      store.setMonitorTab('trace')
    }
  }

  return (
    <button
      type="button"
      className={'live-activity-card' + (isRunning ? ' is-live' : '')}
      onClick={handleOpen}
      title={summary}
    >
      <span className="la-orb" aria-hidden="true" />
      <span className="la-copy">
        <span className="la-kicker">
          Live-Aktivität
          <span className={'la-pill' + tagTone}>{tagText}</span>
        </span>
        <span className="la-text">{summary}</span>
      </span>
      <span className="la-bars" aria-hidden="true">
        <i /><i /><i /><i />
      </span>
    </button>
  )
}

function SwarmHealthCard({ store }) {
  const { status, routing, board, connection, healthFilter } = useStoreSelector(
    store,
    (s) => ({
      status: s.status,
      routing: s.routing,
      board: s.board,
      connection: s.connection,
      healthFilter: s.healthFilter,
    }),
    shallowEqual,
  )

  const scene = buildScene(status || { jobs: [], agents: [] }, routing || { keys: [] }, board || { threads: [] }, { connection })
  const health = scene.swarmHealth

  return (
    <div className="swarm-health-card" id="swarm-health-hud" data-overall={health.overall} aria-label="Team-Status">
      <div className="sh-head">
        <span className={'sh-orb sh-' + health.overall} aria-hidden="true" />
        <span className="sh-title">Team-Status</span>
        <span className={'sh-overall sh-' + health.overall}>{health.overallLabel}</span>
        {healthFilter ? (
          <button
            type="button"
            className="sh-filter-reset"
            onClick={() => store.setHealthFilter(healthFilter)}
            title="Hervorhebung zurücksetzen"
          >
            Alle
          </button>
        ) : null}
        <span className="sh-score">{health.score}%</span>
      </div>
      <div className="sh-states" role="group" aria-label="Zustände der Gefährten">
        {HEALTH_STATES.map((st) => {
          const count = health.counts[st.id] || 0
          const active = healthFilter === st.id
          return (
            <button
              key={st.id}
              type="button"
              className={'sh-chip sh-state-' + st.id + (active ? ' is-on' : '') + (count === 0 ? ' is-empty' : '')}
              aria-pressed={active}
              onClick={() => store.setHealthFilter(st.id)}
              title={`${st.label}: ${count} Gefährte${count === 1 ? '' : 'n'} (Klick zum Hervorheben)`}
            >
              <span className={'sh-pulse-dot sh-state-' + st.id} aria-hidden="true" />
              <span className="sh-chip-label">{st.label}</span>
              <b className="sh-chip-count">{count}</b>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function SwarmSkillHud({ store }) {
  const { progression, teamSlots } = useStoreSelector(
    store,
    (s) => ({ progression: s.progression, teamSlots: s.teamSlots }),
    shallowEqual,
  )
  const sp = deriveSwarmProgress(progression, teamSlots)
  // Nur bekannte Kalibrierungen bekommen ein Etikett. Gemessen (12.12.2026):
  // `deriveSwarmProgress` setzt ausschliesslich `calibrated_baseline` oder
  // `default_baseline` (`factory/lib/progression/rules.mjs:44`,
  // `factory/ui/progression.js:183`), der Zweig "unbekannt" lief nie. Er bleibt
  // als Schutz stehen, sagt aber die Wahrheit: keine Angabe, keine Eichung.
  const basis = {
    calibrated_baseline: { label: 'Basis: Geeicht', title: 'Geeichte Baseline aktiv' },
    default_baseline: { label: 'Basis: lokal', title: 'Lokale Baseline aktiv' },
  }[sp.calibrationBasis] || { label: 'Basis: ohne Angabe', title: 'Keine Basis gemeldet' }
  const basisLabel = basis.label

  return (
    <div
      className="stage-skill-hud"
      id="swarm-skill-hud"
      title={`Schwellen: ${(sp.thresholds || []).join(' / ')} · ${basis.title}`}
    >
      <span className="baseline-pill">{basisLabel}</span>
      <span>Talente <b>{sp.skillsCount}</b></span>
      <span>⚡ Meisterkräfte <b>{sp.secretPowers}</b></span>
      {sp.xpPenalties > 0 || sp.redemptionBonuses > 0 ? (
        <span>
          {sp.xpPenalties > 0 ? <>−EP <b>{sp.xpPenalties}</b></> : null}
          {sp.xpPenalties > 0 && sp.redemptionBonuses > 0 ? ' · ' : null}
          {sp.redemptionBonuses > 0 ? <>+Bonus <b>{sp.redemptionBonuses}</b></> : null}
        </span>
      ) : null}
      {sp.fusionReadyAgents > 0 ? (
        <span className="is-fuse-hot">⚡ <b>{sp.fusionReadyAgents}</b> verschmelzbar</span>
      ) : null}
    </div>
  )
}

function StageViewSwitch({ store, stages, stageView }) {
  return (
    <div className="stage-view-switch" role="tablist" aria-label="Bühnenansicht">
      {stages.map((stage) => (
        <button
          key={stage.id}
          type="button"
          id={'stage-view-' + stage.id}
          role="tab"
          aria-selected={stageView === stage.id}
          className={'stage-view-btn' + (stageView === stage.id ? ' on' : '')}
          onClick={() => store.setStageView?.(stage.id)}
        >
          {stage.label}
        </button>
      ))}
    </div>
  )
}

// Der Rahmen der Buehne. Welche Ansicht darin laeuft, steht in der Registry
// (`ui/panels.jsx`); hier bleibt nur Kopf, Rahmen, HUD und Buehnen-Text.
export function StageIsland({ store, stageBridge, stages = [], focus = false, onToggleFocus }) {
  const stageView = useStoreSelector(store, (s) => s.stageView || 'swarm')
  // Die Gilden-Halle ist ein eigenes Fenster: die Buehne bleibt das Bild,
  // die Figuren bekommen Platz, wenn man sie wirklich ansehen will.
  const [guildOpen, setGuildOpen] = useState(false)
  // Scheduler-Schritte sind Darstellung, kein Store-Zustand. Die Buehne
  // bekommt die letzten 16 und entscheidet selbst, was sie zeigt.
  const [schedulerSteps, setSchedulerSteps] = useState([])
  useEffect(() => {
    const onStep = (event) => {
      if (!event?.detail) return
      setSchedulerSteps((previous) => [...previous.slice(-15), event.detail])
    }
    window.addEventListener('factory:stage-step', onStep)
    return () => window.removeEventListener('factory:stage-step', onStep)
  }, [])
  const active = useMemo(
    () => stages.find((stage) => stage.id === stageView) || stages[0] || null,
    [stages, stageView],
  )

  useEffect(() => {
    if (stageView !== 'swarm') stageBridge?.setPointerTarget?.(null)
  }, [stageView, stageBridge])

  return (
    <section className={'panel net' + (stageView === 'bureau' ? ' is-bureau' : '')} id="p-net">
      <div className="phead stage-hud">
        <div className="stage-hud-left">
          <div className="stage-title-pill">
            <span className="stage-title-dot" aria-hidden="true" />
            <h2>{active?.label === 'Routing' ? 'Routing' : 'Bühne'}</h2>
          </div>
          <StageViewSwitch store={store} stages={stages} stageView={stageView} />
        </div>
        {stageView === 'swarm' ? <LegendCounters store={store} /> : null}
        <div className="stage-hud-right">
          <div className="pact">
            <button
              className="ghost"
              id="guild-open"
              type="button"
              title="Gilden-Halle: fünf Perspektiven; fehlende Motive sind als Platzhalter markiert"
              onClick={() => setGuildOpen(true)}
            >
              Halle
            </button>
            <button
              className={'ghost focus-toggle' + (focus ? ' on' : '')}
              id="focus-toggle"
              type="button"
              aria-pressed={focus}
              title="Fokus: nur die Bühne, Register und Monitor treten zurück (F)"
              onClick={onToggleFocus}
            >
              Fokus
            </button>
            <button
              className="ghost"
              id="config"
              type="button"
              title="Modelle: Provider, Modelle und Schlüssel konfigurieren"
              onClick={() => store.openConfigDossier(null, 'config').catch((err) => store.showToast('Modelle nicht lesbar: ' + err.message))}
            >
              Modelle
            </button>
            <button
              className="ghost"
              id="hist"
              type="button"
              title="Verlauf: Chronik der Läufe"
              onClick={() => store.openHistoryDossier('hist').catch((err) => store.showToast('Verlauf nicht lesbar: ' + err.message))}
            >
              Verlauf
            </button>
            <button
              className="ghost"
              id="perf-open"
              type="button"
              title="Leistung und Qualitätsstufen"
              onClick={() => store.openPerfDossier('perf-open')}
            >
              Leistung
            </button>
            {/* Der Idle-Dialog war ein Knopf ohne Stil mitten in der Buehne:
                sichtbar nur im DOM, verdeckt von der Raumgrafik. Jetzt steht
                er dort, wo man ihn liest, und tut dasselbe. */}
            <button
              className="ghost"
              id="idle-dialog-open"
              type="button"
              title="Eine Figur ansprechen: sie antwortet aus ihrer Rolle"
              onClick={() => store.triggerIdleDialog()}
            >
              Plaudern
            </button>
          </div>
          <span className="hint"><span id="net-hint">bereit</span></span>
        </div>
      </div>
      <div className="netwrap">
        {active ? active.mount({ store, stageBridge, schedulerSteps }) : null}
        {/* Gilde-Text und Briefe gehoeren zur Schwarm-Buehne. Das Bueropanorama
            hat seine eigene Chore und soll nicht von der alten Blase bedeckt
            werden. */}
        {stageView === 'swarm' ? <Letters store={store} /> : null}
        {stageView === 'swarm' ? <BuehnenText store={store} /> : null}
      </div>
      {stageView === 'swarm' ? (
        <div className="stage-bottom-hud">
          <div className="stage-bottom-meta">
            <LiveActivityChip store={store} />
            <SwarmSkillHud store={store} />
          </div>
          <SwarmHealthCard store={store} />
          <TeamGrowth store={store} />
        </div>
      ) : null}
      <GuildHall store={store} open={guildOpen} onClose={() => setGuildOpen(false)} />
    </section>
  )
}
