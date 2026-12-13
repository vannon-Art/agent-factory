import { useEffect, useRef, useState } from 'react'
import { durationFor, routeFrom, samplePath } from '/ui/bureau-motion.js'

// Bewegt Figuren entlang ihrer Wegpunkte. Der Hook kennt nur Start, Ziel und
// Pfad; er ändert keinen Zustand und keine Runtime. Bei `enabled = false`
// springt die Darstellung auf das Ziel, ohne Animation.
export function useBureauMotion(agents = [], enabled = true) {
  const [positions, setPositions] = useState(() => {
    const map = {}
    for (const agent of agents) map[agent.id] = { x: agent.x, y: agent.y }
    return map
  })
  const positionsRef = useRef(positions)
  const targetsRef = useRef({})
  const animationsRef = useRef(new Map())
  const rafRef = useRef(0)

  useEffect(() => {
    positionsRef.current = positions
  }, [positions])

  useEffect(() => {
    const next = { ...positionsRef.current }
    let changed = false
    for (const agent of agents) {
      const current = next[agent.id] || { x: agent.x, y: agent.y }
      const target = agent.target || { x: agent.x, y: agent.y }
      const previousTarget = targetsRef.current[agent.id]
      const targetChanged = !previousTarget || previousTarget.x !== target.x || previousTarget.y !== target.y
      targetsRef.current[agent.id] = target
      if (!enabled) {
        if (current.x !== target.x || current.y !== target.y) {
          next[agent.id] = { x: target.x, y: target.y }
          changed = true
        }
        animationsRef.current.delete(agent.id)
        continue
      }
      if (!targetChanged) continue
      const distance = Math.hypot(target.x - current.x, target.y - current.y)
      if (distance < 1) {
        next[agent.id] = { x: target.x, y: target.y }
        animationsRef.current.delete(agent.id)
        continue
      }
      // Der Pfad beginnt am aktuellen Stand und endet am neuen Ziel. Sonst
      // bleibt eine Figur nach dem Rueckweg im Gang stehen.
      const path = routeFrom(current, agent.path || [], target)
      animationsRef.current.set(agent.id, {
        path,
        start: performance.now(),
        duration: durationFor(path),
      })
      changed = true
    }
    if (changed) {
      positionsRef.current = next
      setPositions(next)
    }
  }, [agents, enabled])

  useEffect(() => {
    if (!enabled) return undefined
    const tick = (time) => {
      let active = false
      const next = { ...positionsRef.current }
      for (const [id, animation] of animationsRef.current) {
        const t = Math.min(1, (time - animation.start) / animation.duration)
        next[id] = samplePath(animation.path, t)
        if (t >= 1) animationsRef.current.delete(id)
        else active = true
      }
      positionsRef.current = next
      setPositions(next)
      if (active) rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafRef.current)
  }, [enabled, agents])

  return positions
}
