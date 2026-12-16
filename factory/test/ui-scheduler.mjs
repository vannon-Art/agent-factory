// Buehnen-Choreografie der Oberflaeche: Scheduler-Vertrag, Ereignis-Katalog,
// Deduplizierung, Abbruch, Reduced Motion, Graph-Physik und Assets. Reine
// Node-Pruefung ohne Browser und ohne Daemon; die steuerbare Uhr macht die
// definierten Dauern (Done 620 ms, Failed 420 ms) exakt messbar.
// Eigenstaendig: `node factory/test/ui-scheduler.mjs`.
import {
  CHAT_TO_STAGE_MS, CHOREOGRAPHIES, EVENT_BEHAVIOUR, EVENT_CLASSES, IDLE_MOTION,
  PRIORITIES, STATE_POSE, UNDELIVERED_EVENTS,
  stepTiming, priorityForClass, classForKind, choreographyFor, createUiScheduler,
} from '../ui/scheduler.js'
import {
  agentStates, createFeed, deriveEvents, fusionEvent, messageEvents, visualGroup,
} from '../web/neu/events.mjs'
import { buildGraph, stepPhysics, syncTargets } from '../web/neu/stage-graph.mjs'
import { stateAsset, fxAsset } from '../web/neu/assets.js'
import { processScheduler, visualsFor } from '../web/neu/stage-runtime.mjs'
import { jobStatusTaxonomy, jobGroupState } from '../web/neu/status-taxonomy.mjs'
import { stateLabel } from '../web/neu/api.js'
import { planIntent } from '../web/neu/chat-intent.mjs'
import { nameFor } from '../ui/cast.js'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

// Steuerbare Uhr mit echten Timern in einer Map: wirft keine echten Timer.
function makeClock(start = 10000) {
  let t = start
  const timers = new Map()
  let nextId = 1
  return {
    now: () => t,
    setTimer: (fn, ms) => {
      const id = nextId++
      timers.set(id, { fn, at: t + Math.max(0, ms) })
      return id
    },
    clearTimer: (id) => { timers.delete(id) },
    pending: () => timers.size,
    advance: (ms) => {
      const end = t + ms
      let guard = 0
      for (;;) {
        let earliest = null
        for (const [id, timer] of timers) {
          if (timer.at <= end && (!earliest || timer.at < earliest.timer.at)) earliest = { id, timer }
        }
        if (!earliest) break
        timers.delete(earliest.id)
        t = earliest.timer.at
        earliest.timer.fn()
        if ((guard += 1) > 1000) throw new Error('Timer-Schleife')
      }
      t = end
    },
  }
}

const makeScheduler = (options = {}) => {
  const clock = makeClock()
  const scheduler = createUiScheduler({
    now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, ...options,
  })
  return { scheduler, clock }
}

// --- 1. Klassen, Choreografien, Schritte, Prioritaeten ---------------------
ok('uiScheduler.classes_frozen', Object.isFrozen(EVENT_CLASSES) && EVENT_CLASSES.length === 28,
  `${EVENT_CLASSES.length} Klassen`)
ok('uiScheduler.classes_include_spec_set', [
  'job.assigned', 'job.started', 'job.waiting', 'job.blocked', 'job.completed', 'job.failed',
  'agent.message.received', 'skill.activated', 'skill.learned', 'skill.upgraded', 'skill.fused', 'relation.confirmed',
].every((cls) => EVENT_CLASSES.includes(cls)))
ok('uiScheduler.choreographies_cover_classes',
  EVENT_CLASSES.every((cls) => Array.isArray(CHOREOGRAPHIES[cls]) && CHOREOGRAPHIES[cls].length > 0),
  EVENT_CLASSES.filter((cls) => !CHOREOGRAPHIES[cls]?.length).join(',') || 'alle abgedeckt')
ok('uiScheduler.no_orphan_choreographies',
  Object.keys(CHOREOGRAPHIES).every((cls) => EVENT_CLASSES.includes(cls)),
  Object.keys(CHOREOGRAPHIES).filter((cls) => !EVENT_CLASSES.includes(cls)).join(',') || 'keine Waisen')
ok('uiScheduler.delivered_classes_have_behaviour',
  ['job.assigned', 'job.started', 'job.waiting', 'job.blocked', 'job.completed', 'job.failed',
    'agent.message.received', 'skill.activated', 'skill.learned', 'skill.upgraded', 'skill.fused', 'progression.level_up',
  ].every((cls) => Boolean(EVENT_BEHAVIOUR[cls]))
  && EVENT_BEHAVIOUR['relation.confirmed']?.motion === null
  && Object.keys(EVENT_BEHAVIOUR).every((cls) => EVENT_CLASSES.includes(cls)),
  'gelieferte Klassen mit Verhalten, relation.confirmed ohne Bewegung')

const stepOk = (step) => step
  && typeof step.type === 'string' && step.type.length > 0
  && Number.isFinite(step.delayMs) && step.delayMs >= 0
  && Number.isFinite(step.durationMs) && step.durationMs > 0
  && Number.isFinite(step.reducedDurationMs) && step.reducedDurationMs > 0
  && step.reducedDurationMs <= step.durationMs
  && typeof step.color === 'string' && step.color.startsWith('var(--')
ok('uiScheduler.steps_wellformed',
  Object.values(CHOREOGRAPHIES).every((steps) => steps.every(stepOk)),
  'Typ/Dauer/reduziert/Farbe je Schritt')

ok('uiScheduler.priorities_ordered',
  PRIORITIES.critical > PRIORITIES.completed
  && PRIORITIES.completed > PRIORITIES.communication
  && PRIORITIES.communication > PRIORITIES.status
  && PRIORITIES.status > PRIORITIES.ambient,
  JSON.stringify(PRIORITIES))
ok('uiScheduler.priority_failed_critical', priorityForClass('job.failed') === PRIORITIES.critical)
ok('uiScheduler.priority_denied_critical', priorityForClass('capability.denied') === PRIORITIES.critical)
ok('uiScheduler.priority_blocked_critical', priorityForClass('job.blocked') === PRIORITIES.critical)
ok('uiScheduler.priority_completed', priorityForClass('job.completed') === PRIORITIES.completed)
ok('uiScheduler.priority_level_up', priorityForClass('progression.level_up') === PRIORITIES.completed)
ok('uiScheduler.priority_message', priorityForClass('message.delivered') === PRIORITIES.communication)
ok('uiScheduler.priority_agent_message', priorityForClass('agent.message.received') === PRIORITIES.communication)
ok('uiScheduler.priority_ambient', priorityForClass('ambient.decor') === PRIORITIES.ambient)
ok('uiScheduler.priority_default_status', priorityForClass('status.change') === PRIORITIES.status)

