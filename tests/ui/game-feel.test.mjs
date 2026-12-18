// Pflichtfaelle fuer ehrliches Spielgefuehl: Event-Badges nur aus echten
// Events, keine erfundenen XP/Level, keine Geheimnisse, klare Zustandsnamen.
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { collectEventBadges, figureMoodLabel, jobStateBadge, stageEventBadge } from '../../factory/app/client/game-feel.mjs'

export const required = [
  'ui.game_feel.stage_event_badge_level_up',
  'ui.game_feel.stage_event_badge_skill',
  'ui.game_feel.stage_event_badge_job',
  'ui.game_feel.stage_event_badge_unknown_null',
  'ui.game_feel.stage_event_badge_no_secrets',
  'ui.game_feel.figure_mood_label',
  'ui.game_feel.job_state_badge',
  'ui.game_feel.collect_event_badges_batch',
]

test('ui.game_feel.stage_event_badge_level_up', () => {
  eq(stageEventBadge({ type: 'progression.level_up', payload: { role: 'editor', level: 3 } }), {
    label: 'Level up', detail: 'editor · Level 3', tone: 'level',
  })
  eq(stageEventBadge({ type: 'progression.level_up', payload: { role: 'editor' } }).detail, 'editor')
  eq(stageEventBadge({ type: 'progression.level_up', payload: { level: 2 } }).detail, 'Level 2')
  eq(stageEventBadge({ type: 'progression.level_up' }).detail, '')
  eq(stageEventBadge({ type: 'progression.level_up', payload: { level: 0 } }).detail, '')
})

test('ui.game_feel.stage_event_badge_skill', () => {
  eq(stageEventBadge({ type: 'skill.learned', payload: { role: 'editor', skillId: 'review', xp: 12 } }), {
    label: 'Neue Spur: review', detail: 'editor · +12 XP', tone: 'skill',
  })
  eq(stageEventBadge({ type: 'skill.learned', payload: { role: 'editor', skillId: 'review' } }).detail, 'editor')
  eq(stageEventBadge({ type: 'skill.learned', payload: { skillId: 'review', xp: 0 } }).detail, '')
  eq(stageEventBadge({ type: 'skill.learned', payload: { role: 'editor' } }), null)
  eq(stageEventBadge({ type: 'skill.upgraded', payload: { role: 'editor', skillId: 'review', level: 2 } }), {
    label: 'Skill aufgestiegen: review', detail: 'editor · Lv 2', tone: 'skill',
  })
  eq(stageEventBadge({ type: 'skill.upgraded', payload: { role: 'editor', skillId: 'review' } }).detail, 'editor')
  eq(stageEventBadge({ type: 'skill.upgraded', payload: { skillId: 'review' } }), {
    label: 'Skill aufgestiegen: review', detail: '', tone: 'skill',
  })
})

test('ui.game_feel.stage_event_badge_job', () => {
  eq(stageEventBadge({ type: 'job.completed', jobId: 'j1' }), {
    label: 'Quest abgeschlossen', detail: 'Job j1', tone: 'good',
  })
  eq(stageEventBadge({ type: 'job.failed', jobId: 'j2' }), {
    label: 'Quest gescheitert', detail: 'Job j2', tone: 'bad',
  })
  eq(stageEventBadge({ type: 'job.blocked', jobId: 'j3' }), {
    label: 'Quest blockiert', detail: 'Job j3', tone: 'warn',
  })
  eq(stageEventBadge({ type: 'job.failed', payload: { jobId: 'j4' } }).detail, 'Job j4')
  eq(stageEventBadge({ type: 'job.failed' }).detail, '')
  eq(stageEventBadge({ type: 'delivery.created', payload: { deliveryId: 'd1' } }), {
    label: 'Beute eingegangen', detail: 'Lieferung d1', tone: 'loot',
  })
  eq(stageEventBadge({ type: 'delivery.created' }).detail, '')
})

test('ui.game_feel.stage_event_badge_unknown_null', () => {
  for (const event of [null, undefined, 'kaputt', 7, [], {}, { type: '' }, { type: 'unbekannt' }, { type: 'thread.message' }]) {
    eq(stageEventBadge(event), null, `${JSON.stringify(event)} darf kein Badge erfinden`)
  }
})

