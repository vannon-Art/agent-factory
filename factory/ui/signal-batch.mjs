// Live-Signale werden gesammelt und in einem Takt verarbeitet. Ueberzaehlige
// werden verworfen statt angehaengt; aeltere Eintraege werden zusammengefasst.
export const DEFAULT_SIGNAL_LIMIT = 30

export function coalesceSignals(events = [], { max = DEFAULT_SIGNAL_LIMIT } = {}) {
  const list = Array.isArray(events) ? events : []
  const limit = Number.isFinite(Number(max)) && Number(max) > 0 ? Number(max) : DEFAULT_SIGNAL_LIMIT
  if (list.length <= limit) {
    return { kept: list.slice(), dropped: 0, summary: null }
  }
  const kept = list.slice(-limit)
  const dropped = list.length - limit
  return { kept, dropped, summary: `${dropped} ältere Signale zusammengefasst` }
}

export default coalesceSignals