const probe = { type: 'pulse', delayMs: 200, durationMs: 600, reducedDurationMs: 300, color: 'var(--signal)' }
const full = stepTiming(probe)
ok('uiScheduler.timing_full', full.durationMs === 600 && full.delayMs === 200, JSON.stringify(full))
const reduced = stepTiming(probe, { reducedMotion: true })
ok('uiScheduler.timing_reduced', reduced.durationMs === 300 && reduced.delayMs === 100, JSON.stringify(reduced))
const compact = stepTiming(probe, { tier: 'compact' })
ok('uiScheduler.timing_compact_tier', compact.durationMs === 300 && compact.delayMs === 100, JSON.stringify(compact))
const overloaded = stepTiming(probe, { overloaded: true })
ok('uiScheduler.timing_overloaded', overloaded.durationMs === 480 && overloaded.delayMs === 200, JSON.stringify(overloaded))
const overloadedReduced = stepTiming(probe, { overloaded: true, reducedMotion: true })
ok('uiScheduler.timing_overloaded_keeps_reduced', overloadedReduced.durationMs === 300, JSON.stringify(overloadedReduced))

ok('uiScheduler.kind_start', classForKind('start') === 'job.accepted')
ok('uiScheduler.kind_done', classForKind('done') === 'job.completed')
ok('uiScheduler.kind_failed', classForKind('failed') === 'job.failed')
ok('uiScheduler.kind_blocked', classForKind('blocked') === 'job.blocked')
ok('uiScheduler.kind_level', classForKind('level') === 'progression.level_up')
ok('uiScheduler.kind_fusion', classForKind('fusion') === 'skill.fused')
ok('uiScheduler.kind_class_direct', classForKind('job.waiting') === 'job.waiting')
ok('uiScheduler.kind_unknown_fallback', classForKind('gibt-es-nicht') === 'status.change')
ok('uiScheduler.kind_empty_fallback', classForKind('') === 'status.change' && classForKind() === 'status.change')

const done = choreographyFor('done')
ok('uiScheduler.choreography_done',
  done.eventClass === 'job.completed'
  && done.priority === PRIORITIES.completed
  && done.steps === CHOREOGRAPHIES['job.completed'],
  `${done.eventClass} · ${done.steps.length} Schritte`)
const unknown = choreographyFor('unbekannt')
ok('uiScheduler.choreography_unknown_fallback',
  unknown.eventClass === 'status.change' && unknown.steps === CHOREOGRAPHIES['status.change'],
  `${unknown.eventClass} · ${unknown.steps.length} Schritte`)
ok('uiScheduler.done_is_620_once',
  CHOREOGRAPHIES['job.completed'].length === 1 && CHOREOGRAPHIES['job.completed'][0].durationMs === 620
  && EVENT_BEHAVIOUR['job.completed'].repeat === 'once' && EVENT_BEHAVIOUR['job.completed'].motion === 'done')
ok('uiScheduler.failed_is_420_once',
  CHOREOGRAPHIES['job.failed'].length === 1 && CHOREOGRAPHIES['job.failed'][0].durationMs === 420
  && EVENT_BEHAVIOUR['job.failed'].repeat === 'once' && EVENT_BEHAVIOUR['job.failed'].motion === 'failed'
  && EVENT_BEHAVIOUR['job.failed'].pose === 'failed')
ok('uiScheduler.talk_capped_by_chat_to_stage',
  EVENT_BEHAVIOUR['agent.message.received'].motion === 'talk'
  && EVENT_BEHAVIOUR['agent.message.received'].bubble === true
  && CHOREOGRAPHIES['agent.message.received'][0].durationMs === CHAT_TO_STAGE_MS
  && CHAT_TO_STAGE_MS <= 1500, `${CHAT_TO_STAGE_MS} ms`)
ok('uiScheduler.waiting_is_while_state',
  EVENT_BEHAVIOUR['job.started'].repeat === 'while-state' && EVENT_BEHAVIOUR['job.started'].whenState === 'laeuft'
  && EVENT_BEHAVIOUR['job.waiting'].repeat === 'while-state' && EVENT_BEHAVIOUR['job.waiting'].whenState === 'wartet')
ok('uiScheduler.walking_only_for_real_layout_change',
  EVENT_BEHAVIOUR['job.assigned'].motion === 'assigned' && CHOREOGRAPHIES['job.assigned'][0].durationMs === 480
  && !EVENT_CLASSES.some((cls) => /walk/i.test(cls)), 'kein Spaziergang-Event')
ok('uiScheduler.fx_only_on_real_events',
  Object.entries(EVENT_BEHAVIOUR).every(([cls, plan]) => !plan.fx
    || ['job.completed', 'job.failed', 'skill.upgraded', 'skill.fused', 'progression.level_up'].includes(cls)),
  'Sparks/Neon nur bei bestaetigten Ereignissen')
ok('uiScheduler.state_pose_holds_failed_returns_idle',
  STATE_POSE.laeuft === 'work' && STATE_POSE.fehler === 'failed' && STATE_POSE.blockiert === 'failed'
  && STATE_POSE.fertig === 'idle' && STATE_POSE.idle === 'idle')

for (const cls of ['skill.activated', 'skill.learned', 'skill.upgraded', 'skill.fused']) {
  ok(`uiScheduler.${cls.replace('.', '_')}_own_choreography`,
    EVENT_CLASSES.includes(cls) && CHOREOGRAPHIES[cls].length > 0
    && CHOREOGRAPHIES[cls] !== CHOREOGRAPHIES['status.change'],
    `${CHOREOGRAPHIES[cls]?.length ?? 0} Schritte`)
}
ok('uiScheduler.idle_motion_frozen', Object.isFrozen(IDLE_MOTION), `Bob ${IDLE_MOTION?.bobHz} Hz`)
ok('uiScheduler.idle_motion_wellformed',
  Number.isFinite(IDLE_MOTION?.bobHz) && IDLE_MOTION.bobHz > 0
  && Number.isFinite(IDLE_MOTION?.bobPx) && IDLE_MOTION.bobPx > 0
  && Number.isFinite(IDLE_MOTION?.arrivalPulse) && IDLE_MOTION.arrivalPulse > 1
  && Number.isFinite(IDLE_MOTION?.pulseDecayPerSec) && IDLE_MOTION.pulseDecayPerSec > 0
  && Number.isFinite(IDLE_MOTION?.dashPxPerSec) && IDLE_MOTION.dashPxPerSec > 0
  && Number.isFinite(IDLE_MOTION?.particleLifeDecayPerSec) && IDLE_MOTION.particleLifeDecayPerSec > 0,
  JSON.stringify(IDLE_MOTION))

