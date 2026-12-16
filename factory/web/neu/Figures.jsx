import React, { useMemo } from 'react'
import { portraitSrc, accentFor, nameFor, canonicalRole } from '/ui/cast.js'
import { jobGroup } from './api.js'

// Figuren und Gilde: Level, Erfahrung und Faehigkeiten aus echten Daten.
// Jede Figur ist ein Knopf und oeffnet dieselbe Charakter-Karte wie der
// Graph. Eine Person erscheint genau einmal, auch wenn die Runtime Rollen-
// und Legacy-Zeilen meldet (`legacy-shinon` = Shinon).
const STATE_WORD = { laeuft: 'arbeitet', wartet: 'wartet', blockiert: 'blockiert', fehler: 'Fehler', fertig: 'fertig', sonstig: 'unbekannt', idle: 'ruht' }

function poolsOf(progression) {
  const roles = progression?.roles
  const rows = []
  const seen = new Set()
  if (roles && typeof roles === 'object') {
    for (const [key, value] of Object.entries(roles)) {
      const role = value?.role || key
      const person = nameFor(role)
      if (seen.has(person)) continue
      seen.add(person)
      rows.push({ key, role, xp: value?.xp, level: value?.level, next: value?.nextThreshold, pool: value?.skillPool || null })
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
          {!skill.effect && !skill.description && !skill.summary ? ' · wirkungslos' : ''}
        </span>
      ))}
    </div>
  )
}

function FigCard({ row, job, onOpenAgent }) {
  const level = row.level ?? null
  const xp = row.xp ?? null
  const next = row.next ?? null
  const pct = level !== null && next !== null && next > 0 && xp !== null ? Math.min(100, Math.round((xp / next) * 100)) : null
  const group = job ? jobGroup(job.state) : 'idle'
  const word = STATE_WORD[group] || 'unbekannt'
  const name = nameFor(row.role)
  return (
    <li>
      <button
        type="button"
        className="n-figcard"
        style={{ '--fig-accent': accentFor(row.role) }}
        onClick={() => onOpenAgent?.(row.role)}
        aria-label={name + ' öffnen: Charakter-Karte, Lore, Bilder und Direkt-Chat. Zustand ' + word}
      >
        <img src={portraitSrc(row.role)} alt="" width={54} height={54} loading="lazy" decoding="async" />
        <div>
          <b>{name}</b>
          <div className="n-figrole">{row.role} · {word} · Karte öffnen</div>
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
          {job ? <p>{(() => { const t = String(job.task || 'Auftragstext fehlt'); return t.length > 120 ? t.slice(0, 120).trimEnd() + '…' : t })()}</p> : null}
        </div>
      </button>
    </li>
  )
}

export function Figures({ status, progression, agents, onOpenAgent }) {
  const rows = useMemo(() => poolsOf(progression), [progression])
  const jobs = Array.isArray(status?.jobs) ? status.jobs : []
  const activeRole = (role) => jobs.find((job) => canonicalRole(job.role) === canonicalRole(role) && jobGroup(job.state) !== 'fertig' && jobGroup(job.state) !== 'fehler')
  // Teams aus den gemeldeten Agenten, je Person einmal (Legacy-Aliase sind
  // dieselbe Figur). Quelle ist /api/status; /api/agents ist der Rückfall.
  const source = (status?.agents || []).length ? status.agents : (Array.isArray(agents?.agents) ? agents.agents : Array.isArray(agents) ? agents : [])
  const teams = useMemo(() => {
    const map = new Map()
    const seen = new Set()
    for (const agent of source) {
      const person = nameFor(agent.role)
      if (seen.has(person)) continue
      seen.add(person)
      const team = agent.team || 'ohne Team'
      if (!map.has(team)) map.set(team, [])
      map.get(team).push({ role: agent.role, name: person })
    }
    return [...map.entries()]
  }, [status])

  return (
    <div className="n-view">
      <section className="n-card">
        <h2>Figuren <small>{rows.length ? rows.length + ' mit Fortschritt' : 'kein Fortschritt gemeldet'}</small></h2>
        {rows.length
          ? <ul className="n-cards">{rows.map((row) => <FigCard key={row.key} row={row} job={activeRole(row.role)} onOpenAgent={onOpenAgent} />)}</ul>
          : <p className="n-empty">Die Runtime meldet noch keinen Fortschritt. Er entsteht aus abgeschlossenen Aufträgen.</p>}
      </section>

      <section className="n-card">
        <h2>Gilde <small>{teams.length ? teams.length + ' Teams' : 'kein Team gemeldet'}</small></h2>
        {teams.length ? (
          <ul className="n-threads">
            {teams.map(([team, members]) => (
              <li key={team}>
                <b>{team}</b>
                <small>{members.length} Figuren</small>
                <div className="n-skills">
                  {members.map((member) => (
                    <button
                      key={member.role}
                      type="button"
                      className="n-member-chip"
                      onClick={() => onOpenAgent?.(member.role)}
                      aria-label={member.name + ' öffnen, Charakter-Karte'}
                    >{member.name}</button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="n-empty">Keine Teamzuordnung in den Daten.</p>}
      </section>
    </div>
  )
}
