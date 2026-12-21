// Der Wecker des Daemons: zieht die Warteschlange nach einem Neustart leer
// und fragt regelmaessig nach, statt nur auf den naechsten Klick zu warten.
// Ein Lauf zur Zeit; Fehler werden gemeldet, nie still geschluckt.
export function createDaemonTicker({ tick, intervalMs = 4000, onError = () => {} } = {}) {
  if (typeof tick !== 'function') throw new Error('createDaemonTicker: tick fehlt')
  const every = Number.isInteger(intervalMs) && intervalMs > 0 ? intervalMs : 4000
  let timer = null
  let running = false
  function kick() {
    if (running) return Promise.resolve(false)
    running = true
    return Promise.resolve()
      .then(() => tick())
      .then(() => true, (error) => { onError(error); return false })
      .finally(() => { running = false })
  }
  function start() {
    if (timer) return
    kick()
    timer = setInterval(kick, every)
    if (timer && typeof timer.unref === 'function') timer.unref()
  }
  function stop() {
    if (timer) clearInterval(timer)
    timer = null
  }
  return { kick, start, stop, get active() { return Boolean(timer) }, get intervalMs() { return every } }
}

// Liest das Intervall aus der Umgebung; unbrauchbare Werte fallen auf 4 s.
export function tickIntervalFromEnv(env = process.env) {
  const raw = Number(env.FACTORY_TICK_INTERVAL_MS)
  return Number.isFinite(raw) && raw >= 250 ? Math.round(raw) : 4000
}