// --- 2. Reduced Motion und Low Power am echten Scheduler -------------------
{
  const { scheduler, clock } = makeScheduler({ reduced: true })
  const acceptedDone = scheduler.ingest([{ id: 'red-done', class: 'job.completed', target: 'Shinon' }], clock.now())
  const acceptedFail = scheduler.ingest([{ id: 'red-fail', class: 'job.failed', target: 'Lhytaria' }], clock.now())
  ok('uiScheduler.reduced_instant_no_motion_record',
    acceptedDone.length === 1 && acceptedDone[0].instant === true && acceptedDone[0].durationMs === 0
    && acceptedFail[0].instant === true && scheduler.getSnapshot().active.length === 0
    && scheduler.visualFor('Shinon', clock.now()) === null, 'sofortiger Zustandswechsel, kein FX')
  const talkAccepted = scheduler.ingest([{ id: 'red-talk', class: 'agent.message.received', target: 'Shinon', text: 'Echte Nachricht' }], clock.now())
  ok('uiScheduler.reduced_talk_keeps_text',
    talkAccepted.length === 1 && talkAccepted[0].bubble === true && talkAccepted[0].motion === 'static'
    && talkAccepted[0].durationMs === CHAT_TO_STAGE_MS && talkAccepted[0].fx === null)
  clock.advance(CHAT_TO_STAGE_MS - 1)
  ok('uiScheduler.reduced_talk_visible_until_1500', scheduler.getSnapshot().active.length === 1)
  clock.advance(1)
  ok('uiScheduler.reduced_talk_ends_at_1500', scheduler.getSnapshot().active.length === 0)
}
{
  const { scheduler, clock } = makeScheduler({ lowPower: true })
  const accepted = scheduler.ingest([{ id: 'low-done', class: 'job.completed', target: 'Shinon' }], clock.now())
  ok('uiScheduler.low_power_drops_fx_keeps_duration',
    accepted.length === 1 && accepted[0].fx === null && accepted[0].durationMs === 620 && accepted[0].particles === undefined)
  const { scheduler: normal, clock: clock2 } = makeScheduler()
  normal.ingest([{ id: 'low-1', class: 'job.completed', target: 'Vannon' }], clock2.now())
  normal.setEnvironment({ lowPower: true })
  const after = normal.getSnapshot().active[0]
  ok('uiScheduler.low_power_removes_running_fx', after.fx === null && after.durationMs === 620 && clock2.pending() === 1)
  clock2.advance(620)
  ok('uiScheduler.low_power_event_ends_on_time', normal.getSnapshot().active.length === 0)
}

