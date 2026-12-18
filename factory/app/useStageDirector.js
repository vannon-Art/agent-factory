import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CAST } from './cast.mjs'
import { normalizeGraph } from './client/graph.mjs'
import { buildStageLayout } from './client/stage-graph.mjs'
import { createMotion, positionsOf, reshapeEdges, retarget, stepMotion } from './client/stage-motion.mjs'
import {
  CUE_MAX, baselineSeq, capCues, cueFrame, cueKey, cueSpecsFor, enqueueSpecs, eventForJobState,
  initialSeenSeq, liveCues, resolvePending, spreadBurst,
} from './client/stage-cues.mjs'
import { createStageLineRenderer } from './client/stage-webgl.mjs'
import { AMBIENT_MUTE_MS, ambientFrame } from './client/stage-idle.mjs'
import { STORY_BEAT_MS } from './client/idle-story.mjs'
import {
  applyStagePositions, clearAmbientLunge, paintAmbientFrame, paintCueFrame,
  toneMaps, uploadStageEdges,
} from './client/stage-dom.mjs'

const CAST_ROLES = Object.freeze(CAST.map((figure) => figure.role))

// Regie der Buehne: stabile Slots + Feder, echte Event-Cues ohne Endlosschleife,
// Ambient-Skript im Leerlauf. Eine einzige rAF laeuft nur, solange Cues leben,
// eine Feder nachschwingt oder eine Ambient-Szene sichtbar ist.
export function useStageDirector({ graph, jobs, activeRole, story, events, lastEvent, lastSeq, reduced }) {
  const [cues, setCues] = useState([])
  const [muted, setMuted] = useState(false)
  const [glActive, setGlActive] = useState(false)
  const glCanvasRef = useRef(null)
  const rendererRef = useRef(null)
  const dom = useRef({
    roleSlots: new Map(), details: new Map(), edgeParts: new Map(), edgeTags: new Map(), cues: new Map(),
    ambient: { trail: null, bug: null, bubble: null, bubbleText: null, bubbleRect: null, dust: [] },
  }).current
  const motionRef = useRef(null)
  if (!motionRef.current) motionRef.current = createMotion()
  const slotsRef = useRef({ roles: {}, inner: {} })
  const layoutRef = useRef(null)
  const positionsRef = useRef(new Map())
  const edgesRef = useRef([])
  const cuesRef = useRef([])
  const pendingRef = useRef([])
  const storyRef = useRef(story)
  const reducedRef = useRef(reduced)
  const mutedRef = useRef(muted)
  const ambientAllowedRef = useRef(false)
  const ambientStartRef = useRef(0)
  const prevLungeRef = useRef('')
  const rafRef = useRef(0)
  const tickRef = useRef(null)
  const lastNowRef = useRef(0)
  const muteTimerRef = useRef(0)
  const idRef = useRef(0)
  const birthRef = useRef(new Map())
  const firstLayoutRef = useRef(true)
  const seenSeqRef = useRef(initialSeenSeq(events, lastEvent, lastSeq))
  const seenKeysRef = useRef(new Set())
  const seenJobsRef = useRef(null)

  const view = useMemo(() => normalizeGraph(graph), [graph])
  const graphKey = useMemo(() => JSON.stringify([view.nodes, view.edges]), [view])
  const layout = useMemo(
    () => buildStageLayout(graph, { baseRoles: [...CAST_ROLES, activeRole].filter(Boolean), slots: slotsRef.current }),
    [graphKey, activeRole],
  )
  const ambientOn = Boolean(story) && cues.length === 0 && !muted && !reduced
  storyRef.current = story
  reducedRef.current = reduced
  mutedRef.current = muted
  ambientAllowedRef.current = ambientOn
  cuesRef.current = cues
  const { roleTone, nodeTone } = toneMaps(cues, layout.edges)
  function makeId() {
    idRef.current += 1
    return `cue-${idRef.current}`
  }
  function ctxNow() {
    const current = layoutRef.current
    return {
      nodeIds: new Set((current?.nodes || []).map((node) => node.id)),
      edges: edgesRef.current.length ? edgesRef.current : (current?.edges || []),
    }
  }

  function commitCues(list, now) {
    if (!Array.isArray(list) || !list.length) return
    const next = capCues([...liveCues(cuesRef.current, now), ...spreadBurst(list)], CUE_MAX)
    cuesRef.current = next
    ambientAllowedRef.current = false
    setCues(next)
  }
  function ingestList(list, now) {
    const before = seenSeqRef.current ?? 0
    let maxSeq = before
    let fresh = []
    const keys = seenKeysRef.current
    for (const event of Array.isArray(list) ? list : []) {
      if (!event || typeof event !== 'object') continue
      const seq = Number.isInteger(event.seq) ? event.seq : null
      if (seq !== null && seq <= before) continue
      const key = cueKey(event) || (seq !== null ? `e:${seq}` : null)
      if (key) {
        if (keys.has(key)) continue
        keys.add(key)
        if (keys.size > 400) keys.delete(keys.values().next().value)
      }
      fresh.push(event)
      if (seq !== null) maxSeq = Math.max(maxSeq, seq)
    }
    seenSeqRef.current = Math.max(before, maxSeq)
    if (!fresh.length) return 0
    fresh.sort((a, b) => (a?.seq ?? 0) - (b?.seq ?? 0))
    if (fresh.length > CUE_MAX) fresh = fresh.slice(-CUE_MAX)
    if (reducedRef.current) return fresh.length
    const newCues = []
    const newPending = []
    const ctx = ctxNow()
    for (const event of fresh) {
      const specs = cueSpecsFor(event)
      if (!specs.length) continue
      const resolved = enqueueSpecs(specs, ctx, now, makeId)
      newCues.push(...resolved.cues)
      newPending.push(...resolved.pending)
    }
    if (newPending.length) pendingRef.current = [...pendingRef.current, ...newPending].slice(-CUE_MAX * 2)
    if (newCues.length) commitCues(newCues, now)
    return fresh.length
  }
  function pulseMute() {
    mutedRef.current = true
    ambientAllowedRef.current = false
    setMuted(true)
    if (muteTimerRef.current) clearTimeout(muteTimerRef.current)
    muteTimerRef.current = setTimeout(() => {
      muteTimerRef.current = 0
      mutedRef.current = false
      setMuted(false)
    }, AMBIENT_MUTE_MS)
  }
  function updateAmbient(nowMs) {
    const current = layoutRef.current
    const activeStory = storyRef.current
    if (!current || !activeStory) return
    if (!ambientStartRef.current) ambientStartRef.current = nowMs
    const frame = ambientFrame(activeStory, nowMs - ambientStartRef.current, {
      nodes: current.nodes, edges: edgesRef.current, positions: positionsRef.current, beatMs: STORY_BEAT_MS,
    })
    paintAmbientFrame(dom, frame, prevLungeRef)
  }
  function needsLoop() {
    return !reducedRef.current && Boolean(
      cuesRef.current.length || pendingRef.current.length || motionRef.current?.moving
      || (storyRef.current && ambientAllowedRef.current),
    )
  }
  function ensureLoop() {
    if (rafRef.current || !needsLoop() || typeof requestAnimationFrame !== 'function') return
    lastNowRef.current = 0
    rafRef.current = requestAnimationFrame(tickRef.current)
  }
  tickRef.current = (nowMs) => {
    rafRef.current = 0
    if (reducedRef.current) return
    const dt = lastNowRef.current ? (nowMs - lastNowRef.current) / 1000 : 1 / 60
    lastNowRef.current = nowMs
    const motion = motionRef.current
    const wasMoving = motion.moving
    const moving = stepMotion(motion, dt)
    const positions = positionsOf(motion)
    positionsRef.current = positions
    if (wasMoving || moving) {
      const nextEdges = reshapeEdges(layoutRef.current?.edges || [], positions)
      applyStagePositions(dom, layoutRef.current, positions, nextEdges)
      edgesRef.current = nextEdges
      uploadStageEdges(rendererRef.current, layoutRef.current, nextEdges, birthRef, false)
    }
    if (pendingRef.current.length) {
      const resolved = resolvePending(pendingRef.current, ctxNow(), nowMs, makeId)
      pendingRef.current = resolved.pending
      if (resolved.cues.length) commitCues(resolved.cues, nowMs)
    }
    if (cuesRef.current.length) {
      const alive = liveCues(cuesRef.current, nowMs)
      const edgesById = new Map(edgesRef.current.map((edge) => [edge.id, edge]))
      for (const cue of alive) {
        paintCueFrame(dom, cue, cueFrame(cue, nowMs, edgesById, (id) => positions.get(id)))
      }
      if (alive.length !== cuesRef.current.length) {
        cuesRef.current = alive
        setCues(alive)
        if (!alive.length && !pendingRef.current.length) {
          ambientAllowedRef.current = Boolean(storyRef.current) && !mutedRef.current && !reducedRef.current
        }
      }
    }
    if (storyRef.current && ambientAllowedRef.current) updateAmbient(nowMs)
    rendererRef.current?.draw(nowMs / 1000, { instant: false })
    if (needsLoop()) rafRef.current = requestAnimationFrame(tickRef.current)
  }

  useEffect(() => {
    const canvas = glCanvasRef.current
    if (!canvas) return undefined
    const renderer = createStageLineRenderer(canvas)
    rendererRef.current = renderer || null
    setGlActive(Boolean(renderer))
    if (!renderer) return undefined
    const onLost = (event) => {
      event.preventDefault()
      rendererRef.current = null
      setGlActive(false)
    }
    canvas.addEventListener('webglcontextlost', onLost)
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost)
      if (rendererRef.current === renderer) rendererRef.current = null
      renderer.dispose()
    }
  }, [])

  useEffect(() => {
    reducedRef.current = reduced
    if (reduced) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
      lastNowRef.current = 0
      pendingRef.current = []
      if (cuesRef.current.length) { cuesRef.current = []; setCues([]) }
      clearAmbientLunge(dom, prevLungeRef)
    } else ensureLoop()
  }, [reduced])

  useLayoutEffect(() => {
    layoutRef.current = layout
    slotsRef.current = layout.slots
    edgesRef.current = layout.edges
    retarget(motionRef.current, layout.nodes, layout.edges, { snap: reducedRef.current })
    const positions = positionsOf(motionRef.current)
    positionsRef.current = positions
    for (const id of [...birthRef.current.keys()]) {
      if (!layout.edges.some((edge) => edge.id === id)) birthRef.current.delete(id)
    }
    uploadStageEdges(rendererRef.current, layout, layout.edges, birthRef, firstLayoutRef.current)
    applyStagePositions(dom, layout, positions, layout.edges)
    firstLayoutRef.current = false
    ensureLoop()
    if (!rafRef.current) rendererRef.current?.draw(performance.now() / 1000, { instant: true })
  }, [layout, reduced])

  const storyKey = story ? `${story.sceneId}:${story.sceneIndex}:${story.lineIndex}` : ''
  useEffect(() => {
    if (!story) { clearAmbientLunge(dom, prevLungeRef); return }
    ambientStartRef.current = performance.now()
    ensureLoop()
  }, [storyKey])

  useEffect(() => {
    if (!ambientOn) clearAmbientLunge(dom, prevLungeRef)
    else ensureLoop()
  }, [ambientOn])

  useEffect(() => {
    const baseline = baselineSeq(seenSeqRef.current, lastSeq, events, lastEvent)
    if (baseline !== seenSeqRef.current) { seenSeqRef.current = baseline; return }
    const now = performance.now()
    const list = Array.isArray(events) ? events.slice() : []
    if (lastEvent && Number.isInteger(lastEvent.seq) && !list.some((event) => event?.seq === lastEvent.seq)) list.push(lastEvent)
    if (!list.length) return
    const fresh = ingestList(list, now)
    if (fresh > 0) { pulseMute(); ensureLoop() }
  }, [events, lastEvent, lastSeq])

  useEffect(() => {
    const list = Array.isArray(jobs) ? jobs : []
    if (!list.length) {
      if (seenJobsRef.current) seenJobsRef.current = new Map()
      return
    }
    const states = new Map(list.filter((job) => job?.id).map((job) => [job.id, job.state]))
    const prev = seenJobsRef.current
    if (prev === null) { seenJobsRef.current = states; return }
    const synthetic = []
    for (const job of list) {
      if (!job?.id || prev.get(job.id) === job.state) continue
      const event = eventForJobState(job.id, job.state)
      if (event) synthetic.push(event)
    }
    seenJobsRef.current = states
    if (!synthetic.length) return
    if (ingestList(synthetic, performance.now()) > 0) ensureLoop()
  }, [jobs])

  useEffect(() => () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = 0
    if (muteTimerRef.current) clearTimeout(muteTimerRef.current)
    muteTimerRef.current = 0
  }, [])

  return { layout, cues, glActive, glCanvasRef, dom, roleTone, nodeTone, ambientOn }
}
