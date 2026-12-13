// Zentraler Animation Scheduler: Ereignisklassen, mehrstufige Choreografien,
// Prioritaeten, Burst-Queueing & Coalescing, Ueberlast-Gruppierung, Fokus-/Pointer-
// Verhalten, Reduced-Motion und adaptives Parallel-Limit pro Qualitaetsstufe.
import { DAEMON, PROVIDER, SLOTS } from '/ui/graph-geometry.js'

export const EVENT_CLASSES = Object.freeze([
  'job.accepted',
  'job.delegated',
  'message.delivered',
  'message.seen',
  'message.answered',
  'job.completed',
  'job.failed',
  'mission.stage',
  'routing.fallback',
  'release.gate',
  'stage.timing',
  'capability.resolved',
  'capability.denied',
  'handoff.prepared',
  'validation',
  'status.change',
  'ambient.decor',
  'progression.level_up',
  'skill.activated',
  'skill.learned',
  'skill.upgraded',
  'skill.fused',
])

export const PRIORITIES = Object.freeze({
  critical: 5,
  completed: 4,
  communication: 3,
  status: 2,
  ambient: 1,
})

export const CHOREOGRAPHIES = Object.freeze({
  'job.accepted': [
    { type: 'brief_flight', delayMs: 0, durationMs: 520, reducedDurationMs: 220, color: 'var(--signal)' },
    { type: 'counter_delta', delayMs: 140, durationMs: 420, reducedDurationMs: 200, color: 'var(--signal)' },
    { type: 'trace_highlight', delayMs: 220, durationMs: 700, reducedDurationMs: 320, color: 'var(--signal)' },
  ],
  'job.delegated': [
    { type: 'brief_flight', delayMs: 0, durationMs: 560, reducedDurationMs: 240, color: '#c9b8ff' },
    { type: 'agent_react', delayMs: 200, durationMs: 480, reducedDurationMs: 220, color: '#c9b8ff' },
    { type: 'trace_highlight', delayMs: 300, durationMs: 650, reducedDurationMs: 300, color: '#c9b8ff' },
  ],
  'message.delivered': [
    { type: 'brief_flight', delayMs: 0, durationMs: 480, reducedDurationMs: 200, color: 'var(--warn)' },
    { type: 'receipt_pip', delayMs: 180, durationMs: 520, reducedDurationMs: 260, color: 'var(--warn)' },
    { type: 'counter_delta', delayMs: 280, durationMs: 420, reducedDurationMs: 200, color: 'var(--warn)' },
    { type: 'agent_react', delayMs: 360, durationMs: 450, reducedDurationMs: 220, color: 'var(--warn)' },
    { type: 'trace_highlight', delayMs: 420, durationMs: 650, reducedDurationMs: 300, color: 'var(--warn)' },
  ],
  'message.seen': [
    { type: 'receipt_pip', delayMs: 0, durationMs: 440, reducedDurationMs: 220, color: 'var(--paper)' },
    { type: 'agent_react', delayMs: 150, durationMs: 380, reducedDurationMs: 200, color: 'var(--paper)' },
    { type: 'trace_highlight', delayMs: 220, durationMs: 560, reducedDurationMs: 260, color: 'var(--paper)' },
  ],
  'message.answered': [
    { type: 'brief_flight', delayMs: 0, durationMs: 500, reducedDurationMs: 220, color: 'var(--signal)' },
    { type: 'receipt_pip', delayMs: 180, durationMs: 520, reducedDurationMs: 240, color: 'var(--signal)' },
    { type: 'counter_delta', delayMs: 260, durationMs: 420, reducedDurationMs: 200, color: 'var(--signal)' },
    { type: 'agent_react', delayMs: 340, durationMs: 460, reducedDurationMs: 220, color: 'var(--signal)' },
    { type: 'trace_highlight', delayMs: 420, durationMs: 700, reducedDurationMs: 320, color: 'var(--signal)' },
  ],
  'job.completed': [
    { type: 'brief_flight', delayMs: 0, durationMs: 520, reducedDurationMs: 220, color: 'var(--signal)' },
    { type: 'agent_react', delayMs: 180, durationMs: 580, reducedDurationMs: 260, color: 'var(--signal)' },
    { type: 'counter_delta', delayMs: 260, durationMs: 440, reducedDurationMs: 220, color: 'var(--signal)' },
    { type: 'trace_highlight', delayMs: 340, durationMs: 720, reducedDurationMs: 340, color: 'var(--signal)' },
  ],
  'job.failed': [
    { type: 'pulse', delayMs: 0, durationMs: 650, reducedDurationMs: 300, color: 'var(--bad)' },
    { type: 'agent_react', delayMs: 120, durationMs: 600, reducedDurationMs: 280, color: 'var(--bad)' },
    { type: 'trace_highlight', delayMs: 200, durationMs: 850, reducedDurationMs: 400, color: 'var(--bad)' },
  ],
  'mission.stage': [
    { type: 'pulse', delayMs: 0, durationMs: 560, reducedDurationMs: 260, color: 'var(--mint)' },
    { type: 'counter_delta', delayMs: 180, durationMs: 420, reducedDurationMs: 200, color: 'var(--mint)' },
    { type: 'trace_highlight', delayMs: 260, durationMs: 700, reducedDurationMs: 320, color: 'var(--mint)' },
  ],
  'routing.fallback': [
    { type: 'brief_flight', delayMs: 0, durationMs: 480, reducedDurationMs: 220, color: 'var(--warn)' },
    { type: 'trace_highlight', delayMs: 180, durationMs: 680, reducedDurationMs: 320, color: 'var(--warn)' },
  ],
  'release.gate': [
    { type: 'pulse', delayMs: 0, durationMs: 620, reducedDurationMs: 280, color: 'var(--signal)' },
    { type: 'agent_react', delayMs: 180, durationMs: 520, reducedDurationMs: 240, color: 'var(--signal)' },
    { type: 'trace_highlight', delayMs: 280, durationMs: 760, reducedDurationMs: 360, color: 'var(--signal)' },
  ],
  'progression.level_up': [
    { type: 'bureau_cheer', delayMs: 0, durationMs: 900, reducedDurationMs: 380, color: 'var(--butter)' },
    { type: 'pulse', delayMs: 160, durationMs: 680, reducedDurationMs: 300, color: 'var(--signal)' },
    { type: 'trace_highlight', delayMs: 240, durationMs: 750, reducedDurationMs: 340, color: 'var(--butter)' },
  ],
  // Skill-Ereignisse bewegen die Figur, nicht eine zweite Engine. Die Buehne
  // liest `bureau_walk`, `bureau_talk`, `bureau_cheer`; SkillFx bleibt die
  // einzige Effekt-Schicht.
  'skill.activated': [
    { type: 'bureau_cheer', delayMs: 0, durationMs: 900, reducedDurationMs: 380, color: 'var(--sky)' },
    { type: 'pulse', delayMs: 120, durationMs: 620, reducedDurationMs: 260, color: 'var(--sky)' },
  ],
  'skill.learned': [
    { type: 'bureau_talk', delayMs: 0, durationMs: 760, reducedDurationMs: 320, color: 'var(--mint)' },
    { type: 'counter_delta', delayMs: 180, durationMs: 420, reducedDurationMs: 200, color: 'var(--mint)' },
  ],
  'skill.upgraded': [
    { type: 'bureau_cheer', delayMs: 0, durationMs: 1100, reducedDurationMs: 440, color: 'var(--butter)' },
    { type: 'pulse', delayMs: 160, durationMs: 760, reducedDurationMs: 320, color: 'var(--butter)' },
  ],
  'skill.fused': [
    { type: 'pulse', delayMs: 0, durationMs: 1200, reducedDurationMs: 480, color: 'var(--signal)' },
    { type: 'bureau_cheer', delayMs: 180, durationMs: 1200, reducedDurationMs: 480, color: 'var(--signal)' },
    { type: 'trace_highlight', delayMs: 280, durationMs: 800, reducedDurationMs: 360, color: 'var(--signal)' },
  ],
  // Laufzeit-Telemetrie: kurz, technisch, am Job/Agenten verankert. Die
  // Klassen sind absichtlich unterscheidbar, nicht vier Kopien von
  // status.change.
  'stage.timing': [
    { type: 'pulse', delayMs: 0, durationMs: 360, reducedDurationMs: 160, color: 'var(--mint)' },
    { type: 'trace_highlight', delayMs: 90, durationMs: 520, reducedDurationMs: 220, color: 'var(--mint)' },
  ],
  'capability.resolved': [
    { type: 'counter_delta', delayMs: 0, durationMs: 300, reducedDurationMs: 140, color: 'var(--signal)' },
    { type: 'trace_highlight', delayMs: 80, durationMs: 460, reducedDurationMs: 200, color: 'var(--signal)' },
  ],
  'capability.denied': [
    { type: 'pulse', delayMs: 0, durationMs: 620, reducedDurationMs: 280, color: 'var(--bad)' },
    { type: 'agent_react', delayMs: 110, durationMs: 560, reducedDurationMs: 260, color: 'var(--bad)' },
    { type: 'trace_highlight', delayMs: 180, durationMs: 760, reducedDurationMs: 340, color: 'var(--bad)' },
  ],
  'handoff.prepared': [
    { type: 'brief_flight', delayMs: 0, durationMs: 480, reducedDurationMs: 200, color: 'var(--warn)' },
    { type: 'receipt_pip', delayMs: 150, durationMs: 420, reducedDurationMs: 200, color: 'var(--warn)' },
    { type: 'trace_highlight', delayMs: 230, durationMs: 620, reducedDurationMs: 280, color: 'var(--warn)' },
  ],
  'validation': [
    { type: 'pulse', delayMs: 0, durationMs: 420, reducedDurationMs: 190, color: 'var(--signal)' },
    { type: 'trace_highlight', delayMs: 100, durationMs: 560, reducedDurationMs: 240, color: 'var(--signal)' },
  ],
  'status.change': [
    { type: 'pulse', delayMs: 0, durationMs: 420, reducedDurationMs: 200, color: 'var(--paper)' },
  ],
  'ambient.decor': [
    { type: 'pulse', delayMs: 0, durationMs: 520, reducedDurationMs: 180, color: 'var(--peach)' },
  ],
})

