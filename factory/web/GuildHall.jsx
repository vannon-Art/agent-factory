// Die Gilden-Halle: eigene Flaeche, nicht ein weiterer Abschnitt in der
// Sidebar. Vier Perspektiven stehen als Schattenriss an der Wand; wer zeigt
// oder waehlt, bekommt die zweite Pose und die Identitaet, die auf der Rolle
// sitzt. Alles Weitere — Pool, Zahlen, Skills — ist Zusatzinfo in der Spalte
// rechts, nicht auf der Figur.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { CORE } from '/ui/cast.js'
import { guildFigureSrc, guildPhotoSrc, hasGuildArt } from './ui/assets.js'
import { useStoreSelector } from './useStoreSelector.js'

// Alle fuenf Perspektiven stehen an der Wand. Fehlt fuer eine Figur noch das
// Motiv, zeigt die Halle einen sichtbaren Platzhalter statt eines geliehenen
// Gesichts.
const FIGURES = CORE

// Die fuenf Kernfiguren sind dauerhafte Legacy-Agenten mit eigenem
// Spezialauftrag. Sie sind nicht "leer", auch wenn kein Pool-Modell auf
// ihrer Rolle sitzt: ihr Auftrag laeuft unabhaengig vom Modell-Pool.
const LEGACY_SPECIALIZATION = Object.freeze({
  shinon: 'Orchestration · Ranking · Error-Detection',
  vannon: 'System-Maintainer · Contract · Issue-Reporting',
  lhytaria: 'Offjobs · Hintergrund-Edit',
  lillith: 'Gegenprobe · Inverse Dialoge · Ton-zu-Metrik',
  jenova: 'Skill-Fusion · Kausalitaet · Musterchecks',
})

function legacyLabel(core) {
  return LEGACY_SPECIALIZATION[core?.id] || 'Legacy-Agent'
}