// --- 3. Lifecycle, Deduplizierung, Abbruch, Baseline ----------------------
{
  const { scheduler, clock } = makeScheduler()
  const event = Object.freeze({ id: 'job:1:done', class: 'job.completed', target: 'Shinon', role: 'orchestrator' })
  const accepted = scheduler.ingest([event], clock.now())
  ok('uiScheduler.ingest_starts_once', accepted.length === 1 && scheduler.getSnapshot().active.length === 1)
  ok('uiScheduler.record_has_lifecycle_fields', accepted[0].eventId === 'job:1:done' && accepted[0].target === 'Shinon'
    && accepted[0].startedAt === clock.now() && accepted[0].durationMs === 620 && accepted[0].repeat === 'once'
    && accepted[0].cancelledAt === null && accepted[0].cancelReason === null)
  const dup = scheduler.ingest([event], clock.now() + 50)
  ok('uiScheduler.same_event_id_no_second_animation', dup.length === 0 && scheduler.getSnapshot().active.length === 1)
  clock.advance(619)
  ok('uiScheduler.done_still_active_at_619ms', scheduler.getSnapshot().active.length === 1)
  clock.advance(1)
  ok('uiScheduler.done_ends_at_620ms', scheduler.getSnapshot().active.length === 0)
  const record = scheduler.getRecord('job:1:done')
  ok('uiScheduler.done_completed_not_cancelled', record && record.endedAt === record.startedAt + 620 && record.cancelledAt === null)
  const again = scheduler.ingest([event], clock.now() + 100)
  ok('uiScheduler.reload_does_not_replay', again.length === 0)
}
{
  const { scheduler, clock } = makeScheduler()
  scheduler.ingest([{ id: 'fail-1', class: 'job.failed', target: 'Lhytaria' }], clock.now())
  scheduler.reconcile(new Map([['Lhytaria', 'fehler']]), clock.now() + 10)
  ok('uiScheduler.failed_not_cancelled_while_runtime_failed', scheduler.getSnapshot().active.length === 1)
  clock.advance(419)
  ok('uiScheduler.failed_active_at_419ms', scheduler.getSnapshot().active.length === 1)
  clock.advance(1)
  ok('uiScheduler.failed_ends_at_420ms', scheduler.getSnapshot().active.length === 0 && scheduler.visualFor('Lhytaria', clock.now()) === null)
  ok('uiScheduler.failed_pose_remains_from_runtime', STATE_POSE[visualGroup('failed')] === 'failed')
}
{
  const { scheduler, clock } = makeScheduler()
  scheduler.ingest([{ id: 'done-2', class: 'job.completed', target: 'Vannon' }], clock.now())
  const changed = scheduler.reconcile(new Map([['Vannon', 'laeuft']]), clock.now() + 50)
  const record = scheduler.getRecord('done-2')
  ok('uiScheduler.new_state_cancels_unfit_animation', changed === true && scheduler.getSnapshot().active.length === 0
    && record.cancelledAt === record.startedAt + 50 && record.cancelReason === 'state_changed')
}
{
  const { scheduler, clock } = makeScheduler()
  scheduler.ingest([{ id: 'done-3', class: 'job.completed', target: 'Shinon' }], clock.now())
  const started = scheduler.ingest([{ id: 'start-3', class: 'job.started', target: 'Shinon', role: 'orchestrator' }], clock.now() + 100)
  const doneRecord = scheduler.getRecord('done-3')
  ok('uiScheduler.new_job_event_supersedes_done', started.length === 1 && doneRecord.cancelReason === 'superseded'
    && scheduler.visualFor('Shinon', clock.now() + 110).motion === 'work')
  scheduler.reconcile(new Map([['Shinon', 'laeuft']]), clock.now() + 120)
  ok('uiScheduler.while_state_lives_while_state_holds', scheduler.getRecord('start-3').cancelledAt === null)
  scheduler.reconcile(new Map([['Shinon', 'wartet']]), clock.now() + 130)
  ok('uiScheduler.while_state_ends_on_state_change', scheduler.getRecord('start-3').cancelReason === 'state_changed'
    && scheduler.getSnapshot().active.length === 0)
}
{
  const { scheduler, clock } = makeScheduler()
  scheduler.ingest([{ id: 'start-4', class: 'job.started', target: 'Lillith' }], clock.now())
  const second = scheduler.ingest([{ id: 'start-4b', class: 'job.started', target: 'Lillith' }], clock.now() + 10)
  ok('uiScheduler.while_state_not_stacked', second.length === 0 && scheduler.getSnapshot().active.length === 1)
}
{
  const { scheduler, clock } = makeScheduler()
  scheduler.ingest([{ id: 'skill-1', class: 'skill.activated', target: 'Shinon' }], clock.now())
  scheduler.ingest([{ id: 'fail-5', class: 'job.failed', target: 'Shinon' }], clock.now() + 20)
  const replaced = scheduler.getRecord('skill-1')
  ok('uiScheduler.higher_priority_replaces_lower',
    Boolean(replaced.cancelledAt) && ['replaced', 'state_change'].includes(replaced.cancelReason)
    && scheduler.visualFor('Shinon', clock.now() + 30).motion === 'failed')
}
{
  const { scheduler, clock } = makeScheduler()
  scheduler.ingest([{ id: 'done-6', class: 'job.completed', target: 'Shinon' }], clock.now())
  const dropped = scheduler.ingest([{ id: 'skill-6', class: 'skill.activated', target: 'Shinon' }], clock.now() + 20)
  ok('uiScheduler.lower_priority_dropped', dropped.length === 0 && scheduler.getSnapshot().active.length === 1
    && scheduler.getRecord('skill-6') === null)
}
{
  const { scheduler, clock } = makeScheduler()
  scheduler.ingest([{ id: 'done-7', class: 'job.completed', target: 'Shinon' }], clock.now())
  const message = scheduler.ingest([{ id: 'msg-7', class: 'agent.message.received', target: 'Shinon', text: 'Fertig: Bericht' }], clock.now() + 30)
  ok('uiScheduler.message_bubble_not_blocked_by_done',
    message.length === 1 && scheduler.getSnapshot().active.length === 2
    && scheduler.getSnapshot().active.some((rec) => rec.bubble && rec.text === 'Fertig: Bericht')
    && scheduler.visualFor('Shinon', clock.now() + 40).motion === 'done')
  clock.advance(620)
  ok('uiScheduler.bubble_survives_motion_end',
    scheduler.getSnapshot().active.length === 1 && scheduler.getSnapshot().active[0].bubble === true
    && scheduler.visualFor('Shinon', clock.now()).motion === 'talk')
  const second = scheduler.ingest([{ id: 'msg-7b', class: 'agent.message.received', target: 'Shinon', text: 'Zweite Nachricht' }], clock.now() + 10)
  ok('uiScheduler.message_replaces_same_agent_bubble', second.length === 1
    && scheduler.getRecord('msg-7').cancelReason === 'replaced')
  clock.advance(2000)
  ok('uiScheduler.bubble_ends_after_chat_sequence', scheduler.getSnapshot().active.length === 0)
}
{
  const { scheduler, clock } = makeScheduler()
  scheduler.ingest([{ id: 'newer', class: 'job.failed', target: 'Vannon', at: 5000 }], 5000)
  const old = scheduler.ingest([{ id: 'older', class: 'job.completed', target: 'Vannon', at: 4000 }], 5100)
  ok('uiScheduler.stale_event_ignored', old.length === 0 && scheduler.getRecord('older') === null
    && scheduler.visualFor('Vannon', 5100).motion === 'failed')
  const invalid = scheduler.ingest([
    { id: '', class: 'job.failed', target: 'X' },
    { id: 'no-target', class: 'job.failed' },
    { id: 'bad-class', class: 'invented.event', target: 'X' },
  ])
  ok('uiScheduler.invalid_events_ignored', invalid.length === 0 && scheduler.getSnapshot().active.length === 1)
  const frozenEvent = Object.freeze({ id: 'frozen-1', class: 'job.blocked', target: 'Lillith' })
  const frozenBefore = JSON.stringify(frozenEvent)
  scheduler.ingest([frozenEvent], clock.now())
  ok('uiScheduler.ingest_does_not_mutate_event',
    JSON.stringify(frozenEvent) === frozenBefore && scheduler.getRecord('frozen-1').target === 'Lillith')
  const snapshot = scheduler.getSnapshot()
  const activeRecord = snapshot.active[0]
  ok('uiScheduler.snapshot_is_read_only', Object.isFrozen(snapshot) && Object.isFrozen(snapshot.active)
    && Boolean(activeRecord) && Object.isFrozen(activeRecord))
}
{
  const { scheduler, clock } = makeScheduler()
  let ticks = 0
  const off = scheduler.subscribe(() => { ticks += 1 })
  scheduler.ingest([{ id: 'sub-1', class: 'job.completed', target: 'Shinon' }], clock.now())
  clock.advance(620)
  off()
  const before = ticks
  scheduler.ingest([{ id: 'sub-2', class: 'job.failed', target: 'Lillith' }], clock.now())
  clock.advance(420)
  ok('uiScheduler.subscribe_event_bound_only', before >= 2 && ticks === before)
  scheduler.ingest([{ id: 'sub-3', class: 'job.completed', target: 'Shinon' }], clock.now())
  scheduler.dispose()
  ok('uiScheduler.dispose_clears_active_and_timers', scheduler.getSnapshot().active.length === 0 && clock.pending() === 0)
  clock.advance(10000)
}
{
  const { scheduler, clock } = makeScheduler({ reduced: false })
  scheduler.ingest([{ id: 'red-1', class: 'job.completed', target: 'Shinon' }], clock.now())
  scheduler.ingest([{ id: 'red-msg', class: 'agent.message.received', target: 'Shinon', text: 'Echte Nachricht' }], clock.now() + 5)
  scheduler.setEnvironment({ reduced: true })
  const doneRecord = scheduler.getRecord('red-1')
  const bubble = scheduler.getRecord('red-msg')
  ok('uiScheduler.reduced_cancels_running_motion_keeps_text',
    doneRecord.cancelReason === 'reduced_motion' && bubble.cancelledAt === null
    && scheduler.getSnapshot().active.every((rec) => rec.bubble === true))
  const instant = scheduler.ingest([{ id: 'red-2', class: 'job.failed', target: 'Shinon' }], clock.now() + 10)
  ok('uiScheduler.reduced_starts_no_motion_record',
    instant.length === 1 && instant[0].instant === true && scheduler.visualFor('Shinon', clock.now() + 20) === null)
  ok('uiScheduler.reduced_event_still_deduplicated',
    scheduler.ingest([{ id: 'red-2', class: 'job.failed', target: 'Shinon' }], clock.now() + 20).length === 0)
}
{
  const { scheduler, clock } = makeScheduler()
  const accepted = scheduler.ingest([{ id: 'rel-1', class: 'relation.confirmed', target: 'Shinon' }], clock.now())
  ok('uiScheduler.relation_confirmed_never_accepted',
    accepted.length === 0 && scheduler.getSnapshot().active.length === 0
    && scheduler.visualFor('Shinon', clock.now()) === null && scheduler.getRecord('rel-1') === null
    && EVENT_BEHAVIOUR['relation.confirmed'].motion === null && EVENT_BEHAVIOUR['relation.confirmed'].fx === null)
}