// Dauer und Verzoegerung eines Choreografie-Schritts. `spar` und `not`
// fahren die reduzierte Dauer, nicht nur Reduced-Motion: sonst laufen auf
// schwacher Hardware die vollen 700-ms-Spuren, waehrend die Stufe schon
// gedrosselt ist. `overloaded` skaliert nur im vollen Profil.
export function stepTiming(step, { reducedMotion = false, tier = 'full', overloaded = false } = {}) {
  const compact = reducedMotion || tier !== 'full'
  const durationMs = compact
    ? step.reducedDurationMs
    : Math.round(step.durationMs * (overloaded ? 0.65 : 1))
  const delayScale = reducedMotion ? 0.4 : compact ? 0.65 : overloaded ? 0.65 : 1
  return { durationMs, delayMs: Math.round(step.delayMs * delayScale), compact }
}

export function priorityForClass(eventClass) {
  if (eventClass === 'job.failed' || eventClass === 'capability.denied') return PRIORITIES.critical
  if (eventClass === 'job.completed' || eventClass === 'release.gate' || eventClass === 'mission.stage' || eventClass === 'progression.level_up' || eventClass === 'validation') {
    return PRIORITIES.completed
  }
  if (eventClass.startsWith('skill.')) return PRIORITIES.completed
  if (eventClass === 'job.delegated' || eventClass === 'message.delivered' || eventClass === 'message.seen' || eventClass === 'message.answered' || eventClass === 'handoff.prepared') {
    return PRIORITIES.communication
  }
  if (eventClass === 'ambient.decor') return PRIORITIES.ambient
  return PRIORITIES.status
}

