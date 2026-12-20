import { test, eq, ok, notOk, throws } from '../helpers/harness.mjs'
import {
  EVENT_TYPES, createEvent, validateEvent, requiredPayloadFields,
} from '../../factory/core/events.mjs'

export const required = [
  'core.events.catalog_real_only',
  'core.events.job_valid',
  'core.events.unknown_type_rejected',
  'core.events.envelope_fields',
  'core.events.job_requires_job_id',
  'core.events.dead_types_rejected',
  'core.events.skill_payload',
  'core.events.level_up_payload',
  'core.events.delivery_payload',
  'core.events.thread_events_valid',
  'core.events.thread_envelope_invalid',
  'core.events.create_event_frozen',
  'core.events.evolution_payloads',
]

const envelope = (type, payload, extra = {}) => ({
  id: 'evt-1',
  type,
  at: 1700000000000,
  jobId: 'job-1',
  payload,
  ...extra,
})

const codes = (result) => result.errors.map((entry) => entry.code)

test('core.events.catalog_real_only', () => {
  ok(EVENT_TYPES.includes('job.completed'))
  ok(EVENT_TYPES.includes('skill.learned'))
  ok(EVENT_TYPES.includes('progression.level_up'))
  ok(EVENT_TYPES.includes('delivery.created'))
  ok(EVENT_TYPES.includes('delivery.applied'))
  ok(EVENT_TYPES.includes('thread.created'))
  ok(EVENT_TYPES.includes('thread.message'))
  ok(EVENT_TYPES.includes('evolution.routine.queued'))
  ok(EVENT_TYPES.includes('evolution.routine.completed'))
  ok(EVENT_TYPES.includes('evolution.routine.failed'))
  ok(EVENT_TYPES.includes('evolution.block.generated'))
  ok(EVENT_TYPES.includes('evolution.intent.updated'))
  ok(EVENT_TYPES.includes('evolution.model.changed'))
  ok(EVENT_TYPES.includes('role.rejected'))
  eq(EVENT_TYPES.length, 24)
  notOk(EVENT_TYPES.includes('relation.confirmed'))
  notOk(EVENT_TYPES.includes('ambient.decor'))
  notOk(EVENT_TYPES.includes('release.gate'))
  notOk(EVENT_TYPES.includes('message.delivered'))
  notOk(EVENT_TYPES.includes('message.answered'))
  notOk(EVENT_TYPES.includes('skill.fused'))
  eq(new Set(EVENT_TYPES).size, EVENT_TYPES.length)
})

test('core.events.job_valid', () => {
  const result = validateEvent(envelope('job.assigned', { state: 'queued' }))
  ok(result.ok, JSON.stringify(result.errors))
  eq(requiredPayloadFields('job.assigned').includes('state'), true)
  ok(validateEvent(envelope('role.rejected', { jobId: 'job-1', expectedRole: 'editor', actualRole: 'student', code: 'role_invalid' })).ok)
})

test('core.events.unknown_type_rejected', () => {
  const result = validateEvent(envelope('relation.confirmed', {}))
  notOk(result.ok)
  ok(codes(result).includes('event_type_unknown'))
  throws(() => createEvent({ type: 'erfunden', payload: {} }), /unbekannt/i)
})

test('core.events.envelope_fields', () => {
  let result = validateEvent({ type: 'job.completed', at: 1, jobId: 'j', payload: { state: 'complete' } })
  ok(codes(result).includes('event_id_missing'))
  result = validateEvent(envelope('job.completed', { state: 'complete' }, { at: -5 }))
  ok(codes(result).includes('event_at_invalid'))
  result = validateEvent(envelope('job.completed', { state: 'complete' }, { at: 'gestern' }))
  ok(codes(result).includes('event_at_invalid'))
  result = validateEvent(null)
  ok(codes(result).includes('event_not_object'))
})

test('core.events.job_requires_job_id', () => {
  const event = envelope('job.started', { state: 'running' })
  delete event.jobId
  const result = validateEvent(event)
  notOk(result.ok)
  ok(codes(result).includes('job_id_missing'))
  const noState = envelope('job.started', {})
  ok(codes(validateEvent(noState)).includes('payload_field_missing'))
})

test('core.events.dead_types_rejected', () => {
  const dead = [
    ['message.delivered', { text: 'Fertig.', role: 'editor' }],
    ['message.answered', { text: 'Antwort.', role: 'editor' }],
    ['skill.fused', { skillId: 'skill-1', role: 'editor' }],
  ]
  for (const [type, payload] of dead) {
    notOk(EVENT_TYPES.includes(type), `${type} darf nicht im Katalog stehen`)
    const result = validateEvent(envelope(type, payload))
    notOk(result.ok, type)
    ok(codes(result).includes('event_type_unknown'), type)
    throws(() => createEvent({ type, payload }), /unbekannt/i)
  }
})

