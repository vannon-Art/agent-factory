import React, { useEffect, useRef } from 'react'
import { drawBureauFloor } from '/ui/bureau-canvas.js'

// Canvas 2D für Boden, Perspektive und Licht. Keine Figuren, keine Klicks.
export function BureauCanvas({ scene, variant, positions = {}, animated = true }) {
  const ref = useRef(null)
  const sceneRef = useRef(scene)
  const positionsRef = useRef(positions)
  sceneRef.current = scene
  positionsRef.current = positions

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return undefined
    let raf = 0
    const draw = (time = 0) => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const width = Math.max(1, Math.round(rect.width * dpr))
      const height = Math.max(1, Math.round(rect.height * dpr))
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      drawBureauFloor(ctx, { width, height, scene: sceneRef.current, positions: positionsRef.current, time })
    }
    const loop = (time) => {
      draw(time)
      if (animated) raf = requestAnimationFrame(loop)
    }
    draw(0)
    if (animated) raf = requestAnimationFrame(loop)
    const observer = new ResizeObserver(() => draw(performance.now()))
    observer.observe(canvas)
    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
    }
  }, [animated, scene])

  return <canvas ref={ref} className="bureau-canvas" aria-hidden="true" />
}
