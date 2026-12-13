// Performance-Waechter: erkennt Hardware, Long Tasks, Sichtbarkeit, WebGL/Canvas/L3-Metriken
// und Reduced-Motion, stuft Voll / Spar / Not / reduced-motion ab und liefert das Panel.
import { $, esc } from '/ui/core.js'

export const QUALITY_TIERS = Object.freeze(['full', 'spar', 'not', 'reduced-motion'])

export function detectHardware(env = globalThis) {
  const nav = env.navigator || {}
  const cores = Number(nav.hardwareConcurrency || 0) || null
  const memoryGb = Number(nav.deviceMemory || 0) || null
  const reducedMotion = typeof env.matchMedia === 'function'
    ? Boolean(env.matchMedia('(prefers-reduced-motion: reduce)')?.matches)
    : false
  const hidden = env.document?.visibilityState === 'hidden'
  return { cores, memoryGb, reducedMotion, hidden }
}

export function initialTierFor(hw) {
  if (hw?.reducedMotion) return 'reduced-motion'
  if ((hw?.cores && hw.cores <= 2) || (hw?.memoryGb && hw.memoryGb <= 2)) return 'spar'
  return 'full'
}

export function createPerformanceGuard({ env = globalThis, onChange } = {}) {
  const hw = detectHardware(env)
  const state = {
    mode: 'auto',
    tier: initialTierFor(hw),
    hw,
    fps: null,
    frameTimeMs: null,
    longTasks: 0,
    longTaskMs: 0,
    heapUsedMb: null,
    hidden: Boolean(hw.hidden),
    activeFx: 0,
    droppedFx: 0,
    webglActive: false,
    webglFallbackReason: null,
    gpuMs: null,
    canvasActive: false,
    canvasParticles: 0,
    l3DomReused: 0,
    l3DomRecreated: 0,
  }

  let observer = null
  let rafId = null
  let frames = 0
  let windowStart = 0
  let lastFrameTs = 0
  let cleanupFns = []

  const syncDocumentAttributes = () => {
    const root = env.document?.documentElement
    if (root && root.dataset) {
      root.dataset.qualityTier = state.tier
      root.dataset.reducedMotion = state.hw.reducedMotion ? 'true' : 'false'
    }
  }

  const recomputeTier = () => {
    const prev = state.tier
    if (state.mode !== 'auto' && QUALITY_TIERS.includes(state.mode)) {
      state.tier = state.mode
    } else if (state.hw.reducedMotion) {
      state.tier = 'reduced-motion'
    } else if (state.fps !== null && state.fps < 18) {
      state.tier = 'not'
    } else if ((state.fps !== null && state.fps < 36) || state.longTasks >= 8) {
      state.tier = 'spar'
    } else {
      state.tier = initialTierFor(state.hw)
    }
    syncDocumentAttributes()
    if (prev !== state.tier) onChange?.(snapshot())
  }

  const readHeap = () => {
    const mem = env.performance?.memory
    if (mem && Number.isFinite(mem.usedJSHeapSize)) {
      state.heapUsedMb = Math.round((mem.usedJSHeapSize / (1024 * 1024)) * 10) / 10
    }
  }

  const start = () => {
    syncDocumentAttributes()
    const doc = env.document
    if (doc && typeof doc.addEventListener === 'function') {
      const onVis = () => {
        state.hidden = doc.visibilityState === 'hidden'
        onChange?.(snapshot())
      }
      doc.addEventListener('visibilitychange', onVis)
      cleanupFns.push(() => doc.removeEventListener?.('visibilitychange', onVis))
    }

    if (typeof env.matchMedia === 'function') {
      const mq = env.matchMedia('(prefers-reduced-motion: reduce)')
      if (mq && typeof mq.addEventListener === 'function') {
        const onMotion = (e) => {
          state.hw = { ...state.hw, reducedMotion: Boolean(e.matches) }
          recomputeTier()
        }
        mq.addEventListener('change', onMotion)
        cleanupFns.push(() => mq.removeEventListener?.('change', onMotion))
      }
    }

    if (typeof env.PerformanceObserver === 'function') {
      try {
        const supported = env.PerformanceObserver.supportedEntryTypes || []
        if (supported.includes('longtask')) {
          observer = new env.PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              state.longTasks += 1
              state.longTaskMs = Math.round(state.longTaskMs + (entry.duration || 0))
            }
            recomputeTier()
          })
          observer.observe({ entryTypes: ['longtask'] })
        }
      // Messung ist optional: fehlt die Browser-API, bleibt der Betrieb ohne Long-Task-Werte.
      } catch {}
    }

    if (typeof env.requestAnimationFrame === 'function') {
      const tick = (ts) => {
        if (!state.hidden) {
          if (lastFrameTs > 0) {
            const dt = Math.max(0, ts - lastFrameTs)
            state.frameTimeMs = state.frameTimeMs === null
              ? Math.round(dt * 10) / 10
              : Math.round((state.frameTimeMs * 0.8 + dt * 0.2) * 10) / 10
          }
          lastFrameTs = ts
          if (!windowStart) windowStart = ts
          frames += 1
          const elapsed = ts - windowStart
          if (elapsed >= 1000) {
            state.fps = Math.round((frames * 1000) / elapsed)
            frames = 0
            windowStart = ts
            readHeap()
            recomputeTier()
          }
        } else {
          lastFrameTs = 0
        }
        rafId = env.requestAnimationFrame(tick)
      }
      rafId = env.requestAnimationFrame(tick)
    }
  }

  const stop = () => {
    // Aufraeumen: ein bereits getrennter Beobachter ist kein Fehler.
    if (observer) { try { observer.disconnect() } catch {} observer = null }
    if (rafId && typeof env.cancelAnimationFrame === 'function') { env.cancelAnimationFrame(rafId); rafId = null }
    for (const fn of cleanupFns) fn()
    cleanupFns = []
  }

  const setMode = (mode) => {
    state.mode = mode === 'auto' || QUALITY_TIERS.includes(mode) ? mode : 'auto'
    recomputeTier()
    onChange?.(snapshot())
  }

  const setFxStats = ({ active = 0, dropped = 0 } = {}) => {
    state.activeFx = Number(active || 0)
    state.droppedFx = Number(dropped || 0)
  }

  const setLayerStats = (layers = {}) => {
    if (layers.webglActive !== undefined) state.webglActive = Boolean(layers.webglActive)
    if (layers.webglFallbackReason !== undefined) state.webglFallbackReason = layers.webglFallbackReason
    if (layers.gpuMs !== undefined) state.gpuMs = layers.gpuMs
    if (layers.canvasActive !== undefined) state.canvasActive = Boolean(layers.canvasActive)
    if (layers.canvasParticles !== undefined) state.canvasParticles = Number(layers.canvasParticles || 0)
    if (layers.l3DomReused !== undefined) state.l3DomReused = Number(layers.l3DomReused || 0)
    if (layers.l3DomRecreated !== undefined) state.l3DomRecreated = Number(layers.l3DomRecreated || 0)
  }

  const snapshot = () => ({
    mode: state.mode,
    tier: state.tier,
    hw: { ...state.hw },
    fps: state.fps,
    frameTimeMs: state.frameTimeMs,
    longTasks: state.longTasks,
    longTaskMs: state.longTaskMs,
    heapUsedMb: state.heapUsedMb,
    hidden: state.hidden,
    activeFx: state.activeFx,
    droppedFx: state.droppedFx,
    webglActive: state.webglActive,
    webglFallbackReason: state.webglFallbackReason,
    gpuMs: state.gpuMs,
    canvasActive: state.canvasActive,
    canvasParticles: state.canvasParticles,
    l3DomReused: state.l3DomReused,
    l3DomRecreated: state.l3DomRecreated,
  })

  return { start, stop, setMode, setFxStats, setLayerStats, snapshot }
}

