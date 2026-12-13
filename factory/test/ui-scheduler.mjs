// P3-Abnahme: Zentraler Animation Scheduler (Ereignisklassen, Choreografien,
// Prioritaeten, Burst-Coalescing, Ueberlast-Verhalten, Fokus/Pointer-Boost,
// Abbruch, Visibility-Pause ohne Replay, Reduced-Motion und adaptives Limit > 3).
import { register } from 'node:module'
import { readFileSync } from 'node:fs'

let failed = 0
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

register(new URL('./ui-app-loader.mjs', import.meta.url))

const {
  EVENT_CLASSES,
  PRIORITIES,
  CHOREOGRAPHIES,
  priorityForClass,
  adaptiveLimitFor,
  classifyRuntimeEvent,
  createAnimationScheduler,
} = await import('../ui/scheduler.js')

const makeFakeStudio = () => {
  const spawned = []
  const removed = []
  let active = new Set()
  return {
    spawned,
    removed,
    spawnEffect(spec) {
      spawned.push(spec)
      active.add(spec.id)
      return spec.id
    },
    removeEffect(id) {
      removed.push(id)
      return active.delete(id)
    },
    stats() { return { activeFx: active.size } },
  }
}

// --- 1. Alle kanonischen Ereignisklassen + Klassifikation -------------------
const requiredTen = [
  'job.accepted', 'job.delegated', 'message.delivered', 'message.seen',
  'message.answered', 'job.completed', 'job.failed', 'mission.stage',
  'routing.fallback', 'release.gate',
]
const runtimeClasses = ['stage.timing', 'capability.resolved', 'capability.denied', 'handoff.prepared', 'validation']
ok('scheduler.canonical_event_classes',
  [...requiredTen, ...runtimeClasses].every((c) => EVENT_CLASSES.includes(c) && Array.isArray(CHOREOGRAPHIES[c])),
  `${EVENT_CLASSES.length} Klassen definiert`)
const skillClasses = ['skill.activated', 'skill.learned', 'skill.upgraded', 'skill.fused']
ok('scheduler.skill_classes',
  skillClasses.every((c) => EVENT_CLASSES.includes(c) && CHOREOGRAPHIES[c]?.some((step) => step.type.startsWith('bureau_'))),
  skillClasses.join(', '))
ok('scheduler.skill_classification',
  skillClasses.every((c) => classifyRuntimeEvent({ id: 90, type: c, role: 'editor' }).eventClass === c),
  'skill.* bleibt skill.*')
ok('scheduler.runtime_classes_have_distinct_choreographies',
  runtimeClasses.every((c) => CHOREOGRAPHIES[c].length > 0) &&
  new Set(runtimeClasses.map((c) => JSON.stringify(CHOREOGRAPHIES[c]))).size === runtimeClasses.length &&
  runtimeClasses.every((c) => JSON.stringify(CHOREOGRAPHIES[c]) !== JSON.stringify(CHOREOGRAPHIES['status.change'])),
  runtimeClasses.map((c) => `${c}:${CHOREOGRAPHIES[c].length}`).join(', '))

const samples = [
  [{ id: 1, type: 'job.queued', jobId: 'j1', role: 'orchestrator' }, 'job.accepted'],
  [{ id: 2, type: 'job.queued', jobId: 'j2', parentId: 'j1', role: 'editor' }, 'job.delegated'],
  [{ id: 3, type: 'board.post', threadId: 't1', author: 'editor' }, 'message.delivered'],
  [{ id: 4, type: 'board.seen', threadId: 't1', role: 'thinker' }, 'message.seen'],
  [{ id: 5, type: 'board.answered', threadId: 't1', role: 'thinker' }, 'message.answered'],
  [{ id: 6, type: 'job.end', jobId: 'j2', role: 'editor', exit: 0 }, 'job.completed'],
  [{ id: 7, type: 'job.end', jobId: 'j3', role: 'editor', exit: 97 }, 'job.failed'],
  [{ id: 8, type: 'mission.stage', missionId: 'm1', stage: 'implement' }, 'mission.stage'],
  [{ id: 9, type: 'routing.fallback', provider: 'groq' }, 'routing.fallback'],
  [{ id: 10, type: 'job.release', jobId: 'j2', role: 'editor' }, 'release.gate'],
  [{ id: 11, type: 'stage.timing', stage: 'provider_call', jobId: 'j2', role: 'editor', ms: 12 }, 'stage.timing'],
  [{ id: 12, type: 'stage.timing', stage: 'validation', jobId: 'j2', role: 'editor', ms: 1 }, 'validation'],
  [{ id: 13, type: 'capability.resolved', jobId: 'j2', role: 'editor', phase: 'work' }, 'capability.resolved'],
  [{ id: 14, type: 'capability.denied', jobId: 'j2', role: 'editor', tool: 'write_file' }, 'capability.denied'],
  [{ id: 15, type: 'handoff.prepared', jobId: 'j2', role: 'team-lead', version: 1 }, 'handoff.prepared'],
]
const misclassified = samples.filter(([ev, want]) => classifyRuntimeEvent(ev).eventClass !== want)
ok('scheduler.classify_runtime_events', misclassified.length === 0,
  misclassified.length ? JSON.stringify(misclassified) : '15/15 korrekt')
