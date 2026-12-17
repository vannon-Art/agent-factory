// Pflichtfaelle fuer das Event-Log: monotone Sequenznummer, after-Filter,
// Persistenz, kaputte Dateien und Subscriber, die nichts kaputt machen duerfen.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, eq, ok, notOk, includes, throws } from '../helpers/harness.mjs'
import { createEventLog } from '../../factory/events/log.mjs'

export const required = [
  'events.log.seq_monotonic',
  'events.log.after_filter',
  'events.log.invalid_no_seq_consumed',
  'events.log.subscribe_and_unsubscribe',
  'events.log.persist_reload',
  'events.log.corrupt_file_rejected',
  'events.log.nonmonotonic_file_rejected',
  'events.log.limit_and_invalid_args',
  'events.log.job_event_requires_job',
]

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'factory-events-'))
}

const now = (() => {
  let tick = 1000
  return () => {
    tick += 1
    return tick
  }
})()

const jobEvent = (type, state) => ({ type, jobId: 'job-1', payload: { state } })

test('events.log.seq_monotonic', () => {
  const log = createEventLog({ now })
  eq(log.lastSeq(), 0)
  const first = log.append(jobEvent('job.assigned', 'queued'))
  const second = log.append(jobEvent('job.started', 'running'))
  const third = log.append({ type: 'delivery.created', payload: { deliveryId: 'd-1', status: 'complete' } })
  eq(first.seq, 1)
  eq(second.seq, 2)
  eq(third.seq, 3)
  eq(log.lastSeq(), 3)
  ok(Object.isFrozen(first), 'Ereignis muss eingefroren sein')
  eq(log.list().map((event) => event.seq), [1, 2, 3])
})

test('events.log.after_filter', () => {
  const log = createEventLog({ now })
  log.append(jobEvent('job.assigned', 'queued'))
  log.append(jobEvent('job.started', 'running'))
  log.append(jobEvent('job.completed', 'complete'))
  eq(log.list({ after: 1 }).map((event) => event.seq), [2, 3])
  eq(log.list({ after: 2 }).map((event) => event.seq), [3])
  eq(log.list({ after: 3 }), [])
  eq(log.list({ after: 0 }).length, 3)
})

test('events.log.invalid_no_seq_consumed', () => {
  const log = createEventLog({ now })
  log.append(jobEvent('job.assigned', 'queued'))
  const before = log.lastSeq()
  throws(() => log.append({ type: 'erfunden.event', payload: { x: 'y' } }))
  throws(() => log.append({ type: 'job.started', payload: {} }), /jobId|payload/)
  eq(log.lastSeq(), before)
  const next = log.append(jobEvent('job.started', 'running'))
  eq(next.seq, 2)
})

test('events.log.subscribe_and_unsubscribe', () => {
  const log = createEventLog({ now })
  const seen = []
  const stop = log.subscribe((event) => seen.push(event.seq))
  log.subscribe(() => { throw new Error('kaputter Subscriber') })
  log.append(jobEvent('job.assigned', 'queued'))
  log.append(jobEvent('job.started', 'running'))
  eq(seen, [1, 2])
  stop()
  log.append(jobEvent('job.completed', 'complete'))
  eq(seen, [1, 2])
  eq(log.list().length, 3)
  throws(() => log.subscribe('keine Funktion'))
})

test('events.log.persist_reload', () => {
  const dir = tempDir()
  const file = path.join(dir, 'events.jsonl')
  const log = createEventLog({ file, now })
  log.append(jobEvent('job.assigned', 'queued'))
  log.append(jobEvent('job.started', 'running'))
  ok(fs.existsSync(file), 'Datei muss geschrieben sein')
  eq(fs.readFileSync(file, 'utf8').trim().split('\n').length, 2)
  const reloaded = createEventLog({ file, now })
  eq(reloaded.lastSeq(), 2)
  eq(reloaded.list().map((event) => event.seq), [1, 2])
  const third = reloaded.append(jobEvent('job.completed', 'complete'))
  eq(third.seq, 3)
  const again = createEventLog({ file, now })
  eq(again.lastSeq(), 3)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('events.log.corrupt_file_rejected', () => {
  const dir = tempDir()
  const file = path.join(dir, 'events.jsonl')
  fs.writeFileSync(file, `${JSON.stringify({ id: 'a', type: 'job.assigned', at: 1, jobId: 'j', payload: { state: 'queued' }, seq: 1 })}\n{kaputt\n`)
  const error = throws(() => createEventLog({ file }), /Zeile 2/)
  includes(error.message, 'events.jsonl')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('events.log.nonmonotonic_file_rejected', () => {
  const dir = tempDir()
  const file = path.join(dir, 'events.jsonl')
  const line = (seq) => JSON.stringify({
    id: `e${seq}`, type: 'job.assigned', at: 1, jobId: 'j', payload: { state: 'queued' }, seq,
  })
  fs.writeFileSync(file, `${line(1)}\n${line(1)}\n`)
  throws(() => createEventLog({ file }), /Zeile 2|Sequenz/)
  fs.writeFileSync(file, `${line(2)}\n${line(1)}\n`)
  throws(() => createEventLog({ file }), /Zeile 2|Sequenz/)
  fs.writeFileSync(file, `${JSON.stringify({ id: 'x', type: 'job.assigned', at: 1, jobId: 'j', payload: { state: 'queued' }, seq: 0 })}\n`)
  throws(() => createEventLog({ file }), /Zeile 1|Sequenz/)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('events.log.limit_and_invalid_args', () => {
  const log = createEventLog({ now })
  log.append(jobEvent('job.assigned', 'queued'))
  log.append(jobEvent('job.started', 'running'))
  log.append(jobEvent('job.completed', 'complete'))
  eq(log.list({ limit: 2 }).map((event) => event.seq), [1, 2])
  eq(log.list({ after: 1, limit: 1 }).map((event) => event.seq), [2])
  throws(() => log.list({ after: 'kaputt' }))
  throws(() => log.list({ limit: 0 }))
  throws(() => log.list({ limit: -1 }))
  throws(() => log.list({ limit: 1.5 }))
})

test('events.log.job_event_requires_job', () => {
  const log = createEventLog({ now })
  throws(() => log.append({ type: 'job.started', payload: { state: 'running' } }), /jobId/)
  eq(log.lastSeq(), 0)
  eq(log.list(), [])
  notOk(log.lastSeq() > 0)
})
