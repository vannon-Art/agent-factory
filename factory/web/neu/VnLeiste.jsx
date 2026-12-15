import React, { useEffect, useMemo, useRef, useState } from 'react'
import { nameFor, portraitSrc, accentFor } from '/ui/cast.js'
import { deriveDialogues, readingMs } from './dialogues.mjs'
import { jobGroup } from './api.js'

// VN-Leiste: die tiefe Übersetzung der Bühne. Technische Sprache (Board,
// Events, Status) wird über ereignis-sprache zu Sätzen verdichtet und hier
// als Dialog gezeigt — Sprecher, Porträt, Zustandswort, echte Choices.
// Kein erfundener Satz: ohne Quelle bleibt die Leiste still. Die Blase auf
// der Bühne (BuehnenText-Muster) und diese Leiste lesen dieselbe Ableitung.
const STATE_WORD = { laeuft: 'arbeitet', wartet: 'wartet', blockiert: 'blockiert', fehler: 'Fehler', fertig: 'fertig', sonstig: 'ruht' }

function stateWordFor(status, role) {
  const jobs = Array.isArray(status?.jobs) ? status.jobs : []
  const own = jobs.find((job) => job.role === role)
  if (!own) return 'ruht'
  return STATE_WORD[jobGroup(own.state)] || 'ruht'
}

export function VnLeiste({ board, status, globalStatus = null, recentEvents = [], waitingJob = null, onOpenAgent, onChoice, reduced = false }) {
  const turns = useMemo(
    () => deriveDialogues({ board, recentEvents, status, globalStatus }),
    [board, recentEvents, status, globalStatus],
  )
  const [index, setIndex] = useState(0)
  const [seen, setSeen] = useState(() => new Set())
  const timerRef = useRef(null)

  // Neue Sätze in die Schlange: nur frische Turns, Deckel gegen Stapel.
  useEffect(() => {
    if (!turns.length) return undefined
    const fresh = turns.filter((turn) => !seen.has(turn.id))
    if (!fresh.length) return undefined
    setSeen((prev) => new Set([...prev, ...fresh.map((turn) => turn.id)].slice(-500)))
    setIndex((prev) => Math.min(prev, Math.max(0, turns.length - 1)))
    return undefined
  }, [turns, seen])

  const turn = turns[Math.min(index, Math.max(0, turns.length - 1))] || null

  useEffect(() => {
    if (!turn || reduced) return undefined
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      setIndex((prev) => (prev + 1) % Math.max(1, turns.length))
    }, turn.durationMs || readingMs(turn.text))
    return () => clearTimeout(timerRef.current)
  }, [turn, turns.length, reduced])

  if (!turn) return null

  const accent = turn.castAccent || (turn.role ? accentFor(turn.role) : '')
  const portrait = turn.role ? portraitSrc(turn.role) : null
  const stateWord = turn.role ? stateWordFor(status, turn.role) : ''

  return (
    <section className="n-vn" aria-label="Dialog der Bühne" aria-live="polite">
      <div className="n-vn-accent" style={{ background: accent || 'var(--signal)' }} aria-hidden="true" />
      {portrait ? (
        <button type="button" className="n-vn-portrait" onClick={() => onOpenAgent?.(turn.role)} aria-label={turn.speaker + ' öffnen, Charakter-Karte'}>
          <img src={portrait} alt="" width={64} height={64} loading="lazy" decoding="async" />
        </button>
      ) : <span className="n-vn-portrait" aria-hidden="true" />}
      <div className="n-vn-body">
        <div className="n-vn-head">
          <b style={{ color: accent || undefined }}>{turn.speaker}</b>
          {stateWord ? <span className="n-vn-state">{stateWord}</span> : null}
          {turn.toName ? <span className="n-vn-to">an {turn.toName}</span> : null}
          <span className="n-vn-count">{index + 1}/{turns.length}</span>
        </div>
        <p className="n-vn-text">{turn.text}</p>
        <div className="n-vn-choices">
          {waitingJob ? (
            <>
              <button type="button" className="n-primary" onClick={() => onChoice?.('Ja, so umsetzen.')}>Ja, so umsetzen</button>
              <button type="button" className="n-ghost" onClick={() => onChoice?.('Nein, bitte anders: ')}>Nein, anders</button>
            </>
          ) : null}
          {turn.role ? (
            <button type="button" className="n-ghost" onClick={() => onOpenAgent?.(turn.role)}>Karte öffnen</button>
          ) : null}
          {turns.length > 1 ? (
            <button type="button" className="n-ghost" onClick={() => setIndex((prev) => (prev + 1) % turns.length)}>Nächster Satz</button>
          ) : null}
        </div>
      </div>
    </section>
  )
}
