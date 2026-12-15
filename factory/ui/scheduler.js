// Zentraler Animations-Scheduler der Oberflaeche (factory/ui/scheduler.js):
// Ereignisklassen, mehrstufige Choreografien, Prioritaeten, Burst-Queueing.
// Eine Animationsquelle fuer die ganze Oberflaeche — keine zweite Engine.
// Bewegung entsteht nur aus echten Ereignissen (events.mjs), nie aus einem
// Dauer-Timer. Reduced-Motion und schwache Hardware fahren die reduzierten
// Dauern. Reine Daten + reine Funktionen, testbar ohne Browser.
// Die Canvas-Buehne (StageCanvas) liest ihre Dauern/Farben hieraus, statt
// eine zweite Animationslogik zu fuehren.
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
    { type: 'brief_flight', delayMs: 0, durationMs: 560, reducedDurationMs: 240, color: 'var(--accent-violet)' },
    { type: 'agent_react', delayMs: 200, durationMs: 480, reducedDurationMs: 220, color: 'var(--accent-violet)' },
    { type: 'trace_highlight', delayMs: 300, durationMs: 650, reducedDurationMs: 300, color: 'var(--accent-violet)' },
  ],
  'message.delivered': [
    { type: 'brief_flight', delayMs: 0, durationMs: 480, reducedDurationMs: 200, color: 'var(--state-blocked)' },
    { type: 'receipt_pip', delayMs: 180, durationMs: 520, reducedDurationMs: 260, color: 'var(--state-blocked)' },
    { type: 'counter_delta', delayMs: 280, durationMs: 420, reducedDurationMs: 200, color: 'var(--state-blocked)' },
    { type: 'agent_react', delayMs: 360, durationMs: 450, reducedDurationMs: 220, color: 'var(--state-blocked)' },
    { type: 'trace_highlight', delayMs: 420, durationMs: 650, reducedDurationMs: 300, color: 'var(--state-blocked)' },
  ],
  'message.seen': [
    { type: 'receipt_pip', delayMs: 0, durationMs: 440, reducedDurationMs: 220, color: 'var(--ink-primary)' },
    { type: 'agent_react', delayMs: 150, durationMs: 380, reducedDurationMs: 200, color: 'var(--ink-primary)' },
    { type: 'trace_highlight', delayMs: 220, durationMs: 560, reducedDurationMs: 260, color: 'var(--ink-primary)' },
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
    { type: 'pulse', delayMs: 0, durationMs: 650, reducedDurationMs: 300, color: 'var(--state-failed)' },
    { type: 'agent_react', delayMs: 120, durationMs: 600, reducedDurationMs: 280, color: 'var(--state-failed)' },
    { type: 'trace_highlight', delayMs: 200, durationMs: 850, reducedDurationMs: 400, color: 'var(--state-failed)' },
  ],
  'mission.stage': [
    { type: 'pulse', delayMs: 0, durationMs: 560, reducedDurationMs: 260, color: 'var(--state-done)' },
    { type: 'counter_delta', delayMs: 180, durationMs: 420, reducedDurationMs: 200, color: 'var(--state-done)' },
    { type: 'trace_highlight', delayMs: 260, durationMs: 700, reducedDurationMs: 320, color: 'var(--state-done)' },
  ],
  'routing.fallback': [
    { type: 'brief_flight', delayMs: 0, durationMs: 480, reducedDurationMs: 220, color: 'var(--state-blocked)' },
    { type: 'trace_highlight', delayMs: 180, durationMs: 680, reducedDurationMs: 320, color: 'var(--state-blocked)' },
  ],
  'release.gate': [
    { type: 'pulse', delayMs: 0, durationMs: 620, reducedDurationMs: 280, color: 'var(--signal)' },
    { type: 'agent_react', delayMs: 180, durationMs: 520, reducedDurationMs: 240, color: 'var(--signal)' },
    { type: 'trace_highlight', delayMs: 280, durationMs: 760, reducedDurationMs: 360, color: 'var(--signal)' },
  ],
  'progression.level_up': [
    { type: 'agent_react', delayMs: 0, durationMs: 780, reducedDurationMs: 340, color: 'var(--gold-xp)' },
    { type: 'pulse', delayMs: 160, durationMs: 680, reducedDurationMs: 300, color: 'var(--signal)' },
    { type: 'trace_highlight', delayMs: 240, durationMs: 750, reducedDurationMs: 340, color: 'var(--gold-xp)' },
  ],
  'stage.timing': [
    { type: 'pulse', delayMs: 0, durationMs: 360, reducedDurationMs: 160, color: 'var(--state-done)' },
    { type: 'trace_highlight', delayMs: 90, durationMs: 520, reducedDurationMs: 220, color: 'var(--state-done)' },
  ],
  'capability.resolved': [
    { type: 'counter_delta', delayMs: 0, durationMs: 300, reducedDurationMs: 140, color: 'var(--signal)' },
    { type: 'trace_highlight', delayMs: 80, durationMs: 460, reducedDurationMs: 200, color: 'var(--signal)' },
  ],
  'capability.denied': [
    { type: 'pulse', delayMs: 0, durationMs: 620, reducedDurationMs: 280, color: 'var(--state-failed)' },
    { type: 'agent_react', delayMs: 110, durationMs: 560, reducedDurationMs: 260, color: 'var(--state-failed)' },
    { type: 'trace_highlight', delayMs: 180, durationMs: 760, reducedDurationMs: 340, color: 'var(--state-failed)' },
  ],
  'handoff.prepared': [
    { type: 'brief_flight', delayMs: 0, durationMs: 480, reducedDurationMs: 200, color: 'var(--state-blocked)' },
    { type: 'receipt_pip', delayMs: 150, durationMs: 420, reducedDurationMs: 200, color: 'var(--state-blocked)' },
    { type: 'trace_highlight', delayMs: 230, durationMs: 620, reducedDurationMs: 280, color: 'var(--state-blocked)' },
  ],
  'validation': [
    { type: 'pulse', delayMs: 0, durationMs: 420, reducedDurationMs: 190, color: 'var(--signal)' },
    { type: 'trace_highlight', delayMs: 100, durationMs: 560, reducedDurationMs: 240, color: 'var(--signal)' },
  ],
  'status.change': [
    { type: 'pulse', delayMs: 0, durationMs: 420, reducedDurationMs: 200, color: 'var(--ink-primary)' },
  ],
  'ambient.decor': [
    { type: 'pulse', delayMs: 0, durationMs: 520, reducedDurationMs: 180, color: 'var(--gold-xp)' },
  ],
  // Skill-Ereignisse der Runtime (turn/context, settle, outjob) hatten im
  // Original keine Klasse und fielen auf status.change zurück. Eigene
  // Choreografien, damit ein gelernter Skill sichtbar anders wirkt als ein
  // bloßer Statuswechsel.
  'skill.activated': [
    { type: 'pulse', delayMs: 0, durationMs: 480, reducedDurationMs: 220, color: 'var(--accent-cyan)' },
    { type: 'agent_react', delayMs: 140, durationMs: 460, reducedDurationMs: 220, color: 'var(--accent-cyan)' },
  ],
  'skill.learned': [
    { type: 'counter_delta', delayMs: 0, durationMs: 420, reducedDurationMs: 200, color: 'var(--accent-cyan)' },
    { type: 'trace_highlight', delayMs: 120, durationMs: 600, reducedDurationMs: 280, color: 'var(--accent-cyan)' },
  ],
  'skill.upgraded': [
    { type: 'agent_react', delayMs: 0, durationMs: 560, reducedDurationMs: 260, color: 'var(--gold-xp)' },
    { type: 'pulse', delayMs: 160, durationMs: 520, reducedDurationMs: 240, color: 'var(--gold-xp)' },
  ],
  'skill.fused': [
    { type: 'brief_flight', delayMs: 0, durationMs: 560, reducedDurationMs: 260, color: 'var(--accent-violet)' },
    { type: 'agent_react', delayMs: 180, durationMs: 580, reducedDurationMs: 260, color: 'var(--accent-violet)' },
    { type: 'trace_highlight', delayMs: 260, durationMs: 700, reducedDurationMs: 320, color: 'var(--accent-violet)' },
  ],
})

