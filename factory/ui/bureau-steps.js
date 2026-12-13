// Scheduler-Schritte -> Darstellungsklasse. Keine zweite Animations-Engine:
// die Bühne liest nur, was der zentrale Scheduler bereits entschieden hat.
export function stepClassFor(steps = [], agent) {
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const step = steps[i]
    if (step.agentId === agent.id || step.role === agent.role || step.targetKey === agent.id) {
      if (step.stepType === 'bureau_walk') return 'is-step-walk'
      if (step.stepType === 'bureau_talk') return 'is-step-talk'
      if (step.stepType === 'bureau_cheer') return 'is-step-cheer'
      if (String(step.eventClass || '').startsWith('skill.')) return 'is-step-skill'
    }
  }
  return ''
}