ok('scheduler.stage_timing_is_not_status_change',
  classifyRuntimeEvent({ id: 20, type: 'stage.timing', stage: 'tool', jobId: 'j1' }).eventClass === 'stage.timing' &&
  classifyRuntimeEvent({ id: 21, type: 'stage.timing', stage: 'validation', jobId: 'j1' }).eventClass === 'validation' &&
  classifyRuntimeEvent({ id: 22, type: 'stage.timing', stage: 'tool', jobId: 'j1' }).eventClass !== 'status.change')

// --- 2. Dynamisches adaptives Limit (nicht starr auf 3 gedeckelt) -----------
const limFull = adaptiveLimitFor({ tier: 'full', fps: 60, queueLatencyMs: 0, sceneNodes: 4 })
const limSpar = adaptiveLimitFor({ tier: 'spar', fps: 45, queueLatencyMs: 0, sceneNodes: 4 })
const limNot = adaptiveLimitFor({ tier: 'not', fps: 20, queueLatencyMs: 250, sceneNodes: 12 })
const limRm = adaptiveLimitFor({ tier: 'full', reducedMotion: true, sceneNodes: 4 })
ok('scheduler.adaptive_limit_not_capped_at_three',
  limFull > 10 && limSpar > 3 && limFull > limSpar && limSpar > limNot && limRm >= 3,
  `full=${limFull}, spar=${limSpar}, not=${limNot}, rm=${limRm}`)

// --- 3. Mehrstufige Choreografie: Brief-Flug -> Receipt-Pip -> Counter -> React -> Trace ---
const studio1 = makeFakeStudio()
const stepLog = []
const sched1 = createAnimationScheduler({
  studio: studio1,
  onStep: (s) => stepLog.push(s),
})
sched1.enqueue({ eventClass: 'message.delivered', role: 'editor', sourceEventId: 101 })
await new Promise((r) => setTimeout(r, 520))
const seqSteps = stepLog.map((s) => s.stepType)
ok('scheduler.choreography_sequence',
  seqSteps.join(',') === 'brief_flight,receipt_pip,counter_delta,agent_react,trace_highlight' &&
  studio1.spawned.some((s) => s.kind === 'flight') &&
  studio1.spawned.some((s) => s.kind === 'pip') &&
  studio1.spawned.some((s) => s.kind === 'react'),
  seqSteps.join(' -> '))
sched1.clear()

// --- 4. Burst-Coalescing + Prioritaet + Fokus-Boost + Ueberlast-Gruppierung --
const studioBurst = makeFakeStudio()
const executed = []
const schedBurst = createAnimationScheduler({
  studio: studioBurst,
  env: { document: { visibilityState: 'hidden' } }, // pausiert fuer deterministische Queue-Pruefung
  onStep: (s) => { if (s.stepType === 'brief_flight' || s.stepType === 'pulse' || s.stepType === 'agent_react') executed.push(s) },
})
// Gleiche Klasse/Ziel werden gebuendelt, Quell-Event-IDs bleiben vollstaendig erhalten.
schedBurst.enqueue({ eventClass: 'message.delivered', role: 'editor', sourceEventId: 201 })
schedBurst.enqueue({ eventClass: 'message.delivered', role: 'editor', sourceEventId: 202 })
schedBurst.enqueue({ eventClass: 'message.delivered', role: 'editor', sourceEventId: 203 })

// Ueberlast erzeugen mit gemischten Prioritaeten (Ambient + Status + Critical + Focus)
schedBurst.setProfile({ qualityTier: 'not' }) // Limit 4, softCap 8
for (let i = 0; i < 8; i += 1) {
  schedBurst.enqueue({ eventClass: 'ambient.decor', role: `r${i}`, sourceEventId: 300 + i })
  schedBurst.enqueue({ eventClass: 'status.change', role: `s${i}`, sourceEventId: 400 + i })
}
schedBurst.enqueue({ eventClass: 'job.failed', role: 'thinker', sourceEventId: 500 })
schedBurst.enqueue({ eventClass: 'message.seen', role: 'atomizer', agentId: 'ag-atom', sourceEventId: 501 })
schedBurst.setFocusTarget('ag-atom')

