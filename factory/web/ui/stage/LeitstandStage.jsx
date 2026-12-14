import React, { useEffect, useMemo, useRef } from 'react'
import { roomSrc, stateCutForPool } from '../assets.js'
import { portraitArtSrc } from '/ui/agent-visuals.js'
import { poolIdFor, nameFor } from '/ui/cast.js'
import { advanceDialogue, useGachaPull } from './useStageControls.js'
import { deriveDialogues, readingMs } from '/ui/l4-selectors.js'
import { buildActors, poseOf, stepActors } from '/ui/leitstand-actors.js'
import { deriveDirection } from '/ui/leitstand-direction.js'
import { drawLeitstand } from '/ui/leitstand-scene.js'
import { RpgNovelLine } from './RpgNovelLine.jsx'
import { latestNovelLine } from '/ui/rpg/novel.mjs'
import { BUREAU_STATIONS } from '/ui/bureau-layout.js'
import { useStoreSelector } from '../../useStoreSelector.js'

// Die szenische Bühne. Ein Canvas, ein Frame-Loop, keine React-Arbeit pro Bild.
//
// Der Zustand kommt aus der Laufzeit: Figuren aus /api/status, ihre Pose aus
// den Jobs, Dialoge aus Board und Events, Kopfzahlen aus /api/progression und
// /api/guild. Die Ziehung deckt eine Karte aus vorhandenen Zaehlern auf. Diese
// Datei rechnet Darstellung (Pose, Weg, Typewriter, Kamera) und schreibt nur
// beim Ziehen in den Kartenzustand, nie in die Runtime.
const DPR_CAP = 1.5
const TYPE_MS_PER_CHAR = 26
const FAIL_EVENT = /^job\.(failed|cancelled|outcome_error)$/
const POSE_STATE = Object.freeze({
  idle: 'idle', work: 'work', think: 'waiting', overload: 'review',
  failed: 'failed', cheer: 'cheer', walk: 'walk', talk: 'talk',
})

function actorKey(actor) {
  return `${actor.id}:${poseOf(actor).pose}`
}

