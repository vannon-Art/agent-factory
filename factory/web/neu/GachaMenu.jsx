import React, { useEffect, useRef, useState } from 'react'
import { req, shortTime } from './api.js'

// Coins-Kopfzeile mit Gacha-Panel: Stand und Pool kommen aus der Runtime
// (/api/gacha), jeder Zug ist per requestId idempotent — ein zweiter Klick
// mit derselben Kennung bucht nie erneut. Starterteam bleibt immer
// verfügbar; Ziehen ist optional und nie Voraussetzung für Arbeit.

export function GachaMenu({ balance }) {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const requestIdRef = useRef(crypto.randomUUID())

  const load = async () => {
    try {
      setData(await req('/api/gacha'))
      setError(null)
    } catch (failure) {
      setError(failure.message)
    }
  }

  useEffect(() => { if (open) void load() }, [open])

  const pull = async () => {
    setBusy(true)
    setError(null)
    try {
      const answer = await req('/api/gacha/pull', {
        method: 'POST',
        body: JSON.stringify({ requestId: requestIdRef.current }),
      })
      setResult(answer.pull || null)
      requestIdRef.current = crypto.randomUUID()
      await load()
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  const shownBalance = data?.balance ?? balance
  const cost = data?.cost ?? null
  const canPull = !busy && shownBalance !== null && shownBalance !== undefined && cost !== null && shownBalance >= cost

  return (
    <>
      <button
        type="button"
        className={'n-coins-chip' + (open ? ' is-on' : '')}
        title="Agent Coins aus echten XP (4 XP = 1 Coin) — Panel mit Gacha-Zug öffnen"
        aria-label="Agent Coins und Gacha öffnen"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <b>{balance ?? '…'}</b> Coins
      </button>
      {open ? (
        <div className="n-ws-panel n-gacha-panel" role="dialog" aria-label="Gacha: Agenten ziehen">
          <div className="n-ws-head">
            <b>Gacha</b>
            <button type="button" className="n-ghost" onClick={() => setOpen(false)}>Schließen</button>
          </div>
          {error ? <p className="n-note n-note-bad" role="status">Gacha nicht lesbar: {error}</p> : null}
          {!data && !error ? <p className="n-empty">Lade Kartenpool …</p> : null}
          {data ? (
            <>
              <p className="n-gacha-balance">
                Stand <b>{data.balance}</b> Coins · Zug kostet <b>{data.cost}</b>
                <small> Starterteam bleibt immer verfügbar — Ziehen ist optional.</small>
              </p>
              <p className="n-card-note">Zug deterministisch aus der Zug-ID: gleiche ID, gleiche Karte — Gewichte je Karte offen.</p>
              <button type="button" className="n-primary" disabled={!canPull} onClick={pull}>
                {busy ? 'Ziehe …' : 'Karte ziehen (' + data.cost + ' Coins)'}
              </button>
              {shownBalance !== null && shownBalance !== undefined && cost !== null && shownBalance < cost ? (
                <p className="n-card-note">Zu wenig Coins für einen Zug (Stand {shownBalance}). Coins entstehen aus XP abgeschlossener Arbeit.</p>
              ) : null}
              {result ? (
                <div className="n-gacha-result" role="status">
                  <b>{result.cardName || 'Karte'}</b>
                  <span>{result.role} · {result.rarity} · neu: {String(result.agentId || '').slice(-10)}</span>
                </div>
              ) : null}
              <p><b>Kartenpool</b> <small>{data.cards.length} Karten</small></p>
              <ul className="n-ws-list n-gacha-pool">
                {data.cards.map((card) => (
                  <li key={card.key}>
                    <div>
                      <b>{card.name}</b>
                      <span>{card.role} · {card.rarity} · Gewicht {card.weight}</span>
                    </div>
                  </li>
                ))}
              </ul>
              <p><b>Züge</b> <small>zuletzt</small></p>
              {data.pulls.length ? (
                <ul className="n-ws-list">
                  {data.pulls.slice(0, 8).map((entry) => (
                    <li key={entry.requestId}>
                      <div>
                        <b>{entry.cardName}</b>
                        <span>{entry.role} · {entry.rarity} · {shortTime(entry.createdAt) || ''} · Agent {String(entry.agentId || '').slice(-10)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : <p className="n-card-note">Noch keine Züge. Rekrutierte Agenten erscheinen zusätzlich im Pool.</p>}
            </>
          ) : null}
        </div>
      ) : null}
    </>
  )
}
