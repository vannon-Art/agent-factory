import { useState } from 'react'
import {
  MISSION_GOAL_MAX,
  missionJobRefs,
  missionStageLabel,
  missionStateLabel,
} from './client/missions.mjs'

// Missionsbuehne: Startformular und ehrliche Liste aus snapshot.missions.
// Keine erfundenen XP, Prozente oder Zeitstempel; Job-Bezug kommt aus echten
// Jobs, unbekannte Verweise bleiben als unbekannt sichtbar.
export function MissionsView({ missions = [], jobs = [], onStart, busy = false, feedback = null }) {
  const [goal, setGoal] = useState('')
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
    <section className="missions">
      <form className="mission-form card" onSubmit={submit}>
        <h2>Neue Mission</h2>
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

      {shownFeedback?.kind === 'error' ? (
        <p className="mission-feedback is-error" role="alert">{shownFeedback.text}</p>
      ) : null}
      {shownFeedback?.kind === 'success' ? (
        <p className="mission-feedback is-success" role="status">{shownFeedback.text}</p>
      ) : null}

      <div className="list-head">
        <h2>Missionen</h2>
        <span className="count">{missions.length}</span>
      </div>
      {missions.length === 0 ? (
        <p className="empty">Noch keine Mission. Gib ein Ziel ein und starte die erste.</p>
      ) : (
        <ul className="card-list mission-list">
          {missions.map((mission) => {
            const stateValue = typeof mission.state === 'string' && mission.state.trim()
              ? mission.state.trim()
              : 'unbekannt'
            const stageLabel = missionStageLabel(mission)
            const stageNow = Number.isInteger(mission.stageIndex) && mission.stageIndex >= 0 && mission.stageIndex <= 6
              ? mission.stageIndex + 1
              : 0
            const refs = missionJobRefs(mission, jobs)
            return (
              <li key={mission.id} className="card mission-card" data-mission-id={mission.id}>
                <div className="mission-head">
                  <p className="mission-goal">{mission.goal || 'Ohne Ziel'}</p>
                  <span className={`badge mission-state state-${stateValue}`}>{missionStateLabel(stateValue)}</span>
                </div>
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
                  <span className="mission-progress-text">{stageLabel}</span>
                </div>
                <div className="meta">
                  <code>{mission.id}</code>
                </div>
                <div className="mission-jobs">
                  {refs.length === 0 ? (
                    <span className="muted">Kein Job verknüpft.</span>
                  ) : (
                    refs.map((ref) => (
                      <span className="job-chip" key={ref.id}>
                        <code>{ref.id}</code>
                        <small>{ref.role || 'unbekannt'} · {ref.state || 'unbekannt'}</small>
                      </span>
                    ))
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
