// Ehrliche UI-Daten: fehlende Fortschritte bleiben leer, XP/Level sind klar
// als Spuren markiert, Quest-Fallbacks erfinden keinen Ladezustand und
// unbekannte Events werden nicht als bekannte Typen ausgegeben.
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import {
  eventDisplay,
  extraProgressRoles,
  figureProgressView,
  HONEST_PROGRESS_NOTE,
  questGoalLabel,
} from '../../factory/app/client/honest.mjs'

export const required = [
  'ui.honest.figure_progress_empty',
  'ui.honest.figure_progress_real',
  'ui.honest.figure_progress_invalid_values',
  'ui.honest.extra_progress_roles',
  'ui.honest.quest_goal_label',
  'ui.honest.event_display_known_catalog',
  'ui.honest.event_display_unknown_honest',
  'ui.honest.event_display_no_key_values',
]

const KNOWN_TYPES = [
  'provider.resolved', 'job.assigned', 'job.started', 'job.waiting', 'job.blocked',
  'job.completed', 'job.failed', 'skill.activated', 'skill.learned', 'skill.upgraded',
  'progression.level_up', 'delivery.created', 'delivery.applied', 'thread.created',
  'thread.message', 'evolution.routine.queued', 'evolution.routine.completed',
  'evolution.routine.failed', 'evolution.block.generated', 'evolution.intent.updated',
  'evolution.model.changed',
]

test('ui.honest.figure_progress_empty', () => {
  const empty = figureProgressView(null)
  eq(empty.hasProgress, false)
  eq(empty.level, null)
  eq(empty.xp, null)
  eq(empty.skills, [])
  eq(empty.note, HONEST_PROGRESS_NOTE)
  ok(HONEST_PROGRESS_NOTE.includes('Spuren'))
  ok(HONEST_PROGRESS_NOTE.includes('steuern noch keine Ausfuehrung'))
  eq(figureProgressView(undefined).hasProgress, false)
  eq(figureProgressView('kaputt').hasProgress, false)
  eq(figureProgressView([]).hasProgress, false)
  eq(figureProgressView({}).hasProgress, false)
})

test('ui.honest.figure_progress_real', () => {
  const view = figureProgressView({
    level: 3,
    xp: 42,
    skills: { 'diff-guard': { level: 2, xp: 15 }, leer: null, kaputt: 'x' },
  })
  eq(view.hasProgress, true)
  eq(view.level, 3)
  eq(view.xp, 42)
  eq(view.skills, [{ id: 'diff-guard', level: 2, xp: 15 }])
  eq(view.note, HONEST_PROGRESS_NOTE)
})

test('ui.honest.figure_progress_invalid_values', () => {
  const view = figureProgressView({
    level: -1,
    xp: 'viel',
    skills: { 'diff-guard': { level: -2, xp: 1.5 }, 'test-plan': { level: 0, xp: 0 } },
  })
  eq(view.level, null)
  eq(view.xp, null)
  eq(view.hasProgress, true, 'gueltige Skill-Spuren zaehlen')
  eq(view.skills, [
    { id: 'diff-guard', level: null, xp: null },
    { id: 'test-plan', level: 0, xp: 0 },
  ])
  const onlyInvalid = figureProgressView({ level: 1.5, xp: -3, skills: { '': { level: 1 } } })
  eq(onlyInvalid.hasProgress, false)
  eq(onlyInvalid.level, null)
  eq(onlyInvalid.xp, null)
  eq(onlyInvalid.skills, [])
})

test('ui.honest.extra_progress_roles', () => {
  const figures = {
    editor: { level: 2, xp: 10, skills: { review: { level: 1, xp: 10 } } },
    leer: {},
    kaputt: null,
    '': { level: 1, xp: 0 },
    main: { level: 1, xp: 0, skills: {} },
  }
  eq(extraProgressRoles(figures, ['editor']), ['main'])
  eq(extraProgressRoles(figures, []), ['editor', 'main'])
  eq(extraProgressRoles(null, ['editor']), [])
  eq(extraProgressRoles([], ['editor']), [])
  eq(extraProgressRoles({ leer: {}, kaputt: null }, []), [])
})

test('ui.honest.quest_goal_label', () => {
  eq(questGoalLabel('  Pruefe README.md  '), 'Pruefe README.md')
  eq(questGoalLabel(''), 'Ohne Auftrag')
  eq(questGoalLabel('   '), 'Ohne Auftrag')
  eq(questGoalLabel(null), 'Ohne Auftrag')
  eq(questGoalLabel(42), 'Ohne Auftrag')
  notOk(questGoalLabel(null).includes('geladen'))
})

test('ui.honest.event_display_known_catalog', () => {
  eq(KNOWN_TYPES.length, 21)
  for (const type of KNOWN_TYPES) {
    const display = eventDisplay({ type, payload: {} })
    eq(display.known, true, `${type} muss bekannt sein`)
    eq(display.rawType, null)
    ok(display.label && display.label !== type, `${type} braucht ein lesbares Label`)
  }
  const message = eventDisplay({ type: 'thread.message', payload: { role: 'editor', text: 'Hallo' } })
  eq(message.label, 'Nachricht')
  eq(message.detail, 'editor · Hallo')
})

test('ui.honest.event_display_unknown_honest', () => {
  const unknown = eventDisplay({ type: 'custom.event', payload: { note: 'echt' } })
  eq(unknown.known, false)
  eq(unknown.label, 'Unbekanntes Ereignis')
  eq(unknown.rawType, 'custom.event')
  ok(unknown.detail.includes('Typ custom.event'))
  eq(eventDisplay(null).label, 'unbekannt')
  eq(eventDisplay({ type: '  ' }).known, false)
  eq(eventDisplay({ type: '  ' }).rawType, null)
})

test('ui.honest.event_display_no_key_values', () => {
  const display = eventDisplay({
    type: 'provider.resolved',
    payload: { providerId: 'nvidia', model: 'nemotron', keyName: 'KEY_1', apiKey: 'SECRET-1' },
  })
  eq(display.known, true)
  eq(display.label, 'Anbieter gewaehlt')
  eq(display.detail, 'nvidia/nemotron')
  notOk(display.detail.includes('KEY_1'))
  notOk(display.detail.includes('SECRET-1'))
})
