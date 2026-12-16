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
  'core.events.message_payload',
  'core.events.skill_payload',
  'core.events.level_up_payload',
  'core.events.delivery_payload',
  'core.events.create_event_frozen',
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
  notOk(EVENT_TYPES.includes('relation.confirmed'))
  notOk(EVENT_TYPES.includes('ambient.decor'))
  notOk(EVENT_TYPES.includes('release.gate'))
  eq(new Set(EVENT_TYPES).size, EVENT_TYPES.length)
})

test('core.events.job_valid', () => {
  const result = validateEvent(envelope('job.assigned', { state: 'queued' }))
  ok(result.ok, JSON.stringify(result.errors))
  eq(requiredPayloadFields('job.assigned').includes('state'), true)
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

test('core.events.message_payload', () => {
  const good = envelope('message.delivered', { text: 'Fertig.', role: 'editor' })
  ok(validateEvent(good).ok)
  const bad = envelope('message.delivered', { text: '   ', role: 'editor' })
  const result = validateEvent(bad)
  notOk(result.ok)
  ok(codes(result).includes('payload_field_invalid'))
})

test('core.events.skill_payload', () => {
  for (const type of ['skill.learned', 'skill.upgraded', 'skill.fused', 'skill.activated']) {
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