// --- 4. Ereignis-Katalog: echte Ableitung, Baseline, Nachrichten ----------
const job = (id, state, extra = {}) => ({
  id, role: 'orchestrator', state, task: 'Auftrag ' + id,
  createdAt: '2026-12-15T10:00:00.000Z', startedAt: null, finishedAt: null, ...extra,
})

{
  const feed = createFeed()
  const baseline = deriveEvents(feed, {
    jobs: [
      job('a', 'complete', { finishedAt: '2026-12-15T10:01:00.000Z' }),
      job('b', 'failed', { finishedAt: '2026-12-15T10:02:00.000Z' }),
      job('c', 'running', { startedAt: '2026-12-15T10:03:00.000Z' }),
    ],
  })
  ok('events.first_snapshot_is_baseline_silent', baseline.length === 0, `${baseline.length} Ereignisse`)
  const stable = deriveEvents(feed, {
    jobs: [
      job('a', 'complete', { finishedAt: '2026-12-15T10:01:00.000Z' }),
      job('b', 'failed', { finishedAt: '2026-12-15T10:02:00.000Z' }),
      job('c', 'running', { startedAt: '2026-12-15T10:03:00.000Z' }),
    ],
  })
  ok('events.repoll_same_state_silent', stable.length === 0)
  const junk = deriveEvents(feed, { jobs: null, progression: null, level: null })
  ok('events.null_sources_do_not_seed_baseline', junk.length === 0)
}
{
  const feed = createFeed()
  deriveEvents(feed, { jobs: [job('j1', 'queued')] })
  const started = deriveEvents(feed, { jobs: [job('j1', 'running', { startedAt: '2026-12-15T10:04:00.000Z' })] })
  ok('events.queued_to_running_is_job_started',
    started.length === 1 && started[0].class === 'job.started' && started[0].target === nameFor('orchestrator')
    && started[0].id.includes('j1') && started[0].role === 'orchestrator')
  const again = deriveEvents(feed, { jobs: [job('j1', 'running', { startedAt: '2026-12-15T10:04:00.000Z' })] })
  ok('events.started_not_repeated_on_poll', again.length === 0)
  const completed = deriveEvents(feed, { jobs: [job('j1', 'complete', { startedAt: '2026-12-15T10:04:00.000Z', finishedAt: '2026-12-15T10:05:00.000Z' })] })
  ok('events.running_to_complete_is_job_completed',
    completed.length === 1 && completed[0].class === 'job.completed' && completed[0].id.includes('complete'))
  const repeat = deriveEvents(feed, { jobs: [job('j1', 'complete', { startedAt: '2026-12-15T10:04:00.000Z', finishedAt: '2026-12-15T10:05:00.000Z' })] })
  ok('events.completed_id_stable_no_second_animation', repeat.length === 0)
}
{
  const feed = createFeed()
  deriveEvents(feed, { jobs: [] })
  const assigned = deriveEvents(feed, { jobs: [job('j2', 'queued')] })
  ok('events.new_queued_job_is_job_assigned', assigned.length === 1 && assigned[0].class === 'job.assigned')
  const waiting = deriveEvents(feed, { jobs: [job('j2', 'waiting')] })
  ok('events.waiting_transition', waiting.length === 1 && waiting[0].class === 'job.waiting')
  const blocked = deriveEvents(feed, { jobs: [job('j2', 'blocked')] })
  ok('events.blocked_transition', blocked.length === 1 && blocked[0].class === 'job.blocked')
  const cancelled = deriveEvents(feed, { jobs: [job('j2', 'cancelled', { finishedAt: '2026-12-15T10:06:00.000Z' })] })
  ok('events.cancelled_has_no_failure_animation', cancelled.length === 0)
  const weird = deriveEvents(feed, { jobs: [job('j2', 'complete_with_errors', { finishedAt: '2026-12-15T10:06:00.000Z' })] })
  ok('events.complete_with_errors_has_no_done_or_failed', weird.length === 0)
}
{
  const feed = createFeed()
  deriveEvents(feed, { jobs: [job('r1', 'running', { startedAt: '2026-12-15T10:10:00.000Z' })] })
  const failed = deriveEvents(feed, { jobs: [job('r1', 'failed', { startedAt: '2026-12-15T10:10:00.000Z', finishedAt: '2026-12-15T10:11:00.000Z' })] })
  const retry = deriveEvents(feed, { jobs: [job('r1', 'running', { startedAt: '2026-12-15T10:12:00.000Z' })] })
  const failedAgain = deriveEvents(feed, { jobs: [job('r1', 'failed', { startedAt: '2026-12-15T10:12:00.000Z', finishedAt: '2026-12-15T10:13:00.000Z' })] })
  ok('events.failed_after_retry_gets_new_id',
    failed.length === 1 && failed[0].class === 'job.failed' && retry.length === 1 && retry[0].class === 'job.started'
    && failedAgain.length === 1 && failedAgain[0].id !== failed[0].id)
}
{
  const feed = createFeed()
  const progressionA = {
    recentImpulses: [{ id: 1, action: 'learned', role: 'orchestrator', summary: 'Alt', skillKey: 'k0' }],
    recentActivations: [{ id: 'a1', role: 'orchestrator', skillName: 'Alt' }],
  }
  const silent = deriveEvents(feed, { progression: progressionA })
  ok('events.progression_baseline_silent', silent.length === 0)
  const redelivered = deriveEvents(feed, { progression: progressionA })
  ok('events.progression_redelivery_silent', redelivered.length === 0)
  const progressionB = {
    recentImpulses: [
      { id: 4, action: 'learned', role: 'orchestrator', summary: 'Neu gelernt', skillKey: 'k4' },
      { id: 3, action: 'upgraded', role: 'orchestrator', summary: 'Aufgestiegen', skillKey: 'k3' },
      { id: 2, action: 'xp', role: 'orchestrator', summary: 'Nur XP', skillKey: 'k2' },
      { id: 1, action: 'learned', role: 'orchestrator', summary: 'Alt', skillKey: 'k0' },
    ],
    recentActivations: [
      { id: 'a2', role: 'orchestrator', skillName: 'Neu aktiviert', skillKey: 'k4' },
      { id: 'a1', role: 'orchestrator', skillName: 'Alt' },
    ],
  }
  const events = deriveEvents(feed, { progression: progressionB })
  ok('events.impulse_learned_upgraded_mapped',
    events.some((e) => e.class === 'skill.learned' && e.id === 'impulse:4' && e.text === 'Neu gelernt')
    && events.some((e) => e.class === 'skill.upgraded' && e.id === 'impulse:3'))
  ok('events.impulse_xp_has_no_animation', !events.some((e) => e.id === 'impulse:2'))
  ok('events.activation_is_skill_activated',
    events.some((e) => e.class === 'skill.activated' && e.id === 'activation:a2' && e.target === nameFor('orchestrator')))
  ok('events.all_emitted_classes_in_spec', events.every((e) => EVENT_CLASSES.includes(e.class)))
}
{
  const feed = createFeed()
  deriveEvents(feed, { level: 4 })
  const same = deriveEvents(feed, { level: 4 })
  const up = deriveEvents(feed, { level: 5 })
  ok('events.level_up_only_on_real_increase',
    same.length === 0 && up.length === 1 && up[0].class === 'progression.level_up' && up[0].id === 'level:4->5')
}
{
  const feed = createFeed()
  const rowsA = [
    { key: 'done-j1', role: 'orchestrator', text: 'Fertig: alt', at: '2026-12-15T10:00:00.000Z' },
    { key: 'accept-j2', role: 'orchestrator', text: 'Angenommen: neu' },
    { key: 'start-j2', role: 'orchestrator', text: 'Arbeit gestartet.' },
  ]
  const silent = messageEvents(feed, rowsA)
  ok('events.message_baseline_silent', silent.length === 0)
  const rowsB = [
    { key: 'done-j1', role: 'orchestrator', text: 'Fertig: alt', at: '2026-12-15T10:00:00.000Z' },
    { key: 'done-j2', role: 'orchestrator', text: 'Fertig: echter Bericht', at: '2026-12-15T10:05:00.000Z' },
    { key: 'accept-j3', role: 'orchestrator', text: 'Angenommen: nur Prozess' },
    { key: 'local-1', role: 'orchestrator', text: 'Lokale UI-Zeile' },
  ]
  const fresh = messageEvents(feed, rowsB)
  ok('events.message_only_real_runtime_rows',
    fresh.length === 1 && fresh[0].class === 'agent.message.received' && fresh[0].id === 'message:done-j2'
    && fresh[0].text === 'Fertig: echter Bericht' && fresh[0].target === nameFor('orchestrator'))
  const repeat = messageEvents(feed, rowsB)
  ok('events.message_not_repeated_by_poll', repeat.length === 0)
}
{
  const feed = createFeed()
  const placeholder = [{ key: 'done-j9', role: 'editor', text: 'Fertig. Zusammenfassung liegt nicht vor.' }]
  ok('events.message_placeholder_baseline_not_spoken',
    messageEvents(feed, placeholder).length === 0 && messageEvents(feed, placeholder).length === 0)
  const enriched = messageEvents(feed, [{ key: 'done-j9', role: 'editor', text: 'Fertig: echter Runtime-Bericht' }])
  const again = messageEvents(feed, [{ key: 'done-j9', role: 'editor', text: 'Fertig: echter Runtime-Bericht' }])
  ok('events.message_waits_for_real_result_text',
    enriched.length === 1 && enriched[0].text === 'Fertig: echter Runtime-Bericht' && again.length === 0)
}
{
  const feed = createFeed()
  const rows = [
    { key: 'ask-j1', role: 'orchestrator', text: 'Wartet auf Freigabe.' },
    { key: 'bad-j2', role: 'orchestrator', text: 'Fehlgeschlagen: Provider tot' },
    { key: 'imp-3', role: 'orchestrator', text: 'Skill gelernt' },
  ]
  messageEvents(feed, [])
  const fresh = messageEvents(feed, rows)
  ok('events.message_prefixes_complete_no_ask',
    fresh.length === 2 && fresh.every((e) => e.class === 'agent.message.received')
    && !fresh.some((e) => e.id === 'message:ask-j1'))
}
{
  const result = { ok: true, skill: { id: 'sk-9', key: 'plan-synth', name: 'Plan-Synthese', level: 3 }, summary: 'Zwei zu eins' }
  const fusion = fusionEvent(result, { role: 'orchestrator' })
  ok('events.fusion_success_is_skill_fused', fusion && fusion.class === 'skill.fused'
    && fusion.target === nameFor('orchestrator') && fusion.text === 'Zwei zu eins')
  ok('events.fusion_rejected_or_missing_is_none',
    fusionEvent(null) === null && fusionEvent({ ok: false, skill: { id: 'x' } }) === null && fusionEvent({ ok: true }) === null)
  const feed = createFeed()
  deriveEvents(feed, { progression: { recentImpulses: [], recentActivations: [] } })
  const fromImpulse = deriveEvents(feed, {
    progression: { recentImpulses: [{ id: 1, action: 'fused', role: 'orchestrator', skillKey: 'plan-synth', summary: 'Zwei zu eins' }], recentActivations: [] },
  })
  ok('events.fusion_response_and_impulse_share_id',
    fromImpulse.length === 1 && fromImpulse[0].id === fusion.id, 'einmalige Fusion trotz zweier Quellen')
  const { scheduler, clock } = makeScheduler()
  const first = scheduler.ingest(fusion, clock.now())
  const second = scheduler.ingest(fromImpulse[0], clock.now() + 20)
  ok('events.fusion_plays_once_in_scheduler', first.length === 1 && second.length === 0)
}
ok('events.relation_confirmed_not_delivered_no_substitute',
  UNDELIVERED_EVENTS.includes('relation.confirmed')
  && !Object.values(CHOREOGRAPHIES).some((plan) => plan.motion === 'relation' && plan.fx)
  && !EVENT_CLASSES.includes('relation.invented')
  && !(deriveEvents(createFeed(), { jobs: [job('x', 'running')] }).some((event) => event.class === 'relation.confirmed')))