test('core.events.skill_payload', () => {
  for (const type of ['skill.learned', 'skill.upgraded', 'skill.activated']) {
    ok(validateEvent(envelope(type, { skillId: 'skill-1', role: 'editor' })).ok, type)
    ok(codes(validateEvent(envelope(type, { role: 'editor' }))).includes('payload_field_missing'), type)
  }
})

test('core.events.level_up_payload', () => {
  ok(validateEvent(envelope('progression.level_up', { role: 'editor', level: 2 })).ok)
  let result = validateEvent(envelope('progression.level_up', { role: 'editor', level: 0 }))
  ok(codes(result).includes('payload_field_invalid'))
  result = validateEvent(envelope('progression.level_up', { role: 'editor', level: 1.5 }))
  ok(codes(result).includes('payload_field_invalid'))
})

test('core.events.delivery_payload', () => {
  ok(validateEvent(envelope('delivery.created', { deliveryId: 'd-1', status: 'complete' })).ok)
  ok(validateEvent(envelope('delivery.applied', { deliveryId: 'd-1' })).ok)
  const result = validateEvent(envelope('delivery.applied', {}))
  notOk(result.ok)
  ok(codes(result).includes('payload_field_missing'))
})

test('core.events.thread_events_valid', () => {
  const created = envelope('thread.created', { threadId: 't-1', title: 'Neuer Thread', role: 'editor' }, { threadId: 't-1' })
  delete created.jobId
  ok(validateEvent(created).ok, JSON.stringify(validateEvent(created).errors))
  const message = envelope('thread.message', {
    threadId: 't-1', messageId: 'm-1', author: 'user', role: 'user', text: 'Hallo', status: 'ok',
  }, { threadId: 't-1' })
  delete message.jobId
  ok(validateEvent(message).ok, JSON.stringify(validateEvent(message).errors))
  const badStatus = envelope('thread.message', {
    threadId: 't-1', messageId: 'm-1', author: 'assistant', role: 'editor', text: 'Antwort', status: 'erfunden',
  }, { threadId: 't-1' })
  delete badStatus.jobId
  ok(codes(validateEvent(badStatus)).includes('payload_field_invalid'))
  const missing = envelope('thread.created', { threadId: 't-1', title: 'Titel' }, { threadId: 't-1' })
  delete missing.jobId
  ok(codes(validateEvent(missing)).includes('payload_field_missing'))
})

test('core.events.thread_envelope_invalid', () => {
  const bad = envelope('thread.created', { threadId: 't-1', title: 'Titel', role: 'editor' }, { threadId: '   ' })
  delete bad.jobId
  ok(codes(validateEvent(bad)).includes('thread_id_invalid'))
  const event = createEvent({
    type: 'thread.created', threadId: 't-1', payload: { threadId: 't-1', title: 'Titel', role: 'editor' },
  }, { id: 'fix-thread', at: 42 })
  eq(event.threadId, 't-1')
  ok(Object.isFrozen(event))
})

test('core.events.evolution_payloads', () => {
  const cases = [
    ['evolution.routine.queued', { runId: 'run-1', triggerJobId: 'job-1' }],
    ['evolution.routine.completed', { runId: 'run-1', status: 'complete' }],
    ['evolution.routine.failed', { runId: 'run-1', code: 'routine_invalid_phase2' }],
    ['evolution.block.generated', { runId: 'run-1', kind: 'skill', blockId: 'sb-1' }],
    ['evolution.intent.updated', { intentId: 'intent-1', title: 'Belege' }],
    ['evolution.model.changed', { providerId: 'evoprov', model: 'test-model' }],
  ]
  for (const [type, payload] of cases) {
    const event = envelope(type, payload)
    delete event.jobId
    ok(validateEvent(event).ok, `${type}: ${JSON.stringify(validateEvent(event).errors)}`)
    const missing = envelope(type, {})
    delete missing.jobId
    ok(codes(validateEvent(missing)).includes('payload_field_missing'), type)
  }
})

test('core.events.create_event_frozen', () => {
  const event = createEvent(
    { type: 'job.completed', jobId: 'job-9', payload: { state: 'complete' } },
    { id: 'fix-1', at: 42 },
  )
  eq(event.id, 'fix-1')
  eq(event.at, 42)
  eq(event.type, 'job.completed')
  ok(Object.isFrozen(event))
  ok(Object.isFrozen(event.payload))
  const other = createEvent({ type: 'job.completed', jobId: 'job-9', payload: { state: 'complete' } })
  ok(typeof other.id === 'string' && other.id.length > 0)
  ok(Number.isInteger(other.at) && other.at > 0)
  throws(() => createEvent({ type: 'job.completed', payload: { state: 'complete' } }), /job/i)
})
