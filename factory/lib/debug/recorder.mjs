// Debug-Recorder: haengt am bestehenden Event-Bus, normalisiert jedes
// Event, filtert nach Dimension und stellt es verzoegert in den
// Live-Log-Kanal. Die SQLite-Events (emit) bleiben die Wahrheit —
// der Recorder ist die Brille davor: Puffer + Drossel + Filter.
import { DebugBuffer } from './buffer.mjs'
import { DEBUG_DIMENSIONS, clampDebugInt, dimensionForType } from './config.mjs'
import { normalizeEvent } from './parser.mjs'

export function createDebugRecorder({ config, buffer } = {}) {
  let cfg = config || { enabled: false, track: [], flushMs: 250, liveDelayMs: 100, bufferMax: 2000 }
  const buf = buffer || new DebugBuffer({ max: cfg.bufferMax || 2000 })
  const subscribers = new Set()
  let pending = []
  let timer = null
  let runStartMs = null
  let received = 0
  let filtered = 0
  let sent = 0
  let attachedBus = null
  let attachedHandler = null

  function schedule() {
    if (timer || pending.length === 0) return
    timer = setTimeout(() => { timer = null; flushNow() }, cfg.flushMs)
    timer.unref?.()
  }

  function flushNow() {
    const now = Date.now()
    const ready = []
    const rest = []
    for (const item of pending) {
      if (now - item.at >= cfg.liveDelayMs) ready.push(item)
      else rest.push(item)
    }
    pending = rest
    for (const item of ready) {
      sent += 1
      for (const fn of [...subscribers]) {
        try { fn(item.env) } catch { /* ein kaputter Konsument reisst den Kanal nicht */ }
      }
    }
    if (pending.length > 0) schedule()
    return ready.length
  }

  function handle(envelope) {
    if (!cfg.enabled) return false
    const dim = dimensionForType(envelope?.type)
    if (dim !== 'core' && !cfg.track.includes(dim)) {
      filtered += 1
      return false
    }
    if (runStartMs === null) {
      const parsed = Date.parse(envelope?.t || envelope?.at || '')
      if (Number.isFinite(parsed)) runStartMs = parsed
    }
    const normalized = normalizeEvent(envelope, { runStartMs })
    buf.push(normalized)
    pending.push({ env: normalized, at: Date.now() })
    // `pending` ist sonst ungedeckelt: bei voller Live-Verzoegerung waechst
    // die Warteschlange ohne Grenze, waehrend der Puffer laengst deckelt.
    const cap = Math.max(10, cfg.bufferMax || 2000)
    if (pending.length > cap) pending.splice(0, pending.length - cap)
    received += 1
    schedule()
    return true
  }

  const recorder = {
    get config() { return cfg },
    get buffer() { return buf },
    handle,
    flushNow,
    attach(bus) {
      if (attachedBus || !bus?.on) return recorder
      attachedHandler = (ev) => handle(ev)
      attachedBus = bus
      bus.on('event', attachedHandler)
      return recorder
    },
    detach() {
      if (attachedBus && attachedHandler) attachedBus.off?.('event', attachedHandler)
      attachedBus = null
      attachedHandler = null
      if (timer) { clearTimeout(timer); timer = null }
      pending = []
    },
    subscribe(fn) {
      subscribers.add(fn)
      return () => subscribers.delete(fn)
    },
    setConfig(next) {
      cfg = { ...cfg, ...next }
      if (next?.bufferMax) buf.max = next.bufferMax
      return cfg
    },
    updateConfig(partial = {}) {
      const next = { ...cfg }
      if (Array.isArray(partial.track)) {
        const wanted = new Set(partial.track.map((item) => String(item).trim().toLowerCase()))
        next.track = DEBUG_DIMENSIONS.filter((dim) => wanted.has(dim))
      }
      if (partial.flushMs !== undefined) next.flushMs = clampDebugInt(partial.flushMs, cfg.flushMs, 0, 60000)
      if (partial.liveDelayMs !== undefined) next.liveDelayMs = clampDebugInt(partial.liveDelayMs, cfg.liveDelayMs, 0, 5000)
      if (partial.bufferMax !== undefined) {
        next.bufferMax = clampDebugInt(partial.bufferMax, cfg.bufferMax, 10, 100000)
        buf.max = next.bufferMax
      }
      cfg = next
      return cfg
    },
    stats() {
      return {
        enabled: cfg.enabled,
        track: [...cfg.track],
        received,
        filtered,
        sent,
        subscribers: subscribers.size,
        buffer: buf.stats(),
      }
    },
  }
  return recorder
}
