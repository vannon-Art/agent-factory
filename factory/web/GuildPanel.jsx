// Gilden-Panel in der Sidebar: aktives Team plus der komplette Pool.
// Die Daten kommen ausschliesslich aus /api/guild und /api/relation; die
// Sidebar erfindet weder Mitglieder noch Level. Handwahl ist ein Pin pro
// Rolle, kein zweiter Auswahlzustand im Client.
import React, { useEffect, useMemo } from 'react'
import { useStoreSelector } from './useStoreSelector.js'
import { assignPortraits } from '/ui/cast.js'
import { portraitArtSrc } from '/ui/agent-visuals.js'

function shortLine(value, max = 78) {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function skillNames(entry) {
  return (entry?.skills || []).map((skill) => skill?.name).filter(Boolean).join(', ')
}

function RelationBadges({ store, actorId }) {
  const relation = useStoreSelector(store, (state) => state.relationByActor?.[actorId] || null)
  const loading = useStoreSelector(store, (state) => Boolean(state.relationLoading?.[actorId]))
  const error = useStoreSelector(store, (state) => state.relationError?.[actorId] || '')

  useEffect(() => {
    if (actorId) store.loadRelation?.(actorId)
  }, [actorId, store])

  if (error) return <small className="sb-guild-relation is-bad">Fokus nicht lesbar</small>
  if (!relation) return loading ? <small className="sb-guild-relation">Fokus lädt…</small> : null
  const state = relation.state
  if (!state) return null
  // Ein Satz statt Kennzahlenkolonne: der Fokus auf zehn Stufen, Marker nur
  // wenn es welche gibt, Rivale mit Bilanz. "Marker 0" ist keine Aussage.
  const parts = [`Fokus ${Math.round(Number(state.focus || 0) * 10)}/10`]
  if (Number(state.markers || 0) > 0) parts.push(`${Number(state.markers)} Marker`)
  const rival = relation.rivalry
  if (rival) parts.push(`Rivale ${rival.rivalName} ${rival.wins}:${rival.losses}`)
  return (
    <small
      className="sb-guild-relation"
      title={[
        `Schwelle ${Math.round(Number(state.threshold || 0) * 100)}%`,
        rival ? `Rivalität: ${rival.rounds} Runden, ${rival.wins} Siege, ${rival.losses} Niederlagen` : '',
      ].filter(Boolean).join('\n')}
    >
      {parts.join(' · ')}
    </small>
  )
}

function PinButton({ store, entry, pinnedId, saving }) {
  const isPinned = pinnedId === entry.id
  const busy = saving === entry.role
  return (
    <button
      type="button"
      className={'sb-guild-pin' + (isPinned ? ' is-pinned' : '')}
      aria-pressed={isPinned}
      disabled={busy}
      title={isPinned
        ? `Rolle ${entry.role} wieder der Automatik überlassen`
        : `Rolle ${entry.role} auf ${entry.name} pinnen`}
      onClick={(event) => {
        event.stopPropagation()
        store.setGuildPin?.({ role: entry.role, identityId: isPinned ? null : entry.id })
      }}
    >
      {busy ? '…' : isPinned ? 'Auto' : 'Pin'}
    </button>
  )
}

export function GuildPanel({ store }) {
  const guild = useStoreSelector(store, (state) => state.guild)
  const loading = useStoreSelector(store, (state) => Boolean(state.guildLoading))
  const error = useStoreSelector(store, (state) => state.guildError || '')
  const saving = useStoreSelector(store, (state) => state.guildSaving || null)
  const pool = guild?.identities || []
  const team = guild?.team || []
  const pins = guild?.selection?.pins || {}
  const teamSize = Number(guild?.teamSize) || 12
  // Jede Identitaet bekommt ein eigenes Gesicht; die Zuweisung laeuft ueber
  // den ganzen Pool und ist bei gleicher Liste stabil.
  const faces = useMemo(() => assignPortraits(pool.map((entry) => ({ id: entry.id, role: entry.role, seat: entry.seat }))), [pool])
  // Nur vorhandene Pool-Bilder anfordern; sonst steht der Anfangsbuchstabe.
  const faceSrc = (id) => portraitArtSrc(faces.get(id) || 'runner')
  // Fokus nur fuer das sichtbare Team und die aktiven Pins laden, nicht fuer
  // alle 30 Pool-Zeilen. Das sind hoechstens 12 Requests.
  const watchIds = useMemo(() => {
    const ids = new Set(team.map((member) => member.id))
    for (const id of Object.values(pins)) if (id) ids.add(id)
    return [...ids].slice(0, 12)
  }, [team, pins])
  const header = (
    <div className="sb-head">
      <span>GILDE</span>
      <span className="sb-guild-count">
        {guild ? `Pool ${pool.length} · Team ${team.length}/${teamSize}` : (error ? 'nicht lesbar' : 'wird geladen')}
      </span>
    </div>
  )

  if (error) {
    return (
      <div className="sb-section sb-guild">
        {header}
        <p className="sb-guild-empty">
          Gilde nicht lesbar: {shortLine(error, 120)}{' '}
          <button type="button" className="sb-guild-pin" onClick={() => store.loadGuild?.()}>Erneut laden</button>
        </p>
      </div>
    )
  }

  if (!guild || (loading && !pool.length)) {
    return (
      <div className="sb-section sb-guild">
        {header}
        <p className="sb-guild-empty">Gilde lädt …</p>
      </div>
    )
  }

  if (!pool.length) {
    return (
      <div className="sb-section sb-guild">
        {header}
        <p className="sb-guild-empty">
          Kein Modell im Pool. Unter „Modelle“ auswählen, dann bekommt jedes Modell/Provider-Paar seine Identität.
        </p>
      </div>
    )
  }

  return (
    <div className="sb-section sb-guild">
      {header}
      <div className="sb-guild-team" aria-label="Gilden-Team">
        {team.map((member) => {
          const pinnedId = pins[member.role] || null
          return (
            <div
              className={'sb-guild-member' + (pinnedId === member.id ? ' is-pinned' : '')}
              key={member.id}
              title={[
                `${member.name} · ${member.roleLabel || member.role}`,
                `XP ${member.xp} · Level ${member.level}`,
                `Router ${member.router?.valid || 0}/${member.router?.attempts || 0}`,
                skillNames(member) ? `Skills: ${skillNames(member)}` : '',
                member.latest?.status || member.idle || '',
              ].filter(Boolean).join('\n')}
            >
              <span className="sb-guild-face">{faceSrc(member.id) ? <img src={faceSrc(member.id)} alt="" width={17} height={17} loading="lazy" decoding="async" /> : <span aria-hidden="true">{String(member.name || '?').slice(0, 1)}</span>}</span>
              <span className="sb-guild-copy">
                <b>{member.name}</b>
                <small>{shortLine(member.roleLabel || member.role, 22)} · Lv {member.level}</small>
              </span>
              <span className="sb-guild-actions">
                <span className="sb-guild-xp">{member.xp} EP</span>
                <PinButton store={store} entry={member} pinnedId={pinnedId} saving={saving} />
              </span>
              <RelationBadges store={store} actorId={member.id} />
            </div>
          )
        })}
        {!team.length ? <p className="sb-guild-empty">Noch keine Team-Slots. Der Pool wächst, sobald Modelle ausgewählt sind.</p> : null}
      </div>
      <details className="sb-guild-pool">
        <summary>Pool · {pool.length}</summary>
        <div className="sb-guild-list">
          {pool.map((entry) => {
            const pinnedId = pins[entry.role] || null
            const otherPinned = pinnedId && pinnedId !== entry.id
              ? pool.find((candidate) => candidate.id === pinnedId)?.name || 'andere Persona'
              : ''
            return (
              <div
                className={'sb-guild-row' + (entry.team ? ' is-team' : '') + (pinnedId === entry.id ? ' is-pinned' : '')}
                key={entry.id}
                title={[
                  `${entry.provider}/${entry.model}`,
                  `Rolle ${entry.roleLabel || entry.role} · Ton ${entry.toneLabel || entry.tone}`,
                  `XP ${entry.xp} · Router ${entry.router?.valid || 0}/${entry.router?.attempts || 0}`,
                  `${entry.stats?.completed || 0} sauber · ${entry.stats?.jobs || 0} Aufträge`,
                  otherPinned ? `Rolle ${entry.role} ist auf ${otherPinned} gepinnt` : '',
                  skillNames(entry) ? `Skills: ${skillNames(entry)}` : '',
                  entry.latest?.stage || entry.stage || '',
                ].filter(Boolean).join('\n')}
              >
                <span className="sb-guild-face">{faceSrc(entry.id) ? <img src={faceSrc(entry.id)} alt="" width={17} height={17} loading="lazy" decoding="async" /> : <span aria-hidden="true">{String(entry.name || '?').slice(0, 1)}</span>}</span>
                <span className="sb-guild-copy">
                  <b>{entry.name}</b>
                  <small>{shortLine((entry.roleLabel || entry.role) + ' · ' + entry.provider + ' / ' + entry.model, 34)}</small>
                </span>
                <span className="sb-guild-actions">
                  <span className="sb-guild-state">{entry.team ? 'Team' : `Lv ${entry.level}`}</span>
                  <PinButton store={store} entry={entry} pinnedId={pinnedId} saving={saving} />
                </span>
                {watchIds.includes(entry.id) ? <RelationBadges store={store} actorId={entry.id} /> : null}
              </div>
            )
          })}
        </div>
      </details>
    </div>
  )
}
