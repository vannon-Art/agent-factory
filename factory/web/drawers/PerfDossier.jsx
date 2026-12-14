import React from 'react'
import { useStoreSelector } from '../useStoreSelector.js'
export function PerfDossier({ store, stageBridge }) {
  const perfSnap = useStoreSelector(store, (s) => s.perfSnap) || stageBridge?.getPerfSnap?.() || {}
  const layerTelemetry = stageBridge?.getLayerTelemetry?.() || {}
  const s = { ...perfSnap, ...layerTelemetry }
  const hw = s.hw || {}
  const tierLabel = {
    full: 'Voll (volle Effekte)',
    spar: 'Spar (reduzierte Dichte)',
    not: 'Not (minimal / Ereignisimpuls)',
    'reduced-motion': 'Reduced-Motion (statisch)',
  }[s.tier] || s.tier || 'full'
  const webglStatus = s.webglActive
    ? (`aktiv${s.gpuMs !== null && s.gpuMs !== undefined ? ` · ${s.gpuMs} ms` : ''}`)
    : (`Fallback SVG/CSS${s.webglFallbackReason ? ` (${s.webglFallbackReason})` : ''}`)
  const canvasStatus = s.canvasActive
    ? `aktiv · ${s.canvasParticles || 0} Partikel`
    : 'Fallback SVG-Kanten'

  return (
    <>
      <div className="kv">
        <span>Aktives Profil</span><span>{tierLabel}</span>
        <span>Modus</span><span>{s.mode || 'auto'}</span>
        <span>FPS</span><span>{s.fps !== null && s.fps !== undefined ? String(s.fps) : 'wird gemessen / n/a'}</span>
        <span>CPU / RAM</span><span>{`${hw.cores || '?'} Kerne · ${hw.memoryGb ? `${hw.memoryGb} GB` : 'RAM n/a'}`}</span>
        <span>Long Tasks</span><span>{`${s.longTasks || 0} (${s.longTaskMs || 0} ms)`}</span>
        <span>JS-Heap</span><span>{s.heapUsedMb !== null && s.heapUsedMb !== undefined ? `${s.heapUsedMb} MB` : 'n/a'}</span>
        <span>L1 WebGL</span><span>{webglStatus}</span>
        <span>L2 Canvas</span><span>{canvasStatus}</span>
        <span>L3 SVG Diff</span><span>{`${s.l3DomReused || 0} wiederverwendet · ${s.l3DomRecreated || 0} aktualisiert`}</span>
        <span>Reduced-Motion</span><span>{hw.reducedMotion ? 'aktiv' : 'aus'}</span>
        <span>Sichtbarkeit</span><span>{s.hidden ? 'pausiert (Tab verborgen)' : 'sichtbar'}</span>
        <span>Aktive Effekte</span><span>{`${s.activeFx || 0} aktiv · ${s.droppedFx || 0} uebersprungen`}</span>
      </div>
      <h2>Profilsteuerung</h2>
      <div className="cfgbox">
        <div className="cfgrow">
          {['auto', 'full', 'spar', 'not'].map((m) => (
            <button
              key={m}
              className={(s.mode === m ? 'primary' : 'ghost') + ' perf-mode'}
              data-mode={m}
              type="button"
              onClick={() => stageBridge?.setPerfMode?.(m)}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}