// --- 5. Graph, stabile Positionen, gedaempfte Bewegung, Zustandsposen -----
const sampleStatus = {
  jobs: [
    job('q1', 'running', { role: 'orchestrator', parentId: null }),
    job('q2', 'queued', { role: 'editor', parentId: 'q1' }),
    job('q3', 'complete', { role: 'crosscheck', finishedAt: '2026-12-15T10:07:00.000Z' }),
  ],
  agents: [
    { role: 'orchestrator', team: 'Kern' },
    { role: 'editor', team: 'Werkstatt' },
    { role: 'crosscheck', team: 'Werkstatt' },
  ],
}
{
  const a = buildGraph(sampleStatus, { width: 720, height: 320 })
  const b = buildGraph(sampleStatus, { width: 720, height: 320 })
  ok('graph.same_state_same_positions', JSON.stringify(a) === JSON.stringify(b))
  const figure = a.nodes.find((node) => node.kind === 'figure')
  const first = [{ ...figure, tx: figure.x, ty: figure.y }]
  const moved = buildGraph(sampleStatus, { width: 720, height: 320 })
  const movedFigure = moved.nodes.find((node) => node.kind === 'figure')
  movedFigure.x += 100
  movedFigure.y += 40
  syncTargets(moved.nodes, first)
  const synced = moved.nodes.find((node) => node.kind === 'figure')
  ok('graph.existing_node_keeps_position_and_sets_target',
    synced.x === first[0].x && synced.y === first[0].y && synced.tx === first[0].x + 100 && synced.ty === first[0].y + 40)
  stepPhysics(moved.nodes, 1 / 60)
  const afterOne = Math.abs(synced.x - synced.tx)
  ok('graph.movement_is_damped_not_jumping', synced.x > first[0].x && synced.x < synced.tx && afterOne > 1, `Abstand ${afterOne.toFixed(1)} px`)
  for (let i = 0; i < 600; i += 1) stepPhysics(moved.nodes, 1 / 60)
  ok('graph.movement_converges_without_jitter', Math.abs(synced.x - synced.tx) < 0.5 && Math.abs(synced.y - synced.ty) < 0.5)
  const snapped = buildGraph(sampleStatus, { width: 720, height: 320 })
  const snapFigure = snapped.nodes.find((node) => node.kind === 'figure')
  snapFigure.x += 100
  syncTargets(snapped.nodes, first, { snap: true })
  const snapSynced = snapped.nodes.find((node) => node.kind === 'figure')
  ok('graph.reduced_motion_snaps_immediately',
    snapSynced.x === snapSynced.tx && snapSynced.y === snapSynced.ty && snapSynced.vx === 0 && snapSynced.vy === 0)
  const delegation = a.edges.filter((edge) => edge.kind === 'delegation')
  const assignment = a.edges.filter((edge) => edge.kind === 'assignment')
  ok('graph.edges_from_real_parent_and_job_relations',
    delegation.length === 1 && delegation[0].from === 'job-q1' && delegation[0].to === 'job-q2'
    && assignment.length === 3 && assignment.every((edge) => a.nodes.some((node) => node.id === edge.to && node.kind === 'figure')))
  ok('graph.only_running_edge_flows',
    delegation[0].flow === 0 && assignment.some((edge) => edge.flow === 1) && assignment.some((edge) => edge.flow === 0))
}
{
  const many = {
    jobs: [],
    agents: ['orchestrator', 'editor', 'crosscheck', 'test-agent', 'code-searcher', 'thinker', 'harden', 'red-team', 'reviewer', 'writer']
      .map((role, index) => ({ role, team: index % 2 ? 'Werkstatt' : 'Kern' })),
  }
  const graph = buildGraph(many, { width: 720, height: 320 })
  const figures = graph.nodes.filter((node) => node.kind === 'figure')
  const guilds = graph.nodes.filter((node) => node.kind === 'guild')
  ok('graph.many_agents_grouped', figures.length === 8 && guilds.length === 2
    && guilds.reduce((sum, guild) => sum + guild.count, 0) === 10
    && graph.nodes.filter((node) => node.kind === 'guild').every((node) => node.label === 'Kern' || node.label === 'Werkstatt'),
    `${figures.length} Figuren (Kappe 8 wie Legende), ${guilds.length} Gilden mit allen 10 Rollen`)
}
ok('events.agent_states_prioritises_active_work',
  agentStates({ jobs: [
    job('o1', 'failed', { finishedAt: '2026-12-15T09:00:00.000Z' }),
    job('o2', 'running', { startedAt: '2026-12-15T10:00:00.000Z' }),
  ] }).get(nameFor('orchestrator')) === 'laeuft'
  && agentStates({ jobs: [job('o3', 'cancelled')] }).get(nameFor('orchestrator')) === 'abgebrochen')
