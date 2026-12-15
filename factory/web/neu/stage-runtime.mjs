// Laufzeit-Bruecke der Canvas-Buehne zum UI-Scheduler: liest den Snapshot nur
// bei neuer Version, erzeugt Partikel/Pakete einmal je Ereignis-ID und liefert
// die aktiven Posen je Figur fuer die Zeichen-Schicht. Kein React, kein DOM,
// keine eigenen Timer und keine erfundenen Ereignisse.
const MAX_SPAWNS = 64
const FALLBACK_COLOR = '#dcff4a'

export function processScheduler(scheduler, state, { width, height, reduced = false, lowPower = false } = {}) {
  const snapshot = scheduler?.getSnapshot?.()
  if (!snapshot || snapshot.version === state.anim?.version) return false
  state.anim = { version: snapshot.version, list: snapshot.active }
  let spawned = false
  if (!state.spawns) state.spawns = new Set()
  if (!state.packets) state.packets = []
  if (!state.particles) state.particles = []
  for (const record of snapshot.active) {
    if (state.spawns.has(record.eventId)) continue
    state.spawns.add(record.eventId)
    if (state.spawns.size > MAX_SPAWNS) state.spawns.delete(state.spawns.values().next().value)
    spawned = true
    const fig = state.graph.nodes.find((node) => node.kind === 'figure' && node.label === record.target)
    const jobNode = record.jobId ? state.graph.nodes.find((node) => node.id === 'job-' + record.jobId) : null
    const color = record.fx?.color || (record.motion === 'failed' ? '#ff6961' : record.class === 'job.blocked' ? '#ffbe55' : FALLBACK_COLOR)
    if (record.fx && !reduced && !lowPower) {
      const ox = fig ? fig.x : width / 2
      const oy = fig ? fig.y : height * 0.55
      for (let index = 0; index < 14; index += 1) {
        state.particles.push({
          x: ox + (Math.random() - 0.5) * 60,
          y: oy + (Math.random() - 0.5) * 30,
          vx: (Math.random() - 0.5) * 60,
          vy: -40 - Math.random() * 60,
          life: 1,
          color,
        })
      }
    }
    // Paket nur bei echtem Auftragsereignis mit bekanntem Auftrag und Figur.
    const motion = record.motion
    if (jobNode && fig && !reduced && ['done', 'failed', 'assigned', 'work'].includes(motion)) {
      const label = motion === 'done' ? 'FERTIG' : motion === 'failed' ? 'FEHLER' : 'ARBEIT'
      state.packets.push({
        fromId: jobNode.id,
        toId: fig.id,
        label,
        color,
        progress: 0,
        speed: 0.9,
        eventId: record.eventId,
      })
    }
  }
  return spawned
}

export function visualsFor(scheduler, graph, at) {
  const map = new Map()
  if (!scheduler?.visualFor) return map
  for (const node of graph.nodes) {
    if (node.kind !== 'figure') continue
    const visual = scheduler.visualFor(node.label, at)
    if (visual) map.set(node.id, visual)
  }
  return map
}
