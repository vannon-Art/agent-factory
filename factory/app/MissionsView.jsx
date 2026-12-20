import { useState } from 'react'
import { missionSignature } from './client/live-deltas.mjs'
import { useLiveDelta } from './client/use-live-delta.mjs'
import {
  MISSION_GOAL_MAX,
  MISSION_STAGES,
  missionJobRefs,
  missionStageLabel,
  missionStateLabel,
} from './client/missions.mjs'
import { figureImageFor, portraitForRole, roomSrc } from './assetMap.mjs'
import { roleName } from './cast.mjs'
import { storyStageLabel, storyStateLabel } from './client/game-story.mjs'

// Missionsbuehne: Startformular und visuelle Etappenbretter aus snapshot.missions.
// Keine erfundenen XP, Prozente oder Zeitstempel; Job-Bezug kommt aus echten
// Jobs, unbekannte Verweise bleiben als unbekannt sichtbar.
const STAGE_SHORT = Object.freeze({
  plan: 'Plan',
  'plan-review': 'Planpruefung',
  implement: 'Umsetzung',
  'adversarial-review': 'Gegenprobe',
  harden: 'Haertung',
  'final-gate': 'Abnahme',
  push: 'Auslieferung',
})
const MISSION_ROOM_BY_STATE = Object.freeze({
  active: 'dusk', done: 'midday', failed: 'storm', blocked: 'night',
})

function jobImage(role) {
  return figureImageFor(role, 'idle') || portraitForRole(role)
}

function MissionTrack({ stageIndex, state }) {
  return (
    <div className="mission-track" aria-hidden="true">
      {MISSION_STAGES.map((stage, index) => {
        const done = Number.isInteger(stageIndex) && index < stageIndex
        const current = Number.isInteger(stageIndex) && index === stageIndex
        const failed = current && (state === 'failed' || state === 'blocked')
        const cls = failed ? 'is-failed' : done ? 'is-done' : current ? 'is-current' : 'is-open'
        return (
          <span key={stage} className={`mission-step ${cls}`}>
            <span className="mission-step-dot" />
            {STAGE_SHORT[stage] || stage}
          </span>
        )
      })}
    </div>
  )
}

export function MissionsView({ missions = [], jobs = [], onStart, busy = false, feedback = null }) {
  const [goal, setGoal] = useState('')
  const flash = useLiveDelta(missions, missionSignature)
  const [sending, setSending] = useState(false)
  const [localError, setLocalError] = useState('')
  const isBusy = Boolean(busy) || sending
  const trimmedLength = goal.trim().length
  const overLimit = trimmedLength > MISSION_GOAL_MAX
  const shownFeedback = localError ? { kind: 'error', text: localError } : feedback

  async function submit(event) {
    event.preventDefault()
    if (isBusy) return
    setSending(true)
    setLocalError('')
    try {
      const result = await onStart(goal)
      if (result?.ok) setGoal('')
    } catch {
      setLocalError('Mission konnte nicht angelegt werden: unerwarteter Fehler.')
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="missions deck">
      <details className="mission-form card" data-testid="mission-form-details">
        <summary>Neue Mission</summary>
        <form onSubmit={submit}>
        <div className="form-row">
          <label className="grow">
            <span>Missionsziel</span>
            <textarea
              id="mission-goal" name="mission-goal"
              value={goal}
              rows={3}
              placeholder="Was soll die Mission erreichen?"
              onChange={(event) => setGoal(event.target.value)}
            />
          </label>
          <button type="submit" className="primary" disabled={isBusy}>
            {isBusy ? 'Startet …' : 'Mission starten'}
          </button>
        </div>
        <div className={`char-count${overLimit ? ' is-over' : ''}`}>
          {trimmedLength}/{MISSION_GOAL_MAX}
        </div>
        </form>
      </details>

      {shownFeedback?.kind === 'error' ? (
        <p className="mission-feedback is-error" role="alert">{shownFeedback.text}</p>
      ) : null}
      {shownFeedback?.kind === 'success' ? (
        <p className="mission-feedback is-success" role="status">{shownFeedback.text}</p>
      ) : null}

      <div className="deck-head">
        <h2>Missionen</h2>
        <span className="count">{missions.length}</span>
      </div>
      {missions.length === 0 ? (
        <p className="empty">Noch keine Mission. Gib ein Ziel ein und starte die erste.</p>
      ) : (
        <div className="mission-deck">
          {missions.map((mission) => {
            const stateValue = typeof mission.state === 'string' && mission.state.trim()
              ? mission.state.trim()
              : 'unbekannt'
            const stageLabel = storyStageLabel(mission.stage, mission.stageIndex) || missionStageLabel(mission)
            const stageNow = Number.isInteger(mission.stageIndex) && mission.stageIndex >= 0 && mission.stageIndex <= 6
              ? mission.stageIndex + 1
              : 0
            const refs = missionJobRefs(mission, jobs)
            const room = MISSION_ROOM_BY_STATE[stateValue] || 'morning'
            return (
              <article key={mission.id} className={`mission-board${flash.has(mission.id) ? ' is-changed' : ''}`} data-mission-id={mission.id} data-changed={flash.has(mission.id) ? 'true' : 'false'}>
                <img className="mission-room" src={roomSrc(room)} alt="" aria-hidden="true" width="1060" height="560" loading="lazy" />
                <div className="mission-board-head">
                  <p className="mission-goal" title={mission.goal || 'Ohne Ziel'}>{mission.goal || 'Ohne Ziel'}</p>
                  <span className={`badge mission-state state-${stateValue}`}>{missionStateLabel(stateValue)}</span>
                </div>
                <MissionTrack stageIndex={mission.stageIndex} state={stateValue} />
                <div className="mission-progress">
                  <div
                    className="mission-progress-bar"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={7}
                    aria-valuenow={stageNow}
                    aria-label={stageLabel}
                  >
                    <div className="mission-progress-fill" style={{ width: `${(stageNow / 7) * 100}%` }} />
                  </div>
                  <span className="mission-progress-text">{stageNow > 0 ? `${stageNow}/7 · ` : ''}{STAGE_SHORT[mission.stage] || 'unbekannt'} <code>{mission.id}</code></span>
                </div>
                <div className="mission-jobs">
                  {refs.length === 0 ? (
                    <span className="muted">Kein Job verknuepft.</span>
                  ) : (
                    refs.map((ref) => {
                      const image = ref.role ? jobImage(ref.role) : null
                      return (
                        <span className="job-pin" key={ref.id}>
                          {image ? <img src={image} alt="" width="20" height="20" loading="lazy" /> : null}
                          <strong>{ref.role ? roleName(ref.role) : 'unbekannt'}</strong>
                          <code>{ref.id}</code>
                          <span>{ref.state ? storyStateLabel(ref.state) : 'unbekannt'}</span>
                        </span>
                      )
                    })
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
