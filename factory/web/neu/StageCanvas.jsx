import React, { useEffect, useRef } from 'react'
import { buildGraph, stepPhysics, syncTargets, byDepth, depthScale } from './stage-graph.mjs'
import { nameFor } from '../../ui/cast.js'
import { jobGroup } from './api.js'
import { IDLE_MOTION } from '../../ui/scheduler.js'
import { emotionCache } from './portraits.js'
import { drawBackdrop } from './stage-backdrop.mjs'
import { drawEdges, drawNodes, drawPackets, drawForeground } from './stage-draw.mjs'
import { processScheduler, visualsFor } from './stage-runtime.mjs'

// Canvas-Bühne: der Graph ist die Hauptfläche. Drei Ebenen (Raumplatte,
// Graph, Vordergrund) mit Parallax, Tiefensortierung und Kamera-Feder.
//
// Bewegungsregel: keine Dauerdekoration und kein Tick pro Poll. Ein Tick,
// Paket oder Partikel entsteht nur aus einem Scheduler-Ereignis (echter
// Runtime-Wechsel). Posen und Fortschritt liest die Schleife aus dem
// Scheduler-Snapshot, ohne React pro Frame zu rendern.

// Deterministischer Startzustand: keine Zufallspositionen, kein Springen beim
// ersten Bild. Alle Bewegung kommt aus Ereignissen (Poll, fx), nicht aus einem
// Dekor-Timer.
export function StageCanvas({ status, scheduler, reduced, lowPower, selectedId, selectedEdgeId, onSelect, onSelectEdge, onStats }) {
  const canvasRef = useRef(null)
  const stateRef = useRef({
    graph: { nodes: [], edges: [] },
    previous: [],
    camera: { x: 0, y: 0, zoom: 1, vx: 0, vy: 0, targetZoom: 1, targetX: 0, targetY: 0 },
    selectedEdge: null,
    speakingId: null,
    packets: [],
    pointer: { x: 0, y: 0, active: false },
    drag: null,
    particles: [],
    spawns: new Set(),
    anim: { version: -1, list: [] },
    visuals: new Map(),
    tickAt: 0,
    size: { width: 960, height: 520 },
    time: 0,
  })
  // Die Auswahl gehoert der Scene (eine Wahrheit je Fassade): der Canvas
  // meldet Klicks nur noch nach oben und zeichnet den Prop-Wert. Frueher
  // hielten Canvas und Scene je eine Auswahl + je einen Kanten-State —
  // zwei Wahrheiten, die bei Polls auseinanderlaufen konnten.
  const selectedRef = useRef(selectedId)
  selectedRef.current = selectedId
  const selectedEdgeRef = useRef(selectedEdgeId)
  selectedEdgeRef.current = selectedEdgeId
  // Callbacks per Ref lesen: der Canvas-Effect darf bei Auswahlwechsel oder
  // neuem Handler nicht abgerissen werden (RAF-Loop + Listener bleiben).
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const onSelectEdgeRef = useRef(onSelectEdge)
  onSelectEdgeRef.current = onSelectEdge
  const onStatsRef = useRef(onStats)
  onStatsRef.current = onStats
  const reducedRef = useRef(reduced)
  reducedRef.current = reduced

  // Graphen bei echter Zustandsaenderung neu bauen, Ziele stabil halten.
  useEffect(() => {
    const state = stateRef.current
    // Auf Handy-Breite liegt das Chat-Dock unten über der Bühne. Der Graph
    // belegt nur die Fläche darüber, sonst sind Auftragsknoten und Gilden
    // hinter dem Dock und nicht antippbar (Befund der Objekt-Abnahme).
    const layout = { ...state.size }
    if (typeof window !== 'undefined' && state.size.width < 720) {
      layout.height = Math.max(260, state.size.height - Math.min(window.innerHeight * 0.42, 380))
    }
    if (state.size.width >= 720) {
      // Chat-Dock rechts (25rem fest, .n-panel-col) freihalten: der Graph
      // belegt nur die Flaeche links davon, sonst verschwindet die rechte
      // Figurenspalte unter dem Dock (Screenshot-Befund Runde 2).
      layout.width = Math.max(320, state.size.width - Math.min(400, state.size.width - 22) - 24)
    }
    const graph = buildGraph(status, layout)
    syncTargets(graph.nodes, state.previous, { snap: Boolean(reduced) })
    stateRef.current.graph = graph
    stateRef.current.previous = graph.nodes
    // Sturm-Buehne bei echter Blockade (Backdrop dunkelt + Regenlinie):
    // Wetter folgt dem Zustand, nie einem Timer oder Zufall.
    stateRef.current.storm = (status?.jobs || []).some((j) => jobGroup(j.state) === 'blockiert')
    // Bilder vorladen: ein Bild pro Rolle, kein Nachladen im Frame.
    // Nur runde Porträts — Ganzkörper werden im Graph nicht mehr gezeichnet.
    for (const node of graph.nodes) {
      if (node.kind === 'figure') {
        emotionCache.get(node.role, node.state)
      }
    }
  }, [status, reduced])


  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d', { alpha: true })
    const state = stateRef.current
    const dprCap = () => (lowPower ? 1.5 : 2)
    let raf = 0
    let last = performance.now()
    let visible = true
    let onScreen = true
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
    // Nicht sichtbare Buehne wird pausiert, nicht im Hintergrund weitergerechnet.
    let intersection = null
    if (typeof IntersectionObserver === 'function') {
      intersection = new IntersectionObserver((entries) => {
        onScreen = entries.some((entry) => entry.isIntersecting)
      }, { threshold: 0.01 })
      intersection.observe(canvas)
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
      if (!visible || !onScreen) return
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      state.time += dt
      const { width, height } = state.size
      const camera = state.camera
      camera.zoom += (camera.targetZoom - camera.zoom) * 0.18
      camera.zoom = Math.max(0.6, Math.min(2.2, camera.zoom))
      // Kamera-Feder: Fokus auf einen Knoten ist ein Ziel, kein Sprung.
      camera.x += (camera.targetX - camera.x) * 0.12
      camera.y += (camera.targetY - camera.y) * 0.12
      const clampX = (width * 0.3) / camera.zoom
      const clampY = (height * 0.3) / camera.zoom
      camera.x = Math.max(-clampX, Math.min(clampX, camera.x + camera.vx))
      camera.y = Math.max(-clampY, Math.min(clampY, camera.y + camera.vy))
      camera.vx *= 0.86
      camera.vy *= 0.86

      stepPhysics(state.graph.nodes, dt)
      // Scheduler-Snapshot nur bei neuer Version lesen; Partikel/Pakete nur
      // einmal je Ereignis-ID, nie pro Frame. Der Tick-Ring haengt an einem
      // echten Ereignis, nicht am Polling.
      if (processScheduler(scheduler, state, { width, height, reduced: reducedRef.current, lowPower })) state.tickAt = now
      state.visuals = visualsFor(scheduler, state.graph, Date.now())
      // Ankunfts-Puls federnd auf 1 zurueck (Wert aus dem Scheduler).
      for (const node of state.graph.nodes) {
        if (node.pulseScale) node.pulseScale += (1 - node.pulseScale) * Math.min(1, dt * IDLE_MOTION.pulseDecayPerSec)
      }
      // Pakete fortschreiben; Ankunft löst Funken am Ziel aus (Demo).
      for (let i = state.packets.length - 1; i >= 0; i -= 1) {
        const pkt = state.packets[i]
        pkt.progress += pkt.speed * dt
        if (pkt.progress >= 1) {
          const target = state.graph.nodes.find((n) => n.id === pkt.toId)
          if (target && !reduced && !lowPower) {
            target.pulseScale = IDLE_MOTION.arrivalPulse
            for (let s = 0; s < 8; s += 1) {
              const angle = Math.random() * Math.PI * 2
              const spd = 28 + Math.random() * 75
              state.particles.push({ x: target.x, y: target.y, vx: Math.cos(angle) * spd, vy: Math.sin(angle) * spd, life: 1, color: pkt.color })
            }
          }
          // Puls endet mit der Ankunft — sonst bleibt die Figur für immer
          // im Sprech-Zustand (weiße Umrandung + Blase ohne Ereignis).
          if (state.speakingId === pkt.toId) state.speakingId = null
          state.packets.splice(i, 1)
        }
      }
      // Kanten-Highlight kommt aus dem Prop der Scene (eine Wahrheit);
      // der Loop schreibt ihn nur in den Zeichen-State.
      state.selectedEdge = selectedEdgeRef.current
      // Leerlauf-Skip: Nichts zeichnen, wenn nichts lebt und schon gemalt wurde — keine Pakete,
      // keine Partikel, keine aktiven Choreografien, ruhende Kamera,
      // kein Finger. Der naechste echte Poll/Eingriff weckt das Bild
      // von selbst; der letzte Frame bleibt stehen statt zu flackern.
      // Laufende Arbeit haelt die Buehne dagegen lebendig: Bob und Puls
      // sind die sichtbare Arbeit, ihr Einfrieren liest sich als Stillstand.
      const looping = !reducedRef.current && !lowPower
        && state.graph.nodes.some((n) => n.state === 'laeuft' || n.state === 'wartet' || n.state === 'blockiert')
      const busy = !state.paintedOnce || looping || state.packets.length > 0 || state.particles.length > 0
        || state.visuals.size > 0 || state.pointer.active
        || Math.abs(camera.vx) + Math.abs(camera.vy) > 0.01
        || Math.abs(camera.targetZoom - camera.zoom) > 0.001
        || Math.abs(camera.targetX - camera.x) > 0.5 || Math.abs(camera.targetY - camera.y) > 0.5
        || state.graph.nodes.some((n) => n.pulseScale && Math.abs(n.pulseScale - 1) > 0.01)
      if (!busy) {
        frames += 1
        if (!state.windowStart) state.windowStart = now
        if (now - state.windowStart >= 2000) {
          const seconds = (now - state.windowStart) / 1000
          state.lastStats = { fps: Math.round(frames / seconds), slow: slowFrames, frames, dpr: Math.min(window.devicePixelRatio || 1, dprCap()) }
          onStatsRef.current?.(state.lastStats)
          frames = 0
          slowFrames = 0
          state.windowStart = now
        }
        return
      }
      drawBackdrop(ctx, state, width, height, state.pointer)
      // Tick: der Lauf nach dem letzten Poll ist eine echte Ereignisspur.
      // Nach 1,2 s ist er zu Ende; ohne neuen Poll bewegt sich nichts.
      const tick = state.tickAt ? Math.min(1, (now - state.tickAt) / 1200) : 1
      ctx.save()
      ctx.translate(-camera.x * camera.zoom, -camera.y * camera.zoom)
      ctx.scale(camera.zoom, camera.zoom)

      drawEdges(ctx, state, tick, reducedRef.current)
      drawPackets(ctx, state)
      drawNodes(ctx, state, tick, selectedRef.current, reducedRef.current, lowPower)
      state.paintedOnce = true
      ctx.restore()
      drawForeground(ctx, state, width, height, dt)

      // Messung: Bildrate und langsame Frames, echte Zahlen aus zwei Sekunden.
      frames += 1
      if (dt > 0.02) slowFrames += 1
      if (!state.windowStart) state.windowStart = now
      if (now - state.windowStart >= 2000) {
        const seconds = (now - state.windowStart) / 1000
        state.lastStats = { fps: Math.round(frames / seconds), slow: slowFrames, frames, dpr: Math.min(window.devicePixelRatio || 1, dprCap()) }
        onStatsRef.current?.(state.lastStats)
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
    // Kante treffen: Abstand zur quadratischen Kurve, nicht zur Geraden.
    const hitEdge = (x, y) => {
      const camera = state.camera
      const byId = new Map(state.graph.nodes.map((node) => [node.id, node]))
      for (const edge of state.graph.edges) {
        const a = byId.get(edge.from)
        const b = byId.get(edge.to)
        if (!a || !b) continue
        const mx = (a.x + b.x) / 2
        const my = (a.y + b.y) / 2 - 18
        let best = Infinity
        for (let i = 0; i <= 12; i += 1) {
          const t = i / 12
          const px = ((1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * mx + t * t * b.x - camera.x) * camera.zoom
          const py = ((1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * my + t * t * b.y - camera.y) * camera.zoom
          best = Math.min(best, Math.hypot(px - x, py - y))
        }
        // 18 px Treffertoleranz: ein Finger trifft ungenauer als ein Zeiger,
        // die Kante bleibt trotzdem eine gezielte Auswahl.
        if (best <= 18) return edge
      }
      return null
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
        const node = downAt.node
        // Zweites Antippen löst den Fokus; die Kamera kehrt in die Mitte.
        if (selectedRef.current === node.id) {
          state.camera.targetX = 0
          state.camera.targetY = 0
          onSelectRef.current?.(null)
          onSelectEdgeRef.current?.(null)
        } else {
          const camera = state.camera
          camera.targetX = node.x - state.size.width / (2 * camera.zoom)
          camera.targetY = node.y - state.size.height / (2 * camera.zoom)
          onSelectRef.current?.(node)
        }
      } else if (quick && moved && !downAt?.node) {
        const edge = hitEdge(point.x, point.y)
        if (edge) {
          onSelectRef.current?.(null)
          onSelectEdgeRef.current?.(edge)
        } else {
          state.camera.targetX = 0
          state.camera.targetY = 0
          onSelectRef.current?.(null)
          onSelectEdgeRef.current?.(null)
        }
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
      state.camera.targetX = 0
      state.camera.targetY = 0
      onSelectEdgeRef.current?.(null)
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
      intersection?.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointerleave', onUp)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('dblclick', onDouble)
    }
  }, [lowPower, scheduler])

  return (
    <div className="n-canvas-wrap">
      <canvas ref={canvasRef} className="n-canvas" aria-label="Spielbühne mit Figuren, Aufträgen und Gilden. Tippen wählt und zentriert, Ziehen verschiebt, Pinnen hält fest, Doppelklick setzt zurück. Tastatur: Figuren in der Legende unten." role="img" />
    </div>
  )
}
