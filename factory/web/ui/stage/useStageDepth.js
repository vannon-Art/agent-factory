import { useEffect, useRef } from 'react'

// Tiefe ist Ansicht, nicht Datenlage: hoechstens +/-1 aus der Zeigerlage,
// ein Frame pro Bewegung, kein Zustand im Store. Der Hook kennt nur das
// Element und die beiden Schalter, die ihn abschalten.
export function useStageDepth({ reducedMotion = false, qualityTier = 'full' } = {}) {
  const stageRef = useRef(null)
  const frame = useRef(0)
  const next = useRef({ x: 0, y: 0 })

  const setDepth = (x, y) => {
    const el = stageRef.current
    if (!el?.style?.setProperty) return
    el.style.setProperty('--pn-dx', x.toFixed(3))
    el.style.setProperty('--pn-dy', y.toFixed(3))
  }

  const reset = () => {
    if (frame.current) cancelAnimationFrame(frame.current)
    frame.current = 0
    next.current = { x: 0, y: 0 }
    setDepth(0, 0)
  }

  const onPointerMove = (event) => {
    if (reducedMotion || qualityTier === 'not') return
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    next.current = {
      x: ((event.clientX - rect.left) / rect.width - 0.5) * 2,
      y: ((event.clientY - rect.top) / rect.height - 0.5) * 2,
    }
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      setDepth(next.current.x, next.current.y)
    })
  }

  useEffect(() => {
    if (reducedMotion || qualityTier === 'not') reset()
  }, [reducedMotion, qualityTier])

  useEffect(() => () => {
    if (frame.current) cancelAnimationFrame(frame.current)
  }, [])

  return { stageRef, onPointerMove, reset }
}