ok('events.visual_group_cancelled_is_not_failed',
  visualGroup('cancelled') === 'abgebrochen' && visualGroup('complete_with_errors') === 'sonstig')

// --- 6. Zustandsbilder und FX nur aus dem freigegebenen Bestand ------------
ok('assets.state_asset_bound_for_four_personas',
  stateAsset('orchestrator', 'work')?.src === '/ui/state-shinon-work-cut.png'
  && stateAsset('editor', 'idle')?.src === '/ui/state-lhytaria-idle-cut.png'
  && stateAsset('evil-twin', 'waiting')?.src === '/ui/state-lillith-waiting-cut.png'
  && stateAsset('main', 'failed')?.src === '/ui/state-vannon-failed-cut.png'
  // Jenova hat keine Kern-Persona, aber eigene Zustands-Cuts im Bestand:
  // Canvas und Karte zeigen dieselbe Figur (Posenname active statt work).
  && stateAsset('crosscheck', 'work')?.src === '/ui/state-jenova-active-cut.png')
ok('assets.state_asset_no_placeholder_for_unbound_role',
  stateAsset('basher', 'work') === null && stateAsset('reviewer', 'work') === null
  && stateAsset('thinker', 'work') === null && stateAsset('orchestrator', '') === null)
ok('assets.fx_assets_central_no_invention',
  fxAsset('sparks')?.src === '/ui/fx-sparks.png' && fxAsset('neon')?.src === '/ui/fx-neon-bloom.png'
  && fxAsset('invented') === null && fxAsset('') === null)

