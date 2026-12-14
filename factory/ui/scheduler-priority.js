// Prioritaetsregel des Schedulers, getrennt von Queue und Choreografie.
// Der Scheduler reicht seine PRIORITIES hinein; ein Test kann die Regel
// ohne Timer und ohne Buehne pruefen.
import { isSkillEvent } from './scheduler-skills.js'

export function priorityOf(eventClass, priorities) {
  if (eventClass === 'job.failed' || eventClass === 'capability.denied') return priorities.critical
  if (eventClass === 'job.completed' || eventClass === 'release.gate' || eventClass === 'mission.stage' || eventClass === 'progression.level_up' || eventClass === 'validation') {
    return priorities.completed
  }
  if (isSkillEvent(eventClass)) return priorities.completed
  if (eventClass === 'job.delegated' || eventClass === 'message.delivered' || eventClass === 'message.seen' || eventClass === 'message.answered' || eventClass === 'handoff.prepared') {
    return priorities.communication
  }
  if (eventClass === 'ambient.decor') return priorities.ambient
  return priorities.status
}
