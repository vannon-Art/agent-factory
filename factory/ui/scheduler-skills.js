// Skill-Ereignisse als eigener Scheduler-Vertrag. Der Scheduler kennt nur
// Klassen, Choreografien und die Zuordnung; neue Skill-Stufen wachsen hier,
// nicht im zentralen Scheduler-Modul.
export const SKILL_EVENT_CLASSES = Object.freeze([
  'skill.activated',
  'skill.learned',
  'skill.upgraded',
  'skill.fused',
])

// Die Buehne liest `bureau_walk`, `bureau_talk`, `bureau_cheer`; SkillFx
// bleibt die einzige Effekt-Schicht. Keine zweite Animations-Engine.
export const SKILL_CHOREOGRAPHIES = Object.freeze({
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
})

const SKILL_CLASSES = new Set(SKILL_EVENT_CLASSES)

export function isSkillEvent(type) {
  return String(type || '').startsWith('skill.')
}

// Eine unbekannte Skill-Stufe bleibt sichtbar, faellt aber auf `activated`
// zurueck statt den Scheduler mit `undefined` zu fuettern.
export function skillEventClass(type) {
  const value = String(type || '')
  return SKILL_CLASSES.has(value) ? value : 'skill.activated'
}