export function renderPerformanceMarkup(snap) {
  const s = snap || {}
  const hw = s.hw || {}
  const tierLabel = {
    full: 'Voll (volle Effekte)',
    spar: 'Spar (reduzierte Dichte)',
    not: 'Not (minimal / Ereignisimpuls)',
    'reduced-motion': 'Reduced-Motion (statisch)',
  }[s.tier] || s.tier
  const webglStatus = s.webglActive
    ? ('aktiv' + (s.gpuMs !== null && s.gpuMs !== undefined ? ' · ' + s.gpuMs + ' ms' : ''))
    : ('Fallback SVG/CSS' + (s.webglFallbackReason ? ' (' + s.webglFallbackReason + ')' : ''))
  const canvasStatus = s.canvasActive
    ? ('aktiv · ' + String(s.canvasParticles || 0) + ' Partikel')
    : 'Fallback SVG-Kanten'
  return '<div class="kv">' +
    '<span>Aktives Profil</span><span>' + esc(tierLabel || 'full') + '</span>' +
    '<span>Modus</span><span>' + esc(s.mode || 'auto') + '</span>' +
    '<span>FPS</span><span>' + esc(s.fps !== null && s.fps !== undefined ? String(s.fps) : 'wird gemessen / n/a') + '</span>' +
    '<span>CPU / RAM</span><span>' + esc((hw.cores || '?') + ' Kerne · ' + (hw.memoryGb ? hw.memoryGb + ' GB' : 'RAM n/a')) + '</span>' +
    '<span>Long Tasks</span><span>' + esc(String(s.longTasks || 0) + ' (' + String(s.longTaskMs || 0) + ' ms)') + '</span>' +
    '<span>JS-Heap</span><span>' + esc(s.heapUsedMb !== null && s.heapUsedMb !== undefined ? s.heapUsedMb + ' MB' : 'n/a') + '</span>' +
    '<span>L1 WebGL</span><span>' + esc(webglStatus) + '</span>' +
    '<span>L2 Canvas</span><span>' + esc(canvasStatus) + '</span>' +
    '<span>L3 SVG Diff</span><span>' + esc(String(s.l3DomReused || 0) + ' wiederverwendet · ' + String(s.l3DomRecreated || 0) + ' aktualisiert') + '</span>' +
    '<span>Reduced-Motion</span><span>' + esc(hw.reducedMotion ? 'aktiv' : 'aus') + '</span>' +
    '<span>Sichtbarkeit</span><span>' + esc(s.hidden ? 'pausiert (Tab verborgen)' : 'sichtbar') + '</span>' +
    '<span>Aktive Effekte</span><span>' + esc(String(s.activeFx || 0) + ' aktiv · ' + String(s.droppedFx || 0) + ' übersprungen') + '</span>' +
    '</div>' +
    '<h2>Profilsteuerung</h2>' +
    '<div class="cfgbox"><div class="cfgrow">' +
      ['auto', 'full', 'spar', 'not'].map((m) =>
        '<button class="' + (s.mode === m ? 'primary' : 'ghost') + ' perf-mode" data-mode="' + esc(m) + '" type="button">' + esc(m) + '</button>').join('') +
    '</div></div>'
}
