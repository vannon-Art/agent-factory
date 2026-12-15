// Ringpuffer des Debug-Live-Logs: begrenzt, mit Coalescing fuer
// Herzschlag/Fortschritt und einer Drop-Policy, die zuerst das
// Verzichtbare fallen laesst. Der Puffer ist Prozess-Gedaechtnis —
// die SQLite-Events bleiben die Wahrheit, der Puffer ist die Brille.

const COALESCE_TYPES = new Set([
  'manager.heartbeat', 'heartbeat',
  'session.digest', 'context.overflow', 'compression.applied',
])

const PROGRESS_TYPES = new Set([
  'session.digest', 'context.overflow', 'compression.applied',
])

function dropTier(type) {
  const t = String(type || '')
  if (COALESCE_TYPES.has(t)) return 0
  if (PROGRESS_TYPES.has(t)) return 1
  if (t === 'routing.pick' || t === 'routing.rotation') return 2
  return 3
}

export class DebugBuffer {
  constructor({ max = 2000 } = {}) {
    this.max = Math.max(1, Math.trunc(Number(max) || 2000))
    this.entries = []
    this.dropped = 0
    this.coalesced = 0
    this.droppedByType = {}
  }

  get size() { return this.entries.length }

  push(envelope) {
    if (!envelope || typeof envelope !== 'object') return null
    let key = null
    if (COALESCE_TYPES.has(envelope.type)) {
      key = `${envelope.type}|${envelope.jobId || ''}`
      const existing = this.entries.findIndex((entry) => entry.key === key)
      if (existing >= 0) {
        this.entries.splice(existing, 1)
        this.coalesced += 1
      }
    }
    this.entries.push({ env: envelope, key })
    while (this.entries.length > this.max) {
      const idx = this.#dropIndex()
      const [removed] = this.entries.splice(idx, 1)
      this.dropped += 1
      const type = removed.env.type || 'unknown'
      this.droppedByType[type] = (this.droppedByType[type] || 0) + 1
    }
    return envelope
  }

  #dropIndex() {
    for (let tier = 0; tier <= 3; tier += 1) {
      const idx = this.entries.findIndex((entry) => dropTier(entry.env.type) === tier)
      if (idx >= 0) return idx
    }
    return 0
  }

  replaySince(seq = 0, limit = Infinity) {
    const since = Math.max(0, Number(seq) || 0)
    return this.entries
      .filter((entry) => (Number(entry.env.seq) || 0) > since)
      .slice(0, limit)
      .map((entry) => entry.env)
  }

  stats() {
    return {
      size: this.entries.length,
      max: this.max,
      dropped: this.dropped,
      coalesced: this.coalesced,
      droppedByType: { ...this.droppedByType },
    }
  }

  clear() {
    this.entries = []
  }
}
