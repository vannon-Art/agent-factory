// Ereigniskatalog der Runtime: nur Klassen, die wirklich jemand erzeugt.
// Erfundene Klassen (z. B. `relation.confirmed`, `ambient.decor`) sind hier
// absichtlich nicht enthalten — eine Animation ohne Erzeuger waere gelogen.
import { randomUUID } from 'node:crypto'

const SPECS = Object.freeze({
  'provider.resolved': { job: true, fields: ['providerId', 'model', 'keyName'] },
  'job.assigned': { job: true, fields: ['state'] },
  'job.started': { job: true, fields: ['state'] },
  'job.waiting': { job: true, fields: ['state'] },
  'job.blocked': { job: true, fields: ['state'] },
  'job.completed': { job: true, fields: ['state'] },
  'job.failed': { job: true, fields: ['state'] },
  'job.tick': { job: true, fields: ['seq'] },
  'role.rejected': { job: true, fields: ['jobId', 'expectedRole', 'actualRole', 'code'] },
  'skill.learned': { job: false, fields: ['skillId', 'role'] },
  'skill.upgraded': { job: false, fields: ['skillId', 'role'] },
  'skill.activated': { job: false, fields: ['skillId', 'role'] },
  'progression.level_up': { job: false, fields: ['role', 'level'] },
  'delivery.created': { job: false, fields: ['deliveryId', 'status'] },
  'delivery.applied': { job: false, fields: ['deliveryId'] },
  'thread.created': { job: false, fields: ['threadId', 'title', 'role'] },
  'thread.message': { job: false, fields: ['threadId', 'messageId', 'author', 'role', 'text', 'status'] },
  'thread.deleted': { job: false, fields: ['threadId'] },
  'evolution.routine.queued': { job: false, fields: ['runId', 'triggerJobId'] },
  'evolution.routine.completed': { job: false, fields: ['runId', 'status'] },
  'evolution.routine.failed': { job: false, fields: ['runId', 'code'] },
  'evolution.block.generated': { job: false, fields: ['runId', 'kind', 'blockId'] },
  'evolution.intent.updated': { job: false, fields: ['intentId', 'title'] },
  'evolution.model.changed': { job: false, fields: ['providerId', 'model'] },
})

export const EVENT_TYPES = Object.freeze(Object.keys(SPECS))

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isText = (value) => typeof value === 'string' && value.trim().length > 0
const push = (errors, code, field, message) => { errors.push({ code, field, message }) }

export function requiredPayloadFields(type) {
  return SPECS[type] ? [...SPECS[type].fields] : []
}

function checkPayload(type, payload, errors) {
  const spec = SPECS[type]
  if (!isObject(payload)) {
    push(errors, 'payload_invalid', 'payload', 'payload muss ein Objekt sein')
    return
  }
  for (const field of spec.fields) {
    const value = payload[field]
    const missing = value === undefined || value === null
    if (missing) {
      push(errors, 'payload_field_missing', `payload.${field}`, `payload.${field} fehlt`)
      continue
    }
    const valid = field === 'level'
      ? Number.isInteger(value) && value >= 1
      : type === 'job.tick' && field === 'seq'
        ? Number.isInteger(value) && value >= 1
      : type === 'thread.message' && field === 'status'
        ? value === 'ok' || value === 'error'
        : isText(value)
    if (!valid) push(errors, 'payload_field_invalid', `payload.${field}`, `payload.${field} ungueltig`)
  }
}

// Prueft Envelope und Nutzlast gegen den Katalog; gibt alle Fehler zurueck.
export function validateEvent(event) {
  const errors = []
  if (!isObject(event)) {
    push(errors, 'event_not_object', 'event', 'Ereignis ist kein Objekt')
    return { ok: false, errors }
  }
  if (!isText(event.id)) push(errors, 'event_id_missing', 'id', 'id fehlt')
  const spec = typeof event.type === 'string' ? SPECS[event.type] : null
  if (!spec) push(errors, 'event_type_unknown', 'type', `Ereignis-Typ unbekannt: ${JSON.stringify(event.type)}`)
  if (!Number.isInteger(event.at) || event.at < 0) push(errors, 'event_at_invalid', 'at', 'at muss ein Zeitstempel in ms sein')
  if (spec?.job && !isText(event.jobId)) push(errors, 'job_id_missing', 'jobId', 'jobId fehlt fuer Job-Ereignis')
  if (event.sessionId !== undefined && !isText(event.sessionId)) {
    push(errors, 'session_id_invalid', 'sessionId', 'sessionId muss ein String sein')
  }
  if (event.threadId !== undefined && !isText(event.threadId)) {
    push(errors, 'thread_id_invalid', 'threadId', 'threadId muss ein String sein')
  }
  if (spec) checkPayload(event.type, event.payload, errors)
  return { ok: errors.length === 0, errors }
}

// Baut ein gueltiges, eingefrorenes Ereignis; ungueltige Eingaben werfen.
// ID und Zeit sind injizierbar, damit Tests und Wiedergaben deterministisch sind.
export function createEvent(input = {}, { id = randomUUID(), at = Date.now() } = {}) {
  const envelope = { id, type: input.type, at, payload: isObject(input.payload) ? { ...input.payload } : input.payload }
  if (input.jobId !== undefined) envelope.jobId = input.jobId
  if (input.sessionId !== undefined) envelope.sessionId = input.sessionId
  if (input.threadId !== undefined) envelope.threadId = input.threadId
  const result = validateEvent(envelope)
  if (!result.ok) {
    const text = result.errors.map((entry) => `${entry.code} (${entry.message})`).join('; ')
    throw new Error(`Ereignis ungueltig: ${text}`)
  }
  envelope.payload = Object.freeze(envelope.payload)
  return Object.freeze(envelope)
}
