import { useState } from 'react'
import { CAST, ROLE_OPTIONS, figureForRole, roleName } from './cast.mjs'
import { figureImageFor, portraitForRole, propSrc } from './assetMap.mjs'
import { extraProgressRoles, figureProgressView, HONEST_PROGRESS_NOTE, questGoalLabel } from './client/honest.mjs'
import { jobSignature } from './client/live-deltas.mjs'
import { useLiveDelta } from './client/use-live-delta.mjs'
import './deck.css'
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

function figureImage(role, state = 'idle') {
  return figureImageFor(role, state) || portraitForRole(role)
}

function StateBadge({ state }) {
  const value = String(state || 'unbekannt')
  return <span className={`badge state-${value}`}>{STATE_LABEL[value] || value}</span>
}

function Initial({ role }) {
  return <span className="tile-fallback" aria-hidden="true">{(roleName(role) || '?').slice(0, 1).toUpperCase()}</span>
}

function Art({ role, state, className }) {
  const image = figureImage(role, state)
  return image ? <img className={className} src={image} alt="" width="384" height="384" loading="lazy" /> : <Initial role={role} />
}

// Beute-Bild nach Inhalt: Patch/Bericht sind Papiere, reine Dateilisten die
// Werkzeugkiste. Kein Hashen, das eine Tasse oder einen Farn auswuergt.
function relicSrcFor(item) {
  const patch = typeof item?.patch === 'string' ? item.patch.trim() : ''
  const files = Array.isArray(item?.files) ? item.files : []
  return propSrc(patch || files.length > 0 ? 'papers' : 'toolbox')
}

// Alle echten Rollen sind waehlbar: Kernfiguren mit Perspektive, danach die
// uebrigen Rollen aus ROLE_OPTIONS (z. B. das Teamlead oder der Test-Agent).
const QUEST_ROLES = Object.freeze([
  ...CAST.map((figure) => Object.freeze({ role: figure.role, label: `${figure.name} · ${figure.perspective}` })),
  ...ROLE_OPTIONS
    .filter((option) => !CAST.some((figure) => figure.role === option.role))
    .map((option) => Object.freeze({
      role: option.role,
      label: option.name === option.role ? option.role : `${option.name} · ${option.role}`,
    })),
])