export function adaptiveLimitFor({
  tier = 'full',
  fps = null,
  queueLatencyMs = 0,
  sceneNodes = 0,
  reducedMotion = false,
} = {}) {
  if (reducedMotion || tier === 'reduced-motion') return sceneNodes > 8 ? 3 : 4
  let base = tier === 'not' ? 4 : tier === 'spar' ? 9 : 16
  if (fps !== null && fps !== undefined) {
    if (fps < 24) base = Math.min(base, 4)
    else if (fps < 42) base = Math.round(base * 0.7)
    else if (fps >= 58 && tier === 'full') base += 2
  }
  if (queueLatencyMs > 220) base = Math.max(3, Math.round(base * 0.6))
  else if (queueLatencyMs > 100) base = Math.max(4, Math.round(base * 0.8))
  if (sceneNodes > 10) base = Math.max(3, base - 2)
  return Math.max(2, base)
}

export function classifyRuntimeEvent(ev = {}) {
  const type = String(ev.type || ev.category || '')
  // Ereignisse sind flach (`{ id, t, type, ...data }`); der Producer schreibt
  // die Felder, hier wird nur gelesen.
  const targetRole = ev.role || ev.author || null
  const targetAgent = ev.agentId || null
  const base = {
    sourceEventId: ev.id ?? null,
    role: targetRole,
    agentId: targetAgent,
    jobId: ev.jobId || null,
    parentId: ev.parentId || null,
    threadId: ev.threadId || null,
    missionId: ev.missionId || null,
  }

  if (type === 'job.queued' || type === 'job.added') {
    if (base.parentId) return { eventClass: 'job.delegated', targetKey: targetAgent || targetRole || base.jobId || 'swarm', ...base }
    return { eventClass: 'job.accepted', targetKey: targetAgent || targetRole || base.jobId || 'owner', ...base }
  }
  if (type === 'job.waiting') {
    return { eventClass: 'job.delegated', targetKey: targetAgent || targetRole || base.jobId || 'manager', ...base }
  }
  if (type === 'swarm.plan' || type === 'swarm.hierarchy') {
    return { eventClass: 'job.accepted', targetKey: 'orchestrator', ...base }
  }
  if (type === 'board.post' || type === 'board.delivered' || type === 'board.thread') {
    return { eventClass: 'message.delivered', targetKey: targetRole || base.threadId || 'board', ...base }
  }
  if (type === 'board.fetch' || type === 'board.seen') {
    return { eventClass: 'message.seen', targetKey: targetRole || base.threadId || 'board', ...base }
  }
  if (type === 'board.comment' || type === 'board.answered' || type === 'board.midturn' || type === 'board.ping') {
    return { eventClass: 'message.answered', targetKey: targetRole || base.threadId || 'board', ...base }
  }
  if (type === 'job.end' || type === 'job.finished') {
    const failed = (ev.exit !== undefined && ev.exit !== null && Number(ev.exit) !== 0) ||
      ev.status === 'failed' || ev.status === 'invalid_contract' || ev.contractOk === false
    if (failed) return { eventClass: 'job.failed', targetKey: targetAgent || targetRole || base.jobId || 'daemon', ...base }
    return { eventClass: 'job.completed', targetKey: targetAgent || targetRole || base.jobId || 'daemon', ...base }
  }
  if (type === 'job.cancel' || type === 'job.cancel_child' || type === 'llm.fehler' || type === 'context.overflow' || type === 'hook.violation' || type === 'release.blocked' || type === 'mission.blocked') {
    return { eventClass: 'job.failed', targetKey: targetAgent || targetRole || base.jobId || 'daemon', ...base }
  }
  if (type.startsWith('mission.')) {
    return { eventClass: 'mission.stage', targetKey: base.missionId || targetRole || 'daemon', ...base }
  }
  if (type.startsWith('routing.')) {
    return { eventClass: 'routing.fallback', targetKey: ev.provider || 'provider', ...base }
  }
  if (type.startsWith('release.') || type === 'job.release') {
    return { eventClass: 'release.gate', targetKey: targetRole || base.jobId || 'release', ...base }
  }
  if (type === 'progression.level_up') {
    return { eventClass: 'progression.level_up', targetKey: targetAgent || targetRole || 'agent', ...base }
  }
  if (type.startsWith('skill.')) {
    const eventClass = ['skill.activated', 'skill.learned', 'skill.upgraded', 'skill.fused'].includes(type) ? type : 'skill.activated'
    return { eventClass, targetKey: targetAgent || targetRole || 'agent', ...base }
  }
  if (type === 'stage.timing') {
    const stage = String(ev.stage || '')
    // `validation` ist die eigene Abnahme-Klasse; alle anderen Stufen bleiben
    // `stage.timing`, damit die Spur nicht in sieben Einzelklassen zerfaellt.
    const eventClass = stage === 'validation' ? 'validation' : 'stage.timing'
    return { eventClass, targetKey: targetAgent || targetRole || base.jobId || stage || 'runtime', ...base }
  }
  if (type === 'capability.resolved') {
    return { eventClass: 'capability.resolved', targetKey: targetAgent || targetRole || base.jobId || 'runtime', ...base }
  }
  if (type === 'capability.denied') {
    return { eventClass: 'capability.denied', targetKey: targetAgent || targetRole || base.jobId || ev.tool || 'runtime', ...base }
  }
  if (type === 'handoff.prepared') {
    return { eventClass: 'handoff.prepared', targetKey: targetAgent || targetRole || base.jobId || 'runtime', ...base }
  }
  if (type === 'validation') {
    return { eventClass: 'validation', targetKey: targetAgent || targetRole || base.jobId || 'runtime', ...base }
  }
  if (type === 'ambient.decor') {
    return { eventClass: 'ambient.decor', targetKey: targetRole || 'studio', ...base }
  }
  return { eventClass: 'status.change', targetKey: targetAgent || targetRole || type || 'daemon', ...base }
}

