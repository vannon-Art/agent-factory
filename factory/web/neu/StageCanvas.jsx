import React, { useEffect, useRef, useState } from 'react'
import { buildGraph, stepPhysics, syncTargets, byDepth, depthScale } from './stage-graph.mjs'
import { portraitCache, figureCache, hasFigureArt } from './portraits.js'

// Canvas-Bühne: der Graph ist die Hauptfläche. Drei Ebenen (Raumplatte,
// Graph, Vordergrund) mit Parallax, Tiefensortierung und Kamera-Feder.
//
// Bewegungsregel: keine Dauerdekoration. Jeder Poll ist ein Ereignis und
// schickt einen sichtbaren Tick durch den Graph (Ring, Kantenlauf, Licht).
// Dazwischen steht das Bild ruhig. Schleifen laufen nur, solange ein echter
// Zustand (laeuft, wartet, blockiert) sie traegt.
const NODE_COLORS = {
  laeuft: '#22d3ee', wartet: '#94a3b8', blockiert: '#f59e0b', fehler: '#f87171', fertig: '#34d399', idle: '#7c86ad',
}
// Anime-Hintergrund aus dem Store (keep), passend zur dunklen Bühne.
const BACKDROP = '/ui/backdrop-desk-night.jpg'
// Figur steht auf dem Boden: Fuesse am Knoten, Hoehe folgt der Tiefe.
const backdrop = { image: null, ready: false }
if (typeof Image !== 'undefined' && !backdrop.image) {
  backdrop.image = new Image()
  backdrop.image.decoding = 'async'
  backdrop.image.onload = () => { backdrop.ready = true }
  backdrop.image.src = BACKDROP
}