export function QuestsView({ jobs, onCreate, busy }) {
  const [role, setRole] = useState(CAST[2].role)
  const [goal, setGoal] = useState('')
  const canSubmit = !busy && goal.trim().length > 0
  const preview = figureImage(role, 'active')
  const flash = useLiveDelta(jobs, jobSignature)

  function submit(event) {
    event.preventDefault()
    if (!canSubmit) return
    onCreate({ role, goal: goal.trim() })
    setGoal('')
  }

  return (
    <section className="quests deck">
      <form className="quest-form card" onSubmit={submit}>
        <h2>Neue Quest</h2>
        <div className="quest-form-row">
          {preview ? <img className="quest-figure-preview" src={preview} alt="" aria-hidden="true" /> : null}
          <label>
            <span>Figur / Rolle</span>
            <select id="quest-role" name="quest-role" value={role} onChange={(event) => setRole(event.target.value)}>
              {QUEST_ROLES.map((entry) => (
                <option key={entry.role} value={entry.role}>{entry.label}</option>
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

      <div className="deck-head">
        <h2>Quests</h2>
        <span className="count">{jobs.length}</span>
      </div>
      {jobs.length === 0 ? (
        <p className="empty">Noch keine Quest. Stelle eine Aufgabe und die Werkstatt legt los.</p>
      ) : (
        <div className="quest-grid">
          {jobs.map((job) => {
            const figure = figureForRole(job.role)
            const accent = figure ? figure.accent : '#8b93a7'
            return (
              <article key={job.id} className={`quest-tile${flash.has(job.id) ? ' is-changed' : ''}`} data-quest-id={job.id} data-state={job.state} data-changed={flash.has(job.id) ? 'true' : 'false'} style={{ '--accent': accent }}>
                <div className="quest-art">
                  <Art role={job.role} state={job.state} className="quest-art-img" />
                </div>
                <div className="quest-copy">
                  <div className="quest-head">
                    <span className="quest-role">{roleName(job.role)} <small>{job.role}</small></span>
                    <StateBadge state={job.state} />
                  </div>
                  <p className="quest-goal">{questGoalLabel(job.goal)}</p>
                  <div className="meta">
                    <code>{job.id}</code>
                    {Number.isInteger(job.exit) ? <span>Exit {job.exit}</span> : null}
                    {job.stage ? <span>Stufe {job.stage}</span> : null}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}

function latestStateFor(jobs, role) {
  const list = Array.isArray(jobs) ? jobs : []
  for (let index = list.length - 1; index >= 0; index -= 1) {
    if (list[index]?.role === role) return list[index].state || 'idle'
  }
  return 'idle'
}

export function FiguresView({ figures, jobs = [] }) {
  const extras = extraProgressRoles(figures, CAST.map((figure) => figure.role))
  return (
    <section className="figures deck">
      <p className="muted" data-testid="figure-trace-note" style={{ margin: 0, fontSize: '11px' }}>
        {HONEST_PROGRESS_NOTE}
      </p>
      <div className="figure-grid">
        {CAST.map((figure) => {
          const progress = figureProgressView(figures?.[figure.role])
          const state = latestStateFor(jobs, figure.role)
          const within = progress.xp === null ? 0 : progress.xp % 100
          return (
            <article key={figure.id} className="figure-card" style={{ '--accent': figure.accent }}>
              <div className="figure-stage">
                <Art role={figure.role} state={state} className="figure-portrait" />
                {progress.level !== null ? <span className="figure-level" title="Rollenstufe">Lv {progress.level}</span> : null}
              </div>
              <div className="figure-top">
                <div>
                  <h3>{figure.name}</h3>
                  <p className="role">{figure.perspective}</p>
                </div>
              </div>
              {progress.hasProgress ? (
                <div className="figure-xp">
                  <div className="figure-xpbar" role="progressbar" aria-label={`Erfahrung ${figure.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={within}>
                    <span style={{ width: `${within}%` }} />
                  </div>
                  <p className="figure-xp-text">{progress.xp ?? '—'} XP · {progress.skills.length} Spur{progress.skills.length === 1 ? '' : 'en'}</p>
                </div>
              ) : (
                <p className="empty small">Noch keine Spuren. Arbeit an einer Quest erzeugt echte Event-Spuren.</p>
              )}
              {progress.skills.length > 0 ? (
                <div className="figure-skills">
                  {progress.skills.map((skill) => (
                    <span className="skill-chip" key={skill.id}>
                      {skill.id}
                      <small>Lv {skill.level ?? '—'} · {skill.xp ?? '—'} XP</small>
                    </span>
                  ))}
                </div>
              ) : null}
            </article>
          )
        })}
      </div>
      {extras.length > 0 ? (
        <div className="card extras">
          <h3>Weitere Rollen mit Fortschritt</h3>
          <div className="extras-grid" style={{ marginTop: 8 }}>
            {extras.map((role) => {
              const progress = figureProgressView(figures[role])
              return (
                <div className="extra-chip" key={role}>
                  <Art role={role} state="idle" className="extra-avatar" />
                  <div className="extra-chip-copy">
                    <span>{role} · Level {progress.level ?? 'unbekannt'}</span>
                    <small>{progress.xp === null ? 'XP unbekannt' : `${progress.xp} XP`} · {progress.skills.length} Skill(s)</small>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      ) : null}
    </section>
  )
}

export function LootView({ loot, onApply, applying, feedback, applyReady = true }) {
  const items = [...(loot || [])].reverse()
  return (
    <section className="loot deck">
      <div className="deck-head">
        <h2>Beute</h2>
        <span className="count">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <p className="empty">Noch keine Lieferung. Sobald ein Lauf Dateien aendert, erscheint hier Patch und Bericht.</p>
      ) : (
        <div className="loot-grid">
          {items.map((item) => {
            const report = item.report || {}
            const tests = Array.isArray(report.tests) ? report.tests : []
            const risks = Array.isArray(report.risks) ? report.risks : []
            const nextActions = Array.isArray(report.nextActions) ? report.nextActions : []
            const relic = relicSrcFor(item)
            return (
              <article key={item.id} className="loot-card" data-loot-id={item.id}>
                <div className="relic-art" aria-hidden="true">
                  {relic ? <img src={relic} alt="" width="512" height="512" loading="lazy" /> : <span className="tile-fallback">B</span>}
                </div>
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
                  <div className="loot-chips">
                    {tests.map((entry, index) => (
                      <span key={`${entry.name || 'test'}-${index}`} className={`loot-chip test-${entry.status || 'unknown'}`}>
                        {entry.status || 'unbekannt'} · {entry.name || 'Test'}
                      </span>
                    ))}
                  </div>
                ) : null}
                {risks.length > 0 || nextActions.length > 0 ? (
                  <div className="loot-note-list">
                    {risks.map((risk, index) => <p key={`risk-${index}`} className="loot-note is-risk">{risk}</p>)}
                    {nextActions.map((action, index) => <p key={`next-${index}`} className="loot-note">{action}</p>)}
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
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
