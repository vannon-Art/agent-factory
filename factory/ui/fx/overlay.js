// FX-Overlay: ein eigenes Canvas ueber der Szene, raeumlich maskiert.
//
// Einsatz: eigenes Canvas-Element ueber der Buehne, ausdruecklich keine Schicht
// in `BureauStage` — die Buehne wird gerade umgebaut, und ein Interface, das
// sich bewegt, ist kein Fundament. Die Maske kommt aus `layout-mask.js`
// (Fenster und Figuren aus `bureau-layout.js`), nicht aus diesem Modul.
//
// Warum ein eigener Puffer: Die Partikel werden erst auf eine leere Flaeche
// gezeichnet und dann mit `destination-in` an der Maske beschnitten. Damit ist
// "kein Schnee im Raum" eine Eigenschaft des Renderers, nicht eine Regel, an
// die sich jedes Partikelmodul erinnern muss.
//
// Schnittstelle (alles optional ausser `canvas`):
//   const fx = createFxOverlay(canvas, { scene, mask, params, seed, auto })
//   fx.setScene({ width, height })      // CSS-Pixel der Szene
//   fx.setMask(mask)                    // Rechtecke/Polygone; [] = ganze Szene
//   fx.setParams({ density, wind, intensity, speed, effects })
//   fx.setPreset('idle'|'busy'|'alert'|'escalation')
//   fx.impulse(1)                       // einmalige Boe
//   fx.burst({ x, y, count, color })    // Funken an einem Ereignis
//   fx.start() / fx.stop() / fx.advance(ms) / fx.render()
//   fx.getStats() -> { fps, frameMs, particles, masked }
//   fx.destroy()
//
// `auto: false` schaltet die eigene rAF-Schleife ab; dann treibt der zentrale
// Scheduler (`factory/ui/scheduler.js`) den Layer mit `advance(ms)` und
// `render()`. Zwei Uhren nebeneinander waeren genau der zweite Animationspfad,
// den die UI-Architektur verbietet — im Buero laeuft der Layer deshalb nur im
// Scheduler-Takt.
import { buildMaskPath, maskBounds, normalizeMask } from './mask.js'
import { createRng, createWind } from './wind.js'
import { createWeather } from './weather.js'
import { createReflections, createSparks } from './accents.js'
import { createSprites } from './sprites.js'

export const DEFAULT_PARAMS = Object.freeze({
  density: 1,
  wind: 1,
  intensity: 1,
  speed: 1,
  effects: Object.freeze({ snow: true, dust: true, rain: false, glints: true, sparks: true }),
})

// Presets fuer das Buero-UI: im Leerlauf ruhig, bei Eskalation deutlich mehr.
export const PRESETS = Object.freeze({
  idle: Object.freeze({ density: 0.55, wind: 0.45, intensity: 0.5 }),
  busy: Object.freeze({ density: 1, wind: 1, intensity: 1 }),
  alert: Object.freeze({ density: 1.4, wind: 1.6, intensity: 1.4 }),
  escalation: Object.freeze({ density: 1.9, wind: 2.2, intensity: 1.8 }),
})

const FIXED_MS = 1000 / 60
const MAX_FRAME_MS = 60

function mergeParams(base, partial = {}) {
  return {
    ...base,
    ...partial,
    effects: { ...base.effects, ...(partial.effects || {}) },
  }
}

