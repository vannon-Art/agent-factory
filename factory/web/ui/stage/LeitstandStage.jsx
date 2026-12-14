import React, { useEffect, useMemo, useRef, useState } from 'react'
import { roomSrc } from '../assets.js'
import { resolveAgentVisual } from '/ui/agent-visuals.js'
import { deriveDialogues, readingMs } from '/ui/l4-selectors.js'
import { drawLeitstand, rarityForLevel } from '/ui/leitstand-scene.js'
import { nameFor } from '/ui/cast.js'
import { useStoreSelector } from '../../useStoreSelector.js'

// Die szenische Bühne. Ein Canvas, ein Frame-Loop, keine React-Arbeit pro Bild.
//
// Der Zustand kommt aus der Laufzeit: Figuren aus der Szene (Agenten mit Job),
// Dialoge aus Board, Events und Gilden-Stimmen, Kopfzahlen aus /api/progression
// und /api/guild, Ziehung aus POST /api/agents. Diese Datei rechnet nur
// Darstellung (Position, Typewriter, Balken) und schreibt nie in die Runtime,
// ausser wenn der Nutzer zieht.
const DPR_CAP = 1.5
const TYPE_MS_PER_CHAR = 28
const PULL_MS = 2600
const FAIL_EVENT = /^job\.(failed|cancelled|outcome_error)$/

function useImages(scene, situation) {
  const cache = useRef(new Map())
  const [version, setVersion] = useState(0)
  const list = useMemo(() => {
    const wanted = [{ key: 'room', src: roomSrc(situation) }]
    for (const agent of scene?.agents || []) {
      const visual = resolveAgentVisual(agent.role, agent.pool, agent.pool === 'jenova' ? 'portrait' : 'auto')
      if (visual.face) wanted.push({ key: agent.id, src: visual.face })
    }
    return wanted
  }, [scene?.agents, situation])

  useEffect(() => {
    let alive = true
    let pending = 0
    for (const entry of list) {
      const known = cache.current.get(entry.key)
      if (known && known.src.endsWith(entry.src)) continue
      pending += 1
      const img = new Image()
      img.decoding = 'async'
      img.src = entry.src
      img.onload = () => { if (alive) { pending -= 1; if (pending <= 0) setVersion((v) => v + 1) } }
      img.onerror = () => { if (alive) pending -= 1 }
      cache.current.set(entry.key, img)
    }
    return () => { alive = false }
  }, [list])
  return { cache: cache.current, version }
}

