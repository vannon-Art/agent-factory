import React from 'react'
import { useStoreSelector } from './useStoreSelector.js'
import { SmartRouterGraph } from './SmartRouterGraph.jsx'

const METRIC_LABELS = [
  { key: 'routeRegret', label: 'Regret', hint: '1 − gewählter Score / bester Score' },
  { key: 'contractRejectRate', label: 'Contract-Rejects', hint: 'Anteil Versuche ohne gültigen Contract (rejected / attempts)' },
  { key: 'contextLossRate', label: 'Kontextverlust', hint: 'verworfene / alle Notizen im Digest' },
]

function pct(value, samples) {
  if (!samples || value === null || value === undefined) return 'n/a'
  return (Number(value) * 100).toFixed(1) + ' %'
}

export function RoutesPanel({ store }) {
  const { routing } = useStoreSelector(store, store.selectors.routes)
  const keys = routing?.keys || []
  const metrics = routing?.metrics || null

  return (
    <section className="panel routes" id="p-routes">
      <div className="phead">
        <h2>Routing &amp; Grenzen</h2>
        <span className="hint" title={routing?.endpoint || ''}>
          {routing?.strategy || 'verteilt'} · {keys.length} Schlüssel · bis {routing?.expectedLimit || 0} Anfragen je Minute
          {routing?.endpoint ? ` · ${String(routing.endpoint).replace(/^https?:\/\//, '')}` : ''}
        </span>
      </div>
      <SmartRouterGraph
        store={store}
        compact
        onOpenFull={() => store.setStageView?.('router')}
      />
      <div id="metrics">
        {!metrics ? (
          <div className="row"><span className="id">Keine Routing-Werte geliefert</span></div>
        ) : METRIC_LABELS.map(({ key, label, hint }) => {
          const metric = metrics[key] || {}
          const samples = Number(metric.samples || 0)
          const level = metric.level || 'unknown'
          return (
            <div key={key} className="row metric" title={hint}>
              <span>{label}<span className={`lvl ${level}`}>{level}</span></span>
              <span className="id">{pct(metric.value, samples)} · {samples ? `n ${samples}` : 'keine Spur'}</span>
            </div>
          )
        })}
      </div>
      <div id="keys">
        {keys.length ? keys.map((k) => {
          const ratio = Math.max(0, Math.min(1, k.rpm / Math.max(1, k.learnedLimit)))
          const detail = `${k.rpm} von ${k.learnedLimit} Anfragen · ${k.latency} ms · ${k.ok} gut · ${k.err} Fehler${k.cooldownMs ? ` · Ruhezeit ${k.cooldownMs} ms` : ''}`
          return (
            <div key={k.key} className="row" title={detail}>
              <span>
                {k.key}
                <span className="meter">
                  <i className={k.cooldownMs ? 'cool' : ratio > 0.7 ? 'warm' : ''} style={{ width: `${Math.round(ratio * 100)}%` }} />
                </span>
              </span>
              <span className="id">{k.rpm}/{k.learnedLimit} · {k.latency} ms</span>
            </div>
          )
        }) : (
          <div className="row">
            <span className="id">Keine Schlüssel im Pool — Agenten können nicht starten.</span>
          </div>
        )}
      </div>
    </section>
  )
}
