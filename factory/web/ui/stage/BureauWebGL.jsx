import React, { useEffect, useRef } from 'react'
import { createRainLayer } from '/ui/bureau-webgl.js'

// WebGL-Atmosphäre. Kein zweiter Renderer für Figuren; nur Regen und Dunst.
// Bei fehlendem WebGL oder reduzierter Bewegung bleibt die Fläche leer.
export function BureauWebGL({ enabled = true, intensity = 1 }) {
  const ref = useRef(null)

  useEffect(() => {
    if (!enabled) return undefined
    const canvas = ref.current
    const layer = createRainLayer(canvas)
    if (!layer) return undefined
    let raf = 0
    let alive = true
    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      layer.resize(rect.width, rect.height)
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    const loop = (time) => {
      if (!alive) return
      layer.render(time, intensity)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      alive = false
      cancelAnimationFrame(raf)
      observer.disconnect()
      layer.dispose()
    }
  }, [enabled, intensity])

  if (!enabled) return null
  return <canvas ref={ref} className="bureau-webgl" aria-hidden="true" />
}
