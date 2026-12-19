import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CAST } from './cast.mjs'
import { normalizeGraph } from './client/graph.mjs'
import { buildStageLayout } from './client/stage-graph.mjs'
import { createMotion, positionsOf, reshapeEdges, retarget, stepMotion } from './client/stage-motion.mjs'
import { cueFrame, liveCues } from './client/stage-cues.mjs'
import {
  createStageFeed, ingestEvents, ingestJobStates, mergeCues, resetStageFeed, retryPending,
} from './client/stage-feed.mjs'
import { createStageLineRenderer } from './client/stage-webgl.mjs'
import { nodeObstacles, tagObstacles } from './client/stage-labels.mjs'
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
export function useStageDirector({
  graph, jobs, activeRole, story, events, lastEvent, lastSeq, reduced, workspaceId = 'default',
}) {
  const [cues, setCues] = useState([])
  const [muted, setMuted] = useState(false)
  const [glActive, setGlActive] = useState(false)
  const glCanvasRef = useRef(null)
  const rendererRef = useRef(null)
  const dom = useRef({
    roleSlots: new Map(), details: new Map(), edgeParts: new Map(), edgeTags: new Map(), cues: new Map(), cueLabels: new Map(),
    ambient: { trail: null, bug: null, bubble: null, bubbleText: null, bubbleTitle: null, bubbleRect: null, dust: [] },
  }).current
  const motionRef = useRef(null)
  if (!motionRef.current) motionRef.current = createMotion()
  const slotsRef = useRef({ roles: {}, inner: {} })
  const layoutRef = useRef(null)
  const positionsRef = useRef(new Map())
  const edgesRef = useRef([])
  const cuesRef = useRef([])
  const feedRef = useRef(null)
  if (!feedRef.current) feedRef.current = createStageFeed({ events, lastEvent, lastSeq })
  const workspaceRef = useRef(workspaceId)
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
  const birthRef = useRef(new Map())
  const firstLayoutRef = useRef(true)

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
  function ctxNow() {
    const current = layoutRef.current
    return {
      nodeIds: new Set((current?.nodes || []).map((node) => node.id)),
      edges: edgesRef.current.length ? edgesRef.current : (current?.edges || []),
    }
  }

  function commitCues(list, now) {
    const next = mergeCues(cuesRef.current, list, now)
    if (!next) return
    cuesRef.current = next
    ambientAllowedRef.current = false
    setCues(next)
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
      width: current.width, height: current.height,
    })
    paintAmbientFrame(dom, frame, prevLungeRef)
  }
  function needsLoop() {
    return !reducedRef.current && Boolean(
      cuesRef.current.length || motionRef.current?.moving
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
      uploadStageEdges(rendererRef.current, layoutRef.current, nextEdges, birthRef, false, nowMs / 1000)
    }
    if (cuesRef.current.length) {
      const alive = liveCues(cuesRef.current, nowMs)
      const edgesById = new Map(edgesRef.current.map((edge) => [edge.id, edge]))
      const current = layoutRef.current
      const place = {
        obstacles: [...nodeObstacles(current?.nodes || []), ...tagObstacles(edgesRef.current)],
        bounds: current ? { width: current.width, height: current.height } : null,
      }
      for (const cue of alive) {
        paintCueFrame(dom, cue, cueFrame(cue, nowMs, edgesById, (id) => positions.get(id), place))
      }
      if (alive.length !== cuesRef.current.length) {
        cuesRef.current = alive
        setCues(alive)
        if (!alive.length) {
          ambientAllowedRef.current = Boolean(storyRef.current) && !mutedRef.current && !reducedRef.current
        }
      }
    }
    if (storyRef.current && ambientAllowedRef.current) updateAmbient(nowMs)
    rendererRef.current?.draw(nowMs / 1000, { instant: false })
    if (needsLoop()) rafRef.current = requestAnimationFrame(tickRef.current)
  }

  // Renderer einmal pro Canvas, vor dem ersten Upload/Draw im Layout-Effekt.
  useLayoutEffect(() => {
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

  // Workspace-Wechsel: Feed, Cues und Mute zuruecksetzen, bevor der Layout-Effekt
  // Pending prueft oder Events und Job-Baselines des neuen Workspace einlaufen.
  useLayoutEffect(() => {
    if (workspaceRef.current === workspaceId) return
    workspaceRef.current = workspaceId
    resetStageFeed(feedRef.current, { events, lastEvent, lastSeq })
    cuesRef.current = []
    setCues([])
    mutedRef.current = false
    setMuted(false)
    if (muteTimerRef.current) {
      clearTimeout(muteTimerRef.current)
      muteTimerRef.current = 0
    }
    ambientStartRef.current = 0
    clearAmbientLunge(dom, prevLungeRef)
  }, [workspaceId])

  useEffect(() => {
    reducedRef.current = reduced
    if (reduced) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
      lastNowRef.current = 0
      if (cuesRef.current.length) { cuesRef.current = []; setCues([]) }
      clearAmbientLunge(dom, prevLungeRef)
      rendererRef.current?.draw(performance.now() / 1000, { instant: true })
    } else ensureLoop()
  }, [reduced])

  useLayoutEffect(() => {
    layoutRef.current = layout
    slotsRef.current = layout.slots
    retarget(motionRef.current, layout.nodes, layout.edges, { snap: reducedRef.current })
    const positions = positionsOf(motionRef.current)
    positionsRef.current = positions
    const currentEdges = reshapeEdges(layout.edges, positions)
    edgesRef.current = currentEdges
    for (const id of [...birthRef.current.keys()]) {
      if (!currentEdges.some((edge) => edge.id === id)) birthRef.current.delete(id)
    }
    const now = performance.now()
    const retried = retryPending(feedRef.current, { ctx: ctxNow(), now, reduced: reducedRef.current })
    if (retried.cues.length) commitCues(retried.cues, now)
    uploadStageEdges(rendererRef.current, layout, currentEdges, birthRef, firstLayoutRef.current, now / 1000)
    applyStagePositions(dom, layout, positions, currentEdges)
    firstLayoutRef.current = false
    if (reducedRef.current) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
      lastNowRef.current = 0
      if (cuesRef.current.length) { cuesRef.current = []; setCues([]) }
      rendererRef.current?.draw(now / 1000, { instant: true })
      return
    }
    ensureLoop()
    if (!rafRef.current) rendererRef.current?.draw(now / 1000, { instant: true })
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
    const now = performance.now()
    const out = ingestEvents(feedRef.current, { events, lastEvent, lastSeq, now, ctx: ctxNow(), reduced: reducedRef.current })
    if (out.cues.length) commitCues(out.cues, now)
    if (out.fresh > 0) { pulseMute(); ensureLoop() }
  }, [events, lastEvent, lastSeq])

  useEffect(() => {
    const now = performance.now()
    const out = ingestJobStates(feedRef.current, { jobs, now, ctx: ctxNow(), reduced: reducedRef.current })
    if (out.cues.length) { commitCues(out.cues, now); ensureLoop() }
  }, [jobs])

  useEffect(() => () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = 0
    if (muteTimerRef.current) clearTimeout(muteTimerRef.current)
    muteTimerRef.current = 0
  }, [])

  return { layout, cues, glActive, glCanvasRef, dom, roleTone, nodeTone, ambientOn }
}
