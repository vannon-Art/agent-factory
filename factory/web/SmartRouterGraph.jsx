import React, { useEffect, useMemo, useState } from 'react'
import { shallowEqual } from '/ui/store-selectors.js'
import { buildSmartRouterScene, routerNodes, SR_H, SR_W } from '/ui/smart-router-scene.js'
import { portraitArtSrc } from '/ui/agent-visuals.js'
import { poolIdFor } from '/ui/cast.js'
import { propSrc } from './ui/assets.js'
import { useStoreSelector } from './useStoreSelector.js'
import { cubicPath, cubicPoint } from './router-graph-path.js'
export function SmartRouterGraph({ store, compact = false, onOpenFull = null }) {
  const { routing, recentRoutingEvents, recentEvents, status, qualityTier, reducedMotion, focusKey } = useStoreSelector(
    store,
    store.selectors.routes,
    shallowEqual,
  )
  const [selectedId, setSelectedId] = useState('gate')
  const [hoveredKeyId, setHoveredKeyId] = useState(null)

  const allRoutingEvents = useMemo(() => {
    if (recentRoutingEvents?.length) return recentRoutingEvents
    return (recentEvents || []).filter((e) => {
      const t = String(e?.type || '')
      return t.startsWith('routing.') || t.startsWith('llm.')
    })
  }, [recentRoutingEvents, recentEvents])

  const sr = useMemo(
    () => buildSmartRouterScene(routing || {}, status || {}, allRoutingEvents, { compact }),
    [routing, status, allRoutingEvents, compact],
  )

  const animateFlow = !reducedMotion && qualityTier !== 'not'

  // Pakete reisen nur mit echten Routing-Ereignissen. Ohne Ereignis kein Punkt.
  const [nowTick, setNowTick] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 60)
    return () => clearInterval(id)
  }, [])
  const pulses = useMemo(() => {
    if (!animateFlow) return []
    const out = []
    for (const ev of (allRoutingEvents || []).slice(-10)) {
      const at = Date.parse(ev?.t || ev?.at || '')
      if (!Number.isFinite(at)) continue
      const age = nowTick - at
      if (age < 0 || age > 1800) continue
      const key = String(ev?.key || ev?.payload?.key || '').toLowerCase()
      const matched = key ? sr.keyNodes.find((node) => String(node.key || '').toLowerCase() === key) : null
      const edge = matched
        ? sr.edges.find((entry) => entry.id === `e-prov-${matched.id}`)
        : sr.edges.find((entry) => entry.id === 'e-clf-gate')
      if (!edge) continue
      const point = cubicPoint(edge.fromX, edge.fromY, edge.toX, edge.toY, age / 1800)
      out.push({ id: String(ev.id || `${at}-${key}`), x: point.x, y: point.y, color: matched?.color || 'var(--signal)' })
    }
    return out
  }, [allRoutingEvents, sr, nowTick, animateFlow])
  const allNodes = useMemo(() => routerNodes(sr), [sr])
  const selectedNode = allNodes.find((n) => n.id === selectedId) || sr.gateNode
  const hoveredKey = sr.keyNodes.find((node) => node.id === hoveredKeyId) || null
  const statusAgents = Array.isArray(status?.agents) ? status.agents : []
  const runningRole = (Array.isArray(status?.jobs) ? status.jobs : []).find((job) => job.state === 'running')?.role
  const figureFor = (role, fallback) => portraitArtSrc(poolIdFor(statusAgents.find((agent) => String(agent.role) === String(role || ''))?.role || fallback))
  const classifierFigure = figureFor(runningRole, 'orchestrator')
  const gateFigure = figureFor('main', 'main')
  const providerFigure = (idx) => portraitArtSrc(poolIdFor(statusAgents[idx]?.role || ['orchestrator', 'editor', 'evil-twin', 'main'][idx % 4]))

  useEffect(() => {
    if (focusKey) setSelectedId('key:' + focusKey)
  }, [focusKey])

  const renderSvg = () => (
    <div className="sr-svg-stage">
      <svg
        className="sr-svg"
        viewBox={`0 0 ${SR_W} ${SR_H}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Smart Router Entscheidungs- und Key-Graph"
      >
        <defs>
          <filter id="sr-glow" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="2.8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <g className="sr-ground" aria-hidden="true">
          {allNodes.map((node) => (<ellipse key={'shadow-' + node.id} className="sr-node-shadow" cx={node.x} cy={node.y + node.h / 2 + 6} rx={node.w * 0.42} ry={9} />))}
        </g>

        {/* Kanten & animierter Traffic / Idle-Standby */}
        <g className="sr-edges">
          {sr.edges.map((e, idx) => {
            const d = cubicPath(e.fromX, e.fromY, e.toX, e.toY)
            const edgeCls = 'sr-edge' + (e.animated && animateFlow ? ' is-flow' : animateFlow ? ' is-idle' : '')
            return (
              <g key={e.id}>
                <path
                  className={edgeCls}
                  d={d}
                  stroke={e.color}
                  strokeWidth={e.width}
                  strokeOpacity={e.opacity}
                  filter={e.animated && qualityTier === 'full' ? 'url(#sr-glow)' : undefined}
                />
                {/* Keine SMIL-Pakete mehr: ein Paket gibt es nur, wenn ein
                    echtes Routing-Ereignis es traegt. Siehe `pulses`. */}
              </g>
            )
          })}
        </g>

        {/* Ereignis-Pakete: Position aus der echten Event-Zeit. */}
        <g className="sr-pulses" aria-hidden="true">
          {pulses.map((pulse) => (
            <circle
              key={pulse.id}
              className="sr-packet is-live"
              cx={pulse.x}
              cy={pulse.y}
              r={3.4}
              fill={pulse.color}
              opacity={0.9}
            />
          ))}
        </g>

        {/* Classifier Node */}
        <g className={`sr-node${selectedNode.id === sr.classifierNode.id ? ' is-selected' : ''}${sr.classifierNode.active ? ' is-live' : ''}`} onClick={() => setSelectedId(sr.classifierNode.id)}>
          <rect x={sr.classifierNode.x - sr.classifierNode.w / 2} y={sr.classifierNode.y - sr.classifierNode.h / 2} width={sr.classifierNode.w} height={sr.classifierNode.h} rx={13} fill="rgba(26, 17, 11, 0.94)" stroke={sr.classifierNode.color} strokeWidth={sr.classifierNode.active ? 1.8 : 1.2} />
          <text className="sr-node-kicker" x={sr.classifierNode.x} y={sr.classifierNode.y - 34} textAnchor="middle">AUFTRAG / FOKUS</text>
          <text className="sr-node-title" x={sr.classifierNode.x} y={sr.classifierNode.y - 12} textAnchor="middle">{sr.classifierNode.title}</text>
          <text className="sr-node-sub" x={sr.classifierNode.x} y={sr.classifierNode.y + 8} textAnchor="middle">{sr.classifierNode.subtitle}</text>
          <text className="sr-node-sub" x={sr.classifierNode.x} y={sr.classifierNode.y + 28} textAnchor="middle" fill={sr.classifierNode.color}>{sr.classifierNode.meta}</text>
          {classifierFigure ? <image className="sr-actor" href={classifierFigure} x={sr.classifierNode.x - sr.classifierNode.w / 2 - 4} y={sr.classifierNode.y + sr.classifierNode.h / 2 - 40} width="36" height="40" preserveAspectRatio="xMidYMax meet" aria-hidden="true" /> : null}
          {sr.classifierNode.active ? <text className="sr-quest-badge" x={sr.classifierNode.x + sr.classifierNode.w / 2 - 24} y={sr.classifierNode.y - sr.classifierNode.h / 2 - 7} textAnchor="middle">QUEST!</text> : <text className="sr-idle-badge" x={sr.classifierNode.x + sr.classifierNode.w / 2 - 22} y={sr.classifierNode.y - sr.classifierNode.h / 2 - 7} textAnchor="middle">IDLE</text>}
        </g>

        {/* Strategy & Policy Gate */}
        <g className={`sr-node sr-gate${selectedNode.id === sr.gateNode.id ? ' is-selected' : ''}${sr.gateNode.active ? ' is-live' : ''}`} onClick={() => setSelectedId(sr.gateNode.id)}>
          <rect x={sr.gateNode.x - sr.gateNode.w / 2} y={sr.gateNode.y - sr.gateNode.h / 2} width={sr.gateNode.w} height={sr.gateNode.h} rx={15} fill="rgba(32, 21, 14, 0.96)" stroke={sr.gateNode.color} strokeWidth={sr.gateNode.active ? 2 : 1.3} />
          <text className="sr-node-kicker" x={sr.gateNode.x} y={sr.gateNode.y - 40} textAnchor="middle">PFAD-TOR</text>
          <text className="sr-node-title" x={sr.gateNode.x} y={sr.gateNode.y - 16} textAnchor="middle">{sr.gateNode.title}</text>
          <text className="sr-node-sub" x={sr.gateNode.x} y={sr.gateNode.y + 8} textAnchor="middle">{sr.gateNode.subtitle}</text>
          <text className="sr-node-sub" x={sr.gateNode.x} y={sr.gateNode.y + 28} textAnchor="middle" fill={sr.gateNode.color}>{sr.gateNode.meta}</text>
          <text className="sr-node-sub" x={sr.gateNode.x} y={sr.gateNode.y + 46} textAnchor="middle">{sr.live ? '● Pfad fließt' : '◌ Wache am Tor'}</text>
          {gateFigure ? <image className="sr-actor" href={gateFigure} x={sr.gateNode.x - sr.gateNode.w / 2 + 6} y={sr.gateNode.y + sr.gateNode.h / 2 - 38} width="34" height="38" preserveAspectRatio="xMidYMax meet" aria-hidden="true" /> : null}
        </g>

        {/* Provider & Model Weight Pool */}
        {sr.providerNodes.map((pn, idx) => (
          <g key={pn.id} className={`sr-node${selectedNode.id === pn.id ? ' is-selected' : ''}${pn.hot ? ' is-live' : ''}`} onClick={() => setSelectedId(pn.id)}>
            <rect x={pn.x - pn.w / 2} y={pn.y - pn.h / 2} width={pn.w} height={pn.h} rx={12} fill={pn.active ? 'rgba(30, 22, 15, 0.96)' : 'rgba(20, 14, 10, 0.85)'} stroke={pn.color} strokeWidth={pn.hot ? 1.9 : pn.active ? 1.5 : 1} />
            <text className="sr-node-kicker" x={pn.x - pn.w / 2 + 12} y={pn.y - pn.h / 2 + 15}>{pn.active ? 'STIMMEN-HALLE' : 'ERSATZ-HALLE'} {pn.free ? '· FREI' : ''}</text>
            <text className="sr-node-title" x={pn.x - pn.w / 2 + 12} y={pn.y - pn.h / 2 + 32}>{pn.title}</text>
            {pn.models.map((m, mi) => (<text key={m.id || mi} className="sr-node-sub" x={pn.x - pn.w / 2 + 12} y={pn.y - pn.h / 2 + 49 + mi * 14}>{`${String(m.id || '').split('/').pop().slice(0, 18)} · Gewicht ${m.weight ?? 1}${m.free ? ' (frei)' : ''}`}</text>))}
            {providerFigure(idx) ? <image className="sr-actor" href={providerFigure(idx)} x={pn.x + pn.w / 2 - 40} y={pn.y + pn.h / 2 - 36} width="34" height="36" preserveAspectRatio="xMidYMax meet" aria-hidden="true" /> : null}
          </g>
        ))}

        {/* API Key Ring */}
        {sr.keyNodes.length ? sr.keyNodes.map((kn) => {
          const barW = kn.w - 24
          const fillW = Math.round(barW * kn.ratio)
          return (
            <g
              key={kn.id}
              className={`sr-node sr-key${kn.hot ? ' is-live' : ''}${selectedNode.id === kn.id ? ' is-selected' : ''}${hoveredKeyId === kn.id ? ' is-hovered' : ''}`}
              onClick={() => setSelectedId(kn.id)}
              onPointerEnter={() => setHoveredKeyId(kn.id)}
              onPointerLeave={() => setHoveredKeyId(null)}
              onFocus={() => setHoveredKeyId(kn.id)}
              onBlur={() => setHoveredKeyId(null)}
              tabIndex={0}
              role="button"
              aria-label={`Schlüssel ${kn.keyId}: ${kn.rpm} von ${kn.learnedLimit} Anfragen je Minute${kn.brakeRpm === null ? '' : `, Bremse ${kn.brakeRpm}`}, ${kn.latency} Millisekunden`}
            >
              <rect
                x={kn.x - kn.w / 2}
                y={kn.y - kn.h / 2}
                width={kn.w}
                height={kn.h}
                rx={10}
                fill="rgba(22, 15, 10, 0.94)"
                stroke={kn.color}
                strokeWidth={kn.hot ? 1.8 : 1.15}
              />
              <image className="sr-key-prop" href={propSrc('data-drive')} x={kn.x - kn.w / 2 + 7} y={kn.y - 20} width="17" height="17" preserveAspectRatio="xMidYMid meet" aria-hidden="true" />
              <text className="sr-node-title" x={kn.x - kn.w / 2 + 24} y={kn.y - 7}>{kn.title}</text>
              <text className="sr-node-sub" x={kn.x - kn.w / 2 + 12} y={kn.y + 8}>{kn.subtitle}</text>
              <text className="sr-mana-label" x={kn.x - kn.w / 2 + 12} y={kn.y + 22}>MANA</text>
              <rect
                x={kn.x - kn.w / 2 + 12}
                y={kn.y + 15}
                width={barW}
                height={4}
                rx={2}
                fill="rgba(246, 232, 210, 0.12)"
              />
              <rect
                x={kn.x - kn.w / 2 + 12}
                y={kn.y + 15}
                width={Math.max(2, fillW)}
                height={4}
                rx={2}
                fill={kn.color}
              />
            </g>
          )
        }) : (
          <g className="sr-node">
            <rect
              x={848 - 98}
              y={SR_H / 2 - 32}
              width={196}
              height={64}
              rx={10}
              fill="rgba(22, 15, 10, 0.9)"
              stroke="var(--warn)"
              strokeDasharray="4 4"
            />
            <text className="sr-node-title" x={848} y={SR_H / 2 - 4} textAnchor="middle">
              Keine Schlüssel
            </text>
            <text className="sr-node-sub" x={848} y={SR_H / 2 + 14} textAnchor="middle">
              Kein Modell im Pool
            </text>
          </g>
        )}
        {hoveredKey ? (
          <g
            className="sr-key-preview"
            transform={`translate(${hoveredKey.x - hoveredKey.w / 2}, ${hoveredKey.y + 36 > SR_H - 92 ? hoveredKey.y - 92 : hoveredKey.y + 36})`}
            pointerEvents="none"
            aria-hidden="true"
          >
            <rect width={hoveredKey.w} height="82" rx="10" fill="rgba(18, 12, 8, 0.98)" stroke={hoveredKey.color} strokeWidth="1.2" />
            <text className="sr-key-preview-kicker" x="12" y="17">SCHLÜSSEL · LIVE</text>
            <text className="sr-key-preview-title" x="12" y="35">{hoveredKey.keyId}</text>
            <text className="sr-key-preview-sub" x="12" y="51">{`${hoveredKey.rpm}/${hoveredKey.learnedLimit} Anfragen · ${hoveredKey.latency} ms`}</text>
            <text className="sr-key-preview-sub" x="12" y="66">{hoveredKey.cooldownMs ? `Ruhezeit ${Math.round(hoveredKey.cooldownMs / 1000)} s` : hoveredKey.brakeRpm === null ? `Fluss · ${hoveredKey.inflight} im Flug · Bremse unbekannt` : `Bremse ${hoveredKey.brakeRpm} · sicher ${hoveredKey.safeRpm}`}</text>
          </g>
        ) : null}
      </svg>
    </div>
  )

  if (compact) {
    return (
      <div className="sr-compact-wrap" id="smart-router-preview" aria-label="Routing-Vorschau">
        <div className="sr-head-bar">
          <div className="sr-pill-strip">
            <span className={`sr-pill${sr.live ? ' is-live' : ''}`} title="Live / erwartet aus Key-Anzahl x Provider-RPM">
              <b>{sr.strategy}</b> · {sr.totalRpm}/{sr.expectedLimit} Anfragen
            </span>
            <span className="sr-pill">
              {sr.keysCount} Schlüssel · frei <b>{sr.freeSlots}</b>
            </span>
            <span className="sr-pill">
              Stimme <b>{String(sr.activeModel || '—').split('/').pop().slice(0, 18)}</b>
            </span>
          </div>
          {onOpenFull ? (
            <button type="button" className="ghost" onClick={onOpenFull} id="open-router-stage">
              große ansicht
            </button>
          ) : null}
        </div>
        {renderSvg()}
      </div>
    )
  }

  return (
    <div className="sr-wrap" id="smart-router-graph" aria-label="Detailliertes Routing-Netzwerk">
      <div className="sr-head-bar">
        <div className="sr-pill-strip">
          <span className={`sr-pill${sr.live ? ' is-live' : ''}`}>
            Router <b>{sr.live ? 'Aktiv' : 'Ruht'}</b>
          </span>
          <span className="sr-pill">
            Strategie <b>{sr.strategy}</b>
          </span>
          <span className="sr-pill">
            Stimme <b>{sr.activeModel}</b>
          </span>
          <span className={`sr-pill${sr.coolingCount > 0 ? ' is-warn' : ''}`}>
            Schlüssel <b>{sr.keysCount}</b>{sr.keysShown < sr.keysCount ? ` (${sr.keysShown} im Bild)` : ''} · unterwegs <b>{sr.totalInflight}</b> · {sr.totalRpm}/{sr.expectedLimit} Anfragen
          </span>
          <span className="sr-pill" title="Freie Plaetze fuer gleichzeitige Auftraege">
            Frei <b>{sr.freeSlots}</b>
          </span>
          <span className="sr-pill" title="Festes Vision-Modell fuer den Art-Director">
            Vision <b>{sr.artDirector ? String(sr.artDirector.model).split('/').pop().slice(0, 20) : 'kein Pool-Modell'}</b>
          </span>
        </div>
      </div>

      {renderSvg()}

      <div className="sr-footer-grid">
        <div className="sr-event-strip">
          <div className="sr-box-head">
            <span>Live-Signale</span>
            <span>{sr.events.length} Zeichen</span>
          </div>
          <div className="sr-stream-list">
            {sr.events.length ? sr.events.map((ev) => (
              <div key={ev.id} className={`sr-stream-row${ev.fresh ? ' is-fresh' : ''}`}>
                <span>{ev.time}</span>
                <span className="sr-ev-type">{ev.type}</span>
                <span className="sr-ev-msg" title={ev.msg}>{ev.msg}</span>
              </div>
            )) : (
              <div className="sr-stream-row">
                <span>--:--:--</span>
                <span className="sr-ev-type">leer</span>
                <span className="sr-ev-msg">Router bereit — nächste Entscheidung erscheint live</span>
              </div>
            )}
          </div>
        </div>

        <div className="sr-inspector">
          <div className="sr-box-head">
            <span>Inspektor</span>
            <span>{selectedNode.title}</span>
          </div>
          <div className="sr-kv">
            <span>Name</span><span>{selectedNode.title}</span>
            <span>Stand</span><span>{selectedNode.subtitle || '—'}</span>
            <span>Auslastung</span><span>{selectedNode.meta || `${selectedNode.capacity || 0} Anfragen je Minute`}</span>
            {selectedNode.kind === 'key' ? (
              <>
                <span>Key-Zustand</span><span>{selectedNode.phase} · {selectedNode.safeRpm} sicher · {selectedNode.brakeRpm ?? 'kein Bremspunkt'}</span>
                <span>Abstand</span><span>{selectedNode.margin ?? '—'} RPM · Konfidenz {Math.round((selectedNode.confidence || 0) * 100)}% · {selectedNode.samples} Messungen</span>
              </>
            ) : null}
            <span>Erwartet</span><span>{sr.expectedLimit} Anfragen · {sr.keysCount} Schlüssel × {sr.rpmLimit}</span>
            <span>Bildstimme</span><span>{sr.artDirector ? `${sr.artDirector.model} · ${sr.artDirector.providerName || sr.artDirector.provider}` : 'kein Bildmodell im Pool'}</span>
            <span>Routing-Werte</span><span>Umweg {sr.metrics.regret} · Abwehr {sr.metrics.rejects}</span>
            <span>Kontextverlust</span><span className={`sr-metric is-${sr.metrics.lossLevel}`} style={{ color: sr.metrics.lossColor }}>{sr.metrics.loss}{sr.metrics.lossLabel ? ` · ${sr.metrics.lossLabel}` : ''}</span>
          </div>
          {selectedNode.kind === 'key' ? (
            <div className="sr-key-timeline" aria-label="Key-Messhistorie">
              <div className="sr-box-head"><span>Key-Timeline</span><span>{selectedNode.timeline.length} Messungen</span></div>
              {selectedNode.timeline.length ? selectedNode.timeline.map((event) => (
                <div key={event.id} className="sr-stream-row">
                  <span>{String(event.at || '').slice(11, 19) || '--:--:--'}</span>
                  <span className="sr-ev-type">{event.kind}</span>
                  <span className="sr-ev-msg">
                    {event.rpm} RPM{event.brakeRpm !== null ? ` · Bremse ${event.brakeRpm}` : ''}{event.safeRpm !== null ? ` · sicher ${event.safeRpm}` : ''}{event.status ? ` · HTTP ${event.status}` : ''}
                  </span>
                </div>
              )) : (
                <div className="sr-stream-row"><span>--:--:--</span><span className="sr-ev-type">leer</span><span className="sr-ev-msg">Noch keine Messung für diesen Key</span></div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