schedBurst.resume()
await new Promise((r) => setTimeout(r, 80))
const statsBurst = schedBurst.stats()
const coalescedDelivery = executed.find((e) => e.eventClass === 'message.delivered')
const hasCritical = executed.some((e) => e.eventClass === 'job.failed' && e.sourceEventIds.includes(500))
ok('scheduler.coalescing_and_overload_preserves_ids',
  statsBurst.coalescedCount >= 2 &&
  statsBurst.droppedAmbientCount > 0 &&
  statsBurst.overloadGroupedCount > 0 &&
  hasCritical &&
  coalescedDelivery &&
  coalescedDelivery.sourceEventIds.length === 3,
  `coalesced=${statsBurst.coalescedCount}, droppedAmbient=${statsBurst.droppedAmbientCount}, grouped=${statsBurst.overloadGroupedCount}, deliveryIds=${coalescedDelivery?.sourceEventIds?.join(',')}`)
schedBurst.clear()

// --- 5. Abbruch, Visibility-Pause ohne Nachholen & Reduced-Motion -------------
const studioLife = makeFakeStudio()
const rmSteps = []
const schedLife = createAnimationScheduler({
  studio: studioLife,
  onStep: (s) => rmSteps.push(s),
})
schedLife.setProfile({ isReducedMotion: true })
const seqKeep = schedLife.enqueue({ eventClass: 'job.accepted', role: 'editor', sourceEventId: 601 })
const seqCancel = schedLife.enqueue({ eventClass: 'job.completed', role: 'thinker', agentId: 'ag-th', sourceEventId: 602 })
const didCancel = schedLife.cancel(seqCancel)
await new Promise((r) => setTimeout(r, 320))
ok('scheduler.reduced_motion_and_cancel',
  didCancel &&
  Boolean(seqKeep) &&
  rmSteps.every((s) => s.sequenceId === seqKeep && s.reducedMotion === true && s.durationMs <= 340) &&
  studioLife.spawned.every((fx) => fx.reducedMotion === true),
  `steps=${rmSteps.length}, cancelled=${schedLife.stats().cancelledCount}`)

// Pause -> abgelaufene Sequenz wird bei resume() verworfen statt nachgeholt.
const pauseSteps = []
const schedPause = createAnimationScheduler({
  studio: makeFakeStudio(),
  onStep: (s) => pauseSteps.push(s),
})
schedPause.enqueue({ eventClass: 'status.change', role: 'editor', sourceEventId: 700 })
schedPause.pause()
await new Promise((r) => setTimeout(r, 480))
const countDuringPause = pauseSteps.length
schedPause.resume()
await new Promise((r) => setTimeout(r, 80))
ok('scheduler.visibility_no_expired_replay',
  countDuringPause === pauseSteps.length && schedPause.stats().activeCount === 0,
  `pausedSteps=${countDuringPause}, afterResume=${pauseSteps.length}`)

// Replay darf keine Animation ausloesen. Der Filter sitzt im Scheduler
// selbst, nicht nur im L4-Boot; ein replay:true-Event darf weder enqueued
// werden noch einen Step erzeugen.
const replaySteps = []
const schedReplay = createAnimationScheduler({ studio: makeFakeStudio(), onStep: (s) => replaySteps.push(s) })
const replayId = schedReplay.enqueueEvent({
  id: 950, type: 'stage.timing', stage: 'validation', replay: true, jobId: 'replay-job', role: 'editor',
})
await new Promise((r) => setTimeout(r, 200))
ok('scheduler.replay_is_not_animated', replayId === null && replaySteps.length === 0,
  `id=${replayId} steps=${replaySteps.length}`)
schedReplay.clear()

// Target-Cancellation
const schedTarget = createAnimationScheduler({ studio: makeFakeStudio() })
schedTarget.enqueue({ eventClass: 'job.accepted', role: 'editor', agentId: 'ag-ed' })
const removedCount = schedTarget.cancelByTarget('ag-ed')
ok('scheduler.cancel_by_target', removedCount >= 1 && schedTarget.stats().activeCount === 0)

// --- 6. L4 ist der Standard-Leitstand und darf die Pipeline nicht umgehen ---
const l4Boot = readFileSync(new URL('../ui/l4-boot.js', import.meta.url), 'utf8')
const l4Css = readFileSync(new URL('../ui/theme-l4.css', import.meta.url), 'utf8')
ok('scheduler.l4_uses_same_event_pipeline',
  l4Boot.includes('createAnimationScheduler') &&
  l4Boot.includes('scheduler.enqueueEvent(event)') &&
  l4Boot.includes('!event.replay') &&
  l4Css.includes('.scheduler-trace-highlight') &&
  l4Css.includes('.scheduler-stage-pulse'),
  'L4 importiert scheduler.js, filtert Replay und hat eigene CSS-Effekte')

ok('scheduler.priority_hierarchy',
  PRIORITIES.critical > PRIORITIES.completed &&
  priorityForClass('job.failed') === PRIORITIES.critical &&
  priorityForClass('job.completed') > priorityForClass('message.answered') &&
  priorityForClass('message.answered') > priorityForClass('ambient.decor'))

if (failed) {
  console.log(`Scheduler-Pruefungen rot: ${failed} FAIL`)
  process.exitCode = 1
} else {
  console.log('Scheduler-Pruefungen gruen')
}
