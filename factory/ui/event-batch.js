// Ein Satz Events wird zu einem Zustandswechsel zusammengefasst: dieselben
// Events, dieselbe Reihenfolge, nur ein Render statt zwanzig.
export function mergeEventBatch(state, batch, isVisible) {
  const seen = new Set((state.recentEvents || []).map((item) => item.id))
  const recent = [...(state.recentEvents || [])]
  let events = state.events || []
  let lastEventId = state.lastEventId || 0
  for (const item of batch) {
    const ev = item.ev
    if (!seen.has(ev.id)) {
      seen.add(ev.id)
      recent.push(ev)
    }
    lastEventId = Math.max(lastEventId, Number(ev.id) || 0)
    if (isVisible(ev)) events = [{ ...ev, _fresh: Boolean(item.fresh) }, ...events].slice(0, 260)
  }
  // Der Einschlag-Effekt („fresh“) lief bisher fuer jedes Event und malte bei
  // einem Sturm dutzende Hintergruende gleichzeitig — der teuerste Posten der
  // Huelle. Nur die drei neuesten behalten ihn; der Rest ist schon gelesen.
  let freshLeft = 3
  const trimmed = events.map((entry) => {
    if (!entry._fresh) return entry
    freshLeft -= 1
    return freshLeft >= 0 ? entry : { ...entry, _fresh: false }
  })
  return { recentEvents: recent.slice(-20), lastEventId, events: trimmed }
}

// Event-Sturm bündeln. Die Hülle rendert pro Event neu; bei Trace, Status und
// Routing sind das dutzende Render pro Sekunde, während die Bühne zeichnet.
// Hier wird gesammelt und in einem Satz abgegeben — dieselben Events, weniger
// Renders. Reine Funktion plus Timer, keine Kenntnis des Stores.
export function createEventBatcher({ flush, delayMs = 120, maxBatch = 240, timer = setTimeout, clear = clearTimeout } = {}) {
  let pending = []
  let handle = 0

  const run = () => {
    handle = 0
    if (!pending.length) return
    const batch = pending
    pending = []
    flush(batch)
  }

  return {
    push(item) {
      pending.push(item)
      if (pending.length >= maxBatch) { run(); return }
      if (!handle) handle = timer(run, delayMs)
    },
    flushNow() {
      if (handle) { clear(handle); handle = 0 }
      run()
    },
    size() {
      return pending.length
    },
  }
}
