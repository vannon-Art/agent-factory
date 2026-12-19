import { useState } from 'react'
import { CAST, figureForRole, roleName } from './cast.mjs'
import { figureImageFor, portraitForRole } from './assetMap.mjs'
import { extraProgressRoles, figureProgressView, HONEST_PROGRESS_NOTE, questGoalLabel } from './client/honest.mjs'
export { HubView } from './HubView.jsx'

const STATE_LABEL = {
  queued: 'wartet',
  running: 'laeuft',
  waiting: 'wartet auf Eingang',
  blocked: 'blockiert',
  failed: 'gescheitert',
  complete: 'fertig',
  complete_with_warnings: 'fertig mit Hinweis',
  partial: 'teilweise',
}

function figureImage(role) {
  return portraitForRole(role) || figureImageFor(role, 'idle')
}

function StateBadge({ state }) {
  const value = String(state || 'unbekannt')
  return <span className={`badge state-${value}`}>{STATE_LABEL[value] || value}</span>
}

export function QuestsView({ jobs, onCreate, busy }) {
  const [role, setRole] = useState(CAST[2].role)
  const [goal, setGoal] = useState('')
  const canSubmit = !busy && goal.trim().length > 0

  function submit(event) {
    event.preventDefault()
    if (!canSubmit) return
    onCreate({ role, goal: goal.trim() })
    setGoal('')
  }

  return (
    <section className="quests">
      <form className="quest-form card" onSubmit={submit}>
        <h2>Neue Quest</h2>
        <div className="form-row">
          <label>
            <span>Figur / Rolle</span>
            <select id="quest-role" name="quest-role" value={role} onChange={(event) => setRole(event.target.value)}>
              {CAST.map((figure) => (
                <option key={figure.role} value={figure.role}>
                  {figure.name} · {figure.role}
                </option>
              ))}
            </select>
          </label>
          <label className="grow">
            <span>Auftrag</span>
            <textarea
              id="quest-goal" name="quest-goal"
              value={goal}
              rows={2}
              placeholder="Was soll die Figur im Workspace tun?"
              onChange={(event) => setGoal(event.target.value)}
            />
          </label>
          <button type="submit" className="primary" disabled={!canSubmit}>
            {busy ? 'Sendet …' : 'Quest ausrufen'}
          </button>
        </div>
      </form>

      <div className="list-head">
        <h2>Quests</h2>
        <span className="count">{jobs.length}</span>
      </div>
      {jobs.length === 0 ? (
        <p className="empty">Noch keine Quest. Stelle eine Aufgabe und die Werkstatt legt los.</p>
      ) : (
        <ul className="card-list">
          {jobs.map((job) => {
            const figure = figureForRole(job.role)
            const accent = figure ? figure.accent : '#8b93a7'
            const image = figureImage(job.role)
            return (
              <li key={job.id} className="card quest-card" style={{ '--accent': accent }}>
                <div className="quest-head">
                  <span className="figure-chip" style={{ '--accent': accent }}>
                    {image
                      ? <img className="orb figure-avatar" src={image} alt="" loading="lazy" style={{ width: 24, height: 24, objectFit: 'cover' }} />
                      : <span className="orb" aria-hidden="true" />}
                    {roleName(job.role)}
                    <small>{job.role}</small>
                  </span>
                  <StateBadge state={job.state} />
                </div>
                <p className="quest-goal">{questGoalLabel(job.goal)}</p>
                <div className="meta">
                  <code>{job.id}</code>
                  {Number.isInteger(job.exit) ? <span>Exit {job.exit}</span> : null}
                  {job.stage ? <span>Stufe {job.stage}</span> : null}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function FiguresView({ figures }) {
  const extras = extraProgressRoles(figures, CAST.map((figure) => figure.role))

  return (
    <section className="figures">
      <p className="muted" data-testid="figure-trace-note" style={{ margin: '0 0 10px', fontSize: '12px' }}>
        {HONEST_PROGRESS_NOTE}
      </p>
      <div className="figure-grid">
        {CAST.map((figure) => {
          const progress = figureProgressView(figures?.[figure.role])
          const image = figureImage(figure.role)
          return (
            <article key={figure.id} className="card figure-card" style={{ '--accent': figure.accent }}>
              <div className="figure-top">
                {image
                  ? <img className="orb big figure-avatar" src={image} alt="" loading="lazy" style={{ objectFit: 'cover' }} />
                  : <span className="orb big" aria-hidden="true" />}
                <div>
                  <h3>{figure.name}</h3>
                  <p className="role">{figure.role} · {figure.perspective}</p>
                </div>
              </div>
              <div className="stats">
                {progress.hasProgress ? (
                  <>
                    {progress.level !== null ? <span className="stat"><strong>Level {progress.level}</strong></span> : null}
                    {progress.xp !== null ? <span className="stat">{progress.xp} XP</span> : null}
                    <span className="stat">Spuren</span>
                  </>
                ) : (
                  <span className="stat">Noch keine Spuren</span>
                )}
              </div>
              {progress.skills.length === 0 ? (
                <p className="empty small">
                  {progress.hasProgress
                    ? 'Noch keine Skill-Spuren.'
                    : 'Noch keine Spuren. Arbeit an einer Quest erzeugt echte Event-Spuren.'}
                </p>
              ) : (
                <ul className="skills">
                  {progress.skills.map((skill) => (
                    <li key={skill.id}>
                      <span>{skill.id}</span>
                      <span className="skill-meta">Lv {skill.level ?? '—'} · {skill.xp ?? '—'} XP</span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          )
        })}
      </div>
      {extras.length > 0 ? (
        <div className="card extras">
          <h3>Weitere Rollen mit Fortschritt</h3>
          <ul className="skills">
            {extras.map((role) => {
              const progress = figureProgressView(figures[role])
              return (
                <li key={role}>
                  <span>{role} · Level {progress.level ?? '—'}</span>
                  <span className="skill-meta">{progress.xp ?? '—'} XP · {progress.skills.length} Skill(s)</span>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </section>
  )
}

export function LootView({ loot, onApply, applying, feedback, applyReady = true }) {
  const items = [...(loot || [])].reverse()
  return (
    <section className="loot">
      <div className="list-head">
        <h2>Beute</h2>
        <span className="count">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <p className="empty">Noch keine Lieferung. Sobald ein Lauf Dateien aendert, erscheint hier Patch und Bericht.</p>
      ) : (
        <ul className="card-list">
          {items.map((item) => {
            const report = item.report || {}
            const tests = Array.isArray(report.tests) ? report.tests : []
            const risks = Array.isArray(report.risks) ? report.risks : []
            const nextActions = Array.isArray(report.nextActions) ? report.nextActions : []
            return (
              <li key={item.id} className="card loot-card">
                <div className="loot-head">
                  <div>
                    <code>{item.id}</code>
                    {item.jobId ? <span className="muted"> · Quest {item.jobId}</span> : null}
                  </div>
                  <StateBadge state={item.status} />
                </div>
                {item.summary ? <p className="loot-summary">{item.summary}</p> : null}
                {Array.isArray(item.files) && item.files.length > 0 ? (
                  <div className="files">
                    {item.files.map((file) => <code key={file}>{file}</code>)}
                  </div>
                ) : null}
                {tests.length > 0 ? (
                  <div className="loot-report">
                    <h4>Belege</h4>
                    <ul className="report-tests">
                      {tests.map((entry, index) => (
                        <li key={`${entry.name || 'test'}-${index}`}>
                          <span className={`badge test-${entry.status || 'unknown'}`}>{entry.status || 'unbekannt'}</span>
                          <span>{entry.name || 'Test'}</span>
                          {entry.evidence ? <span className="muted"> · {entry.evidence}</span> : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {risks.length > 0 ? (
                  <div className="loot-report">
                    <h4>Risiken</h4>
                    <ul>
                      {risks.map((risk, index) => <li key={index}>{risk}</li>)}
                    </ul>
                  </div>
                ) : null}
                {nextActions.length > 0 ? (
                  <div className="loot-report">
                    <h4>Naechste Schritte</h4>
                    <ul>
                      {nextActions.map((action, index) => <li key={index}>{action}</li>)}
                    </ul>
                  </div>
                ) : null}
                {item.patch ? (
                  <details>
                    <summary>Patch ansehen</summary>
                    <pre>{item.patch}</pre>
                  </details>
                ) : null}
                <div className="loot-actions">
                  <button
                    type="button"
                    className="primary"
                    disabled={item.applied || applyReady === false || applying === item.id}
                    title={!item.applied && applyReady === false ? 'Anwendungsziel fehlt oder ist nicht bereit.' : undefined}
                    onClick={() => onApply(item.id)}
                  >
                    {item.applied ? 'Angewendet' : applyReady === false ? 'Ziel fehlt' : applying === item.id ? 'Wendet an …' : 'Anwenden'}
                  </button>
                  {item.applied && (item.appliedTo || item.appliedAt) ? (
                    <span className="muted applied-meta">
                      {[item.appliedTo ? `Ziel: ${item.appliedTo}` : '', item.appliedAt || ''].filter(Boolean).join(' · ')}
                    </span>
                  ) : null}
                  {feedback?.[item.id] ? <span className="feedback">{feedback[item.id]}</span> : null}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