export function createFxOverlay(canvas, options = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') throw new Error('createFxOverlay: Canvas fehlt')
  const ctx = canvas.getContext('2d')
  const buffer = document.createElement('canvas')
  const bctx = buffer.getContext('2d')
  const sprites = createSprites()
  const rng = createRng(options.seed ?? 7)
  const wind = createWind({ rng })
  const weather = {
    snow: createWeather('snow', { seed: 3 }),
    dust: createWeather('dust', { seed: 7 }),
    rain: createWeather('rain', { seed: 11 }),
  }
  const reflections = createReflections()
  const sparks = createSparks()
  const maxDpr = options.maxDpr ?? 2

  let params = mergeParams(DEFAULT_PARAMS, options.params)
  let scene = { width: 0, height: 0, ...(options.scene || {}) }
  let shapes = normalizeMask(options.mask)
  let path = null
  let bounds = null
  let width = 0
  let height = 0
  let dpr = 1
  let time = 0
  let auto = options.auto !== false
  let running = false
  let raf = 0
  let last = 0
  let acc = 0
  let fps = 0
  let frameMs = 0
  let frames = 0
  let windowStart = 0

  const syncBounds = () => {
    const hull = shapes.length ? maskBounds(shapes) : null
    bounds = hull || { x: 0, y: 0, w: Math.max(1, width), h: Math.max(1, height) }
    for (const kind of Object.keys(weather)) weather[kind].resize(bounds)
  }

  const applyDensity = () => {
    for (const kind of Object.keys(weather)) {
      weather[kind].setDensity(params.effects[kind] ? params.density : 0)
    }
  }

  const ensureSize = () => {
    const cssW = scene.width || canvas.clientWidth || 0
    const cssH = scene.height || canvas.clientHeight || 0
    const ratio = Math.max(1, Math.min(maxDpr, window.devicePixelRatio || 1))
    if (cssW === width && cssH === height && ratio === dpr) return
    width = Math.max(1, Math.round(cssW))
    height = Math.max(1, Math.round(cssH))
    dpr = ratio
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    buffer.width = canvas.width
    buffer.height = canvas.height
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    syncBounds()
  }

  const advance = (ms) => {
    const seconds = (Math.min(MAX_FRAME_MS, Math.max(0, ms)) / 1000) * params.speed
    if (!seconds) return
    time += seconds
    const gust = wind.step(seconds, params.wind)
    for (const kind of Object.keys(weather)) weather[kind].step(seconds, gust)
    sparks.step(seconds)
  }

  const render = () => {
    ensureSize()
    if (!bounds) syncBounds()
    ctx.clearRect(0, 0, width, height)
    bctx.clearRect(0, 0, width, height)
    if (params.effects.snow) weather.snow.draw(bctx, sprites, params.intensity)
    if (params.effects.dust) weather.dust.draw(bctx, sprites, params.intensity)
    if (params.effects.rain) weather.rain.draw(bctx, sprites, params.intensity)
    if (params.effects.glints) {
      reflections.draw(bctx, { time, width, height, intensity: params.intensity, sprites })
    }
    if (shapes.length) {
      if (!path) path = buildMaskPath(shapes)
      bctx.globalCompositeOperation = 'destination-in'
      bctx.fillStyle = '#000'
      bctx.fill(path)
      bctx.globalCompositeOperation = 'source-over'
    }
    ctx.drawImage(buffer, 0, 0, width, height)
    // Funken gehoeren ins Zimmer: sie entstehen an einem Ereignis, nicht im
    // Fensterlicht. Deshalb unbeschnitten, aber mit eigener Obergrenze.
    if (params.effects.sparks) sparks.draw(ctx, sprites)
  }

  const loop = (now) => {
    if (!running) return
    raf = requestAnimationFrame(loop)
    const delta = last ? Math.min(MAX_FRAME_MS, now - last) : FIXED_MS
    last = now
    acc += delta
    while (acc >= FIXED_MS) {
      advance(FIXED_MS)
      acc -= FIXED_MS
    }
    const started = performance.now()
    render()
    frameMs = frameMs ? frameMs * 0.85 + (performance.now() - started) * 0.15 : performance.now() - started
    // Bildrate im Sekundenfenster: eine echte Zahl, keine Schaetzung aus deltas.
    frames += 1
    if (!windowStart) windowStart = now
    else if (now - windowStart >= 1000) {
      fps = (frames * 1000) / (now - windowStart)
      frames = 0
      windowStart = now
    }
  }

  const api = {
    start() {
      if (!auto || running) return api
      running = true
      last = 0
      acc = 0
      ensureSize()
      syncBounds()
      applyDensity()
      raf = requestAnimationFrame(loop)
      return api
    },
    stop() {
      running = false
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      return api
    },
    setScene(next = {}) {
      scene = { ...scene, ...next }
      ensureSize()
      return api
    },
    setMask(next = []) {
      shapes = normalizeMask(next)
      path = null
      syncBounds()
      return api
    },
    getMask() {
      return shapes
    },
    setParams(partial = {}) {
      const before = params
      params = mergeParams(params, partial)
      if (before.density !== params.density || before.effects !== params.effects) applyDensity()
      return api
    },
    getParams() {
      return { ...params, effects: { ...params.effects } }
    },
    setPreset(name) {
      const preset = PRESETS[name]
      if (!preset) throw new Error(`setPreset: unbekanntes Preset "${name}"`)
      return api.setParams(preset)
    },
    impulse(power = 1) {
      wind.impulse(power)
      return api
    },
    burst(opts = {}) {
      sparks.burst(opts)
      return api
    },
    advance(ms) {
      advance(ms)
      return api
    },
    render() {
      render()
      return api
    },
    getStats() {
      return {
        fps: Math.round(fps),
        frameMs: Number(frameMs.toFixed(2)),
        particles: Object.keys(weather).reduce((sum, kind) => sum + weather[kind].count, 0) + sparks.count,
        masked: shapes.length > 0,
        width,
        height,
        dpr,
      }
    },
    destroy() {
      api.stop()
      sprites.clear()
      sparks.clear()
      if (typeof observer?.disconnect === 'function') observer.disconnect()
    },
  }

  // Groessenaenderungen des Canvas abfangen, ohne einen zweiten Frame-Loop.
  const observer = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => {
      if (auto) ensureSize()
      else {
        ensureSize()
        render()
      }
    })
    : null
  if (observer) observer.observe(canvas)

  applyDensity()
  if (auto) api.start()
  return api
}
