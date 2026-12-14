import React, { useMemo } from 'react'
import { portraitSrc, accentFor, nameFor } from '/ui/cast.js'
import { jobGroup } from './api.js'

// Figuren und Gilde: Level, Erfahrung und Faehigkeiten aus echten Daten.
// Kein Wert wird erfunden; fehlt einer, steht "unbekannt" da.
function poolsOf(progression) {
  const roles = progression?.roles
  const rows = []
  if (roles && typeof roles === 'object') {
    for (const [key, value] of Object.entries(roles)) {
      rows.push({ key, role: value?.role || key, xp: value?.xp, level: value?.level, next: value?.nextThreshold, pool: value?.skillPool || null })
    }
  }
  return rows
}

function SkillChips({ pool }) {
  const skills = Array.isArray(pool?.skills) ? pool.skills : []
  if (!skills.length) return <p className="n-empty">Noch keine Fähigkeit. Sie entsteht aus echter Arbeit.</p>
  return (
    <div className="n-skills">
      {skills.map((skill) => (
        <span key={skill.id || skill.skillKey || skill.name} className="n-skill">
          {skill.icon ? skill.icon + ' ' : ''}{skill.name} · Lv.{skill.level ?? 'unbekannt'}
        </span>
      ))}
    </div>
  )
}

function FigCard({ row, job }) {
  const level = row.level ?? null
  const xp = row.xp ?? null
  const next = row.next ?? null
  const pct = level !== null && next !== null && next > 0 ? Math.min(100, Math.round((xp / next) * 100)) : null
  const state = job ? jobGroup(job.state) : 'idle'
  const word = state === 'laeuft' ? 'arbeitet' : state === 'wartet' ? 'wartet' : state === 'fertig' ? 'fertig' : 'ruht'
  return (
    <li className="n-figcard" style={{ '--fig-accent': accentFor(row.role) }}>
      <img src={portraitSrc(row.role)} alt="" width={54} height={54} loading="lazy" decoding="async" />
      <div>
        <b>{nameFor(row.role)}</b>
        <div className="n-figrole">{row.role} · {word}</div>
        <div className="n-xp">
          <div className="n-xp-bar" role="img" aria-label={level === null ? 'Erfahrung unbekannt' : 'Erfahrung ' + xp + ' von ' + next}>
            <i style={{ width: (pct ?? 0) + '%' }} />
          </div>
          <div className="n-xp-line">
            <span>{level === null ? 'Level unbekannt' : 'Level ' + level}</span>
            <span>{xp === null || next === null ? 'Erfahrung unbekannt' : xp + ' / ' + next + ' XP'}</span>
          </div>
        </div>
        <SkillChips pool={row.pool} />
        {job ? <p>{String(job.task || 'Auftragstext fehlt').slice(0, 120)}</p> : null}
      </div>
    </li>
  )
}

export function Figures({ status, progression }) {
  const rows = useMemo(() => poolsOf(progression), [progression])
  const jobs = Array.isArray(status?.jobs) ? status.jobs : []
  const activeRole = (role) => jobs.find((job) => job.role === role && jobGroup(job.state) !== 'fertig' && jobGroup(job.state) !== 'fehler')
  // Gilden: die Gruppierung kommt aus den gemeldeten Teams der Agenten.
  const teams = useMemo(() => {
    const map = new Map()
    for (const agent of status?.agents || []) {
      const team = agent.team || 'ohne Team'
      if (!map.has(team)) map.set(team, [])
      map.get(team).push(agent.role)
    }
    return [...map.entries()]
  }, [status])

  return (
    <div className="n-view">
      <section className="n-card">
        <h2>Figuren <small>{rows.length ? rows.length + ' mit Fortschritt' : 'kein Fortschritt gemeldet'}</small></h2>
        {rows.length
          ? <ul className="n-cards">{rows.map((row) => <FigCard key={row.key} row={row} job={activeRole(row.role)} />)}</ul>
          : <p className="n-empty">Die Runtime meldet noch keinen Fortschritt. Er entsteht aus abgeschlossenen Aufträgen.</p>}
      </section>

      <section className="n-card">
        <h2>Gilde <small>{teams.length ? teams.length + ' Teams' : 'kein Team gemeldet'}</small></h2>
        {teams.length ? (
          <ul className="n-threads">
            {teams.map(([team, roles]) => (
              <li key={team}>
                <b>{team}</b>
                <small>{roles.length} Rollen</small>
                <div className="n-skills">{roles.map((role) => <span key={role} className="n-skill">{nameFor(role)}</span>)}</div>
              </li>
            ))}
          </ul>
        ) : <p className="n-empty">Keine Teamzuordnung in den Daten.</p>}
      </section>
    </div>
  )
}
