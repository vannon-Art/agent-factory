// UI-Animations-Scheduler (factory/ui/scheduler.js): Ereignisklassen,
// Choreografien, Prioritaeten und Schritt-Dauern. Reine Daten + reine
// Funktionen, kein Browser, kein DOM. Die Buehne (Scene.jsx/StageCanvas.jsx)
// liest ihre Dauern und Farben hieraus — eine zweite Animationslogik waere
// ein zweiter Wahrheitsstand. Eigenstaendig: `node factory/test/ui-scheduler.mjs`.
import {
  EVENT_CLASSES, PRIORITIES, CHOREOGRAPHIES, IDLE_MOTION,
  stepTiming, priorityForClass, classForKind, choreographyFor,
} from '../ui/scheduler.js'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

// 1. Jede Ereignisklasse hat eine Choreografie, und umgekehrt.
ok('uiScheduler.classes_frozen', Object.isFrozen(EVENT_CLASSES) && EVENT_CLASSES.length >= 18,
  `${EVENT_CLASSES.length} Klassen`)
ok('uiScheduler.choreographies_cover_classes',
  EVENT_CLASSES.every((cls) => Array.isArray(CHOREOGRAPHIES[cls]) && CHOREOGRAPHIES[cls].length > 0),
  EVENT_CLASSES.filter((cls) => !CHOREOGRAPHIES[cls]?.length).join(',') || 'alle abgedeckt')
ok('uiScheduler.no_orphan_choreographies',
  Object.keys(CHOREOGRAPHIES).every((cls) => EVENT_CLASSES.includes(cls)),
  Object.keys(CHOREOGRAPHIES).filter((cls) => !EVENT_CLASSES.includes(cls)).join(',') || 'keine Waisen')

// 2. Jeder Schritt traegt Typ, Dauer, reduzierte Dauer und Farbe.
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

// 3. Prioritaeten: kritisch > abgeschlossen > Kommunikation > Status > Ambiente.
ok('uiScheduler.priorities_ordered',
  PRIORITIES.critical > PRIORITIES.completed
  && PRIORITIES.completed > PRIORITIES.communication
  && PRIORITIES.communication > PRIORITIES.status
  && PRIORITIES.status > PRIORITIES.ambient,
  JSON.stringify(PRIORITIES))
ok('uiScheduler.priority_failed_critical', priorityForClass('job.failed') === PRIORITIES.critical)
ok('uiScheduler.priority_denied_critical', priorityForClass('capability.denied') === PRIORITIES.critical)
ok('uiScheduler.priority_completed', priorityForClass('job.completed') === PRIORITIES.completed)
ok('uiScheduler.priority_level_up', priorityForClass('progression.level_up') === PRIORITIES.completed)
ok('uiScheduler.priority_message', priorityForClass('message.delivered') === PRIORITIES.communication)
ok('uiScheduler.priority_ambient', priorityForClass('ambient.decor') === PRIORITIES.ambient)
ok('uiScheduler.priority_default_status', priorityForClass('status.change') === PRIORITIES.status)

// 4. Schritt-Dauern: reduziert und kompakt fahren die reduzierte Dauer,
//    Ueberlast kuenzt nur im vollen Modus.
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

// 5. Kind -> Klasse: nur echte Zustandswechsel bekommen eine Klasse,
//    Unbekanntes faellt ehrlich auf status.change zurueck.
ok('uiScheduler.kind_start', classForKind('start') === 'job.accepted')
ok('uiScheduler.kind_done', classForKind('done') === 'job.completed')
ok('uiScheduler.kind_failed', classForKind('failed') === 'job.failed')
ok('uiScheduler.kind_level', classForKind('level') === 'progression.level_up')
ok('uiScheduler.kind_fusion', classForKind('fusion') === 'skill.fused')
ok('uiScheduler.kind_unknown_fallback', classForKind('gibt-es-nicht') === 'status.change')
ok('uiScheduler.kind_empty_fallback', classForKind('') === 'status.change' && classForKind() === 'status.change')

// 6. choreographyFor: Klasse, Prioritaet und Schritte aus einer Quelle.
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

// 7. Skill-Ereignisse haben eigene Choreografien (kein status.change-Fallback).
for (const cls of ['skill.activated', 'skill.learned', 'skill.upgraded', 'skill.fused']) {
  ok(`uiScheduler.${cls.replace('.', '_')}_own_choreography`,
    EVENT_CLASSES.includes(cls) && CHOREOGRAPHIES[cls].length > 0
    && CHOREOGRAPHIES[cls] !== CHOREOGRAPHIES['status.change'],
    `${CHOREOGRAPHIES[cls]?.length ?? 0} Schritte`)
}

// 8. Idle-Motion: eingefrorene Buehnen-Werte, endlich und positiv.
ok('uiScheduler.idle_motion_frozen', Object.isFrozen(IDLE_MOTION), `Bob ${IDLE_MOTION?.bobHz} Hz`)
ok('uiScheduler.idle_motion_wellformed',
  Number.isFinite(IDLE_MOTION?.bobHz) && IDLE_MOTION.bobHz > 0
  && Number.isFinite(IDLE_MOTION?.bobPx) && IDLE_MOTION.bobPx > 0
  && Number.isFinite(IDLE_MOTION?.arrivalPulse) && IDLE_MOTION.arrivalPulse > 1
  && Number.isFinite(IDLE_MOTION?.pulseDecayPerSec) && IDLE_MOTION.pulseDecayPerSec > 0
  && Number.isFinite(IDLE_MOTION?.dashPxPerSec) && IDLE_MOTION.dashPxPerSec > 0
  && Number.isFinite(IDLE_MOTION?.particleLifeDecayPerSec) && IDLE_MOTION.particleLifeDecayPerSec > 0,
  JSON.stringify(IDLE_MOTION))

if (failed) { console.log(`${failed} Pruefung(en) rot`); process.exitCode = 1 }
else console.log('UI-Scheduler gruen')