// --- 7. Canvas-Bruecke: Snapshot nur bei neuer Version, Spawns einmalig ----
{
  const { scheduler, clock } = makeScheduler()
  const graph = buildGraph(sampleStatus, { width: 720, height: 320 })
  const state = { graph, packets: [], particles: [], spawns: new Set(), anim: { version: -1, list: [] }, visuals: new Map() }
  const spawnedIdle = processScheduler(scheduler, state, { width: 720, height: 320 })
  ok('stageRuntime.idle_scheduler_spawns_nothing', spawnedIdle === false && state.packets.length === 0 && state.particles.length === 0)
  scheduler.ingest([{ id: 'rt-done', class: 'job.completed', target: nameFor('orchestrator'), jobId: 'q1' }], clock.now())
  const first = processScheduler(scheduler, state, { width: 720, height: 320 })
  const packetCount = state.packets.length
  const particleCount = state.particles.length
  ok('stageRuntime.event_spawns_packet_and_particles_once',
    first === true && packetCount === 1 && particleCount === 14 && state.packets[0].eventId === 'rt-done')
  const again = processScheduler(scheduler, state, { width: 720, height: 320 })
  ok('stageRuntime.same_version_spawns_nothing_again', again === false && state.packets.length === packetCount && state.particles.length === particleCount)
  clock.advance(620)
  const finished = processScheduler(scheduler, state, { width: 720, height: 320 })
  ok('stageRuntime.finish_touch_does_not_respawn', finished === false && state.packets.length === packetCount)
  scheduler.ingest([{ id: 'rt-start', class: 'job.started', target: nameFor('orchestrator'), jobId: 'q1' }], clock.now())
  processScheduler(scheduler, state, { width: 720, height: 320 })
  state.visuals = visualsFor(scheduler, state.graph, clock.now())
  const figureNode = state.graph.nodes.find((node) => node.kind === 'figure' && node.label === nameFor('orchestrator'))
  ok('stageRuntime.visual_for_figure_comes_from_scheduler',
    Boolean(figureNode) && state.visuals.get(figureNode.id)?.motion === 'work'
    && state.visuals.get(figureNode.id)?.pose === 'work')
  const reducedState = { graph, packets: [], particles: [], spawns: new Set(), anim: { version: -1, list: [] }, visuals: new Map() }
  const { scheduler: reducedScheduler, clock: clock2 } = makeScheduler({ reduced: true })
  reducedScheduler.ingest([{ id: 'rt-red', class: 'job.completed', target: nameFor('orchestrator'), jobId: 'q1' }], clock2.now())
  processScheduler(reducedScheduler, reducedState, { width: 720, height: 320, reduced: true, lowPower: true })
  ok('stageRuntime.reduced_or_low_power_spawns_no_visuals',
    reducedState.packets.length === 0 && reducedState.particles.length === 0 && visualsFor(reducedScheduler, reducedState.graph, clock2.now()).size === 0)
}

{
  const now = Date.parse('2026-12-16T12:00:00Z')
  const secsAgo = (s) => new Date(now - s * 1000).toISOString()
  ok('taxonomy.waiting', jobStatusTaxonomy({ state: 'queued', createdAt: secsAgo(30) }, now).kind === 'waiting')
  ok('taxonomy.running_not_stale_without_activity', jobStatusTaxonomy({ state: 'running', startedAt: secsAgo(600) }, now).kind === 'running')
  ok('taxonomy.stale_with_activity', jobStatusTaxonomy({ state: 'running', startedAt: secsAgo(600), lastActivityAt: secsAgo(300) }, now).kind === 'stale')
  ok('taxonomy.blocked_with_reason', jobStatusTaxonomy({ state: 'blocked', error: 'Kein Schluessel', createdAt: secsAgo(60) }, now).detail.includes('Kein Schluessel'))
  ok('taxonomy.error', jobStatusTaxonomy({ state: 'failed', error: 'Exit 95' }, now).kind === 'error')
  ok('taxonomy.done_unverified_in_list', jobStatusTaxonomy({ state: 'complete' }, now).kind === 'done-unverified')
  ok('taxonomy.done_verified_with_evidence', jobStatusTaxonomy({ state: 'complete', evidenceCount: 3 }, now).kind === 'done-verified')
  ok('taxonomy.group_compat', jobGroupState('complete_with_errors') === 'fehler' && jobGroupState('claimed') === 'laeuft')
  ok('taxonomy.state_label_complete_with_errors', stateLabel('complete_with_errors') === 'fehlerhaft abgeschlossen')
  ok('taxonomy.state_label_complete_with_warnings', stateLabel('complete_with_warnings') === 'fertig mit Warnungen')
  const running = [{ id: 'job-abcdef', state: 'running' }]
  ok('intent.stop_exact_is_cancel', planIntent('stopp', running).kind === 'cancel')
  ok('intent.stop_in_text_is_no_cancel', planIntent('bitte nicht stoppen, sondern weitermachen mit dem Auftrag', running).kind === 'command')
  ok('intent.stop_named_job', planIntent('stopp job-abcdef', running).jobId === 'job-abcdef')
  ok('intent.stop_unknown_rest_is_no_cancel', planIntent('stopp einfach alles', running).kind === 'command')
  ok('intent.reply_to_waiting', planIntent('so ist es richtig', [{ id: 'job-w', state: 'waiting' }]).kind === 'reply')
}

{
  const clock = makeClock()
  const sched = createUiScheduler({ now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer })
  const ev = { id: 'cnt-1', kind: 'done', target: 'agent-a', at: clock.now() }
  sched.ingest([ev])
  sched.ingest([ev])
  sched.ingest([{ id: 'cnt-2', kind: 'done', target: 'agent-a', at: clock.now() }])
  const stats = sched.getStats()
  ok('scheduler.counters_honest', stats.played === 2 && stats.dropped === 1 && stats.coalesced >= 1, JSON.stringify(stats))
}

if (failed) {
  console.log(`UI-Scheduler rot: ${failed} FAIL`)
  process.exitCode = 1
} else console.log('UI-Scheduler gruen')
