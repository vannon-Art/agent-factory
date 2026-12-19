import { useCallback, useEffect, useRef, useState } from 'react'
import { CAST, roleName } from './cast.mjs'
import { figureImageFor, portraitForRole } from './assetMap.mjs'
import {
  hubError, hubFigureCards, hubKindLabel, hubLevelTitle, hubUpgradeProgress, normalizeHub,
} from './client/hub.mjs'
import './hub.css'

// Hub: Gilde aus echten Factory-Daten. XP, Stufe, Beute und Figuren stammen
// aus Store und Laufzeit; Freischaltungen wirken ab dem naechsten Lauf.
function figureImage(role) {
  return portraitForRole(role) || figureImageFor(role, 'idle')
}

function lootLabel(item) {
  const text = item?.goal || item?.summary || item?.title || item?.id
  return typeof text === 'string' && text.trim() ? text.trim() : 'Beute'
}

export function HubView({ api, workspaceId, figures, loot = [], onOpenTab }) {
  const [hub, setHub] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [feedback, setFeedback] = useState(null)
  const guard = useRef(0)

  const load = useCallback(async () => {
    const requestId = guard.current + 1
    guard.current = requestId
    setLoading(true); setError(''); setFeedback(null)
    if (!api || typeof api.getHub !== 'function') {
      setError('Hub-API ist in dieser Oberflaeche nicht eingebunden.'); setLoading(false); return
    }
    try {
      const out = await api.getHub(workspaceId)
      if (guard.current !== requestId) return
      setHub(normalizeHub(out)); setLoading(false)
    } catch (err) {
      if (guard.current !== requestId) return
      setError(hubError(err)); setLoading(false)
    }
  }, [api, workspaceId])

  useEffect(() => {
    load()
    return () => { guard.current += 1 }
  }, [load])

  async function unlock(upgradeId) {
    if (busy) return
    if (!api || typeof api.unlockHubUpgrade !== 'function') {
      setFeedback({ kind: 'error', text: 'Hub-API ist in dieser Oberflaeche nicht eingebunden.' }); return
    }
    setBusy(upgradeId); setFeedback(null)
    try {
      const out = await api.unlockHubUpgrade({ upgradeId, workspace: workspaceId })
      const next = normalizeHub(out)
      setHub(next)
      const title = next.upgrades.find((entry) => entry.id === upgradeId)?.title || upgradeId
      setFeedback({ kind: 'success', text: `Freigeschaltet: ${title}. Wirkt ab dem naechsten Lauf.` })
    } catch (err) {
      setFeedback({ kind: 'error', text: hubError(err) })
    } finally { setBusy('') }
  }

  const current = hub || normalizeHub(null)
  const cards = hubFigureCards(hub ? current.figures : (figures || {}), CAST)
  const lootItems = Array.isArray(loot) ? loot : []
  const learningCount = current.stats.promptBlocks + current.stats.skillBlocks + current.stats.intents
  const levelInfo = hubLevelTitle(current.level)

  return (
    <section className="hub-view" data-testid="hub-view" aria-label="Abenteurer-Hub">
      <header className="hub-head">
        <p className="hub-eyebrow">Gilde · echte Fortschrittsdaten</p>
        <h2>Abenteurer-Hub</h2>
        <p className="hub-lead">
          Arbeitsergebnisse werden zu Erfahrung, Learnings zu Schmiedeplaenen. Jede Freischaltung ist ein
          echter Baustein der Factory und wirkt ab dem naechsten Lauf.
        </p>
      </header>

      {error ? (
        <div className="hub-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={load}>Erneut laden</button>
        </div>
      ) : null}
      {loading && !hub ? <p className="hub-note" role="status">Laedt Gildenstand …</p> : null}

      {hub ? (
        <>
          <section className="hub-banner" aria-label="Stufe und Erfahrung">
            <div className="hub-emblem" aria-hidden="true">
              <span>Stufe</span><strong>{current.level}</strong>
            </div>
            <div className="hub-banner-body">
              <h3>{levelInfo}</h3>
              <div className="hub-xpbar" role="progressbar" aria-label="Erfahrung" aria-valuemin={0} aria-valuemax={100} aria-valuenow={current.progress}>
                <span style={{ width: `${current.progress}%` }} />
              </div>
              <p className="hub-xp-text">
                {current.xp} XP
                {current.nextLevelXp !== null
                  ? ` · naechste Stufe bei ${current.nextLevelXp} XP`
                  : ' · hoechste Stufe erreicht'}
              </p>
            </div>
          </section>

          <section className="hub-stats" aria-label="Gildendaten">
            <div className="hub-stat"><strong>{current.stats.completedJobs}</strong><span>Abgeschlossene Quests</span></div>
            <div className="hub-stat"><strong>{current.stats.deliveries}</strong><span>Beute-Lieferungen</span></div>
            <div className="hub-stat"><strong>{current.stats.appliedDeliveries}</strong><span>Angewendet</span></div>
            <div className="hub-stat"><strong>{learningCount}</strong><span>Lernbausteine</span></div>
            <div className="hub-stat"><strong>{current.stats.evolutionRuns}</strong><span>Routine-Laeufe</span></div>
          </section>

          <section className="hub-section" aria-label="Schmiedeplaene">
            <div className="hub-section-head">
              <h3>Schmiedeplaene</h3>
              <p>Voraussetzungen kommen aus echten Laeufen. Freischalten legt die Verbesserung sofort an.</p>
            </div>
            {feedback ? (
              <p className={feedback.kind === 'error' ? 'hub-feedback is-error' : 'hub-feedback is-success'}
                data-testid="hub-feedback" role={feedback.kind === 'error' ? 'alert' : 'status'}>
                {feedback.text}
              </p>
            ) : null}
            <ul className="hub-upgrades">
              {current.upgrades.map((upgrade) => {
                const progress = hubUpgradeProgress(upgrade)
                const state = upgrade.unlocked ? 'is-unlocked' : (upgrade.eligible ? 'is-ready' : 'is-locked')
                const stateLabel = upgrade.unlocked ? 'Freigeschaltet' : (upgrade.eligible ? 'Bereit' : 'Gesperrt')
                const disabled = Boolean(busy) || upgrade.unlocked || !upgrade.eligible
                return (
                  <li key={upgrade.id} className={`hub-upgrade ${state}`} data-testid={`hub-upgrade-${upgrade.id}`}>
                    <div className="hub-upgrade-head">
                      <span className="hub-kind">{hubKindLabel(upgrade.kind)}</span>
                      <span className={`hub-state ${state}`}>{stateLabel}</span>
                    </div>
                    <h4>{upgrade.title}</h4>
                    <p className="hub-lore">{upgrade.lore}</p>
                    <p className="hub-effect">{upgrade.effect}</p>
                    <div className="hub-req">
                      <span>{upgrade.requirementLabel}: {progress.label}</span>
                      <div className="hub-reqbar" aria-hidden="true"><span style={{ width: `${progress.percent}%` }} /></div>
                    </div>
                    <button type="button" className="primary hub-unlock" disabled={disabled}
                      data-testid={`hub-unlock-${upgrade.id}`} onClick={() => unlock(upgrade.id)}>
                      {upgrade.unlocked ? 'Freigeschaltet' : busy === upgrade.id ? 'Schmiedet …' : upgrade.eligible ? 'Freischalten' : 'Gesperrt'}
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>

          <section className="hub-section" aria-label="Gildenhalle">
            <div className="hub-section-head">
              <h3>Gildenhalle</h3>
              <p>Figuren mit echten Rollen-Spuren aus abgeschlossenen Laeufen. Ohne Spur bleibt der Platz leer.</p>
            </div>
            <ul className="hub-figures">
              {cards.map((card) => (
                <li key={card.id} className="hub-figure" data-testid={`hub-figure-${card.role}`}>
                  <img className="hub-figure-img" src={figureImage(card.role)} alt="" width="52" height="52" loading="lazy" />
                  <div>
                    <h4>{card.name || roleName(card.role)}</h4>
                    <p className="hub-figure-role">{card.perspective || 'Weitere Rolle'} · {card.role}</p>
                    {card.progress.hasProgress ? (
                      <p className="hub-figure-progress">
                        Stufe {card.progress.level ?? '—'} · {card.progress.xp ?? 0} XP
                        {card.progress.skills.length ? ` · ${card.progress.skills.map((skill) => skill.id).join(', ')}` : ''}
                      </p>
                    ) : <p className="hub-figure-progress muted">Noch keine Spuren.</p>}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="hub-section hub-paths" aria-label="Beute und Wege">
            <div>
              <h3>Beute &amp; Wege</h3>
              <p>Alle Bereiche der Factory an einem Ort: {current.stats.deliveries} Lieferungen, davon {current.stats.appliedDeliveries} angewendet.</p>
              {lootItems.length ? (
                <ul className="hub-loot">
                  {lootItems.slice(-3).reverse().map((item, index) => (
                    <li key={item?.id || index}>
                      <span>{lootLabel(item)}</span>
                      <em>{item?.applied ? 'angewendet' : 'offen'}</em>
                    </li>
                  ))}
                </ul>
              ) : <p className="muted">Noch keine Beute im Rucksack.</p>}
            </div>
            <div className="hub-actions">
              <button type="button" onClick={() => onOpenTab?.('quests')}>Neue Quest</button>
              <button type="button" onClick={() => onOpenTab?.('beute')}>Zur Beute</button>
              <button type="button" onClick={() => onOpenTab?.('figures')}>Zu den Figuren</button>
              <button type="button" onClick={() => onOpenTab?.('evolution')}>Zur Evolution</button>
            </div>
          </section>
        </>
      ) : null}
    </section>
  )
}