test('ui.game_feel.stage_event_badge_no_secrets', () => {
  const events = [
    { type: 'job.completed', jobId: 'j1', payload: { apiKey: 'SECRET-1', token: 'SECRET-2', key: 'SECRET-3' } },
    { type: 'skill.learned', payload: { role: 'editor', skillId: 'review', xp: 4, authorization: 'SECRET-4' } },
    { type: 'progression.level_up', payload: { role: 'editor', level: 2, apiKey: 'SECRET-5' } },
  ]
  const serialized = JSON.stringify(events.map((event) => stageEventBadge(event)))
  notOk(serialized.includes('SECRET'))
  ok(!serialized.includes('apiKey'))
  ok(!serialized.includes('token'))
  includes(serialized, 'Level up')
})

test('ui.game_feel.job_state_badge', () => {
  eq(jobStateBadge({ id: 'j1', state: 'failed' }), { label: 'Quest gescheitert', detail: 'Job j1', tone: 'bad' })
  eq(jobStateBadge({ id: 'j2', state: 'complete' }), { label: 'Quest abgeschlossen', detail: 'Job j2', tone: 'good' })
  eq(jobStateBadge({ id: 'j3', state: 'complete_with_warnings' }), { label: 'Quest abgeschlossen mit Hinweis', detail: 'Job j3', tone: 'warn' })
  eq(jobStateBadge({ id: 'j4', state: 'blocked' }), { label: 'Quest blockiert', detail: 'Job j4', tone: 'warn' })
  eq(jobStateBadge({ id: 'j5', state: 'running' }), null)
  eq(jobStateBadge({ id: 'j6', state: 'queued' }), null)
  eq(jobStateBadge({ state: 'failed' }), null)
  eq(jobStateBadge(null), null)
  eq(jobStateBadge({ id: 'j7', state: 'failed', apiKey: 'SECRET-9' }).detail, 'Job j7')
})

test('ui.game_feel.collect_event_badges_batch', () => {
  const events = [
    { seq: 4, type: 'skill.learned', payload: { role: 'editor', skillId: 'review', xp: 5 } },
    { seq: 5, type: 'progression.level_up', payload: { role: 'editor', level: 2 } },
    { seq: 6, type: 'job.completed', jobId: 'j1', payload: {} },
    { seq: 7, type: 'thread.message', payload: { text: 'ohne Badge' } },
  ]
  const result = collectEventBadges(events, 3)
  eq(result.maxSeq, 7)
  eq(result.badges.map((entry) => entry.label), ['Neue Spur: review', 'Level up', 'Quest abgeschlossen'])
  eq(result.badges.map((entry) => entry.key), ['event-4', 'event-5', 'job-j1'])
  eq(result.badges.map((entry) => entry.seq), [4, 5, 6])
  eq(collectEventBadges(events, 7), { badges: [], maxSeq: 7 })
  eq(collectEventBadges(null, 2), { badges: [], maxSeq: 2 })
  eq(collectEventBadges([{ seq: 1, type: 'job.failed', payload: { jobId: 'j2' } }], 0).badges[0].key, 'job-j2')
  const unsorted = collectEventBadges([{ seq: 9, type: 'job.failed', jobId: 'j9' }, { seq: 8, type: 'skill.learned', payload: { skillId: 'x' } }], 7)
  eq(unsorted.badges.map((entry) => entry.seq), [8, 9])
  eq(unsorted.maxSeq, 9)
})

test('ui.game_feel.figure_mood_label', () => {
  eq(figureMoodLabel('running'), 'am Werk')
  eq(figureMoodLabel('active'), 'am Werk')
  eq(figureMoodLabel('failed'), 'gescheitert')
  eq(figureMoodLabel('complete'), 'fertig')
  eq(figureMoodLabel('complete_with_warnings'), 'fertig mit Hinweis')
  eq(figureMoodLabel('blocked'), 'blockiert')
  eq(figureMoodLabel('partial'), 'teilweise')
  eq(figureMoodLabel('queued'), 'wartet')
  eq(figureMoodLabel('idle'), 'bereit')
  eq(figureMoodLabel('erfunden'), 'unbekannt')
  eq(figureMoodLabel(''), 'unbekannt')
  eq(figureMoodLabel(null), 'unbekannt')
})
