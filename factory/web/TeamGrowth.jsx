// Team-Wachstum aus der Gilden-Auswahl: bis zu zwoelf Modell-/Provider-
// Identitaeten, gewaehlt aus XP und internen Router-Scores. Keine erfundenen
// Mitglieder; ein Fetch-Fehler ist kein leerer Pool.
import React, { useMemo } from 'react'
import { useStoreSelector } from './useStoreSelector.js'
import { formatRisk } from './panel-logic.js'
import { assignPortraits } from '/ui/cast.js'
import { portraitArtSrc } from '/ui/agent-visuals.js'

function skillNames(entry) {
  return (entry?.skills || []).map((skill) => skill?.name).filter(Boolean).join(', ')
}

export function TeamGrowth({ store }) {
  const guild = useStoreSelector(store, (state) => state.guild)
  const loading = useStoreSelector(store, (state) => Boolean(state.guildLoading))
  const error = useStoreSelector(store, (state) => state.guildError || '')
  const team = guild?.team || []
  // Der Sitz heisst in dieser Zeile `slot` (guild/snapshot.mjs). Ohne ihn
  // sortiert `assignPortraits` wieder nach ID und der niedrigste Sitz traegt
  // ein fremdes Gesicht.
  const faces = useMemo(() => assignPortraits(team.map((member) => ({ id: member.id, role: member.role, seat: member.slot }))), [team])
  // Nur vorhandene Pool-Bilder anfordern; sonst steht der Anfangsbuchstabe.
  const faceSrc = (id) => portraitArtSrc(faces.get(id) || 'runner')
  const total = Number(guild?.pool?.total || guild?.identities?.length || 0)
  if (!guild) {
    if (!error && !loading) return null
    return (
      <details className="l4-team-growth">
        <summary>Team · {error ? 'nicht lesbar' : 'lädt …'}</summary>
        <div className="l4-tg-empty">
          {error ? `Gilde nicht lesbar: ${String(error).slice(0, 120)} ` : 'Gilde lädt …'}
          {error ? <button type="button" className="sb-guild-pin" onClick={() => store.loadGuild?.()}>Erneut laden</button> : null}
        </div>
      </details>
    )
  }
  return (
    <details className="l4-team-growth">
      <summary>
        Team · {team.length} {team.length === 1 ? 'Figur' : 'Figuren'}{total ? `, ${total} Plätze` : ''}
        <span> · Erfahrung und Wege</span>
      </summary>
      <div className="l4-tg-list">
        {team.length ? (
          <div className="l4-tg-row is-guild l4-tg-head" aria-hidden="true">
            <span>Person</span>
            <span>Lv</span>
            <span>EP</span>
            <span>Score</span>
          </div>
        ) : null}
        {team.map((member) => {
          const score = Math.round(Number(member.score || 0) * 100)
          // Risiko steht in derselben Zeile wie Rang und Score: CVaR und
          // Wilson-Untergrenze, bei zu kleiner Stichprobe der Grund statt 0.
          const risk = formatRisk(member.risk)
          const detail = [member.reason, skillNames(member) ? `Skills: ${skillNames(member)}` : '', member.latest?.status]
            .filter(Boolean).join('\n')
          return (
            <div className="l4-tg-row is-guild" key={member.id} title={detail}>
              <span className="l4-tg-name">
                {faceSrc(member.id)
                  ? <img className="l4-tg-face" src={faceSrc(member.id)} alt="" width={15} height={15} loading="lazy" decoding="async" />
                  : <span className="l4-tg-face is-glyph" aria-hidden="true">{String(member.name || '?').slice(0, 1)}</span>}
                <span className="l4-tg-id">
                  <b>{member.name}</b>
                  <small>{member.roleLabel || member.role}</small>
                  <small className="l4-tg-risk" title={risk.title}>{risk.text}</small>
                </span>
              </span>
              <span>Lv {member.level || 1}</span>
              <span>{member.xp || 0} EP</span>
              <em
                aria-label={`Gilden-Score ${score} von 100`}
                title={`Gilden-Score ${score} von 100${member.reason ? ' · ' + member.reason : ''}`}
              >
                {score}
              </em>
            </div>
          )
        })}
        {!team.length ? (
          <div className="l4-tg-empty">
            Kein Team gewählt. Unter „Modelle“ auswählen; die Gilde bildet daraus Identitäten.
          </div>
        ) : null}
      </div>
    </details>
  )
}