function shortText(value, max = 190) {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function findLegacy(guild, core) {
  const list = Array.isArray(guild?.legacy) ? guild.legacy : []
  return list.find((member) => member.agentKey === `legacy-${core.id}`)
    || list.find((member) => member.name === core.name)
    || null
}

function Figure({ core, member, index, selected, onSelect }) {
  const empty = !member
  const art = hasGuildArt(core.id)
  return (
    <button
      type="button"
      className={'gh-fig' + (selected ? ' is-on' : '') + (empty ? ' is-empty' : '')}
      style={{ '--gh-accent': core.accent }}
      aria-pressed={selected}
      aria-label={`${core.name}, ${core.perspective}${member ? `, ${member.agentKey}` : ', kein Runtime-Agent'}`}
      onClick={() => onSelect(index)}
      onFocus={() => onSelect(index)}
      data-role={core.role}
    >
      <span className="gh-figure" aria-hidden="true">
        {art ? (
          <>
            <span
              className="gh-sil gh-pose-a"
              style={{ WebkitMaskImage: `url("${guildFigureSrc(core.id, 'a')}")`, maskImage: `url("${guildFigureSrc(core.id, 'a')}")` }}
            />
            <span
              className="gh-sil gh-pose-b"
              style={{ WebkitMaskImage: `url("${guildFigureSrc(core.id, 'b')}")`, maskImage: `url("${guildFigureSrc(core.id, 'b')}")` }}
            />
          </>
        ) : (
          <span className="gh-sil gh-sil-missing">Bild fehlt</span>
        )}
      </span>
      <span className="gh-plate">
        <b>{core.name}</b>
        <span className="gh-plate-role">{core.perspective}</span>
        <span className="gh-plate-id">
          {member ? member.agentKey : 'Kein Runtime-Agent'}
        </span>
      </span>
    </button>
  )
}

function SkillRows({ skills }) {
  const list = Array.isArray(skills) ? skills : []
  if (!list.length) return <p className="gh-note">Noch kein Skill im Pool. Arbeit fuellt ihn, nicht die Uhr.</p>
  return (
    <ul className="gh-skills">
      {list.slice(0, 8).map((skill) => (
        <li key={skill.key || skill.name} className={skill.isSecretPower ? 'is-secret' : ''}>
          <span className="gh-skill-name">{skill.name}</span>
          <span className="gh-skill-meta">
            {skill.isSecretPower ? '⚡ ' : ''}Lv {skill.level}
            {skill.domain ? ` · ${skill.domain}` : ''}
          </span>
        </li>
      ))}
    </ul>
  )
}

export function GuildHall({ store, open, onClose }) {
  const guild = useStoreSelector(store, (state) => state.guild)
  const loading = useStoreSelector(store, (state) => Boolean(state.guildLoading))
  const [selected, setSelected] = useState(0)
  const windowRef = useRef(null)
  // `onClose` ist eine neue Funktion bei jedem Render der Shell. Ohne Ref
  // haette der Effekt bei jedem Render neu geladen — ein Request-Loop.
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    if (!open) return undefined
    store.loadGuild?.()
    setSelected(0)
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        closeRef.current()
      } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
        event.preventDefault()
        setSelected((value) => (value + 1) % FIGURES.length)
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        event.preventDefault()
        setSelected((value) => (value - 1 + FIGURES.length) % FIGURES.length)
      }
    }
    document.addEventListener('keydown', onKey)
    requestAnimationFrame(() => windowRef.current?.focus?.())
    return () => document.removeEventListener('keydown', onKey)
  }, [open, store])

  const members = useMemo(
    () => FIGURES.map((core) => ({ core, member: findLegacy(guild, core) })),
    [guild],
  )
  if (!open) return null

  const active = members[selected] || members[0]
  const member = active?.member || null
  const others = (guild?.team || []).filter((entry) => entry.role !== active?.core.role).slice(0, 10)
  const poolCount = Array.isArray(guild?.identities) ? guild.identities.length : 0
  const teamSize = Number(guild?.teamSize) || 12
  const legacyCount = Array.isArray(guild?.legacy) ? guild.legacy.length : 0

  return (
    <div
      className="gh-backdrop"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <section
        className="gh-window"
        role="dialog"
        aria-modal="true"
        aria-label="Gilde"
        tabIndex={-1}
        ref={windowRef}
      >
        <header className="gh-head">
          <div className="gh-head-title">
            <span className="gh-kicker">Gilde</span>
            <b>Die fünf Perspektiven</b>
          </div>
          <span className="gh-count">
            {guild ? `Legacy ${legacyCount}/5 · Projektteam ${(guild.team || []).length}/${teamSize} · Pool ${poolCount}` : 'wird geladen'}
          </span>
          <button type="button" className="gh-close ghost" onClick={onClose} aria-label="Gilde schließen">
            schließen
          </button>
        </header>

        <div className="gh-body">
          <div className="gh-hall">
            <div className="gh-arch" aria-hidden="true" />
            <div className="gh-figures">
              {members.map(({ core, member: entry }, index) => (
                <Figure
                  key={core.id}
                  core={core}
                  member={entry}
                  index={index}
                  selected={index === selected}
                  onSelect={setSelected}
                />
              ))}
            </div>
            <div className="gh-floor" aria-hidden="true" />
            <p className="gh-hint">
              Zeigen, anklicken oder Pfeiltasten: die Figur wechselt die Pose.
              {loading ? ' Gilde wird neu geladen …' : ''}
            </p>
          </div>

          <aside className="gh-detail" aria-live="polite">
            <span className="gh-kicker">Gewählt</span>
            <div className="gh-id-head">
              {hasGuildArt(active?.core.id)
                ? <img className="gh-photo" src={guildPhotoSrc(active?.core.id)} alt="" draggable="false" />
                : <span className="gh-photo gh-photo-missing">Bild fehlt</span>}
              <div className="gh-id-copy">
                <h3>{active?.core.name}</h3>
                <p className="gh-perspective">{active?.core.perspective}</p>
              </div>
            </div>

            {member ? (
              <>
                <div className="gh-identity">
                  <b>{member.name}</b>
                  <span>{member.roleLabel || member.role}</span>
                  <span className="gh-model">{member.provider || '—'} / {member.model || 'kein Modell'}</span>
                </div>
                {member.level !== undefined ? (
                  <div className="gh-xp">
                    <div className="gh-xp-head">
                      <span>Level {member.level}</span>
                      <span>{member.xp} / {member.nextThreshold ?? '—'} EP</span>
                    </div>
                    <div className="gh-xp-bar" aria-hidden="true">
                      <i style={{ width: `${Math.max(2, Math.min(100, Number(member.progressPct) || 0))}%` }} />
                    </div>
                  </div>
                ) : null}
                <h4>Zustand</h4>
                <p className="gh-state">{shortText(member.status || member.statusState || 'ruht', 240)}</p>
                <h4>Skills</h4>
                <SkillRows skills={member.skills} />
                <h4>Belege</h4>
                <dl className="gh-stats">
                  <div><dt>Aufträge</dt><dd>{member.stats?.jobs ?? member.jobs ?? 0}</dd></div>
                  <div><dt>sauber</dt><dd>{member.stats ? member.stats.completed : 'nicht erfasst'}</dd></div>
                  <div><dt>gescheitert</dt><dd>{member.stats ? member.stats.failed : 'nicht erfasst'}</dd></div>
                  <div><dt>Identität</dt><dd>{member.agentKey || member.id}</dd></div>
                </dl>
              </>
            ) : (
              <p className="gh-note">
                Kein Runtime-Agent. Diese Figur hat noch keine Zeile in der Agentenregistrierung.
                {` ${legacyLabel(active?.core)}`} ist der vorgesehene Systemauftrag, nicht der Nachweis,
                dass er schon laeuft.
              </p>
            )}

            {others.length ? (
              <>
                <h4>Projektteam</h4>
                <ul className="gh-others">
                  {others.map((entry) => (
                    <li key={entry.id}>
                      <b>{entry.name}</b>
                      <span>{entry.roleLabel || entry.role} · Lv {entry.level}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </aside>
        </div>
      </section>
    </div>
  )
}