export function LeitstandStage({ store, scene, situation, status, board, progression, recentEvents, onOpenAgent, reducedMotion = false, now }) {
  const canvasRef = useRef(null)
  const guild = useStoreSelector(store, (s) => s.guild)
  const idleDialog = useStoreSelector(store, (s) => s.idleDialog)

  const actorsRef = useRef([])
  const imagesRef = useRef(new Map())
  const camRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 })
  const queueRef = useRef([])
  const seenRef = useRef(new Set())
  const activeRef = useRef(null)
  const hudRef = useRef({ xpShown: 0 })
  const shakeRef = useRef(0)
  const gachaRef = useRef(null)
  const particlesRef = useRef(null)
  const lastFailRef = useRef('')
  const { pulling, pull } = useGachaPull({ store, guild, agents: status?.agents || [], progression, gachaRef })
  const lastTickRef = useRef(0)
  const drawRef = useRef(0)

  const jobs = status?.jobs || []
  const agents = scene?.agents || []

  // Gildensitz-Namen sind die Namen der Laufzeit. Ein Cast-Name neben einer
  // echten Zeile wäre genau die Attrappe, die hier nicht stehen soll.
  const seatNames = useMemo(() => {
    const map = new Map()
    for (const seat of [...(guild?.team || []), ...(guild?.identities || [])]) {
      if (seat?.role && seat?.name) map.set(String(seat.role).toLowerCase(), seat.name)
    }
    return map
  }, [guild])

  // Klasse, Stufe und Erfahrungsanteil je Rolle kommen aus /api/progression.
  const profiles = useMemo(() => {
    const seats = new Map()
    for (const seat of [...(guild?.team || []), ...(guild?.identities || [])]) {
      if (seat?.role) seats.set(String(seat.role).toLowerCase(), seat.roleLabel || seat.role)
    }
    const map = new Map()
    for (const [role, prof] of Object.entries(progression?.roles || {})) {
      map.set(String(role), {
        level: Number(prof?.level) || 1,
        progressPct: Number(prof?.progressPct) || 0,
        roleLabel: seats.get(String(role).toLowerCase()) || String(role),
      })
    }
    return map
  }, [progression, guild])

  // Daten in einer Referenz: der Frame-Loop liest sie, ohne dass ein Poll ihn
  // neu startet. Genau das war der Grund, warum die Bühne unter Last auf
  // 20 fps fiel — jeder Status-Poll brach den Loop ab und baute ihn neu.
  const dataRef = useRef({})

  // Figuren entstehen aus Status, Jobs und Board — nicht aus einer Liste.
  useEffect(() => {
    const time = Date.now()
    const built = buildActors({
      agents: agents.map((agent) => ({
        ...agent,
        name: seatNames.get(String(agent.role || '').toLowerCase()) || agent.name || nameFor(agent.role),
        level: profiles.get(String(agent.role))?.level || 1,
      })),
      jobs,
      board,
      profiles,
      now: time,
    })
    const known = new Map(actorsRef.current.map((actor) => [actor.id, actor]))
    actorsRef.current = built.map((actor) => {
      const old = known.get(actor.id)
      // Position halten: ein Status-Poll ist kein Teleport.
      return old ? { ...actor, x: old.x, y: old.y, facing: old.facing, traveled: old.traveled, path: old.path } : actor
    })
  }, [agents, jobs, board, seatNames, profiles])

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
      xpMax: xpMax || xp,
      teamSize: Number(guild?.teamSize) || 0,
      teamTarget: Number(guild?.target) || 0,
    }
  }, [progression, guild])

  const turns = useMemo(() => deriveDialogues({ board, recentEvents, guild, idleDialog, now }), [board, recentEvents, guild, idleDialog, now])
  const rpgNovelLine = useMemo(() => latestNovelLine(recentEvents || []), [recentEvents])

  // Erst nach allen Ableitungen: ein Zugriff davor waere ein Zugriff auf eine
  // noch nicht initialisierte Konstante — und die Bühne reisst die App mit.
  dataRef.current = { jobs, agents, board, hud, seatNames, profiles, now }

  useEffect(() => {
    for (const turn of turns || []) {
      if (seenRef.current.has(turn.id)) continue
      seenRef.current.add(turn.id)
      queueRef.current.push(turn)
    }
    if (seenRef.current.size > 160) seenRef.current = new Set((turns || []).map((t) => t.id))
  }, [turns])

  // Fehlschlag: kurzer, begründeter Screenshake. Sturm zieht das Licht herunter.
  useEffect(() => {
    const last = (recentEvents || []).at(-1)
    if (!last || !FAIL_EVENT.test(String(last.type || ''))) return
    const key = String(last.id || last.type)
    if (key === lastFailRef.current) return
    lastFailRef.current = key
    if (!reducedMotion) shakeRef.current = 1
  }, [recentEvents, reducedMotion])

  // Bild je Pose. Kerne haben Zustands-Cutouts, alle anderen ihr Porträt.
  const imageFor = (actor) => {
    const pose = poseOf(actor).pose
    const key = actorKey(actor)
    const cache = imagesRef.current
    if (cache.has(key)) return cache.get(key)
    const pool = poolIdFor(actor.role)
    const src = stateCutForPool(pool, POSE_STATE[pose] || 'idle') || portraitArtSrc(pool)
    if (!src) { cache.set(key, null); return null }
    const img = new Image()
    img.decoding = 'async'
    img.src = src
    cache.set(key, img)
    return img
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d', { alpha: false })
    let raf = 0

    // Groesse nur bei Aenderung lesen, nicht in jedem Frame: vermeidet
    // erzwungenes Reflow. ResizeObserver liefert die Masse asynchron.
    let size = { width: Math.max(1, canvas.width || 1), height: Math.max(1, canvas.height || 1) }
    const resize = () => size
    const ro = new ResizeObserver((entries) => {
      const entry = entries && entries[0]
      if (!entry) return
      const dpr = Math.min(DPR_CAP, window.devicePixelRatio || 1)
      const w = Math.max(1, Math.round(entry.contentRect.width * dpr))
      const h = Math.max(1, Math.round(entry.contentRect.height * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      size = { width: w, height: h }
    })
    try { ro.observe(canvas) } catch { /* bestand */ }

    const loop = (time) => {
      const dt = lastTickRef.current ? Math.min(64, time - lastTickRef.current) : 16
      lastTickRef.current = time
      const { width, height } = resize()

      // Regie: Bewegung, Posen, Kamera.
      stepActors(actorsRef.current, dt)
      const cam = camRef.current
      cam.x += (cam.tx - cam.x) * Math.min(1, dt / 220)
      cam.y += (cam.ty - cam.y) * Math.min(1, dt / 220)

      if (!activeRef.current) {
        const next = queueRef.current.shift() || null
        if (next) {
          activeRef.current = {
            id: next.id,
            name: next.speaker || seatNames.get(String(next.role || '').toLowerCase()) || next.castName || nameFor(next.role) || 'Konsole',
            role: next.role || '',
            accent: '#ffcf5c',
            level: Number(next.level) || levels.get(String(next.role)) || 1,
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
        active.revealed = Math.min(active.text.length, active.revealed + dt / TYPE_MS_PER_CHAR)
        if (active.revealed >= active.text.length) {
          active.done = true
          if (active.ageMs > active.holdMs + 1200) activeRef.current = null
        }
      }

      const liveHud = dataRef.current.hud || hud
      const target = liveHud.xpMax > 0 ? Math.min(1, liveHud.xp / liveHud.xpMax) : 0
      hudRef.current.xpShown += (target - hudRef.current.xpShown) * Math.min(1, dt / 240)
      if (shakeRef.current > 0) shakeRef.current = Math.max(0, shakeRef.current - dt / 420)
      const gacha = gachaRef.current
      if (gacha) {
        gacha.ageMs = time - gacha.startedAt
        if (gacha.ageMs > gacha.durationMs) gachaRef.current = null
      }

      if (!particlesRef.current) {
        particlesRef.current = Array.from({ length: 22 }, (_, i) => ({
          x: Math.random(),
          y: Math.random(),
          r: 0.6 + Math.random() * 1.6,
          speed: 0.004 + Math.random() * 0.01,
          phase: i * 0.7,
          alpha: 0.10 + Math.random() * 0.2,
          color: i % 5 === 0 ? 'rgba(255,190,110,0.8)' : 'rgba(255,232,200,0.5)',
        }))
      }

      // Tische: Licht, wo gearbeitet wird.
      const byStation = new Map(actorsRef.current.filter((actor) => actor.station).map((actor) => [actor.station.id, actor]))
      const desks = BUREAU_STATIONS.filter((station) => byStation.has(station.id)).map((station) => {
        const actor = byStation.get(station.id)
        return {
          station,
          active: actor?.activity === 'work' || actor?.activity === 'overload',
          hot: actor?.activity === 'overload',
          broken: actor?.activity === 'failed',
        }
      })

      const faces = {}
      for (const actor of actorsRef.current) faces[actor.id] = imageFor(actor)

      const live = dataRef.current
      // Regie aus echten Zeitstempeln: Auftrag, Aufteilung, Arbeit, Ergebnis,
      // Eskalation. Das Banner sagt es in einem Satz.
      const direction = deriveDirection({ jobs: live.jobs, now: Date.now() })
      // Eskalation: die beteiligten Figuren treten nach vorn, damit der
      // Konflikt im Raum sichtbar wird — nur aus der echten Phase.
      const conflictRoles = Array.isArray(direction?.conflictRoles) ? direction.conflictRoles : []
      if (direction?.phase === 'escalation' && conflictRoles.length) {
        for (const actor of actorsRef.current) {
          if (conflictRoles.includes(actor.role)) actor.target = { x: 530, y: 390 }
        }
      } else {
        for (const actor of actorsRef.current) {
          if (actor.target && actor.target.x === 530 && actor.target.y === 390) actor.target = actor.home
        }
      }
      const failures = (live.jobs || []).filter((job) => job.exit !== undefined && job.exit !== null && Number(job.exit) !== 0).length
      const doorOpen = (live.agents || []).some((agent) => {
        const at = agent.createdAt ? Date.parse(agent.createdAt) : 0
        return at > 0 && Date.now() - at < 90_000
      })

      // Zwei Mal pro Sekunde ein kurzer Zustandsabdruck ans Canvas: damit ist
      // im Browser ablesbar, welche Figur was tut — ohne DOM-Baum und ohne
      // Raten. Kein Bildinhalt, nur Laufzustand.
      if (time - (canvas.dataset.stampMs * 1 || 0) > 500) {
        canvas.dataset.stampMs = String(time)
        canvas.dataset.scene = JSON.stringify({
          speaking: active?.name || '',
          phase: direction.phase,
          phaseLabel: direction.label,
          desksOn: desks.filter((desk) => desk.active).length,
          drawMs: Math.round(drawRef.current * 10) / 10,
          actors: actorsRef.current.map((actor) => ({ role: actor.role, activity: actor.activity, x: Math.round(actor.x) })),
        })
      }

      const drawStart = performance.now()
      drawLeitstand(ctx, {
        width,
        height,
        time: reducedMotion ? 0 : time,
        cam,
        images: {
          room: imagesRef.current.get('room') || loadRoom(),
          faces,
          gachaFace: gachaRef.current?.card?.face || null,
        },
        actors: actorsRef.current,
        desks,
        dialogue: active,
        speakingRole: active?.role || '',
        hud: { ...liveHud, xpShown: hudRef.current.xpShown },
        gacha: gachaRef.current,
        particles: reducedMotion ? [] : particlesRef.current,
        shake: shakeRef.current,
        mood: situation === 'storm' ? 'storm' : 'warm',
        failures,
        doorOpen,
        direction,
      })
      drawRef.current = performance.now() - drawStart
      raf = requestAnimationFrame(loop)
    }

    const loadRoom = () => {
      const key = 'room'
      const cached = imagesRef.current.get(key)
      if (cached) return cached
      const img = new Image()
      img.src = roomSrc(situation)
      imagesRef.current.set(key, img)
      return img
    }

    raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); try { ro.disconnect() } catch { /* bestand */ } }
  }, [situation, reducedMotion])

  const advance = () => advanceDialogue(activeRef)

  const onPointer = (event) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    camRef.current.tx = ((event.clientX - rect.left) / rect.width - 0.5) * 2
    camRef.current.ty = ((event.clientY - rect.top) / rect.height - 0.5) * 2
  }

  const clickFigure = (event) => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (gachaRef.current) { gachaRef.current = null; return }
    const rect = canvas.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width
    const y = (event.clientY - rect.top) / rect.height
    let best = null
    for (const actor of actorsRef.current) {
      const ax = actor.x / 1060
      const ay = actor.y / 560
      const dist = Math.hypot(ax - x, (ay - y) * 0.8)
      if (dist < 0.08 && (!best || dist < best.dist)) best = { actor, dist }
    }
    if (best) onOpenAgent?.(best.actor.id)
    else advance()
  }

  return (
    <section className="leitstand-stage" aria-label="Leitstand: Bühne mit Figuren, Raum, Dialog und Fortschritt">
      <div className="leitstand-viewport">
        <canvas
          ref={canvasRef}
          className="leitstand-canvas"
          onClick={clickFigure}
          onPointerMove={onPointer}
          onPointerLeave={() => { camRef.current.tx = 0; camRef.current.ty = 0 }}
          data-testid="leitstand-canvas"
        />
        <div className="leitstand-actions">
          <button type="button" className="leitstand-pull" onClick={pull} disabled={pulling} title="Deckt die Karte des erfahrensten Gildensitzes auf; kein Zufall, kein neuer Agent.">
            {pulling ? 'zieht …' : 'Ziehen'}
          </button>
          <button type="button" className="leitstand-next" onClick={advance}>Weiter</button>
        </div>
      </div>
      <RpgNovelLine line={rpgNovelLine} />
    </section>
  )
}