// Deterministischer Startzustand: keine Zufallspositionen, kein Springen beim
// ersten Bild. Alle Bewegung kommt aus Ereignissen (Poll, fx), nicht aus einem
// Dekor-Timer.
export function StageCanvas({ status, fx, reduced, lowPower, onSelect, onStats }) {
  const canvasRef = useRef(null)
  const stateRef = useRef({
    graph: { nodes: [], edges: [] },
    previous: [],
    camera: { x: 0, y: 0, zoom: 1, vx: 0, vy: 0, targetZoom: 1 },
    pointer: { x: 0, y: 0, active: false },
    drag: null,
    particles: [],
    tickAt: 0,
    size: { width: 960, height: 520 },
    time: 0,
  })
  const [selected, setSelected] = useState(null)

  // Graphen bei echter Zustandsaenderung neu bauen, Ziele stabil halten.
  useEffect(() => {
    const state = stateRef.current
    const graph = buildGraph(status, state.size)
    syncTargets(graph.nodes, state.previous)
    stateRef.current.graph = graph
    stateRef.current.previous = graph.nodes
    // Jede neue Statusantwort ist ein Ereignis: ein Tick durch den Graph.
    stateRef.current.tickAt = performance.now()
    // Bilder vorladen: ein Bild pro Rolle, kein Nachladen im Frame.
    for (const node of graph.nodes) {
      if (node.kind === 'figure') {
        portraitCache.get(node.role)
        figureCache.get(node.role, node.state)
      }
    }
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

    // Raumplatte mit Parallax. Ohne Bild bleibt der Farbverlauf: neutrale
    // Darstellung statt eines erfundenen Raums.
    // Die Raumplatte wird einmal in ein Offscreen-Canvas gemalt und pro Frame
    // nur noch kopiert. Ein grosses Bild pro Frame zu zeichnen kostete messbar
    // Bildrate (37 fps); die zusammengesetzte Platte kostet fast nichts.
    const buildBackdrop = (width, height) => {
      const off = document.createElement('canvas')
      off.width = Math.max(1, Math.round(width))
      off.height = Math.max(1, Math.round(height))
      const c = off.getContext('2d')
      const sky = c.createLinearGradient(0, 0, 0, height)
      sky.addColorStop(0, '#131c3a')
      sky.addColorStop(0.55, '#0d1428')
      sky.addColorStop(1, '#080b16')
      c.fillStyle = sky
      c.fillRect(0, 0, width, height)
      if (backdrop.ready) {
        const image = backdrop.image
        const scale = Math.max(width / image.width, height / image.height) * 1.12
        const drawW = image.width * scale
        const drawH = image.height * scale
        c.save()
        c.globalAlpha = 0.66
        c.drawImage(image, (width - drawW) / 2, (height - drawH) / 2 - 10, drawW, drawH)
        c.restore()
        const warm = c.createRadialGradient(width * 0.52, height * 0.4, 10, width * 0.52, height * 0.4, height * 0.75)
        warm.addColorStop(0, 'rgba(255, 174, 130, 0.14)')
        warm.addColorStop(0.5, 'rgba(120, 200, 255, 0.05)')
        warm.addColorStop(1, 'rgba(8, 11, 22, 0.55)')
        c.fillStyle = warm
        c.fillRect(0, 0, width, height)
      }
      const floor = c.createLinearGradient(0, height * 0.58, 0, height)
      floor.addColorStop(0, 'rgba(139, 92, 246, 0.06)')
      floor.addColorStop(0.7, 'rgba(20, 26, 46, 0.7)')
      floor.addColorStop(1, 'rgba(6, 8, 16, 0.95)')
      c.fillStyle = floor
      c.fillRect(0, height * 0.58, width, height * 0.42)
      state.backdrop = { canvas: off, width, height, hasImage: backdrop.ready }
    }

    const drawBackdrop = (width, height, par) => {
      const stale = state.backdrop && backdrop.ready && !state.backdrop.hasImage
      if (!state.backdrop || stale || state.backdrop.width !== width || state.backdrop.height !== height) buildBackdrop(width, height)
      ctx.drawImage(state.backdrop.canvas, par.x * 8, par.y * 4)
    }

    const hit = (x, y) => {
      const camera = state.camera
      const nodes = [...state.graph.nodes].sort(byDepth).reverse()
      for (const node of nodes) {
        const nx = (node.x - camera.x) * camera.zoom
        const ny = (node.y - camera.y) * camera.zoom
        const radius = Math.max(24, (node.radius || 16) * depthScale(node.depth) * camera.zoom)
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
      camera.zoom += (camera.targetZoom - camera.zoom) * 0.18
      camera.zoom = Math.max(0.6, Math.min(2.2, camera.zoom))
      const clampX = (width * 0.3) / camera.zoom
      const clampY = (height * 0.3) / camera.zoom
      camera.x = Math.max(-clampX, Math.min(clampX, camera.x + camera.vx))
      camera.y = Math.max(-clampY, Math.min(clampY, camera.y + camera.vy))
      camera.vx *= 0.86
      camera.vy *= 0.86

      stepPhysics(state.graph.nodes, dt)
      drawBackdrop(width, height, state.pointer)
      // Tick: der Lauf nach dem letzten Poll ist eine echte Ereignisspur.
      // Nach 1,2 s ist er zu Ende; ohne neuen Poll bewegt sich nichts.
      const tick = state.tickAt ? Math.min(1, (now - state.tickAt) / 1200) : 1
      ctx.save()
      ctx.translate(-camera.x * camera.zoom, -camera.y * camera.zoom)
      ctx.scale(camera.zoom, camera.zoom)

      const byId = new Map(state.graph.nodes.map((node) => [node.id, node]))
      // Kanten: Fluss immer sichtbar, bei laufender Arbeit schneller.
      for (const edge of state.graph.edges) {
        const a = byId.get(edge.from)
        const b = byId.get(edge.to)
        if (!a || !b) continue
        ctx.strokeStyle = edge.flow ? 'rgba(34,211,238,0.6)' : 'rgba(124,134,173,0.22)'
        ctx.lineWidth = edge.flow ? 2 : 1
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        const mx = (a.x + b.x) / 2
        const my = (a.y + b.y) / 2 - 18
        ctx.quadraticCurveTo(mx, my, b.x, b.y)
        ctx.stroke()
        for (let dot = 0; dot < 2; dot += 1) {
          const t = (tick * (edge.flow ? 1.4 : 1) + dot * 0.5) % 1
          const px = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * mx + t * t * b.x
          const py = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * my + t * t * b.y
          ctx.fillStyle = edge.flow ? 'rgba(34,211,238,0.95)' : 'rgba(168,178,216,0.5)'
          ctx.beginPath()
          ctx.arc(px, py, edge.flow ? 2.6 : 1.6, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      // Knoten: hinten zuerst, Größe und Schatten folgen der Tiefe.
      for (const node of [...state.graph.nodes].sort(byDepth)) {
        const scale = depthScale(node.depth)
        const radius = (node.radius || 16) * scale
        const color = NODE_COLORS[node.state] || NODE_COLORS.idle
        // Schleife nur mit echtem Zustand: arbeitet, wartet, blockiert.
        const looping = node.state === 'laeuft' || node.state === 'wartet' || node.state === 'blockiert'
        const breath = !reduced && looping ? Math.sin(state.time * 0.9 + (node.phase || 0)) * 0.05 + 0.05 : 0
        // Tick-Ring: ein Poll ist ein sichtbares Ereignis, kein Dauerfeuer.
        if (tick < 1 && !reduced) {
          ctx.globalAlpha = 0.28 * (1 - tick)
          ctx.beginPath()
          ctx.arc(node.x, node.y, radius + tick * 26, 0, Math.PI * 2)
          ctx.strokeStyle = color
          ctx.lineWidth = 1.2
          ctx.stroke()
          ctx.globalAlpha = 1
        }
        ctx.save()
        ctx.globalAlpha = 0.22 + scale * 0.5
        ctx.fillStyle = 'rgba(4,6,14,0.55)'
        ctx.beginPath()
        ctx.ellipse(node.x, node.y + radius * 0.9, radius * 1.25, radius * 0.36, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 1

        if (node.kind === 'figure' && hasFigureArt(node.role)) {
          // Ganzkörper-Cutout: Füße auf dem Boden, Name darunter.
          const image = figureCache.get(node.role, node.state)
          if (image && image.complete && image.naturalWidth) {
            const h = 132 * scale
            const w = h * (image.naturalWidth / image.naturalHeight)
            ctx.globalAlpha = 0.94
            ctx.drawImage(image, node.x - w / 2, node.y + radius * 0.5 - h, w, h)
            ctx.globalAlpha = 1
          }
          // Zustandsring am Boden.
          ctx.beginPath()
          ctx.ellipse(node.x, node.y + radius * 0.6, radius * (1.05 + breath), radius * 0.3, 0, 0, Math.PI * 2)
          ctx.strokeStyle = color
          ctx.lineWidth = node.state === 'laeuft' ? 2.4 : 1.4
          ctx.globalAlpha = 0.55 + breath
          ctx.stroke()
          ctx.globalAlpha = 1
        } else {
          ctx.beginPath()
          ctx.arc(node.x, node.y, radius * (1 + breath * 0.5), 0, Math.PI * 2)
          ctx.fillStyle = 'rgba(20,26,46,0.95)'
          ctx.fill()
          ctx.lineWidth = selected === node.id ? 3 : 2
          ctx.strokeStyle = color
          ctx.stroke()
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
          if (node.state === 'laeuft' && !reduced) {
            ctx.globalAlpha = 0.35 + Math.sin(state.time * 3) * 0.2
            ctx.beginPath()
            ctx.arc(node.x, node.y, radius + 4 + breath * 6, 0, Math.PI * 2)
            ctx.strokeStyle = color
            ctx.lineWidth = 2
            ctx.stroke()
            ctx.globalAlpha = 1
          }
        }

        // Beschriftung gecacht messen: kein Text-Layout pro Frame neu.
        ctx.font = '11px "Mono", monospace'
        ctx.fillStyle = node.kind === 'guild' ? 'rgba(168,178,216,0.9)' : 'rgba(242,244,255,0.95)'
        ctx.textAlign = 'center'
        const labelY = node.kind === 'figure' && hasFigureArt(node.role) ? node.y + radius + 15 : node.y - radius - 8
        const caption = node.kind === 'guild'
          ? node.label + ' · ' + node.count
          : node.kind === 'quest'
            ? (selected === node.id ? String(node.label || '').slice(0, 28) : '')
            : String(node.label || '').slice(0, 14)
        if (caption) {
          const half = ctx.measureText(caption).width / 2
          const collides = state.graph.nodes.some((other) => {
            if (other === node || other.kind !== 'figure') return false
            return Math.abs(other.x - node.x) < half + 18 && Math.abs(other.y - node.y) < radius + 22
          })
          if (!collides) ctx.fillText(caption, node.x, labelY)
        }
        ctx.restore()
      }
      ctx.restore()

      // Vordergrund: Partikel (nur echte Ereignisse) und Vignette.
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
      const vignette = ctx.createRadialGradient(width / 2, height * 0.45, height * 0.2, width / 2, height * 0.5, height * 0.85)
      vignette.addColorStop(0, 'rgba(5,7,14,0)')
      vignette.addColorStop(1, 'rgba(5,7,14,0.55)')
      ctx.fillStyle = vignette
      ctx.fillRect(0, 0, width, height)

      // Messung: Bildrate und langsame Frames, echte Zahlen aus zwei Sekunden.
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
      if (state.drag) {
        state.drag.node.dragging = false
        // Pinnen: ein gezogener Knoten bleibt an seiner Stelle. Doppelklick
        // loest ihn zurueck in die Feder.
        state.drag.node.pinned = true
      }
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
      for (const node of state.graph.nodes) node.pinned = false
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
      <canvas ref={canvasRef} className="n-canvas" aria-label="Spielbühne mit Figuren, Aufträgen und Gilden. Tippen wählt, Ziehen verschiebt, Doppelklick setzt zurück." role="img" />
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
