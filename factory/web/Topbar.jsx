import React, { useEffect, useState } from 'react'
import { clock } from '/ui/format.js'
import { nameFor } from '/ui/cast.js'
import { useStoreSelector } from './useStoreSelector.js'
import { connectionLabel } from './panel-logic.js'

const PALETTES = [
  { id: 'warm', label: 'Warm' },
  { id: 'kante', label: 'Kante' },
  { id: 'flach', label: 'Flach' },
  { id: 'signal', label: 'Signal' },
  { id: 'tinte', label: 'Tinte' },
  { id: 'moor', label: 'Moor' },
  { id: 'nacht', label: 'Nacht' },
]

function applyPalette(id) {
  document.documentElement.dataset.variante = id
  try { localStorage.setItem('factory-palette', id) } catch {
    // Lagerung nicht verfügbar: die Palette gilt dann nur für diese Sitzung.
  }
}

function activeJobsFrom(status = {}) {
  const running = (status.runningJobs || (status.running ? [{ id: status.running, role: status.runningRole }] : []))
    .map((job) => ({ ...job, role: job.role || 'gefährte', waiting: false }))
  const waiting = (status.waitingJobs || [])
    .map((job) => ({ ...job, role: (job.role || 'gefährte') + ' (harrt)', waiting: true }))
  return [...running, ...waiting]
}

// Eine Kennzahl ohne Antwort ist nicht null, sondern unbekannt.
function Value({ booted, children }) {
  if (!booted) return <span className="skel" role="status" aria-label="wird geladen" />
  return children
}

export function Topbar({ store }) {
  const { status, routing, rpmHist, connection, booted } = useStoreSelector(store, store.selectors.topbar)
  const [nowText, setNowText] = useState(() => clock())
  const [palette, setPalette] = useState(() => document.documentElement.dataset.variante || 'warm')

  useEffect(() => {
    const t = setInterval(() => setNowText(clock()), 1000)
    return () => clearInterval(t)
  }, [])

  const liveAll = activeJobsFrom(status)
  const keys = routing?.keys || []
  const totalRpm = keys.reduce((sum, k) => sum + k.rpm, 0)
  const expectedLimit = Math.max(Number(routing?.expectedLimit || 0), Number(routing?.rpmLimit || 0) * keys.length)
  const maxSpark = Math.max(1, ...(rpmHist.length ? rpmHist : [1]))
  const sparkPoints = rpmHist.map((v, i) =>
    `${(i * (128 / Math.max(1, rpmHist.length - 1))).toFixed(1)},${(26 - (v / maxSpark) * 22).toFixed(1)}`,
  ).join(' ')
  const dotClass = connection?.state === 'offline' ? 'dot dead' : liveAll.length ? 'dot live' : 'dot'

  return (
    <header className="top">
      <div className="brand">
        <span className={dotClass} id="dot" aria-hidden="true" />
        <span className="word">FACTORY</span>
        <span className="sub" title="Gildenhalle">Leitstand</span>
      </div>

      <div className="kpistrip">
        <div className="metric">
          <span className="k">Warteschlange</span>
          <span className="v" id="m-queue"><Value booted={booted}>{status?.queue || 0}</Value></span>
        </div>
        <div className="metric" title={booted ? `${status?.blockedJobs || 0} blockierte Jobs` : 'wird geladen'}>
          <span className="k">Blockiert</span>
          <span className="v sm" id="m-blocked"><Value booted={booted}>{status?.blockedMissions || 0}</Value></span>
        </div>
        <div className="metric" title="Offene Entscheidungen und Eskalationen">
          <span className="k">Entscheidung</span>
          <span className="v sm" id="m-escalation"><Value booted={booted}>{status?.openEscalations || 0}</Value></span>
        </div>
        <div className="metric wide">
          <span className="k">Im Werk</span>
          <span className="v sm" id="m-running">
            {!booted
              ? <span className="skel" role="status" aria-label="wird geladen" />
              : connection?.state === 'offline'
                ? 'still'
                : liveAll.length
                  ? liveAll.map((j) => nameFor(j.role)).join(' · ')
                  : '—'}
          </span>
        </div>
        <div className="metric">
          <span className="k">Meldungen</span>
          <span className="v" id="m-pings"><Value booted={booted}>{status?.board?.pings || 0}</Value></span>
        </div>
        <div className="metric rpm">
          <span className="k" title={`Anfragen je Minute an die gewählten Stimmen (${keys.length} Schlüssel)`}>
            Anfragen
          </span>
          <div className="rpmrow">
            <div className="bars" id="m-bars">
              {keys.length ? keys.map((k) => {
                const ratio = Math.max(0, Math.min(1, k.rpm / Math.max(1, k.learnedLimit)))
                const h = Math.max(3, Math.round(ratio * 26))
                const cls = k.cooldownMs ? 'cool' : ratio > 0.7 ? 'warm' : 'hot'
                return <span key={k.key} className={`bar ${cls}`} style={{ height: `${h}px` }} title={k.key} />
              }) : <span className="k">keine Schlüssel</span>}
            </div>
            <span className="v sm num" id="m-rpm" title={booted ? `live ${totalRpm} / erwartet ${expectedLimit}` : 'wird geladen'}>
              <Value booted={booted}>{totalRpm}/{expectedLimit}</Value>
            </span>
            <div className="spark">
              <svg id="spark" viewBox="0 0 128 28" preserveAspectRatio="none" aria-hidden="true">
                <polyline points={sparkPoints} />
              </svg>
            </div>
          </div>
        </div>
        <div className="metric model" title={status?.modell || 'kein Modell gewählt'}>
          <span className="k" title="Die Stimme, die gerade spricht">Stimme</span>
          <span className="v sm" id="m-model"><Value booted={booted}>{status?.modell || '—'}</Value></span>
        </div>
      </div>

      <div className="clock">
        <span
          className="conn-badge"
          id="conn-state"
          data-state={connection?.state || 'reconnecting'}
          title={connection?.error || ''}
        >
          {connectionLabel(connection?.state, { short: true })}
        </span>
        <span id="clock">{nowText}</span>
      </div>
      <select
        id="palette-select"
        className="ghost"
        aria-label="Farbpalette"
        title="Farbpalette wechseln"
        value={palette}
        onChange={(e) => { setPalette(e.target.value); applyPalette(e.target.value) }}
      >
        {PALETTES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
      </select>
      <button
        className="ghost rel"
        id="release-open"
        type="button"
        onClick={() => {
          store.openLatestRelease('release-open').catch((err) => store.showToast('Freigaben nicht lesbar: ' + err.message))
        }}
      >
        Freigaben
      </button>
    </header>
  )
}
