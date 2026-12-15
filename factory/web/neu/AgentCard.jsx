import React, { useEffect, useMemo, useRef, useState } from 'react'
import { buildAgentCard, readHistory, writeHistory } from './agent-card-model.mjs'
import { req, shortTime } from './api.js'
import { canonicalRole } from '/ui/cast.js'

// Eine Wahrheit je Figur: dieselbe Karte oeffnet aus Graph, Legende und
// Figuren-Szene. Werte stehen oben und getrennt von der Lore; was die Runtime
// nicht meldet, steht als "unbekannt" da. Schreiben geht nur ueber einen echten
// Auftrag, sonst nennt die Karte den Grund statt die Nachricht zu schlucken.
function Gallery({ tiles }) {
  const [index, setIndex] = useState(0)
  const [broken, setBroken] = useState({})
  const swipe = useRef(null)
  const tile = tiles[index]
  const step = (delta) => setIndex((value) => (value + delta + tiles.length) % tiles.length)
  // Bilder vorladen, damit das Wechseln nicht ruckelt. Fehlt eins, bleibt
  // der Platzhalter; ein kaputtes Bild wird nie als Figur gezeigt.
  useEffect(() => {
    for (const entry of tiles) {
      if (!entry.src) continue
      const image = new Image()
      image.decoding = 'async'
      image.src = entry.src
    }
  }, [tiles])
  const onDown = (event) => { swipe.current = { x: event.clientX, y: event.clientY } }
  const onUp = (event) => {
    const start = swipe.current
    swipe.current = null
    if (!start) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (Math.abs(dx) < 36 || Math.abs(dx) < Math.abs(dy)) return
    step(dx < 0 ? 1 : -1)
  }
  return (
    <section className="n-card-gallery" aria-label="Bilder der Figur">
      <div className="n-shot" onPointerDown={onDown} onPointerUp={onUp}>
        {tile.src && !broken[tile.key]
          ? <img key={tile.key} src={tile.src} alt={tile.caption} loading="lazy" decoding="async" onError={() => setBroken((prev) => ({ ...prev, [tile.key]: true }))} />
          : (
            <div className="n-shot-missing" role="img" aria-label={tile.situation + ': kein Bild im Store'}>
              <span className="n-shot-mark" aria-hidden="true">◍</span>
              <b>{tile.situation}</b>
              <p>{tile.missing || tile.caption}</p>
            </div>
          )}
        <span className="n-shot-tag">{tile.situation}</span>
      </div>
      <div className="n-shot-bar">
        <button type="button" className="n-ghost n-shot-step" onClick={() => step(-1)} aria-label="Vorheriges Bild">‹</button>
        <span className="n-shot-note">{tile.caption}</span>
        <button type="button" className="n-ghost n-shot-step" onClick={() => step(1)} aria-label="Nächstes Bild">›</button>
      </div>
      <div className="n-shot-dots" role="tablist" aria-label="Bild wählen">
        {tiles.map((entry, position) => (
          <button
            key={entry.key}
            type="button"
            role="tab"
            aria-selected={position === index}
            className={'n-dot' + (position === index ? ' is-on' : '')}
            onClick={() => setIndex(position)}
          >{entry.situation}</button>
        ))}
      </div>
    </section>
  )
}