function coordsForTarget(targetKey, scene) {
  if (scene?.posOf && targetKey) {
    if (scene.posOf.has(targetKey)) return scene.posOf.get(targetKey)
    if (scene.nodeOfRole?.has(targetKey)) {
      const nodeId = scene.nodeOfRole.get(targetKey)
      if (scene.posOf.has(nodeId)) return scene.posOf.get(nodeId)
    }
  }
  if (targetKey === 'provider') return { x: PROVIDER.px, y: PROVIDER.py }
  if (targetKey === 'orchestrator' || targetKey === 'owner') return { x: 86, y: DAEMON.dy }
  if (SLOTS[0] && targetKey === 'board') return SLOTS[0]
  return { x: DAEMON.dx, y: DAEMON.dy }
}

export function createAnimationScheduler({
  studio = null,
  env = globalThis,
  onStep = null,
  onStats = null,
  getScene = null,
} = {}) {
  let seqCounter = 0
  let paused = env.document?.visibilityState === 'hidden'
  let tier = 'full'
  let reducedMotion = false
  let fps = null
  let focusTarget = null
  let pointerTarget = null
  let totalScheduled = 0
  let coalescedCount = 0
  let overloadGroupedCount = 0
  let droppedAmbientCount = 0
  let cancelledCount = 0
  let lastQueueLatencyMs = 0

  const pending = []
  const active = new Map()

  const emitStats = () => {
    onStats?.(stats())
  }

  const currentLimit = () => {
    const scene = typeof getScene === 'function' ? getScene() : null
    const sceneNodes = scene?.nodes?.length || 0
    return adaptiveLimitFor({ tier, fps, queueLatencyMs: lastQueueLatencyMs, sceneNodes, reducedMotion })
  }

  const isTargetHighlighted = (item) => Boolean(
    (focusTarget && (item.targetKey === focusTarget || item.agentId === focusTarget || item.role === focusTarget)) ||
    (pointerTarget && (item.targetKey === pointerTarget || item.agentId === pointerTarget || item.role === pointerTarget)),
  )

  const sortPending = () => {
    pending.sort((a, b) => {
      const pA = a.priority + (isTargetHighlighted(a) ? 0.5 : 0)
      const pB = b.priority + (isTargetHighlighted(b) ? 0.5 : 0)
      if (pB !== pA) return pB - pA
      return a.enqueuedAt - b.enqueuedAt
    })
  }

  const applyOverloadPolicy = (limit) => {
    const softCap = Math.max(4, limit * 2)
    if (pending.length <= softCap && lastQueueLatencyMs <= 180) return

    // 1. Atmosphaerisches Dekor abwerfen (nie Trace/Progression/Audit).
    for (let i = pending.length - 1; i >= 0 && pending.length > softCap; i -= 1) {
      if (pending[i].priority <= PRIORITIES.ambient && !isTargetHighlighted(pending[i])) {
        pending.splice(i, 1)
        droppedAmbientCount += 1
      }
    }

    // 2. Aehnliche Effekte derselben Klasse in der Queue gruppieren; Quell-IDs bleiben erhalten.
    if (pending.length > softCap) {
      const byClass = new Map()
      for (let i = 0; i < pending.length; i += 1) {
        const item = pending[i]
        if (item.priority >= PRIORITIES.critical || isTargetHighlighted(item)) continue
        const existing = byClass.get(item.eventClass)
        if (!existing) {
          byClass.set(item.eventClass, item)
        } else {
          for (const id of item.sourceEventIds) {
            if (!existing.sourceEventIds.includes(id)) existing.sourceEventIds.push(id)
          }
          existing.coalescedCount += 1 + item.coalescedCount
          overloadGroupedCount += 1
          pending.splice(i, 1)
          i -= 1
        }
      }
    }
  }

  const finishSequence = (seqId) => {
    const entry = active.get(seqId)
    if (!entry) return
    for (const t of entry.timers) clearTimeout(t)
    active.delete(seqId)
    pump()
    emitStats()
  }

  const runSequence = (item) => {
    const now = Date.now()
    lastQueueLatencyMs = Math.max(0, now - item.enqueuedAt)
    const steps = CHOREOGRAPHIES[item.eventClass] || CHOREOGRAPHIES['status.change']
    const limit = currentLimit()
    const overloaded = pending.length >= limit || lastQueueLatencyMs > 180

    const entry = {
      id: item.id,
      eventClass: item.eventClass,
      targetKey: item.targetKey,
      priority: item.priority,
      sourceEventIds: item.sourceEventIds,
      coalescedCount: item.coalescedCount,
      timers: [],
      fxIds: [],
      expiresAt: 0,
      cancelled: false,
    }
    active.set(item.id, entry)

    const scene = typeof getScene === 'function' ? getScene() : null
    const toPos = coordsForTarget(item.agentId || item.role || item.targetKey, scene)
    const fromPos = item.eventClass === 'job.completed'
      ? { x: DAEMON.dx, y: DAEMON.dy }
      : item.eventClass === 'routing.fallback'
        ? { x: DAEMON.dx, y: DAEMON.dy }
        : { x: 86, y: DAEMON.dy }

    let maxEnd = 0
    for (const step of steps) {
      const timing = stepTiming(step, { reducedMotion, tier, overloaded })
      const rawDur = timing.durationMs
      const delay = timing.delayMs
      const end = delay + rawDur
      if (end > maxEnd) maxEnd = end

      const timer = setTimeout(() => {
        if (entry.cancelled || paused) return
        if (studio && (step.type === 'brief_flight' || step.type === 'pulse' || step.type === 'receipt_pip' || step.type === 'agent_react')) {
          const fxKind = step.type === 'brief_flight'
            ? 'flight'
            : step.type === 'receipt_pip'
              ? 'pip'
              : step.type === 'agent_react'
                ? 'react'
                : 'pulse'
          const fxId = `${entry.id}-${step.type}`
          const spawned = studio.spawnEffect({
            id: fxId,
            kind: fxKind,
            x: step.type === 'brief_flight' ? fromPos.x : toPos.x,
            y: step.type === 'brief_flight' ? fromPos.y : toPos.y,
            toX: toPos.x,
            toY: toPos.y,
            color: step.color,
            ttlMs: rawDur,
            reducedMotion,
          })
          if (spawned) entry.fxIds.push(spawned)
        }
        onStep?.({
          sequenceId: entry.id,
          eventClass: entry.eventClass,
          stepType: step.type,
          durationMs: rawDur,
          color: step.color,
          targetKey: entry.targetKey,
          role: item.role,
          agentId: item.agentId,
          jobId: item.jobId,
          threadId: item.threadId,
          sourceEventIds: entry.sourceEventIds,
          coalescedCount: entry.coalescedCount,
          reducedMotion,
          highlighted: isTargetHighlighted(item),
        })
      }, delay)
      entry.timers.push(timer)
    }

    entry.expiresAt = now + maxEnd + 30
    const endTimer = setTimeout(() => finishSequence(entry.id), maxEnd + 30)
    entry.timers.push(endTimer)
  }

  const pump = () => {
    if (paused) return
    const limit = currentLimit()
    applyOverloadPolicy(limit)
    sortPending()
    while (active.size < limit && pending.length > 0) {
      const next = pending.shift()
      if (next) runSequence(next)
    }
  }

  const enqueue = (spec = {}) => {
    const eventClass = EVENT_CLASSES.includes(spec.eventClass) ? spec.eventClass : 'status.change'
    const priority = Number.isFinite(spec.priority) ? spec.priority : priorityForClass(eventClass)
    const targetKey = String(spec.targetKey || spec.agentId || spec.role || spec.jobId || spec.threadId || 'daemon')
    const coalesceKey = String(spec.coalesceKey || `${eventClass}:${targetKey}`)
    const sourceId = spec.sourceEventId ?? null

    // Burst-Coalescing in der Queue: identische/sehr aehnliche Visuals zusammenfassen,
    // zugrunde liegende Event-IDs vollstaendig bewahren.
    const existing = pending.find((p) => p.coalesceKey === coalesceKey)
    if (existing) {
      existing.coalescedCount += 1
      existing.priority = Math.max(existing.priority, priority)
      if (sourceId !== null && !existing.sourceEventIds.includes(sourceId)) {
        existing.sourceEventIds.push(sourceId)
      }
      coalescedCount += 1
      emitStats()
      return existing.id
    }

    const id = `sched-${++seqCounter}`
    totalScheduled += 1
    pending.push({
      id,
      eventClass,
      priority,
      targetKey,
      coalesceKey,
      role: spec.role || null,
      agentId: spec.agentId || null,
      jobId: spec.jobId || null,
      threadId: spec.threadId || null,
      sourceEventIds: sourceId !== null ? [sourceId] : [],
      coalescedCount: 0,
      enqueuedAt: Date.now(),
    })

    pump()
    emitStats()
    return id
  }

  const enqueueEvent = (ev) => {
    if (!ev) return null
    // Replay ist Zustellung, keine neue Handlung. Der Filter sitzt hier und
    // nicht nur im Boot-Code, damit keine zweite UI ihn vergessen kann.
    if (ev.replay === true) return null
    return enqueue(classifyRuntimeEvent(ev))
  }

  const cancel = (seqId) => {
    const pendingIdx = pending.findIndex((p) => p.id === seqId)
    if (pendingIdx >= 0) {
      pending.splice(pendingIdx, 1)
      cancelledCount += 1
      emitStats()
      return true
    }
    const entry = active.get(seqId)
    if (!entry) return false
    entry.cancelled = true
    for (const t of entry.timers) clearTimeout(t)
    for (const fxId of entry.fxIds) studio?.removeEffect?.(fxId)
    active.delete(seqId)
    cancelledCount += 1
    pump()
    emitStats()
    return true
  }

  const cancelByTarget = (target) => {
    if (!target) return 0
    let removed = 0
    for (let i = pending.length - 1; i >= 0; i -= 1) {
      if (pending[i].targetKey === target || pending[i].agentId === target || pending[i].role === target) {
        pending.splice(i, 1)
        removed += 1
      }
    }
    for (const [id, entry] of [...active.entries()]) {
      if (entry.targetKey === target) {
        if (cancel(id)) removed += 1
      }
    }
    return removed
  }

  const clear = () => {
    cancelledCount += pending.length + active.size
    pending.length = 0
    for (const id of [...active.keys()]) {
      const entry = active.get(id)
      if (!entry) continue
      entry.cancelled = true
      for (const t of entry.timers) clearTimeout(t)
      for (const fxId of entry.fxIds) studio?.removeEffect?.(fxId)
      active.delete(id)
    }
    emitStats()
  }

  const pause = () => {
    paused = true
  }

  const resume = () => {
    paused = false
    const now = Date.now()
    // Abgelaufene Sequenzen nach Tab-Wechsel verwerfen, nicht nachholen.
    for (const [id, entry] of [...active.entries()]) {
      if (entry.expiresAt <= now) {
        entry.cancelled = true
        for (const t of entry.timers) clearTimeout(t)
        active.delete(id)
      }
    }
    pump()
    emitStats()
  }

  const setProfile = ({ qualityTier, isReducedMotion, currentFps } = {}) => {
    if (qualityTier) tier = qualityTier
    if (typeof isReducedMotion === 'boolean') reducedMotion = isReducedMotion
    if (currentFps !== undefined) fps = currentFps
    pump()
    emitStats()
  }

  const setFocusTarget = (target) => {
    focusTarget = target || null
    sortPending()
  }

  const setPointerTarget = (target) => {
    pointerTarget = target || null
    sortPending()
  }

  const stats = () => ({
    paused,
    tier,
    reducedMotion,
    limit: currentLimit(),
    activeCount: active.size,
    queuedCount: pending.length,
    totalScheduled,
    coalescedCount,
    overloadGroupedCount,
    droppedAmbientCount,
    cancelledCount,
    queueLatencyMs: lastQueueLatencyMs,
    focusTarget,
    pointerTarget,
  })

  return {
    enqueue,
    enqueueEvent,
    cancel,
    cancelByTarget,
    clear,
    pause,
    resume,
    setProfile,
    setFocusTarget,
    setPointerTarget,
    stats,
    currentLimit,
  }
}
