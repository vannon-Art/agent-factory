// Sprechblase der Buehne: echte Saetze als Dialog, zwei Namensebenen, und am
// Ende fliegt die Blase als Brief ueber die vorhandene Routing-Linie zum
// Empfaenger. Text, Sprecher und Empfaenger kommen aus Board, Events und
// Gilden-Status; hier wird kein Satz erfunden.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '/ui/core.js'
import { canonicalRole, nameFor } from '/ui/cast.js'
import {
  DIALOGUE_MAX_TURNS,
  DIALOGUE_TTL_MS,
  deriveDialogues,
  readingMs,
} from '/ui/l4-selectors.js'
import { useStoreSelector } from './useStoreSelector.js'

// Die Blase schrumpft kurz, bevor der Brief startet. Der Flug selbst ist eine
// eigene Strecke ueber der Routing-Linie; beide Zeiten sind benannt, damit die
// Timeline lesbar bleibt.
const DISPATCH_MS = 320
const FLIGHT_MS = 900
const JUMP_MS = 240

function prefersReducedMotion() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

export function BuehnenText({ store }) {
  const guild = useStoreSelector(store, (state) => state.guild)
  const idleDialog = useStoreSelector(store, (state) => state.idleDialog)
  const board = useStoreSelector(store, (state) => state.board)
  const recentEvents = useStoreSelector(store, (state) => state.recentEvents)
  const reducedMotion = useStoreSelector(store, (state) => state.reducedMotion)

  const [fallback, setFallback] = useState([])
  const [open, setOpen] = useState(false)
  const [queue, setQueue] = useState([])
  const [active, setActive] = useState(null)
  const [reading, setReading] = useState(null)
  const [dispatching, setDispatching] = useState(false)
  const [flight, setFlight] = useState(null)
  const [pos, setPos] = useState(null)

  const bubbleRef = useRef(null)
  const seen = useRef(new Set())
  const timers = useRef(new Set())
  const playToken = useRef(0)

  const later = (fn, ms) => {
    const timer = setTimeout(() => {
      timers.current.delete(timer)
      fn()
    }, ms)
    timers.current.add(timer)
    return timer
  }
  const clearTimers = () => {
    for (const timer of timers.current) clearTimeout(timer)
    timers.current.clear()
  }

  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  // Ohne Gilden-Snapshot bleibt die Buehne nicht leer: die Identitaetszeilen
  // tragen denselben echten Stage-Text. Ohne Endpunkt bleibt sie still.
  useEffect(() => {
    if (guild) return undefined
    let alive = true
    api('/api/identities')
      .then((data) => {
        if (!alive) return
        setFallback((Array.isArray(data?.identities) ? data.identities : [])
          .filter((entry) => entry?.latest?.stage || entry?.stageText))
      })
      .catch(() => {})
    return () => { alive = false }
  }, [guild])

  const turns = useMemo(
    () => deriveDialogues({ board, recentEvents, guild, fallback, idleDialog }),
    [board, recentEvents, guild, fallback, idleDialog],
  )

  // Nur neue Saetze kommen in die Schlange. Der Deckel haelt die Buehne
  // aktuell: aeltere Turns fallen heraus, statt sich zu stapeln.
  useEffect(() => {
    const fresh = turns.filter((turn) => !seen.current.has(turn.id))
    if (!fresh.length) return
    for (const turn of fresh) seen.current.add(turn.id)
    if (seen.current.size > 500) seen.current = new Set([...seen.current].slice(-500))
    const cutoff = Date.now() - DIALOGUE_TTL_MS
    setQueue((prev) => [...prev, ...fresh]
      .filter((turn) => !turn.at || turn.at >= cutoff)
      .slice(-DIALOGUE_MAX_TURNS))
  }, [turns])

  useEffect(() => {
    if (active || !queue.length) return
    const [next, ...rest] = queue
    setQueue(rest)
    setActive(next)
  }, [active, queue])

  useEffect(() => {
    if (active) setReading(active)
  }, [active])

  const stagePoint = (role, name) => {
    if (typeof document === 'undefined') return null
    const container = bubbleRef.current?.offsetParent || document.querySelector('.netwrap')
    if (!container) return null
    // Knoten liegen im Arena-Rahmen, nicht zwingend im Offset-Parent der
    // Blase. Die Rechtecke werden trotzdem gegen denselben Container gemessen.
    const nodes = Array.from(document.querySelectorAll('.pn-node'))
    const wantedRole = String(role || '').toLowerCase()
    const wantedName = String(name || '').toLowerCase()
    const canonical = canonicalRole(wantedRole)
    const match = (wantedRole && nodes.find((node) => canonicalRole(node.dataset.role || '').toLowerCase() === canonical))
      || (wantedName && nodes.find((node) => String(node.getAttribute('aria-label') || '').toLowerCase().includes(wantedName)))
      || null
    if (!match) return null
    const containerRect = container.getBoundingClientRect()
    const nodeRect = match.getBoundingClientRect()
    return {
      x: nodeRect.left - containerRect.left + nodeRect.width / 2,
      y: nodeRect.top - containerRect.top,
      midY: nodeRect.top - containerRect.top + nodeRect.height * 0.42,
      w: containerRect.width,
      h: containerRect.height,
    }
  }

  // `overflow: hidden` auf `.netwrap` schneidet eine Blase ueber dem oberen
  // Rand ab. Deshalb wird die gemessene Blase in den Rahmen gezogen, statt
  // ihren Namensstreifen zu verlieren.
  const fitBubble = (point) => {
    const width = bubbleRef.current?.offsetWidth || 240
    const height = bubbleRef.current?.offsetHeight || 120
    const frameWidth = point?.w || 480
    const frameHeight = point?.h || 220
    const x = Math.min(frameWidth - width / 2 - 8, Math.max(width / 2 + 8, point?.x ?? frameWidth / 2))
    // Die Blase sitzt mit translate(-100%) ueber dem Punkt.
    const y = Math.min(frameHeight - 4, Math.max(height + 12, point?.y ?? height + 12))
    return { x, y }
  }

  // Der Sprecher steht an seiner Figur. Ein neuer Satz misst neu; ohne Figur
  // bleibt die Blase an einem ruhigen Platz ueber der Buehne.
  useEffect(() => {
    if (!active) { setPos(null); return undefined }
    const update = () => setPos(fitBubble(stagePoint(active.role, active.castName)))
    update()
    const timer = setInterval(update, 500)
    window.addEventListener('resize', update)
    return () => { clearInterval(timer); window.removeEventListener('resize', update) }
  }, [active])

  // Eine Timeline pro Satz. Der Token verhindert, dass ein abgeloester Lauf
  // spaeter noch einen zweiten Abschluss schreibt.
  useEffect(() => {
    if (!active) return undefined
    const token = playToken.current + 1
    playToken.current = token
    clearTimers()
    setDispatching(false)
    setFlight(null)
    if (open) return () => clearTimers()

    const duration = active.durationMs || readingMs(active.text)
    const reduced = Boolean(reducedMotion) || prefersReducedMotion()
    const target = active.toRole ? stagePoint(active.toRole, active.toName) : null
    const start = stagePoint(active.role, active.castName) || pos
    for (const point of [target, start]) {
      if (point && point.midY === undefined) point.midY = point.y
    }

    const finish = () => {
      if (token !== playToken.current) return
      setFlight(null)
      setDispatching(false)
      setActive(null)
    }

    // Kurz vor dem Ende schrumpft die Blase. Danach startet der Brief.
    later(() => {
      if (token === playToken.current) setDispatching(true)
    }, Math.max(0, duration - DISPATCH_MS))

    later(() => {
      if (token !== playToken.current) return
      if (!start || !target) { finish(); return }
      if (reduced) {
        // Die Blase bleibt klein, bis der Sprung vorbei ist. Sonst steht sie
        // waehrend des Briefs wieder in voller Groesse daneben.
        setFlight({
          jump: true,
          from: start,
          to: target,
          color: active.color,
          text: active.text,
          fromName: active.speaker,
          toName: active.toName,
        })
        later(finish, JUMP_MS)
        return
      }
      setFlight({
        jump: false,
        from: start,
        to: target,
        color: active.color,
        text: active.text,
        fromName: active.speaker,
        toName: active.toName,
      })
      later(finish, FLIGHT_MS)
    }, duration)

    return () => {
      if (token === playToken.current) playToken.current += 1
      clearTimers()
    }
    // `pos` ist nur der Rueckfall beim Start; ein neuer Messwert darf die
    // laufende Timeline nicht neu starten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, open, reducedMotion])

  useEffect(() => () => clearTimers(), [])

  const shown = active || reading
  const idle = !active && !queue.length && !turns.length

  const openFull = () => {
    if (!shown) return
    setOpen(true)
  }

  const meta = shown
    ? [
        // Nur die Figur, kein Rollenschluessel und keine Kennung: die Blase
        // erzaehlt eine Szene, sie fuehrt keine Tabelle.
        nameFor(shown.role),
        shown.level ? 'Stufe ' + shown.level : '',
        shown.toName ? 'an ' + shown.toName : '',
      ].filter(Boolean).join(' · ')
    : ''

  return (
    <>
      {active && pos ? (
        <button
          ref={bubbleRef}
          type="button"
          className={'l4-buehnen-bubble' + (dispatching ? ' is-dispatching' : '')}
          aria-live="polite"
          title="Ganzen Bühnen-Text öffnen"
          onClick={openFull}
          style={{
            left: `${pos.x}px`,
            top: `${pos.y}px`,
            '--bubble-accent': active.color.accent,
            '--bubble-strip': active.color.strip,
            '--bubble-paper': active.color.paper,
            '--bubble-ink': active.color.ink,
          }}
        >
          <span className="l4-bt-name" aria-label="Gilden-Identität">
            <span className="l4-bt-kicker">Gilde</span>
            <b>{active.speaker}</b>
          </span>
          <span className="l4-bt-cast" aria-label="Figur auf der Bühne">
            <i style={{ background: active.castAccent }} aria-hidden="true" />
            Figur <b>{nameFor(active.role)}</b>
            {active.toName ? <em>→ {active.toName}</em> : null}
          </span>
          <span className="l4-bt-line">{active.text}</span>
          <span className="l4-bt-meta">{meta}</span>
        </button>
      ) : null}

      {idle ? (
        <button
          type="button"
          className="l4-buehnen-bubble is-idle"
          title="Ganzen Bühnen-Text öffnen"
          onClick={() => setOpen(true)}
          style={{ left: '50%', top: '38%' }}
        >
          <span className="l4-bt-kicker">Bühne</span>
          <span className="l4-bt-line">Die Bühne wartet auf den ersten Zug.</span>
        </button>
      ) : null}

      {/* Die Strecke liegt ueber der vorhandenen Routing-Linie: gleiche zwei
          Punkte, gleiche Richtung, nur fuer die Dauer des Briefs sichtbar. */}
      {flight ? (
        <svg className="l4-dialog-route" aria-hidden="true">
          <line
            x1={flight.jump ? flight.to.x : flight.from.x}
            y1={flight.jump ? flight.to.midY : flight.from.midY}
            x2={flight.to.x}
            y2={flight.to.midY}
            stroke={flight.color.accent}
          />
        </svg>
      ) : null}

      {flight ? (
        <div
          className={'l4-dialog-letter' + (flight.jump ? ' is-jump' : '')}
          aria-hidden="true"
          style={{
            left: `${flight.jump ? flight.to.x : flight.from.x}px`,
            top: `${flight.jump ? flight.to.midY : flight.from.midY}px`,
            '--lx': `${flight.to.x - flight.from.x}px`,
            '--ly': `${flight.to.midY - flight.from.midY}px`,
            '--letter-paper': flight.color.paper,
            '--letter-ink': flight.color.ink,
            '--letter-accent': flight.color.accent,
          }}
        >
          <span className="l4-letter-flap" />
          <span className="l4-letter-route">{flight.fromName} <i>→</i> {flight.toName || 'Bühne'}</span>
          <span className="l4-letter-text">{flight.text}</span>
        </div>
      ) : null}

      {/* Schliessen auf mousedown, nicht auf click: der Backdrop erscheint
          zwischen mousedown und mouseup, dann landet der click auf ihm und
          das Fenster schliesst sich sofort wieder. */}
      {open && shown ? (
        <div
          className="l4-bt-full-backdrop"
          role="presentation"
          onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false) }}
        >
          <section
            className="l4-bt-full"
            role="dialog"
            aria-modal="true"
            aria-label="Bühnen-Text"
          >
            <header className="l4-bt-full-head">
              <span className="l4-bt-name is-full" style={{ '--bubble-strip': shown.color.strip, '--bubble-paper': shown.color.paper }}>
                <span className="l4-bt-kicker">Gilde</span>
                <b>{shown.speaker}</b>
              </span>
              <span className="l4-bt-cast is-full">
                <i style={{ background: shown.castAccent }} aria-hidden="true" />
                Figur <b>{shown.castName}</b>
                {shown.toName ? <em>→ {shown.toName}</em> : null}
              </span>
              <button type="button" className="ghost" onClick={() => setOpen(false)}>schließen</button>
            </header>
            <p className="l4-bt-full-line">{shown.text}</p>
            <p className="l4-bt-full-quote">{meta}</p>
          </section>
        </div>
      ) : null}
    </>
  )
}