export function AgentCard({ role, jobs, progression, agents, onClose, onMessage, onPrefill, onSent, onOpenAgent }) {
  const card = useMemo(() => buildAgentCard({ role, jobs, progression, agents }), [role, jobs, progression, agents])
  const storage = typeof window !== 'undefined' ? window.localStorage : null
  const [history, setHistory] = useState(() => readHistory(storage, role))
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const [techOpen, setTechOpen] = useState(false)
  const [tab, setTab] = useState('details')
  const [relation, setRelation] = useState(null)
  const [activations, setActivations] = useState(null)
  const closeRef = useRef(null)
  const boxRef = useRef(null)

  // Wechselt die Figur, gilt ihr eigener Verlauf (eine Wahrheit je Figur).
  useEffect(() => { setHistory(readHistory(storage, role)); setTab('details') }, [role]) // eslint-disable-line react-hooks/exhaustive-deps

  // Belegte Beziehungen dieser Instanz (/api/relation, read-only). Ein
  // fehlender Vertrag oder eine leere Antwort bleibt sichtbar leer —
  // die Karte erfindet keine Rivalität und keinen Fokus.
  useEffect(() => {
    let alive = true
    const actorId = card.provider.agentId || card.canonicalRole
    req('/api/relation?actorId=' + encodeURIComponent(actorId))
      .then((data) => { if (alive) setRelation(data) })
      .catch(() => { if (alive) setRelation(null) })
    return () => { alive = false }
  }, [card.provider.agentId, card.canonicalRole])

  // Zuletzt gemeldete Skill-Aktivierungen dieser Rolle (Runtime-Telemetrie
  // /api/skills/activations, serverseitig begrenzte Liste). Die Karte zeigt
  // die Persona, ihre kanonische Rolle bündelt die Instanzen — die
  // Telemetrie trägt die Rolle am Eintrag, danach wird gefiltert; leer
  // bleibt leer und wird als Rollen-Sicht gekennzeichnet.
  useEffect(() => {
    let alive = true
    req('/api/skills/activations')
      .then((data) => {
        if (!alive) return
        const rows = Array.isArray(data?.activations) ? data.activations : []
        setActivations(rows.filter((row) => canonicalRole(row.role) === card.canonicalRole))
      })
      .catch(() => { if (alive) setActivations([]) })
    return () => { alive = false }
  }, [card.canonicalRole])

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (event) => { if (event.key === 'Escape') { event.preventDefault(); onClose() } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const store = (rows) => {
    setHistory(rows)
    writeHistory(typeof window !== 'undefined' ? window.localStorage : null, role, rows)
  }

  const send = async (value) => {
    const body = String(value || '').trim()
    if (!body || sending || !card.canWrite) return
    const row = { id: 'm-' + Date.now(), at: new Date().toISOString(), text: body, status: 'sending', jobId: card.job?.id || null }
    store([...history, row])
    setText('')
    setError(null)
    setSending(true)
    try {
      await onMessage(card.job.id, body)
      store([...readHistory(window.localStorage, role).filter((entry) => entry.id !== row.id), { ...row, status: 'sent' }])
      // Derselbe Verlauf wie im Haupteingang: die Zeile erscheint dort mit
      // Adressat, sobald die Runtime die Nachricht angenommen hat.
      onSent?.(role, body)
    } catch (failure) {
      store([...readHistory(window.localStorage, role).filter((entry) => entry.id !== row.id), { ...row, status: 'failed', error: failure.message }])
      setError('Nicht zugestellt: ' + failure.message)
    }
    setSending(false)
  }

  const retry = (row) => send(row.text)

  return (
    <div className="n-card-veil" role="presentation" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="n-agentcard" role="dialog" aria-modal="true" aria-label={'Charakter-Karte ' + card.name} ref={boxRef} style={{ '--fig-accent': card.accent }}>
        <header className="n-card-head">
          <img className="n-card-face" src={card.gallery[0].src} alt="" width={64} height={64} />
          <div>
            <h2>{card.name}</h2>
            <p className="n-card-role">{card.role}{card.guild ? ' · ' + card.guild : ' · Gilde unbekannt'}</p>
            <p className={'n-state-chip s-' + card.state.group}><span aria-hidden="true">{card.state.symbol}</span> {card.state.word}</p>
          </div>
          <button type="button" className="n-ghost n-card-close" onClick={onClose} ref={closeRef} aria-label="Karte schließen">Schließen</button>
        </header>

        {/* Inspector-Tabs (Büro 2.0): dieselbe Karte, fünf Sichten auf dieselbe
            Instanz. Der Schreibbereich unten bleibt in jedem Tab erreichbar;
            Werte kommen nur aus dem Modell (Runtime), nie aus der Karte selbst. */}
        <nav className="n-card-tabs" role="tablist" aria-label="Kartenansichten">
          {[['details', 'Details'], ['skills', 'Skills'], ['beziehungen', 'Beziehungen'], ['verlauf', 'Verlauf'], ['evidenz', 'Evidenz']].map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={'n-card-tab' + (tab === id ? ' is-on' : '')}
              onClick={() => setTab(id)}
            >{label}</button>
          ))}
        </nav>

        {tab === 'details' ? (
          <>
        <dl className="n-card-tech" aria-label="Instanz">
          <div><dt>Persona-ID</dt><dd>{card.personaId}</dd></div>
          <div><dt>Runtime-Agent-ID</dt><dd>{card.provider.agentId || 'unbekannt'}</dd></div>
          <div><dt>Owner</dt><dd>{card.relations.owner || 'unbekannt'}</dd></div>
          <div><dt>Bilanz</dt><dd>{card.stats ? (card.stats.cleanJobs ?? 'unbekannt') + ' sauber · ' + (card.stats.failedExperiences ?? 'unbekannt') + ' Fehlversuche · ' + (card.stats.delegations ?? 'unbekannt') + ' Delegationen' : 'unbekannt'}</dd></div>
        </dl>
        {/* Charakterbogen: Ganzkörper oder Silhouette, Antrieb, Bogen, Zitate.
            Die Silhouette blendet in die Figur über; danach steht sie ruhig. */}
        <section className="n-card-self" aria-label="Charakterbogen">
          <figure className="n-card-full">
            {card.fullBody
              ? <img src={card.fullBody} alt={'Ganzkörper von ' + card.name} loading="lazy" decoding="async" />
              : (
                <div className="n-card-silhouette" role="img" aria-label={'Silhouette von ' + card.name + ': kein Ganzkörperbild im Store'}>
                  <img src={card.gallery[0].src} alt="" aria-hidden="true" />
                  <b>{card.name}</b>
                  <small>Kein Cutout im Store. Hier steht keine geliehene Figur.</small>
                </div>
              )}
            <span className="n-card-reveal" aria-hidden="true" />
            <figcaption>{card.fullBody ? 'Ganzkörper aus dem Store · Zustand ' + card.state.word : 'Silhouette, weil der Store kein Cutout hat'}</figcaption>
          </figure>
          <div className="n-card-arc">
            <h3>Antrieb <small>Erzähltext, kein Messwert</small></h3>
            <p className="n-card-motive">{card.story.motive}</p>
            <ol className="n-card-beats">
              {card.story.arc.map((beat) => (
                <li key={beat.phase}><b>{beat.phase}</b><p>{beat.text}</p></li>
              ))}
            </ol>
            {card.story.quotes.length ? (
              <blockquote className="n-card-quotes">
                {card.story.quotes.map((quote) => <p key={quote}>„{quote}“</p>)}
                <cite>— {card.name}, Charakterbogen</cite>
              </blockquote>
            ) : null}
          </div>
        </section>

        <Gallery tiles={card.gallery} />

        <section className="n-card-stats" aria-label="Fortschritt">
          <div className="n-card-xp">
            <div className="n-xp-bar" role="img" aria-label={card.progress === null ? 'Erfahrung unbekannt' : 'Erfahrung ' + card.xp + ' von ' + card.next}>
              <i style={{ width: (card.progress ?? 0) + '%' }} />
            </div>
            <div className="n-xp-line">
              <span>{card.level === null ? 'Level unbekannt' : 'Level ' + card.level}</span>
              <span>{card.xp === null || card.next === null ? 'Erfahrung unbekannt' : card.xp + ' / ' + card.next + ' XP'}</span>
            </div>
            {card.level === null ? <p className="n-card-note">Die Runtime meldet für diese Rolle noch keinen Fortschritt.</p> : null}
          </div>
          <div className="n-card-job">
            <b>Auftrag</b>
            {card.job
              ? <p>{card.job.task || 'Auftragstext fehlt'} <small>· {card.job.id}</small></p>
              : <p className="n-card-note">Kein Auftrag gemeldet. Die Figur ruht, nicht „bereit“.</p>}
          </div>
        </section>

        <section className="n-card-lore" aria-label="Lore">
          <h3>Lore <small>Erzähltext, keine Messwerte</small></h3>
          <p>{card.lore.join(' ')}</p>
        </section>
          </>
        ) : null}

        {tab === 'skills' ? (
        <section className="n-card-skills" aria-label="Fähigkeiten">
          <h3>Fähigkeiten <small>{card.skills.length ? card.skills.length + ' gemeldet' : 'keine gemeldet'}{card.specialization ? ' · Pool: ' + card.specialization : ''}</small></h3>
          {card.skills.length ? (
            <ul className="n-skill-list">
              {card.skills.map((skill) => (
                <li key={skill.id}>
                  <b>{skill.name}</b>
                  <span>{skill.level === null ? 'Stufe unbekannt' : 'Stufe ' + skill.level}</span>
                  <span>{skill.specialization || card.specialization || 'Spezialisierung unbekannt'}</span>
                  <p>{skill.effect || 'Wirkung nicht gemeldet — als wirkungslos gekennzeichnet, bis die Runtime sie belegt.'}</p>
                  {(skill.xp !== null || skill.activations !== null || skill.quality !== null) ? (
                    <small>{[skill.xp !== null ? skill.xp + ' XP' : null, skill.activations !== null ? skill.activations + ' Aktivierungen' : null, skill.quality !== null ? 'Ø-Qualität ' + skill.quality.toFixed(2) : null].filter(Boolean).join(' · ')}</small>
                  ) : null}
                  {skill.progressPct !== null ? (
                    <span className="n-skill-prog" role="progressbar" aria-valuenow={Math.round(skill.progressPct)} aria-valuemin={0} aria-valuemax={100} aria-label={'Fortschritt ' + skill.name + ': ' + Math.round(skill.progressPct) + ' Prozent'}>
                      <i style={{ width: Math.max(0, Math.min(100, skill.progressPct)) + '%' }} />
                    </span>
                  ) : null}
                  {skill.lastUsed ? <small>zuletzt {shortTime(skill.lastUsed) || skill.lastUsed}</small> : null}
                </li>
              ))}
            </ul>
          ) : <p className="n-card-note">Noch keine Fähigkeit. Sie entsteht aus geprüften Ergebnissen.</p>}
        </section>
        ) : null}

        {tab === 'beziehungen' ? (
        <section className="n-card-relations" aria-label="Beziehungen">
          <h3>Beziehungen <small>nur gemeldete Felder der Runtime</small></h3>
          <dl className="n-card-tech">
            <div><dt>Gilde / Team</dt><dd>{card.relations.team || 'unbekannt'}</dd></div>
            <div><dt>Owner</dt><dd>{card.relations.owner || 'unbekannt'}</dd></div>
            <div><dt>Rolle (roh)</dt><dd>{card.role}</dd></div>
          </dl>
          {card.relations.teammates.length ? (
            <div className="n-chips">
              {card.relations.teammates.map((member) => (
                <button key={member.role} type="button" className="n-ghost" onClick={() => onOpenAgent?.(member.role)}>
                  {member.name}{member.state ? ' · ' + member.state : ''}
                </button>
              ))}
            </div>
          ) : <p className="n-card-note">Keine weitere Figur in dieser Gilde gemeldet. Rivalität wird nicht angezeigt, wenn die Runtime sie nicht meldet.</p>}
          {relation ? (
            <dl className="n-card-tech" aria-label="Belegte Beziehungen aus der Runtime">
              <div><dt>Fokus</dt><dd>{relation.state?.focus ?? 'unbekannt'} (Schwelle {relation.state?.threshold ?? 'unbekannt'})</dd></div>
              <div><dt>Als Reviewer belegt</dt><dd>{Array.isArray(relation.asReviewer) ? relation.asReviewer.length : 'unbekannt'}</dd></div>
              <div><dt>Als Maker belegt</dt><dd>{Array.isArray(relation.asMaker) ? relation.asMaker.length : 'unbekannt'}</dd></div>
              <div><dt>Rivalität</dt><dd>{relation.rivalry ? 'gemeldet' : 'keine gemeldet'}</dd></div>
            </dl>
          ) : <p className="n-card-note">Relationsdaten für diese Instanz werden geladen oder sind nicht gemeldet.</p>}
          {Array.isArray(relation?.state?.lessons) && relation.state.lessons.length ? (
            <ul className="n-card-evidence">
              {relation.state.lessons.slice(0, 6).map((lesson, index) => (
                <li key={index}>{typeof lesson === 'string' ? lesson : (lesson?.category || lesson?.reason || lesson?.label || 'Lerneintrag')}</li>
              ))}
            </ul>
          ) : null}
        </section>
        ) : null}

        {tab === 'verlauf' ? (
        <section className="n-card-history" aria-label="Verlauf">
          <h3>Verlauf <small>geprüfte Ergebnisse, neueste zuerst</small></h3>
          {card.history.length ? (
            <ul className="n-card-evidence">
              {card.history.map((row, index) => (
                <li key={index}>{shortTime(row.at) || 'Zeit unbekannt'} · {row.category} · {row.reason || 'ohne Grund'} · {row.xp > 0 ? '+' + row.xp + ' XP' : 'keine XP'}</li>
              ))}
            </ul>
          ) : <p className="n-card-note">Noch kein geprüfter Verlauf für diese Figur gemeldet.</p>}
          {Array.isArray(card.milestones) && card.milestones.length ? (
            <ul className="n-card-evidence">
              {card.milestones.slice(0, 8).map((milestone, index) => (
                <li key={index}>{'Meilenstein: ' + (typeof milestone === 'string' ? milestone : (milestone?.label || milestone?.title || milestone?.id || 'ohne Titel'))}</li>
              ))}
            </ul>
          ) : null}
          <p><b>Skill-Aktivierungen</b> <small>dieser Rolle · Runtime-Telemetrie, zuletzt gemeldete Einträge</small></p>
          {activations === null ? <p className="n-card-note">Aktivierungen werden geladen.</p> : activations.length ? (
            <ul className="n-card-evidence">
              {activations.slice(0, 8).map((row, index) => (
                <li key={row.id || index}>{shortTime(row.createdAt) || 'Zeit unbekannt'} · {row.skillName || 'Skill unbekannt'} · Stufe {row.level ?? 'unbekannt'} · {row.matchReason || 'ohne Grund gemeldet'}</li>
              ))}
            </ul>
          ) : <p className="n-card-note">Keine Aktivierungen dieser Rolle in den zuletzt gemeldeten Einträgen.</p>}
        </section>
        ) : null}

        {tab === 'evidenz' ? (
        <section className="n-card-evidence-sec" aria-label="Evidenz">
          <h3>Evidenz <small>letzte geprüfte Ergebnisse</small></h3>
          {card.evidence.length ? (
            <ul className="n-card-evidence">
              {card.evidence.map((row, index) => (
                <li key={index}>{row.category} · {row.reason || 'ohne Grund'} · {row.xp > 0 ? '+' + row.xp + ' XP' : 'keine XP'}</li>
              ))}
            </ul>
          ) : <p className="n-card-note">Keine geprüften Ergebnisse als Evidenz gemeldet.</p>}
        </section>
        ) : null}

        <section className="n-card-write" aria-label={'Schreiben an ' + card.name}>
          <h3>An {card.name} schreiben <small>geht an Auftrag {card.job?.id || '—'}</small></h3>
          <p className="n-card-context" role="note">
            Geht an <b>{card.name}</b> · Auftrag <b>{card.job?.id || 'keiner'}</b> · Zustand <b>{card.state.word}</b>
          </p>
          {card.canWrite ? (
            <>
              <ul className="n-agent-msgs" aria-live="polite">
                {history.length ? history.map((row) => (
                  <li key={row.id} className={'n-agent-msg is-' + row.status}>
                    <span className="n-agent-who">Du</span>
                    <p>{row.text}</p>
                    <small>
                      {row.status === 'sent' ? 'zugestellt' : row.status === 'failed' ? 'nicht zugestellt' : 'wird gesendet'} · {shortTime(row.at) || 'Zeit unbekannt'}
                    </small>
                    {row.status === 'failed' ? <button type="button" className="n-ghost" onClick={() => retry(row)}>Wiederholen</button> : null}
                  </li>
                )) : <li className="n-card-note">Noch keine Nachricht an diese Figur. Der Verlauf bleibt auf diesem Gerät gespeichert.</li>}
              </ul>
              <div className="n-chips">
                <button type="button" className="n-ghost" onClick={() => send('Kurzer Stand bitte: was ist erledigt, was fehlt?')}>Stand abfragen</button>
                <button type="button" className="n-ghost" onClick={() => send('Freigabe erteilt. Bitte so umsetzen und Beleg nennen.')}>Freigeben</button>
                <button type="button" className="n-ghost" onClick={() => send('Veto: bitte stoppen und begründen, warum.')}>Veto</button>
              </div>
              <form className="n-composer" onSubmit={(event) => { event.preventDefault(); send(text) }}>
                <div className="n-composer-row">
                  <div>
                    <label htmlFor="n-agent-task">Nachricht an {card.name}</label>
                    <textarea
                      id="n-agent-task"
                      rows={2}
                      maxLength={4000}
                      value={text}
                      placeholder={'Kontext: ' + (card.job ? card.job.task.slice(0, 60) : 'kein Auftrag')}
                      onChange={(event) => setText(event.target.value)}
                    />
                  </div>
                  <button type="submit" className="n-primary n-send" disabled={!text.trim() || sending}>{sending ? '…' : 'Senden'}</button>
                </div>
                <p className="n-hint">Geht an genau diesen Auftrag. Die Zeile erscheint auch im Haupt-Chat, der Verlauf je Figur bleibt gespeichert.</p>
                {error ? <p className="n-note n-note-bad" role="status">{error}</p> : null}
              </form>
            </>
          ) : (
            <div className="n-card-blocked">
              <p>{card.writeBlockedReason}</p>
              <button type="button" className="n-primary" onClick={() => onPrefill('Auftrag für ' + card.name + ': ')}>Im Chat beauftragen</button>
            </div>
          )}
        </section>

        <section className="n-card-foot">
          <button type="button" className="n-ghost" aria-expanded={techOpen} onClick={() => setTechOpen((open) => !open)}>Technik</button>
          {techOpen ? (
            <dl className="n-card-tech">
              <div><dt>Agent</dt><dd>{card.provider.agentId || 'nicht gemeldet'}</dd></div>
              <div><dt>Provider</dt><dd>{card.provider.provider || 'nicht gemeldet'}</dd></div>
              <div><dt>Modell</dt><dd>{card.provider.model || 'nicht gemeldet'}</dd></div>
              <div><dt>Auftrag</dt><dd>{card.job ? card.job.id + ' · ' + card.job.state : 'kein Auftrag'}</dd></div>
              <div><dt>Priorität</dt><dd>{card.job?.priority ?? 'unbekannt'}</dd></div>
              <div><dt>Rolle (roh)</dt><dd>{card.role}</dd></div>
            </dl>
          ) : null}
          <p className="n-card-note">Geprüfte Ergebnisse stehen im Tab „Evidenz“.</p>
        </section>
      </section>
    </div>
  )
}