export function LeitstandStage({ store, scene, situation, onOpenAgent, reducedMotion = false, now }) {
  const canvasRef = useRef(null)
  const wrapRef = useRef(null)
  const guild = useStoreSelector(store, (s) => s.guild)
  const progression = useStoreSelector(store, (s) => s.progression)
  const board = useStoreSelector(store, (s) => s.board)
  const recentEvents = useStoreSelector(store, (s) => s.recentEvents)
  const idleDialog = useStoreSelector(store, (s) => s.idleDialog)

  const { cache, version } = useImages(scene, situation)
  const stateRef = useRef({})
  const queueRef = useRef([])
  const seenRef = useRef(new Set())
  const activeRef = useRef(null)
  const hudRef = useRef({ xpShown: 0 })
  const shakeRef = useRef(0)
  const gachaRef = useRef(null)
  const particlesRef = useRef(null)
  const lastFailRef = useRef('')
  const [pulling, setPulling] = useState(false)

  // Kopfzahlen aus der Laufzeit. Rang kommt aus den kalibrierten Schwellen,
  // nicht aus einer Wunschzahl; fehlt die Kalibrierung, bleibt es bei Stufe 1.
  const hud = useMemo(() => {
    const swarm = progression?.swarm || {}
    const thresholds = Array.isArray(progression?.calibration?.thresholds) ? progression.calibration.thresholds : []
    const xp = Number(swarm.totalXp) || 0
    const rank = thresholds.length ? Math.max(1, thresholds.filter((t) => xp >= Number(t)).length) : 1
    const xpMax = thresholds.length ? Number(thresholds[Math.min(thresholds.length - 1, rank)] || 0) : 0
    return {
      rank,
      level: Number(swarm.avgLevel) || 1,
      xp,
      xpMax: xpMax || Number(swarm.totalXp) || 0,
      teamSize: Number(guild?.teamSize) || 0,
      teamTarget: Number(guild?.target) || 0,
    }
  }, [progression, guild])

  // Dialoge aus echtem Geschehen: Board, Events, Gilden-Stimmen.
  const turns = useMemo(() => deriveDialogues({
    board, recentEvents, guild, idleDialog, now,
  }), [board, recentEvents, guild, idleDialog, now])

  useEffect(() => {
    for (const turn of turns || []) {
      if (seenRef.current.has(turn.id)) continue
      seenRef.current.add(turn.id)
      queueRef.current.push(turn)
    }
    if (seenRef.current.size > 120) {
      const keep = [...(turns || [])].map((t) => t.id)
      seenRef.current = new Set(keep)
    }
  }, [turns])

  // Fehlschlag-Ereignis: kurzer, begruendeter Screenshake plus rote Partikel.
  useEffect(() => {
    const last = (recentEvents || []).at(-1)
    if (!last || !FAIL_EVENT.test(String(last.type || ''))) return
    const key = String(last.id || last.type)
    if (key === lastFailRef.current) return
    lastFailRef.current = key
    if (reducedMotion) return
    shakeRef.current = 1
  }, [recentEvents, reducedMotion])

  // Gildensitz-Namen sind die Namen, die die Laufzeit selbst benutzt. Ein
  // erfundener Cast-Name neben einer echten Zeile („Zephen hebt eine
  // Augenbraue“) wäre genau die Attrappe, die hier nicht stehen soll.
  const seatNames = useMemo(() => {
    const map = new Map()
    for (const seat of [...(guild?.team || []), ...(guild?.identities || [])]) {
      if (seat?.role && seat?.name) map.set(String(seat.role).toLowerCase(), seat.name)
    }
    return map
  }, [guild])

  const figures = useMemo(() => {
    const agents = [...(scene?.agents || [])]
    const speaking = activeRef.current
    // Keine willkürliche Kappung: die Bühne zeigt fünf Figuren, aber die
    // sprechende Rolle muss dabei sein — auch wenn sie weit hinten steht.
    return agents.map((agent, index) => {
      const level = Number(progression?.roles?.[agent.role]?.level) || Number(progression?.agents?.[agent.id]?.level) || 1
      return {
        id: agent.id,
        role: agent.role,
        name: seatNames.get(String(agent.role || '').toLowerCase()) || agent.name || nameFor(agent.role),
        // Die Buehne setzt die Figuren selbst in eine Reihe. Die Laufposition
        // der alten DOM-Buehne wird nicht mehr uebernommen: sie wuerde den
        // Frame-Loop bei jeder Bewegung neu starten.
        x: agent.x,
        y: agent.y,
        scale: agent.scale || 1,
        accent: agent.accent || '#ffcf5c',
        level,
        phase: index * 0.9,
        dimmed: Boolean(agent.dimmed) || agent.state === 'idle',
        speaking: speaking ? speaking.id === agent.id : false,
        state: agent.state,
      }
    })
  }, [scene?.agents, progression, seatNames])

  // Ein Frame-Loop für alles: Zeichnen, Typewriter, Balken, Partikel, Gacha.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d', { alpha: false })
    let raf = 0
    let last = performance.now()

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(DPR_CAP, window.devicePixelRatio || 1)
      const w = Math.max(1, Math.round(rect.width * dpr))
      const h = Math.max(1, Math.round(rect.height * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      return { width: w, height: h, cssW: rect.width, cssH: rect.height }
    }

    const loop = (time) => {
      const dt = Math.min(64, time - last)
      last = time
      const { width, height } = resize()

      // Sprechblase: Queue vorne nehmen, sobald frei.
      if (!activeRef.current) {
        const next = queueRef.current.shift() || null
        if (next) {
          activeRef.current = {
            id: next.id,
            name: next.speaker || seatNames.get(String(next.role || '').toLowerCase()) || next.castName || nameFor(next.role) || 'Konsole',
            role: next.role || '',
            accent: next.accent || '#ffcf5c',
            level: Number(next.level) || Number(progression?.roles?.[next.role]?.level) || 1,
            text: String(next.text || ''),
            revealed: 0,
            startedAt: time,
            ageMs: 0,
            done: false,
            holdMs: Math.max(1600, readingMs(String(next.text || ''))),
          }
        }
      }
      const active = activeRef.current
      if (active) {
        active.ageMs = time - active.startedAt
        if (active.revealed < active.text.length) {
          active.revealed = Math.min(active.text.length, active.revealed + (dt / TYPE_MS_PER_CHAR))
        } else {
          active.done = true
          if (active.ageMs > active.holdMs + 1200) activeRef.current = null
        }
      }

      // Figuren: Sprecher wird hell, alle anderen treten zurueck.
      const activeRole = active?.role || ''
      for (const figure of figures) {
        figure.speaking = Boolean(activeRole) && figure.role === activeRole
        // Wer spricht, traegt den Namen der Stimme aus der Zeile. Zwei Namen
        // fuer dieselbe Figur waeren zwei Wahrheiten.
        if (figure.speaking && active?.name) figure.name = active.name
      }

      // Erfahrungsbalken laufen auf den echten Wert; nie zurück ohne Grund.
      const target = hud.xpMax > 0 ? Math.min(1, hud.xp / hud.xpMax) : 0
      hudRef.current.xpShown += (target - hudRef.current.xpShown) * Math.min(1, dt / 240)

      // Partikel einmal aufbauen, danach nur bewegen.
      if (!particlesRef.current) {
        particlesRef.current = Array.from({ length: 26 }, (_, i) => ({
          x: Math.random(),
          y: Math.random(),
          r: 0.6 + Math.random() * 1.7,
          speed: 0.004 + Math.random() * 0.012,
          phase: i * 0.7,
          alpha: 0.12 + Math.random() * 0.22,
          color: i % 5 === 0 ? 'rgba(255,190,110,0.8)' : 'rgba(255,232,200,0.55)',
        }))
      }

      if (shakeRef.current > 0) shakeRef.current = Math.max(0, shakeRef.current - dt / 420)
      const gacha = gachaRef.current
      if (gacha) {
        gacha.ageMs = time - gacha.startedAt
        if (gacha.ageMs > gacha.durationMs) gachaRef.current = null
      }

      drawLeitstand(ctx, {
        width,
        height,
        time: reducedMotion ? 0 : time,
        images: {
          room: cache.get('room'),
          faces: Object.fromEntries(figures.map((f) => [f.id, cache.get(f.id)])),
          gachaFace: gachaRef.current?.card?.face || null,
        },
        scene: { figures, width: 1060, height: 560 },
        dialogue: active ? { ...active, accent: active.accent } : null,
        hud: { ...hud, xpShown: hudRef.current.xpShown },
        gacha: gacha ? { ...gacha } : null,
        particles: reducedMotion ? [] : particlesRef.current,
        shake: shakeRef.current,
        mood: situation === 'storm' ? 'storm' : 'warm',
      })
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [figures, hud, cache, situation, reducedMotion, progression, version])

  const advance = () => {
    const active = activeRef.current
    if (!active) return
    if (!active.done) {
      active.revealed = active.text.length
      active.done = true
      active.holdMs = 900
      return
    }
    activeRef.current = null
  }

  const clickFigure = (event) => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (gachaRef.current) { gachaRef.current = null; return }
    const rect = canvas.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width
    const y = (event.clientY - rect.top) / rect.height
    let best = null
    for (const figure of figures) {
      const fx = figure.x / 1060
      const fy = figure.y / 560
      const dist = Math.hypot(fx - x, fy - y)
      if (dist < 0.09 && (!best || dist < best.dist)) best = { figure, dist }
    }
    if (best) {
      onOpenAgent?.(best.figure.id)
      return
    }
    advance()
  }

  // Ziehung: echte Rolle aus dem Gildensitz, echter Agent in der Laufzeit.
  const pull = async () => {
    if (pulling) return
    const seats = Array.isArray(guild?.identities) ? guild.identities : []
    if (!seats.length) {
      store.showToast?.('Kein Gildensitz vorhanden — Ziehung braucht echte Sitze.')
      return
    }
    setPulling(true)
    const seat = seats[Math.floor(Math.random() * seats.length)]
    try {
      const res = await fetch('/api/agents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: seat.role, owner: 'main', parallel: true }),
      })
      const created = await res.json()
      if (!res.ok) throw new Error(created?.error || `HTTP ${res.status}`)
      const level = Number(progression?.roles?.[seat.role]?.level) || 1
      const visual = resolveAgentVisual(seat.role)
      const face = visual.face ? new Image() : null
      if (face) { face.src = visual.face }
      gachaRef.current = {
        phase: 'reveal',
        durationMs: PULL_MS,
        startedAt: performance.now(),
        ageMs: 0,
        card: {
          face,
          role: seat.role,
          roleLabel: seat.roleLabel || seat.role,
          name: seat.name || nameFor(seat.role) || seat.role,
          level,
          rarity: rarityForLevel(level),
          note: created?.id ? `im Team · ${created.id}` : 'im Team',
        },
      }
      store.refreshAll?.().catch?.(() => {})
    } catch (error) {
      store.showToast?.('Ziehung fehlgeschlagen: ' + (error?.message || 'unbekannt'))
    } finally {
      setPulling(false)
    }
  }

  return (
    <section className="leitstand-stage" aria-label="Leitstand: Bühne mit Figuren, Dialog und Fortschritt">
      <div className="leitstand-viewport" ref={wrapRef}>
        <canvas ref={canvasRef} className="leitstand-canvas" onClick={clickFigure} data-testid="leitstand-canvas" />
        <div className="leitstand-actions">
          <button type="button" className="leitstand-pull" onClick={pull} disabled={pulling}>
            {pulling ? 'zieht …' : 'Ziehen'}
          </button>
          <button type="button" className="leitstand-next" onClick={advance}>Weiter</button>
        </div>
      </div>
    </section>
  )
}
