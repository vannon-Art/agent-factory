// Bewegung: Betriebssystem-Wunsch und Leistungsgrenze. Beides wird gemessen,
// nicht angenommen. Keine Animation haengt an einem Timer ohne Ereignis.
import { useEffect, useRef, useState } from 'react'

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const read = () => setReduced(query.matches)
    read()
    query.addEventListener('change', read)
    return () => query.removeEventListener('change', read)
  }, [])
  return reduced
}

// Bildrate messen: 40 Frames nach dem Start der Szene. Unter 45 fps werden
// Partikel und schwere Filter abgeschaltet, statt dass die Bedienung ruckelt.
export function usePerformanceGuard(active) {
  const [low, setLow] = useState(false)
  const done = useRef(false)
  useEffect(() => {
    if (!active || done.current || typeof requestAnimationFrame !== 'function') return undefined
    done.current = true
    let frames = 0
    let started = performance.now()
    let raf = 0
    const step = (now) => {
      frames += 1
      if (frames >= 40) {
        const fps = (frames / Math.max(1, now - started)) * 1000
        if (fps < 45) setLow(true)
        return
      }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [active])
  return low
}

// Ereignisse aus dem Status ableiten: Start, Abschluss, Blockade, Level-up.
// Jedes Ereignis nennt den echten Zustand, der sich geaendert hat.
export function diffEvents(previous, next) {
  if (!next) return []
  const before = previous || { jobs: [], level: null }
  const events = []
  const old = new Map((before.jobs || []).map((job) => [job.id, String(job.state)]))
  for (const job of next.jobs || []) {
    const was = old.get(job.id)
    const now = String(job.state)
    if (was === now) continue
    if (now === 'running' && was !== 'running') events.push({ kind: 'start', jobId: job.id, role: job.role })
    if (now === 'complete' || now === 'done') events.push({ kind: 'done', jobId: job.id, role: job.role })
    if (now === 'failed' || now === 'blocked') events.push({ kind: 'blocked', jobId: job.id, role: job.role })
  }
  if (before.level !== null && next.level !== null && next.level > before.level) {
    events.push({ kind: 'level', level: next.level })
  }
  return events
}
