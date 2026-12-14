import React, { useEffect, useRef, useState } from 'react'
import { buildGraph, stepPhysics, syncTargets, byDepth, depthScale } from './stage-graph.mjs'
import { portraitCache } from './portraits.js'

// Canvas-Bühne 2,5D: Hintergrund, Graph, Vordergrund. Drei Ebenen mit
// unterschiedlicher Parallax-Geschwindigkeit, Tiefensortierung, Schatten und
// einer Kamera mit Feder. Der Graph zeigt echte Runtime-Zustände; ohne Ereignis
// steht er still. Bei reduzierter Bewegung entfallen Parallax und Partikel.
const NODE_COLORS = {
  laeuft: '#22d3ee', wartet: '#94a3b8', blockiert: '#f59e0b', fehler: '#f87171', fertig: '#34d399', idle: '#7c86ad',
}

export function StageCanvas({ status, fx, reduced, lowPower, onSelect, onStats }) {
  const canvasRef = useRef(null)
  const stateRef = useRef({
    graph: { nodes: [], edges: [] },
    previous: [],
    camera: { x: 0, y: 0, zoom: 1, vx: 0, vy: 0, targetZoom: 1 },
    pointer: { x: 0, y: 0, active: false },
    drag: null,
    particles: [],
    size: { width: 720, height: 320 },
    time: 0,
  })
  const [selected, setSelected] = useState(null)

  // Graphen bei echter Zustandsaenderung neu bauen, Ziele stabil halten.
  useEffect(() => {
    const state = stateRef.current
    const size = state.size
    const graph = buildGraph(status, size)
    syncTargets(graph.nodes, state.previous)
    stateRef.current.graph = graph
    stateRef.current.previous = graph.nodes
  }, [status])

  useEffect(() => {
    if (!fx) return
    const state = stateRef.current
    const color = NODE_COLORS[fx.kind === 'blocked' ? 'blockiert' : fx.kind === 'level' ? 'fertig' : 'laeuft']
    const count = lowPower || reduced ? 0 : 14
    for (let i = 0; i < count; i += 1) {
      state.particles.push({
        x: state.size.width / 2 + (Math.random() - 0.5) * 80,
        y: state.size.height * 0.55,
        vx: (Math.random() - 0.5) * 60,
        vy: -40 - Math.random() * 60,
        life: 1,
        color,
      })
    }
  }, [fx, lowPower, reduced])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d', { alpha: true })
    const state = stateRef.current
    const dprCap = () => (lowPower ? 1.5 : 2)
    let raf = 0
    let last = performance.now()
    let visible = true
    let frames = 0
    let slowFrames = 0

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap())
      state.size = { width: Math.max(1, rect.width), height: Math.max(1, rect.height) }
      canvas.width = Math.round(state.size.width * dpr)
      canvas.height = Math.round(state.size.height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    const onVisibility = () => { visible = !document.hidden }
    document.addEventListener('visibilitychange', onVisibility)

    const drawBackground = (width, height, par) => {
      const sky = ctx.createLinearGradient(0, 0, 0, height)
      sky.addColorStop(0, '#101736')
      sky.addColorStop(1, '#0b0e1a')
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, width, height)
      // Parallax: ferne Lichtinseln wandern langsamer als der Graph.
      ctx.save()
      ctx.globalAlpha = 0.5
      for (let i = 0; i < 5; i += 1) {
        const x = ((i * width) / 5 + par.x * 12 + 40) % (width + 120)
        const y = height * (0.24 + (i % 3) * 0.1) + par.y * 6
        const glow = ctx.createRadialGradient(x, y, 0, x, y, 70)
        glow.addColorStop(0, 'rgba(139,92,246,0.22)')
        glow.addColorStop(1, 'rgba(139,92,246,0)')
        ctx.fillStyle = glow
        ctx.beginPath()
        ctx.arc(x, y, 70, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
      // Boden mit Perspektive.
      const floor = ctx.createLinearGradient(0, height * 0.62, 0, height)
      floor.addColorStop(0, 'rgba(139,92,246,0.08)')
      floor.addColorStop(1, 'rgba(11,14,26,0.9)')
      ctx.fillStyle = floor
      ctx.fillRect(0, height * 0.62, width, height * 0.38)
    }

    const hit = (x, y) => {
      const camera = state.camera
      const nodes = [...state.graph.nodes].sort(byDepth).reverse()
      for (const node of nodes) {
        const nx = (node.x - camera.x) * camera.zoom
        const ny = (node.y - camera.y) * camera.zoom
        const radius = Math.max(22, (node.radius || 16) * depthScale(node.depth) * camera.zoom)
        if ((x - nx) ** 2 + (y - ny) ** 2 <= radius ** 2) return node
      }
      return null
    }

    const frame = (now) => {
      raf = requestAnimationFrame(frame)
      if (!visible) return
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      state.time += dt
      const { width, height } = state.size
      const camera = state.camera
      // Kamera-Feder und Grenzen.
      camera.zoom += (camera.targetZoom - camera.zoom) * 0.18
      camera.zoom = Math.max(0.6, Math.min(2.2, camera.zoom))
      const clampX = (width * 0.3) / camera.zoom
      const clampY = (height * 0.3) / camera.zoom
      camera.x = Math.max(-clampX, Math.min(clampX, camera.x + camera.vx))
      camera.y = Math.max(-clampY, Math.min(clampY, camera.y + camera.vy))
      camera.vx *= 0.86
      camera.vy *= 0.86

      stepPhysics(state.graph.nodes, dt)
      drawBackground(width, height, state.pointer)
      ctx.save()
      ctx.translate(-camera.x * camera.zoom, -camera.y * camera.zoom)
      ctx.scale(camera.zoom, camera.zoom)

      const byId = new Map(state.graph.nodes.map((node) => [node.id, node]))
      // Kanten: Fluss nur bei laufender Arbeit.
      for (const edge of state.graph.edges) {
        const a = byId.get(edge.from)
        const b = byId.get(edge.to)
        if (!a || !b) continue
        ctx.strokeStyle = edge.flow ? 'rgba(34,211,238,0.65)' : 'rgba(124,134,173,0.28)'
        ctx.lineWidth = edge.flow ? 2 : 1
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        const mx = (a.x + b.x) / 2
        const my = (a.y + b.y) / 2 - 18
        ctx.quadraticCurveTo(mx, my, b.x, b.y)
        ctx.stroke()
        if (edge.flow) {
          const t = (state.time * 0.9 + (edge.from.length % 10) / 10) % 1
          const px = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * mx + t * t * b.x
          const py = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * my + t * t * b.y
          ctx.fillStyle = 'rgba(34,211,238,0.95)'
          ctx.beginPath()
          ctx.arc(px, py, 2.6, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      // Knoten: hinten zuerst, Groesse und Schatten folgen der Tiefe.
      for (const node of [...state.graph.nodes].sort(byDepth)) {
        const scale = depthScale(node.depth)
        const radius = (node.radius || 16) * scale
        const color = NODE_COLORS[node.state] || NODE_COLORS.idle
        ctx.save()
        ctx.globalAlpha = 0.25 + scale * 0.6
        ctx.fillStyle = 'rgba(4,6,14,0.55)'
        ctx.beginPath()
        ctx.ellipse(node.x, node.y + radius * 0.9, radius * 1.1, radius * 0.35, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 1
        ctx.beginPath()
        ctx.arc(node.x, node.y, radius, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(20,26,46,0.95)'
        ctx.fill()
        ctx.lineWidth = selected === node.id ? 3 : 2
        ctx.strokeStyle = color
        ctx.stroke()
        // Portraet im Knoten, wenn vorgeladen.
        if (node.kind === 'figure') {
          const image = portraitCache.get(node.role)
          if (image && image.complete) {
            ctx.save()
            ctx.beginPath()
            ctx.arc(node.x, node.y, radius - 3, 0, Math.PI * 2)
            ctx.clip()
            ctx.drawImage(image, node.x - radius + 3, node.y - radius + 3, (radius - 3) * 2, (radius - 3) * 2)
            ctx.restore()
          }
        }
        if (node.state === 'laeuft') {
          ctx.globalAlpha = 0.35 + Math.sin(state.time * 3) * 0.2
          ctx.beginPath()
          ctx.arc(node.x, node.y, radius + 5, 0, Math.PI * 2)
          ctx.strokeStyle = color
          ctx.lineWidth = 2
          ctx.stroke()
          ctx.globalAlpha = 1
        }
        // Beschriftung gecacht messen: kein Text-Layout pro Frame neu.
        // Auftraege tragen ihren langen Text nur im gewaehlten Knoten; sonst
        // wuerden sich die Zeilen auf der kleinen Flaeche gegenseitig verdecken.
        ctx.font = '10px "Mono", monospace'
        ctx.fillStyle = node.kind === 'guild' ? 'rgba(168,178,216,0.9)' : 'rgba(242,244,255,0.95)'
        ctx.textAlign = 'center'
        const caption = node.kind === 'guild'
          ? node.label + ' · ' + node.count
          : node.kind === 'quest'
            ? (selected === node.id ? String(node.label || '').slice(0, 28) : '')
            : String(node.label || '').slice(0, 14)
        if (caption) {
          // Beschriftung über dem Knoten: unten kollidieren Name und nächste
          // Reihe auf Handy-Breite.
          const labelY = node.y - radius - 6
          ctx.fillText(caption, node.x, labelY)
        }
        ctx.restore()
      }
      ctx.restore()

      // Vordergrund: Partikel und Vignette.
      for (const particle of state.particles) {
        particle.x += particle.vx * dt
        particle.y += particle.vy * dt
        particle.life -= dt * 0.9
        ctx.globalAlpha = Math.max(0, particle.life)
        ctx.fillStyle = particle.color
        ctx.beginPath()
        ctx.arc(particle.x + state.pointer.x * -0.02, particle.y, 2, 0, Math.PI * 2)
        ctx.fill()
      }
      state.particles = state.particles.filter((particle) => particle.life > 0)
      ctx.globalAlpha = 1

      // Messung: Bildrate und langsame Frames, echte Zahlen aus einem Fenster
      // von zwei Sekunden. Keine Schaetzung, keine Wunschzahl.
      frames += 1
      if (dt > 0.02) slowFrames += 1
      if (!state.windowStart) state.windowStart = now
      if (now - state.windowStart >= 2000) {
        const seconds = (now - state.windowStart) / 1000
        state.lastStats = { fps: Math.round(frames / seconds), slow: slowFrames, frames, dpr: Math.min(window.devicePixelRatio || 1, dprCap()) }
        onStats?.(state.lastStats)
        frames = 0
        slowFrames = 0
        state.windowStart = now
      }
    }
    raf = requestAnimationFrame(frame)

    // Bedienung: Tippen waehlt, Ziehen verschiebt, leere Flaeche schiebt die Kamera.
    let downAt = null
    const pointerPos = (event) => {
      const rect = canvas.getBoundingClientRect()
      return { x: event.clientX - rect.left, y: event.clientY - rect.top }
    }
    const onDown = (event) => {
      const point = pointerPos(event)
      state.pointer = { ...point, active: true }
      const node = hit(point.x, point.y)
      downAt = { ...point, node, time: performance.now() }
      if (node) state.drag = { node, start: point, x0: node.x, y0: node.y }
      canvas.setPointerCapture?.(event.pointerId)
    }
    const onMove = (event) => {
      const point = pointerPos(event)
      state.pointer = { x: point.x, y: point.y, active: true }
      if (state.drag) {
        const { node, start, x0, y0 } = state.drag
        node.dragging = true
        node.x = x0 + (point.x - start.x) / state.camera.zoom
        node.y = y0 + (point.y - start.y) / state.camera.zoom
        node.tx = node.x
        node.ty = node.y
      } else if (downAt) {
        state.camera.vx = (downAt.x - point.x) * 0.0006
        state.camera.vy = (downAt.y - point.y) * 0.0006
      }
    }
    const onUp = (event) => {
      const point = pointerPos(event)
      const quick = downAt && performance.now() - downAt.time < 280
      const moved = downAt && Math.hypot(point.x - downAt.x, point.y - downAt.y) < 8
      if (state.drag) state.drag.node.dragging = false
      state.drag = null
      if (quick && moved && downAt?.node) {
        setSelected(downAt.node.id)
        onSelect?.(downAt.node)
      } else if (quick && moved && !downAt?.node) {
        setSelected(null)
        onSelect?.(null)
      }
      downAt = null
    }
    const onWheel = (event) => {
      event.preventDefault()
      state.camera.targetZoom = Math.max(0.6, Math.min(2.2, state.camera.zoom - event.deltaY * 0.0015))
    }
    const onDouble = () => {
      state.camera.vx = 0
      state.camera.vy = 0
      state.camera.targetZoom = 1
      state.camera.x = 0
      state.camera.y = 0
    }
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointerleave', onUp)
    canvas.addEventListener('wheel', onWheel, { passive: false })
    canvas.addEventListener('dblclick', onDouble)

    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointerleave', onUp)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('dblclick', onDouble)
    }
  }, [lowPower, onSelect, reduced, selected, onStats])

  const node = selected ? stateRef.current.graph.nodes.find((entry) => entry.id === selected) : null
  return (
    <div className="n-canvas-wrap">
      <canvas ref={canvasRef} className="n-canvas" aria-label="Spielbühne mit Figuren, Aufträgen und Gilden. Tippen wählt, Ziehen verschiebt." role="img" />
      {node ? (
        <div className="n-canvas-card" role="status">
          <b>{node.label}</b>
          <span>{node.kind === 'quest' ? 'Auftrag' : node.kind === 'guild' ? 'Gilde' : 'Figur'} · {node.stateWord}</span>
          {node.task ? <p>{String(node.task).slice(0, 140)}</p> : null}
        </div>
      ) : null}
    </div>
  )
}