// Dauer und Verzögerung eines Schritts. Reduzierte Bewegung und schwache
// Hardware fahren die reduzierte Dauer, nicht nur Reduced-Motion.
export function stepTiming(step, { reducedMotion = false, tier = 'full', overloaded = false } = {}) {
  const compact = reducedMotion || tier !== 'full'
  const durationMs = compact ? step.reducedDurationMs : step.durationMs
  const delayMs = compact ? Math.round(step.delayMs * 0.5) : step.delayMs
  return { durationMs: overloaded && !compact ? Math.round(durationMs * 0.8) : durationMs, delayMs }
}

export function priorityForClass(eventClass) {
  if (eventClass === 'job.failed' || eventClass === 'capability.denied') return PRIORITIES.critical
  if (eventClass === 'job.completed' || eventClass === 'progression.level_up' || eventClass === 'skill.fused') return PRIORITIES.completed
  if (eventClass.startsWith('message.') || eventClass === 'job.accepted' || eventClass === 'job.delegated') return PRIORITIES.communication
  if (eventClass === 'ambient.decor') return PRIORITIES.ambient
  return PRIORITIES.status
}

// Abbildung der lokalen Ereignis-Kinds (events.mjs) auf Scheduler-Klassen.
// Nur echte Zustandswechsel bekommen eine Klasse; Unbekanntes fällt ehrlich
// auf status.change zurück statt erfunden zu wirken.
const KIND_TO_CLASS = Object.freeze({
  start: 'job.accepted',
  done: 'job.completed',
  blocked: 'status.change',
  failed: 'job.failed',
  level: 'progression.level_up',
  vote: 'message.delivered',
  approve: 'release.gate',
  veto: 'capability.denied',
  fusion: 'skill.fused',
  ping: 'message.seen',
})

export function classForKind(kind) {
  return KIND_TO_CLASS[kind] || 'status.change'
}

export function choreographyFor(kind) {
  const eventClass = classForKind(kind)
  return { eventClass, priority: priorityForClass(eventClass), steps: CHOREOGRAPHIES[eventClass] || CHOREOGRAPHIES['status.change'] }
}

// Idle-Motion der Canvas-Buehne (Referenz-Stil der Visual-Novel-Graph-
// Oberflaeche): ruhiges Auf und Ab laufender Figuren, ein Ankunfts-Puls
// nach Paket-Ankunft, laufender Strich auf echten Fluss-Kanten und der
// Zerfall der Funken. Alle Werte stehen hier, damit die Buehne keine
// zweite Animationswahrheit fuehrt. Angewendet wird sie nur mit echtem
// Zustand (laufend/wartend/blockiert, Fluss, Ereignis-Paket) und nie bei
// reduzierter Bewegung oder schwacher Hardware — kein Dauer-Dekor.
export const IDLE_MOTION = Object.freeze({
  bobHz: 2.4,
  bobPx: 4,
  arrivalPulse: 1.25,
  pulseDecayPerSec: 6,
  dashPxPerSec: 28,
  particleLifeDecayPerSec: 1.6,
})
