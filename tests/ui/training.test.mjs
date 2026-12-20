// Pflichtfall fuer die Training-Ansicht: nur echte Bausteine mit source
// "history" und echte History-Notizen werden als Training gezaehlt; normale
// Routine-Bausteine und Nicht-Objekte bleiben draussen. Jeder echte
// history-Baustein zaehlt, auch mit schmalem Koerper.
import { test, eq, ok } from '../helpers/harness.mjs'
import { trainingSummary } from '../../factory/app/client/training.mjs'

export const required = ['ui.training.summary_filters_history_only']

test('ui.training.summary_filters_history_only', () => {
  eq(trainingSummary().count, 0)
  eq(trainingSummary(null).learnings, [])
  const view = {
    promptBlocks: [
      { id: 'p-1', title: 'Training: Test zuerst', body: 'Erst den Test schaerfen.', source: 'history', role: 'editor', weight: 2, evidence: 'Chat: Alt' },
      { id: 'p-2', title: 'Routine-Block', body: 'Aus der Routine.', source: 'routine', role: 'editor', weight: 1 },
      { id: 'p-3', title: 'Kaputt', body: 'x', source: 'history' },
      null,
    ],
    skillBlocks: [
      { id: 's-1', skillId: 'lernt-test', title: 'Training: Skill', body: 'Skill-Lehre.', source: 'history', weight: 1 },
      { id: 's-2', skillId: 'routine-skill', title: 'Routine', body: 'x', source: 'routine' },
    ],
    notes: [
      { id: 'n-1', kind: 'history', content: '{}' },
      { id: 'n-2', kind: 'phase2', content: '{}' },
    ],
  }
  const summary = trainingSummary(view)
  eq(summary.count, 3, 'zwei Prompt- und ein Skill-Learning')
  eq(summary.learnings.map((entry) => entry.title), ['Training: Test zuerst', 'Kaputt', 'Training: Skill'])
  const first = summary.learnings[0]
  eq(first.role, 'editor')
  eq(first.weight, 2)
  eq(first.evidence, 'Chat: Alt')
  ok(first.body.includes('Test schaerfen'))
  eq(summary.learnings[2].role, 'lernt-test', 'Skill-Bausteine tragen ihre skillId als Rolle')
  eq(summary.notes.length, 1)
  eq(summary.lastNote.id, 'n-1')
})
